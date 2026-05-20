import type { ReactNode } from 'react'
import Sidebar from '../dashboard/Sidebar'
import Topbar from '../dashboard/Topbar'
import { useTheme } from '../../context/ThemeContext'

export default function AppShell({
  children,
  mainClassName = '',
  contentClassName = '',
}: {
  children: ReactNode
  mainClassName?: string
  contentClassName?: string
}) {
  const { isDark } = useTheme()

  return (
    <div
      className={`min-h-screen px-4 py-4 transition-colors sm:px-6 lg:px-8 xl:h-dvh xl:overflow-hidden ${
        isDark
          ? 'bg-[radial-gradient(circle_at_top_left,_rgba(14,165,233,0.18),_rgba(2,6,23,0.96)_34%,_#020617_100%)] text-slate-100'
          : 'bg-[radial-gradient(circle_at_top_left,_rgba(186,230,253,0.42),_rgba(248,250,252,0.88)_35%,_#eef7f6_100%)]'
      }`}
    >
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4 xl:h-full xl:min-h-0 xl:flex-row xl:gap-6">
        <Sidebar />
        <main className={`page-scrollbar min-w-0 flex-1 xl:min-h-0 xl:overflow-y-auto xl:pr-1 ${mainClassName}`}>
          <div className={`space-y-6 xl:min-h-full xl:pb-4 ${contentClassName}`}>
            <Topbar />
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
