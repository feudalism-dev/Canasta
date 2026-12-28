import { motion } from 'framer-motion'
import { isRedSuit, isWild, suitGlyph, type Card } from '../core/cards'
import { canastaKind, isSequenceMeld, sortMeldsForDisplay, teamCanastaCounts } from '../core/melds'
import { meldIsSamba } from '../core/sequences'
import type { Meld, VariantConfig } from '../core/types'
import { CardView, type BookStamp } from './CardView'

type Props = {
  title: string
  melds: Meld[]
  config: VariantConfig
  redThrees: number
  highlight?: boolean
  onMeldClick?: (index: number) => void
}

/** Closed books show a natural of the rank: red on clean, black on dirty. */
function bookFaceCard(meld: Meld, canastaSize: number): Card {
  const last = meld.cards[meld.cards.length - 1]!
  const kind = canastaKind(meld, canastaSize)
  if (kind === 'none') return last
  if (kind === 'wild') return meld.cards.find((c) => c.rank === 'JOKER') ?? last
  const naturals = meld.cards.filter((c) => !isWild(c))
  const wantRed = kind === 'natural'
  return naturals.find((c) => isRedSuit(c.suit) === wantRed) ?? naturals[0] ?? last
}

export function MeldTray({ title, melds, config, redThrees, highlight, onMeldClick }: Props) {
  const ordered = sortMeldsForDisplay(melds, config.canastaSize)
  const books = teamCanastaCounts(melds, config.canastaSize)
  const tally = [
    books.clean ? `${books.clean} clean` : '',
    books.dirty ? `${books.dirty} dirty` : '',
    books.wild ? `${books.wild} wild` : '',
  ].filter(Boolean)
  return (
    <section className={`meld-tray ${highlight ? 'is-ours' : ''}`}>
      <header>
        <h3>{title}</h3>
        {tally.length ? <span className="book-tally">{tally.join(' · ')}</span> : null}
        {redThrees > 0 ? <span className="red3-chip">{redThrees} red 3s</span> : null}
      </header>
      <div className="meld-row">
        {melds.length === 0 ? <p className="muted tiny">No melds yet</p> : null}
        {ordered.map(({ meld: m, index: i }) => {
          const seq = isSequenceMeld(m)
          const kind = seq
            ? meldIsSamba(m, config.canastaSize)
              ? 'samba'
              : 'none'
            : canastaKind(m, config.canastaSize)
          const stamp: BookStamp | undefined =
            kind === 'samba'
              ? 'samba'
              : kind === 'natural'
                ? 'clean'
                : kind === 'mixed'
                  ? 'dirty'
                  : kind === 'wild'
                    ? config.goingOutRule === 'bolivia'
                      ? 'bolivia'
                      : 'wild'
                    : undefined
          const closed = kind !== 'none' || (seq && m.closed)
          const face = bookFaceCard(m, config.canastaSize)
          const rankText = seq
            ? `${suitGlyph(m.suit ?? 'S')} run`
            : m.rank === 'WILD'
              ? 'Wild'
              : m.rank
          return (
            <motion.button
              type="button"
              key={`${m.rank}-${i}`}
              className={`book ${closed ? 'is-closed' : 'is-open'} ${kind !== 'none' ? `is-${kind}` : ''}`}
              data-meld-rank={m.rank}
              onClick={() => onMeldClick?.(i)}
              disabled={!onMeldClick}
              initial={closed ? { scale: 0.86, rotate: -6 } : false}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 18 }}
            >
              {closed ? (
                <div className="book-stack">
                  <i className="book-edge" />
                  <i className="book-edge" />
                  <CardView card={face} size="book" stamp={stamp} facedown={false} />
                </div>
              ) : (
                <div className="open-spread">
                  {m.cards.map((c, n) => (
                    <div key={c.id} className="spread-card" style={{ zIndex: n + 1 }}>
                      <CardView card={c} size="book" />
                    </div>
                  ))}
                </div>
              )}
              <span className="book-cap">
                <strong>{rankText}</strong>
                <em>
                  {closed ? m.cards.length : `${m.cards.length}/${config.canastaSize}`}
                  {stamp ? ` · ${stamp}` : ''}
                </em>
              </span>
            </motion.button>
          )
        })}
      </div>
    </section>
  )
}
