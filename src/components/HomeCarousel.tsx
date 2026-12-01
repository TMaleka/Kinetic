import { Fragment, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export function Ring({ pct, size = 168 }: { pct: number | null; size?: number }) {
  const r = size / 2 - 12
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e0f3fc" strokeWidth="14" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#ring)"
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * (pct ?? 0)) / 100}
        className="transition-[stroke-dashoffset] duration-700"
      />
      <defs>
        <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#28a9e8" />
          <stop offset="100%" stopColor="#075a38" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export function Slide({ children, className, bleed = false }: { children: ReactNode; className: string; bleed?: boolean }) {
  if (bleed) {
    return (
      <div className="w-full shrink-0 snap-center" role="group" aria-roledescription="slide">
        <div className={`flex h-full min-h-[calc(100dvh-110px)] flex-col px-6 pb-8 pt-6 sm:px-8 ${className}`}>
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col">{children}</div>
        </div>
      </div>
    )
  }
  return (
    <div className="w-full shrink-0 snap-center px-1" role="group" aria-roledescription="slide">
      <div className={`flex h-full min-h-[480px] flex-col rounded-[28px] p-6 sm:p-8 ${className}`}>{children}</div>
    </div>
  )
}

export function HomeCarousel({ label, slides, bleed = false }: { label: string; slides: { label: string; node: ReactNode }[]; bleed?: boolean }) {
  const [index, setIndex] = useState(0)
  const track = useRef<HTMLDivElement>(null)

  const onScroll = () => {
    const el = track.current
    if (!el) return
    setIndex(Math.max(0, Math.min(slides.length - 1, Math.round(el.scrollLeft / el.clientWidth))))
  }

  const goTo = (i: number) => {
    const el = track.current
    if (!el) return
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
  }

  const arrow = 'absolute top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-[#d9e9f2] bg-white text-[#0f2a3a] shadow-sm hover:bg-[#eef7fc] md:grid'

  return (
    <>
      <div className="relative">
        <div
          ref={track}
          onScroll={onScroll}
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
          aria-roledescription="carousel"
          aria-label={label}
        >
          {slides.map((s) => (
            <Fragment key={s.label}>{s.node}</Fragment>
          ))}
        </div>
        {index > 0 && (
          <button onClick={() => goTo(index - 1)} aria-label="Previous screen" className={`${arrow} ${bleed ? 'left-4' : '-left-14'}`}>
            <ChevronLeft className="size-5" />
          </button>
        )}
        {index < slides.length - 1 && (
          <button onClick={() => goTo(index + 1)} aria-label="Next screen" className={`${arrow} ${bleed ? 'right-4' : '-right-14'}`}>
            <ChevronRight className="size-5" />
          </button>
        )}
      </div>

      <div className={`flex justify-center gap-2 ${bleed ? 'py-4' : 'mt-5'}`}>
        {slides.map((s, i) => (
          <button
            key={s.label}
            onClick={() => goTo(i)}
            aria-label={`Show ${s.label}`}
            aria-current={i === index}
            className={`h-2.5 rounded-full transition-all ${i === index ? 'w-7 bg-[#f3263a]' : 'w-2.5 bg-[#c9dbe6] hover:bg-[#94a3b8]'}`}
          />
        ))}
      </div>
    </>
  )
}
