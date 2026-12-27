const YOU_VERBS: Record<string, string> = {
  leads: 'lead',
  starts: 'start',
  draws: 'draw',
  passes: 'pass',
  calls: 'call',
  names: 'name',
  scores: 'score',
  wins: 'win',
  plays: 'play',
  discards: 'discard',
  takes: 'take',
  lays: 'lay',
  hits: 'hit',
  chooses: 'choose',
  jumps: 'jump',
  goes: 'go',
  empties: 'empty',
  completes: 'complete',
  rolls: 'roll',
  is: 'are',
}

/** Fix "You leads"-style log lines when the player kept the default name. */
export function tableLine(line: string | null | undefined): string {
  if (!line) return ''
  return line
    .replace(/(^|[.—·] )You ([a-z]+)/g, (all, pre: string, verb: string) =>
      YOU_VERBS[verb] ? `${pre}You ${YOU_VERBS[verb]}` : all,
    )
    .replace(/(^|[.—·] )You's turn/g, '$1Your turn')
    .replace("on You's meld", 'on your meld')
    .replace('You empty their stock', 'You empty your stock')
    .replace(' and wins the match', (m) => (line.startsWith('You ') ? ' and win the match' : m))
}

export function seatName(name: string, isYou: boolean): string {
  if (!isYou || name.trim().toLowerCase() === 'you') return name
  return `${name} (you)`
}
