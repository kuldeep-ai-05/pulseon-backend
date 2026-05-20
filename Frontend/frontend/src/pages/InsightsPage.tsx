import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AppShell from '../components/layout/AppShell'
import ChatPanel from '../components/insights/ChatPanel'
import ContextPanel from '../components/insights/ContextPanel'
import SidebarThreads from '../components/insights/SidebarThreads'
import { deleteInsightThread, getInsightThreads, streamInsight, type InsightRenderPayload, type InsightThread } from '../lib/api'

const INSIGHT_REPLY_TIMEOUT_MS = 90000

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

export default function InsightsPage() {
  const [searchParams] = useSearchParams()
  const [threads, setThreads] = useState<InsightThread[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null)
  const [contextOpen, setContextOpen] = useState(true)
  const [selectedContextMessageId, setSelectedContextMessageId] = useState<string | null>(null)
  const [threadsCollapsed, setThreadsCollapsed] = useState(true)
  const [creatingNewThread, setCreatingNewThread] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [streamingAnswer, setStreamingAnswer] = useState('')
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null)
  const [streamingRenderPayload, setStreamingRenderPayload] = useState<InsightRenderPayload | undefined>(undefined)
  const newThreadFlowRef = useRef(0)
  const awaitingReplyAttemptsRef = useRef(0)

  useEffect(() => {
    let active = true

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const response = await getInsightThreads()
        if (!active) return
        setThreads(response)
        setSelectedId((current) => current ?? searchParams.get('thread') ?? response[0]?.id ?? null)
      } catch (caughtError) {
        if (!active) return
        setError(caughtError instanceof Error ? caughtError.message : 'Unable to load chat threads.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [searchParams])

  const selectedThread = useMemo(() => threads.find((thread) => thread.id === selectedId) ?? null, [selectedId, threads])
  useEffect(() => {
    const assistantMessages = selectedThread?.messages.filter((message) => message.role === 'assistant') ?? []
    const latestAssistantMessage = assistantMessages[assistantMessages.length - 1] ?? null

    setSelectedContextMessageId((current) => {
      if (current && assistantMessages.some((message) => message.id === current)) {
        return current
      }

      return latestAssistantMessage?.id ?? null
    })
  }, [selectedThread?.id, selectedThread?.messages])

  const selectedThreadAwaitingReply = useMemo(() => {
    if (!selectedThread?.messages.length) return false
    const latestMessage = selectedThread.messages[selectedThread.messages.length - 1]
    return latestMessage.role === 'user'
  }, [selectedThread])

  function findRecoveredThreadId(availableThreads: InsightThread[], message: string, preferredId?: string | null) {
    const normalized = message.trim()
    if (!normalized) return preferredId ?? availableThreads[0]?.id ?? null

    if (preferredId) {
      const preferredThread = availableThreads.find((thread) => thread.id === preferredId) ?? null
      if (preferredThread) return preferredThread.id
    }

    const exactMatch = availableThreads.find((thread) =>
      thread.messages.some((threadMessage) => threadMessage.role === 'user' && threadMessage.content.trim() === normalized),
    )
    if (exactMatch) return exactMatch.id

    return availableThreads[0]?.id ?? null
  }

  async function refreshThreads(preferredId?: string | null, fallbackMessage?: string) {
    const response = await getInsightThreads()
    setThreads(response)

    let nextSelectedId: string | null

    if (preferredId === null) {
      setSelectedId(null)
      return { response, nextSelectedId: null }
    }

    if (preferredId) {
      setSelectedId(preferredId)
      return { response, nextSelectedId: preferredId }
    }

    nextSelectedId =
      findRecoveredThreadId(response, fallbackMessage ?? '', selectedId) ??
      (selectedId && response.some((thread) => thread.id === selectedId) ? selectedId : response[0]?.id ?? null)

    setSelectedId(nextSelectedId)
    return { response, nextSelectedId }
  }

  async function handleSubmit() {
    const message = input.trim()
    if (!message) return

    newThreadFlowRef.current += 1
    setSending(true)
    setError(null)
    setPendingQuestion(message)
    setStreamingAnswer('')
    setStreamingStatus('Starting...')
    setStreamingRenderPayload(undefined)

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), INSIGHT_REPLY_TIMEOUT_MS)
    let completedThreadId: string | null = null

    try {
      await streamInsight(
        message,
        creatingNewThread ? null : selectedId,
        (event) => {
          if (event.event === 'thread') {
            completedThreadId = event.thread_id
            setSelectedId(event.thread_id)
            return
          }

          if (event.event === 'status') {
            setStreamingStatus(event.message)
            return
          }

          if (event.event === 'token') {
            setStreamingStatus('Generating response...')
            setStreamingAnswer((current) => `${current}${event.text}`)
            return
          }

          if (event.event === 'done') {
            completedThreadId = event.thread_id
            setStreamingRenderPayload(event.render_payload)
          }
        },
        controller.signal,
      )
      setInput('')
      setCreatingNewThread(false)
      await refreshThreads(completedThreadId)
    } catch (caughtError) {
      try {
        const { response, nextSelectedId } = await refreshThreads(creatingNewThread ? undefined : selectedId, message)
        const recoveredThread = response.find((thread) => thread.id === nextSelectedId) ?? null
        const recoveredMessage = recoveredThread?.messages.some((threadMessage) => threadMessage.role === 'user' && threadMessage.content.trim() === message)

        if (recoveredMessage) {
          setInput('')
        }

        setCreatingNewThread(false)
        setError(
          isAbortError(caughtError)
            ? 'The assistant took too long to respond. If a thread was created, it has been recovered; otherwise your question is still here so you can retry.'
            : 'Connection was interrupted, but your thread was recovered. We are still checking for the assistant reply.',
        )
      } catch {
        setError(
          isAbortError(caughtError)
            ? 'The assistant took too long to respond. Your question is still here, and you can send it again.'
            : caughtError instanceof Error
              ? caughtError.message
              : 'Unable to send your message.',
        )
      }
    } finally {
      window.clearTimeout(timeoutId)
      setPendingQuestion(null)
      setSending(false)
      setStreamingStatus(null)
      setStreamingAnswer('')
      setStreamingRenderPayload(undefined)
    }
  }

  useEffect(() => {
    if (!selectedId || sending || !selectedThreadAwaitingReply) return

    let active = true

    const poll = async () => {
      try {
        const response = await getInsightThreads()
        if (!active) return
        setThreads(response)
        setSelectedId((current) => (current && response.some((thread) => thread.id === current) ? current : response[0]?.id ?? null))
        const refreshedThread = response.find((thread) => thread.id === selectedId) ?? null
        const latestMessage = refreshedThread?.messages[refreshedThread.messages.length - 1]
        if (latestMessage?.role === 'assistant') {
          awaitingReplyAttemptsRef.current = 0
          setError(null)
          return
        }

        awaitingReplyAttemptsRef.current += 1
        if (awaitingReplyAttemptsRef.current >= 5) {
          const latestUserMessage =
            [...(refreshedThread?.messages ?? [])].reverse().find((message) => message.role === 'user')?.content?.trim() ?? ''
          if (latestUserMessage) {
            setInput((current) => current || latestUserMessage)
          }
          setError('The assistant reply did not complete. Your question is still here, and you can send it again.')
        }
      } catch {
        // Keep the current UI state and try again on the next interval.
      }
    }

    void poll()
    const intervalId = window.setInterval(() => {
      void poll()
    }, 4000)

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [selectedId, selectedThreadAwaitingReply, sending])

  useEffect(() => {
    if (!selectedThreadAwaitingReply) {
      awaitingReplyAttemptsRef.current = 0
    }
  }, [selectedThreadAwaitingReply, selectedId])

  useEffect(() => {
    if (selectedId || creatingNewThread || loading || threads.length === 0) return
    setSelectedId(threads[0]?.id ?? null)
  }, [creatingNewThread, loading, selectedId, threads])

  async function handleDelete(threadId?: string | null) {
    const targetId = threadId ?? selectedThread?.id
    if (!targetId) return

    try {
      await deleteInsightThread(targetId)
      await refreshThreads(selectedId === targetId ? null : undefined)
      setCreatingNewThread(false)
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Unable to delete the selected thread.')
    }
  }

  async function handleStartNewThread() {
    setInput('')
    setPendingQuestion(null)
    setError(null)
    setSelectedId(null)
    setCreatingNewThread(true)
  }

  return (
    <AppShell mainClassName="xl:overflow-hidden xl:pr-0" contentClassName="xl:flex xl:h-full xl:min-h-0 xl:flex-col xl:gap-4 xl:space-y-0 xl:pb-0">
      <section className="dark-card-scope relative min-h-[720px] overflow-hidden rounded-[38px] border border-white/75 bg-[radial-gradient(circle_at_16%_0%,rgba(14,165,233,0.16),transparent_30%),radial-gradient(circle_at_84%_12%,rgba(20,184,166,0.14),transparent_28%),linear-gradient(135deg,rgba(255,255,255,0.92),rgba(248,252,255,0.76))] shadow-[0_34px_110px_-62px_rgba(15,23,42,0.5)] backdrop-blur md:flex md:flex-col xl:min-h-0 xl:flex-1">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-24 rounded-b-[42px] bg-gradient-to-r from-slate-950/5 via-sky-400/10 to-teal-300/10 blur-2xl" />
        {loading ? (
          <div className="relative grid h-full min-h-0 flex-1 gap-6 p-4 sm:p-6 xl:grid-cols-[0.9fr_1.35fr_0.95fr]">
            <div className="shimmer rounded-[28px]" />
            <div className="shimmer rounded-[28px]" />
            <div className="shimmer rounded-[28px]" />
          </div>
        ) : (
          <div className="relative h-full min-h-0 flex-1">
            <div
              className={`grid h-full min-h-0 ${
                threadsCollapsed ? 'xl:grid-cols-[76px_minmax(0,1fr)]' : 'xl:grid-cols-[0.9fr_minmax(0,1.35fr)]'
              } ${contextOpen ? 'xl:pr-[380px]' : ''}`}
            >
              <SidebarThreads
                collapsed={threadsCollapsed}
                onDelete={(threadId) => void handleDelete(threadId)}
                onNewThread={() => void handleStartNewThread()}
                onSelect={(threadId) => {
                  setSelectedId(threadId)
                  setCreatingNewThread(false)
                }}
                onToggleCollapsed={() => setThreadsCollapsed((current) => !current)}
                selectedId={selectedId}
                threads={threads}
              />
              <div className="min-h-0 xl:border-l xl:border-white/70">
                <ChatPanel
                  contextOpen={contextOpen}
                  error={error}
                  input={input}
                  onDelete={() => void handleDelete()}
                  onInputChange={setInput}
                  onSelectContextMessage={(messageId) => {
                    setSelectedContextMessageId(messageId)
                    setContextOpen(true)
                  }}
                  onSubmit={handleSubmit}
                  onToggleContext={() => setContextOpen((current) => !current)}
                  pendingQuestion={pendingQuestion}
                  selectedContextMessageId={selectedContextMessageId}
                  sending={sending}
                  streamingAnswer={streamingAnswer}
                  streamingRenderPayload={streamingRenderPayload}
                  streamingStatus={streamingStatus}
                  thread={selectedThread}
                />
              </div>
            </div>
            <ContextPanel isOpen={contextOpen} onClose={() => setContextOpen(false)} selectedMessageId={selectedContextMessageId} thread={selectedThread} />
          </div>
        )}
      </section>
    </AppShell>
  )
}
