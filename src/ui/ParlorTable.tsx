import type { ReactNode } from 'react'
import '../styles/parlorTable.css'
import { tableLine } from './parlorTableText'

export function TableHeader({ title, meta, tip }: { title: string; meta: string; tip?: string }) {
  return (
    <header className="pt-head">
      <h2>{title}</h2>
      <span className="pt-meta">{meta}</span>
      {tip ? (
        <details className="pt-tip">
          <summary>How to play</summary>
          <p>{tip}</p>
        </details>
      ) : null}
    </header>
  )
}

export function TurnBanner({
  mine,
  title,
  detail,
  error,
}: {
  mine: boolean
  title: string
  detail?: string
  error?: string
}) {
  return (
    <div className={`pt-banner${mine ? ' is-mine' : ''}`} role="status">
      <strong>{title}</strong>
      {error ? <span className="pt-error" role="alert">{error}</span> : detail ? <span>{tableLine(detail)}</span> : null}
    </div>
  )
}

export function Seat({
  name,
  score,
  scoreLabel,
  detail,
  turn,
  winner,
  tags,
  children,
  onClick,
  selected,
}: {
  name: string
  score: ReactNode
  scoreLabel?: string
  detail?: ReactNode
  turn?: boolean
  winner?: boolean
  tags?: string[]
  children?: ReactNode
  onClick?: () => void
  selected?: boolean
}) {
  const cls = `pt-seat${turn ? ' is-turn' : ''}${winner ? ' is-winner' : ''}${selected ? ' is-selected' : ''}`
  const body = (
    <>
      <span className="pt-seat-top">
        <span className="pt-seat-name">{name}</span>
        <span className="pt-seat-score" title={scoreLabel}>
          {score}
        </span>
      </span>
      {detail ? <span className="pt-seat-detail">{detail}</span> : null}
      {children}
      <span className="pt-tags">
        {winner ? <span className="pt-tag is-win">Winner</span> : null}
        {turn ? <span className="pt-tag is-turn">Turn</span> : null}
        {tags?.map((t) => (
          <span key={t} className="pt-tag">
            {t}
          </span>
        ))}
      </span>
    </>
  )
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-pressed={Boolean(selected)}>
        {body}
      </button>
    )
  }
  return <div className={cls}>{body}</div>
}

export function MiniBacks({ count }: { count: number }) {
  const shown = Math.min(count, 10)
  return (
    <span className="pt-backs" aria-hidden>
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className="pt-mini-back" />
      ))}
    </span>
  )
}

export function ResultPanel({
  kicker,
  title,
  note,
  standings,
  children,
}: {
  kicker?: string
  title: string
  note?: string | null
  standings?: { id: string; name: string; value: ReactNode; lead?: boolean }[]
  children?: ReactNode
}) {
  return (
    <section className="pt-result" aria-label="Results">
      {kicker ? <span className="pt-kicker">{kicker}</span> : null}
      <h3>{tableLine(title)}</h3>
      {note ? <p>{tableLine(note)}</p> : null}
      {standings?.length ? (
        <ol className="pt-standings">
          {standings.map((s) => (
            <li key={s.id} className={s.lead ? 'is-lead' : ''}>
              <span>{s.name}</span>
              <b>{s.value}</b>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="pt-actions">{children}</div>
    </section>
  )
}

export function RecentLog({ lines, skip }: { lines: string[]; skip?: string | null }) {
  const recent = lines.filter((l) => l !== skip).slice(-3).reverse()
  if (!recent.length) return null
  return (
    <ol className="pt-log" aria-label="Recent plays">
      {recent.map((l, i) => (
        <li key={`${lines.length}-${i}`}>{tableLine(l)}</li>
      ))}
    </ol>
  )
}

export type CardTone = 'R' | 'Y' | 'G' | 'B' | 'wild' | 'dark' | 'teal' | 'slate' | 'plum'

const TONE_MARK: Partial<Record<CardTone, string>> = { R: '◆', Y: '●', G: '▲', B: '■' }

export function TableCard({
  tone,
  label,
  corner,
  size = 'md',
  legal,
  dim,
  selected,
  badge,
  aria,
  plain,
  onClick,
}: {
  tone: CardTone
  label: string
  corner?: string
  size?: 'sm' | 'md' | 'lg'
  legal?: boolean
  dim?: boolean
  selected?: boolean
  badge?: string
  aria: string
  plain?: boolean
  onClick?: () => void
}) {
  const c = corner ?? label
  const long = label.length > 2
  const cls = [
    'pt-card',
    `is-${size}`,
    `tone-${tone}`,
    legal ? 'is-legal' : '',
    dim ? 'is-dim' : '',
    selected ? 'is-selected' : '',
    long ? 'is-long' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const mark = plain ? undefined : TONE_MARK[tone]
  const body = (
    <>
      {size !== 'sm' ? (
        <span className="pt-card-corner" aria-hidden>
          {c}
        </span>
      ) : null}
      {mark && size !== 'sm' ? (
        <span className="pt-card-mark" aria-hidden>
          {mark}
        </span>
      ) : null}
      <span className="pt-card-face" aria-hidden>
        {label}
      </span>
      {size !== 'sm' ? (
        <span className="pt-card-corner is-br" aria-hidden>
          {c}
        </span>
      ) : null}
      {badge ? <span className="pt-card-badge">{badge}</span> : null}
    </>
  )
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-label={selected ? `${aria}, selected` : aria}>
        {body}
      </button>
    )
  }
  return (
    <span className={cls} role="img" aria-label={aria}>
      {body}
    </span>
  )
}

export function CardBack({
  label,
  size = 'lg',
  aria,
  legal,
  onClick,
}: {
  label?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  aria: string
  legal?: boolean
  onClick?: () => void
}) {
  const cls = `pt-card is-${size} is-back${legal ? ' is-legal' : ''}`
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-label={aria}>
        <span className="pt-card-face">{label}</span>
      </button>
    )
  }
  return (
    <span className={cls} role="img" aria-label={aria}>
      <span className="pt-card-face">{label}</span>
    </span>
  )
}

export function CardSlot({
  label,
  size = 'md',
  aria,
  onClick,
}: {
  label?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  aria: string
  onClick?: () => void
}) {
  const cls = `pt-card is-${size} is-empty${onClick ? ' is-legal' : ''}`
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-label={aria}>
        <span className="pt-card-face">{label}</span>
      </button>
    )
  }
  return (
    <span className={cls} role="img" aria-label={aria}>
      <span className="pt-card-face">{label}</span>
    </span>
  )
}

export function Pile({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="pt-pile">
      {children}
      <span className="pt-label">{label}</span>
    </div>
  )
}

export function HandSlot({
  aria,
  disabled,
  selected,
  onClick,
  children,
}: {
  aria: string
  disabled?: boolean
  selected?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={`pt-hand-slot${selected ? ' is-selected' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={selected ? `${aria}, selected` : aria}
    >
      {children}
    </button>
  )
}

export function Loading({ text, onExit }: { text: string; onExit: () => void }) {
  return (
    <div className="pt-root pt-loading">
      <p>{text}</p>
      <button type="button" className="btn ghost" onClick={onExit}>
        Quit to Menu
      </button>
    </div>
  )
}
