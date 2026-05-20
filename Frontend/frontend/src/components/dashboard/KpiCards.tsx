import type { CSSProperties } from 'react'
import { SurfaceCard } from '../ui/Cards'

const toneStyles = {
  sky: {
    wash: 'from-sky-200/46 via-white/70 to-cyan-100/48',
    icon: 'from-sky-500 to-cyan-400',
    text: 'text-sky-700',
    ring: 'bg-sky-500',
  },
  amber: {
    wash: 'from-amber-200/52 via-white/72 to-orange-100/42',
    icon: 'from-amber-400 to-orange-400',
    text: 'text-amber-700',
    ring: 'bg-amber-400',
  },
  slate: {
    wash: 'from-slate-200/58 via-white/72 to-sky-100/38',
    icon: 'from-slate-800 to-slate-600',
    text: 'text-slate-700',
    ring: 'bg-slate-800',
  },
  teal: {
    wash: 'from-teal-200/48 via-white/72 to-emerald-100/42',
    icon: 'from-teal-500 to-emerald-400',
    text: 'text-teal-700',
    ring: 'bg-teal-500',
  },
}

export type KpiCardItem = {
  label: string
  value: string
  trend: string
  icon: string
  tone: keyof typeof toneStyles
}

export default function KpiCards({ cards }: { cards: KpiCardItem[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card, index) => (
        <SurfaceCard key={card.label} className="liquid-glass floating-card p-4" style={{ animationDelay: `${index * 0.35}s` } as CSSProperties}>
          <div className={`relative overflow-hidden rounded-[24px] bg-gradient-to-br p-4 ${toneStyles[card.tone].wash}`}>
            <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/65 blur-2xl" />
            <div className="flex items-center justify-between">
              <span className={`relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br text-sm font-semibold text-white shadow-[0_18px_34px_-22px_rgba(15,23,42,0.55)] ${toneStyles[card.tone].icon}`}>
                {card.icon}
              </span>
              <span className={`relative text-xs font-semibold uppercase tracking-[0.2em] ${toneStyles[card.tone].text}`}>{card.trend}</span>
            </div>
            <p className="relative mt-5 text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">{card.label}</p>
            <p className="relative mt-2 text-4xl font-semibold tracking-tight text-slate-950">{card.value}</p>
            <div className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-white/70">
              <div className={`h-full rounded-full ${toneStyles[card.tone].ring}`} style={{ width: `${Math.min(92, 42 + index * 13)}%` }} />
            </div>
          </div>
        </SurfaceCard>
      ))}
    </div>
  )
}
