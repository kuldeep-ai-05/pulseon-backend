const API_BASE_URL = (import.meta.env.VITE_PULSEON_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1').replace(/\/$/, '')

const AUTH_STORAGE_KEY = 'pulseon.auth.tokens'

const API_BASE_PATH = (() => {
  try {
    return new URL(API_BASE_URL, window.location.origin).pathname.replace(/\/$/, '')
  } catch {
    return '/api/v1'
  }
})()

export type AuthTokens = {
  access: string
  refresh: string
}

export type CurrentUser = {
  id: number | string
  username: string
  email: string | null
  full_name: string | null
  organization_name: string | null
  role: string | null
  permissions: string[]
}

export type AuthSessionResponse = AuthTokens & {
  user?: CurrentUser
}

export type SignupPayload = {
  username: string
  password: string
  email: string
  full_name: string
  organization_name: string
  role?: string
}

export type DashboardAlert = {
  title: string
  facility_id?: string | null
  facility_name?: string | null
  city?: string | null
  region: string | null
  risk_level: string
  readiness_score?: number | null
  verified_claim_count?: number
  total_claim_count?: number
}

export type DashboardSummary = {
  total_hospitals: number
  regions_at_risk: number
  critical_gaps: number
  avg_healthcare_score: number
  recent_alerts: DashboardAlert[]
}

export type DashboardAgentHistoryItem = {
  role: 'user' | 'assistant'
  content: string
}

export type DashboardAgentAction = {
  type: 'none' | 'queued_upload_request' | 'direct_upload'
  upload_id?: string
  status?: string
  file_name?: string
  requires_approval?: boolean
  celery_task_id?: string
  message?: string | null
  route?: string | null
}

export type DashboardAgentQualityIssue = {
  column: string
  missing_count: number
  missing_ratio: number
}

export type DashboardAgentQualityReport = {
  profile_mode?: 'csv' | 'document'
  pipeline_mode?: 'structured_csv' | 'idp_documents'
  file_name: string
  file_size_bytes: number
  document_type?: string | null
  pipeline_path_label?: string | null
  text_preview?: string | null
  document_domain_score?: number
  document_domain_status?: string
  document_domain_terms?: string[]
  document_off_domain_terms?: string[]
  document_validation_summary?: string
  row_count: number
  column_count: number
  columns: string[]
  empty_cells: number
  duplicate_rows: number
  preview_rows: Record<string, string>[]
  top_missing_columns: DashboardAgentQualityIssue[]
  warnings: string[]
}

export type DashboardAgentCriticalFieldStatus = {
  field: string
  present: boolean
  missing_ratio: number | null
  importance: 'critical' | 'important' | 'helpful'
  description: string
}

export type DashboardPipelineCompatibility = {
  readiness_score: number
  pipeline_mode?: 'structured_csv' | 'idp_documents'
  pipeline_path_label?: string | null
  pipeline_can_ingest: boolean
  recommended_action: 'upload_now' | 'upload_with_warnings' | 'fix_before_upload'
  summary: string
  blocking_issues: string[]
  warnings: string[]
  recommended_fixes: string[]
  critical_field_status: DashboardAgentCriticalFieldStatus[]
  pipeline_cleaning_capabilities: string[]
  extra_columns: string[]
}

export type DashboardEvidenceMatch = {
  unique_id: string
  name: string
  address_city: string | null
  address_stateOrRegion: string | null
  verified_claim_count: number
  weakly_supported_claim_count: number
  unsupported_claim_count: number
  contradicted_claim_count: number
  top_verified_fields: string[]
}

export type DashboardEvidenceSnapshot = {
  matched_facility_count: number
  facilities_with_verified_claims: number
  facilities_with_weak_claims: number
  facilities_with_unsupported_claims: number
  facilities_with_contradicted_claims: number
  total_verified_claims: number
  total_weakly_supported_claims: number
  total_unsupported_claims: number
  total_contradicted_claims: number
  sample_matches: DashboardEvidenceMatch[]
}

export type DashboardAgentResponse = {
  answer: string
  intent: 'answer_dashboard_question' | 'analyze_attached_file' | 'queue_upload_request' | 'direct_upload' | 'clarify'
  action: DashboardAgentAction
  quality_report: DashboardAgentQualityReport | null
  pipeline_compatibility: DashboardPipelineCompatibility | null
  tool_trace: InsightToolTrace[]
  workflow?: PulslyWorkflowTrace | null
  model: string
}

export type PulslyWorkflowGate = {
  name: string
  status: 'passed' | 'blocked' | 'required' | 'not_applicable' | string
  detail: string
}

export type PulslyWorkflowTrace = {
  workflow_kind: string
  route: string
  intent: string
  confidence: number
  goal_summary: string
  llm_adapter: string
  langchain_runtime: string
  genie_space_ready: boolean
  evidence_required: string
  policy_gates: PulslyWorkflowGate[]
  next_action: string
  tools_used: InsightToolTrace[]
}

export type DashboardEmbeddedReview = {
  answer: string
  quality_report: DashboardAgentQualityReport | null
  pipeline_compatibility: DashboardPipelineCompatibility | null
  existing_evidence_snapshot?: DashboardEvidenceSnapshot | null
  warning?: string | null
}

export type UploadApprovalAssistantAction = {
  type: 'none' | 'approved' | 'rejected'
  status?: string | null
  message?: string | null
  route?: string | null
  request_id?: string | null
}

export type UploadApprovalAssistantResponse = {
  answer: string
  intent: 'answer_review_question' | 'approve_request' | 'reject_request' | 'clarify'
  action: UploadApprovalAssistantAction
  pulsly_review: DashboardEmbeddedReview | null
  tool_trace: InsightToolTrace[]
  workflow?: PulslyWorkflowTrace | null
  model: string
}

export type PaginatedResponse<T> = {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export type VerificationSummary = {
  total_claims?: number
  verified_claim_count?: number
  weakly_supported_claim_count?: number
  unsupported_claim_count?: number
  contradicted_claim_count?: number
  usable_in_gold_count?: number
  evidence_source_count?: number
  document_count?: number
  top_verified_fields?: string[]
}

export type VerifiedClaim = {
  field_name?: string | null
  field_value?: string | null
  verification_status?: string | null
  verification_score?: number | null
  verification_notes?: string | null
  evidence_snippet?: string | null
  source_path?: string | null
  page_number?: number | null
  document_id?: string | null
  usable_in_gold?: boolean
}

export type ExplanationPayload = {
  label: string
  primary_driver: string
  reasons: string[]
  score_band?: string
  trust_level?: string
}

export type FacilitySummary = {
  id: number
  unique_id: string
  name: string
  facilityTypeId: string | null
  address_city: string | null
  address_stateOrRegion: string | null
  address_country: string | null
  readiness_score: number
  risk_level: string
  suspicious_capability_flag: boolean
  verification_summary: VerificationSummary
  explanation?: ExplanationPayload
  latitude: number | null
  longitude: number | null
}

export type FacilityDetail = FacilitySummary & {
  source_url: string | null
  organization_type: string | null
  phone_numbers: string[]
  email: string | null
  websites: string[]
  officialWebsite: string | null
  yearEstablished: number | null
  acceptsVolunteers: boolean
  address_line1: string | null
  address_line2: string | null
  address_line3: string | null
  address_zipOrPostcode: string | null
  address_countryCode: string | null
  operatorTypeId: string | null
  affiliationTypeIds: string[]
  description: string | null
  area: string | null
  numberDoctors: number | null
  capacity: number | null
  countries: string[]
  missionStatement: string | null
  organizationDescription: string | null
  specialties: string[]
  procedure: string[]
  equipment: string[]
  capability: string[]
  verified_claims: VerifiedClaim[]
  full_text: string | null
  updated_at: string
}

export type DesertRegion = {
  id: number
  region: string
  country_code: string | null
  facility_count: number
  avg_score: number
  critical_count: number
  is_medical_desert: boolean
  explanation?: ExplanationPayload
  centroid_lat: number | null
  centroid_lng: number | null
  updated_at: string
}

export type InsightCitation = {
  unique_id: string
  name: string
  city: string | null
  region: string | null
  score: number
  verification_summary?: VerificationSummary
  evidence_preview?: VerifiedClaim[]
}

export type InsightToolTrace = {
  tool: string
  count: number
  warning?: string
}

export type InsightRenderColumn = {
  key: string
  label: string
  format?: 'number' | 'integer' | 'boolean'
}

export type InsightRenderTable = {
  title?: string
  columns: InsightRenderColumn[]
  rows: Record<string, string | number | boolean | null>[]
}

export type InsightRenderChart = {
  type: 'bar'
  title?: string
  metric_label?: string
  labels: string[]
  values: number[]
}

export type InsightRenderPayload = {
  response_mode?: 'text' | 'table' | 'chart' | 'table_chart'
  title?: string
  subtitle?: string
  table?: InsightRenderTable
  chart?: InsightRenderChart
}

export type InsightMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations: InsightCitation[]
  tool_trace: InsightToolTrace[]
  render_payload?: InsightRenderPayload
  created_at: string
  thread: string
}

export type InsightThread = {
  id: string
  title: string
  created_at: string
  updated_at: string
  messages: InsightMessage[]
}

export type InsightChatResponse = {
  thread_id: string
  answer: string
  citations: InsightCitation[]
  tool_trace: InsightToolTrace[]
  render_payload?: InsightRenderPayload
  model?: string
}

export type InsightStreamEvent =
  | { event: 'thread'; thread_id: string }
  | { event: 'status'; phase?: string; message: string }
  | { event: 'token'; text: string }
  | (InsightChatResponse & { event: 'done'; title?: string })
  | { event: 'error'; error: string; details?: string; thread_id?: string }

export type UploadResponse = {
  upload_id: string
  status: string
  pipeline_mode?: string | null
  file_name: string
  celery_task_id?: string
  message?: string | null
  requires_approval?: boolean
}

export type UploadStatusResponse = {
  upload_id: string
  status: string
  pipeline_mode?: string | null
  file_name: string
  notes: string | null
  databricks_run_id: string | null
  databricks_volume_path: string | null
  pipeline_results: Record<string, string>
  updated_at: string
  submitted_at?: string | null
  requested_by?: string | null
  requires_approval?: boolean
  approval_status?: string | null
  approval_note?: string | null
}

export type UploadHistoryItem = {
  upload_id: string
  file_name: string
  status: string
  pipeline_mode?: string | null
  notes: string | null
  submitted_at: string
  updated_at: string
  requested_by: string | null
  requires_approval: boolean
  approval_status: string | null
}

export type UploadApprovalItem = {
  request_id: string
  upload_id: string | null
  file_name: string
  requested_by: string
  organization_name: string | null
  submitted_at: string
  status: string
  pipeline_mode?: string | null
  notes: string | null
  pulsly_review?: DashboardEmbeddedReview | null
}

export type NotificationItem = {
  id: string
  title: string
  body: string
  kind: string
  unread: boolean
  created_at: string
  action_label: string | null
  action_route: string | null
}

export type SearchResult = {
  id: string
  type: 'facility' | 'thread' | 'region' | 'page' | 'upload' | 'user'
  title: string
  subtitle: string | null
  route: string | null
  facility_id?: string | null
  thread_id?: string | null
}

export type WorkspaceSettingsPayload = {
  archiveRegion: string
  timezone: string
  syncInterval: string
  criticalAlerts: boolean
  ingestionReports: boolean
  regionalChanges: boolean
  darkMode: boolean
}

export type RegionMapSummary = {
  region: string
  facility_count: number
  avg_score: number
  critical_count: number
  is_medical_desert: boolean
  explanation?: ExplanationPayload
  lat: number | null
  lng: number | null
}

export type LocationMapSummary = {
  location: string
  region: string | null
  country_code: string | null
  facility_count: number
  avg_score: number
  critical_count: number
  is_medical_desert: boolean
  explanation?: ExplanationPayload
  lat: number | null
  lng: number | null
  has_coordinates: boolean
  coordinate_source: 'facility_coordinates' | 'location_lookup' | 'missing'
}

export type RegionPolygonFeature = {
  type: 'Feature'
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
  properties: {
    shapeName?: string
    shapeISO?: string
    shapeID?: string
    shapeGroup?: string
    shapeType?: string
    region?: string
    region_normalized?: string
    facility_count?: number
    avg_score?: number
    critical_count?: number
    is_medical_desert?: boolean
    explanation?: ExplanationPayload
    centroid_lat?: number | null
    centroid_lng?: number | null
    has_metrics?: boolean
  }
}

export type RegionPolygonCollection = {
  type: 'FeatureCollection'
  features: RegionPolygonFeature[]
}

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let refreshPromise: Promise<AuthTokens> | null = null

function buildUrl(pathOrUrl: string) {
  const joinApiBase = (pathname: string, search = '', hash = '') => {
    let apiPath = pathname
    if (API_BASE_PATH && (apiPath === API_BASE_PATH || apiPath.startsWith(`${API_BASE_PATH}/`))) {
      apiPath = apiPath.slice(API_BASE_PATH.length) || '/'
    }
    return `${API_BASE_URL}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}${search}${hash}`
  }

  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    try {
      const absoluteUrl = new URL(pathOrUrl)
      if (absoluteUrl.pathname.startsWith('/api/')) {
        return joinApiBase(absoluteUrl.pathname, absoluteUrl.search, absoluteUrl.hash)
      }
    } catch {
      return pathOrUrl
    }

    return pathOrUrl
  }

  return joinApiBase(pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`)
}

function sanitizeNullable(value: string | null | undefined) {
  if (value == null) return null
  const trimmed = value.trim()
  return trimmed && trimmed.toLowerCase() !== 'null' ? trimmed : null
}

function buildQuery(params: Record<string, string | number | boolean | null | undefined>) {
  const query = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (value == null || value === '') return
    query.set(key, String(value))
  })

  const queryString = query.toString()
  return queryString ? `?${queryString}` : ''
}

function sanitizeJsonValue<T>(value: T): T {
  if (typeof value === 'string') {
    return sanitizeNullable(value) as T
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item)) as T
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, sanitizeJsonValue(entry)]),
    ) as T
  }

  return value
}

export function getStoredTokens() {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)
  if (!raw) return null

  try {
    return JSON.parse(raw) as AuthTokens
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY)
    return null
  }
}

export function storeTokens(tokens: AuthTokens | null) {
  if (!tokens) {
    window.localStorage.removeItem(AUTH_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(tokens))
}

async function parseError(response: Response) {
  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    const payload = await response.json()
    if (payload && typeof payload === 'object') {
      const firstEntry = Object.values(payload as Record<string, unknown>).at(0)
      if (typeof firstEntry === 'string') return firstEntry
      if (Array.isArray(firstEntry) && typeof firstEntry[0] === 'string') return firstEntry[0]
    }
  }

  const text = await response.text()
  return text || `Request failed with status ${response.status}`
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    const current = getStoredTokens()
    if (!current?.refresh) {
      throw new ApiError('Your session has expired. Please sign in again.', 401)
    }

    refreshPromise = fetch(buildUrl('/auth/refresh/'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh: current.refresh }),
    })
      .then(async (response) => {
        if (!response.ok) {
          storeTokens(null)
          throw new ApiError(await parseError(response), response.status)
        }

        const payload = sanitizeJsonValue(await response.json()) as { access: string }
        const updatedTokens = { ...current, access: payload.access }
        storeTokens(updatedTokens)
        return updatedTokens
      })
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

type RequestOptions = {
  auth?: boolean
  retry?: boolean
}

async function apiRequest<T>(pathOrUrl: string, init: RequestInit = {}, options: RequestOptions = {}) {
  const { auth = true, retry = true } = options
  const tokens = getStoredTokens()
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')

  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body != null) {
    headers.set('Content-Type', 'application/json')
  }

  if (auth) {
    if (!tokens?.access) {
      throw new ApiError('Please sign in to continue.', 401)
    }
    headers.set('Authorization', `Bearer ${tokens.access}`)
  }

  const response = await fetch(buildUrl(pathOrUrl), {
    ...init,
    headers,
  })

  if (response.status === 401 && auth && retry && tokens?.refresh) {
    await refreshAccessToken()
    return apiRequest<T>(pathOrUrl, init, { auth, retry: false })
  }

  if (!response.ok) {
    throw new ApiError(await parseError(response), response.status)
  }

  if (response.status === 204) {
    return undefined as T
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    return (await response.text()) as T
  }

  return sanitizeJsonValue(await response.json()) as T
}

export async function login(username: string, password: string) {
  const session = await apiRequest<AuthSessionResponse>(
    '/auth/login/',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
    { auth: false, retry: false },
  )

  const tokens = { access: session.access, refresh: session.refresh }
  storeTokens(tokens)
  return session
}

export async function signup(payload: SignupPayload) {
  const session = await apiRequest<AuthSessionResponse | { detail?: string }>(
    '/auth/signup/',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { auth: false, retry: false },
  )

  if ('access' in session && 'refresh' in session) {
    storeTokens({ access: session.access, refresh: session.refresh })
  }

  return session
}

export function logout() {
  storeTokens(null)
}

export function getCurrentUser() {
  return apiRequest<CurrentUser>('/auth/me/')
}

export function getDashboardSummary() {
  return apiRequest<DashboardSummary>('/dashboard/summary/')
}

export function sendDashboardAgentMessage(message: string, history: DashboardAgentHistoryItem[], file?: File | null) {
  const formData = new FormData()
  formData.append('message', message)
  formData.append('history', JSON.stringify(history))
  if (file) {
    formData.append('file', file)
  }

  return apiRequest<DashboardAgentResponse>('/dashboard/assistant/', {
    method: 'POST',
    body: formData,
  })
}

export function getFacilities(pathOrUrl = '/facilities/') {
  return apiRequest<PaginatedResponse<FacilitySummary>>(pathOrUrl)
}

export function getFacilityDetail(uniqueId: string) {
  return apiRequest<FacilityDetail>(`/facilities/${uniqueId}/`)
}

export function getDeserts(pathOrUrl = '/facilities/deserts/') {
  return apiRequest<PaginatedResponse<DesertRegion>>(pathOrUrl)
}

export function getRegionPolygons() {
  return apiRequest<RegionPolygonCollection>('/facilities/regions/polygons/')
}

export function getRegionMapSummaries() {
  return apiRequest<RegionMapSummary[]>('/facilities/regions/map/')
}

export function getLocationMapSummaries() {
  return apiRequest<LocationMapSummary[]>('/facilities/locations/map/')
}

export function getInsightThreads() {
  return apiRequest<InsightThread[]>('/insights/threads/')
}

export function createInsight(message: string, threadId?: string | null, signal?: AbortSignal) {
  return apiRequest<InsightChatResponse>('/insights/chat/', {
    method: 'POST',
    body: JSON.stringify(threadId ? { message, thread_id: threadId } : { message }),
    signal,
  })
}

export async function streamInsight(
  message: string,
  threadId: string | null | undefined,
  onEvent: (event: InsightStreamEvent) => void,
  signal?: AbortSignal,
) {
  const tokens = getStoredTokens()
  if (!tokens?.access) {
    throw new ApiError('Please sign in to continue.', 401)
  }

  const response = await fetch(buildUrl('/insights/chat/stream/'), {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      Authorization: `Bearer ${tokens.access}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(threadId ? { message, thread_id: threadId } : { message }),
    signal,
  })

  if (!response.ok) {
    throw new ApiError(await parseError(response), response.status)
  }

  if (!response.body) {
    throw new ApiError('Streaming response body is not available.', response.status)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    let boundary = buffer.indexOf('\n\n')

    while (boundary >= 0) {
      const rawEvent = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      const data = rawEvent
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('')

      if (data) {
        const event = JSON.parse(data) as InsightStreamEvent
        onEvent(event)
        if (event.event === 'error') {
          throw new ApiError(event.error, 502)
        }
      }

      boundary = buffer.indexOf('\n\n')
    }
  }
}

export function archiveInsightThread(threadId: string) {
  return apiRequest<{ status: string }>(`/insights/threads/${threadId}/archive/`, {
    method: 'POST',
  })
}

export function deleteInsightThread(threadId: string) {
  return apiRequest<{ status: string }>(`/insights/threads/${threadId}/`, {
    method: 'DELETE',
  })
}

export function uploadFile(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  return apiRequest<UploadResponse>('/upload/file/', {
    method: 'POST',
    body: formData,
  })
}

export function getUploadStatus(uploadId: string) {
  return apiRequest<UploadStatusResponse>(`/upload/status/${uploadId}/`)
}

export function createUploadRequest(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  return apiRequest<UploadResponse>('/upload/requests/', {
    method: 'POST',
    body: formData,
  })
}

export function getUploadHistory() {
  return apiRequest<UploadHistoryItem[]>('/upload/history/')
}

export function getUploadApprovalQueue() {
  return apiRequest<UploadApprovalItem[]>('/upload/approvals/')
}

export function sendUploadApprovalAssistantMessage(requestId: string, message: string, history: DashboardAgentHistoryItem[]) {
  return apiRequest<UploadApprovalAssistantResponse>(`/upload/approvals/${requestId}/assistant/`, {
    method: 'POST',
    body: JSON.stringify({ message, history }),
  })
}

export function approveUploadRequest(requestId: string, note?: string) {
  return apiRequest<{ status: string }>(`/upload/approvals/${requestId}/approve/`, {
    method: 'POST',
    body: JSON.stringify(note ? { note } : {}),
  })
}

export function rejectUploadRequest(requestId: string, note?: string) {
  return apiRequest<{ status: string }>(`/upload/approvals/${requestId}/reject/`, {
    method: 'POST',
    body: JSON.stringify(note ? { note } : {}),
  })
}

export function searchWorkspace(query: string) {
  return apiRequest<SearchResult[]>(`/search/${buildQuery({ q: query })}`)
}

export function getNotifications() {
  return apiRequest<NotificationItem[]>('/notifications/')
}

export function markNotificationRead(notificationId: string) {
  return apiRequest<{ status: string }>(`/notifications/${notificationId}/read/`, {
    method: 'POST',
  })
}

export function getWorkspaceSettings() {
  return apiRequest<WorkspaceSettingsPayload>('/settings/')
}

export function updateWorkspaceSettings(payload: WorkspaceSettingsPayload) {
  return apiRequest<WorkspaceSettingsPayload>('/settings/', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}
