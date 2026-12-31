import { describe, expect, it } from 'vitest'
import { canStartMatch, pendingJoinNames, peerForRoster } from './lobbyStart'

const ada = { seat: 0, uid: 'aaa', name: 'Ada', joined: false }
const vel = { seat: 2, uid: 'bbb', name: 'Vel', joined: false }
const peers = [
  { name: 'Ada', ready: true, avatarUid: 'aaa', seat: 0 },
  { name: 'Vel', ready: true, avatarUid: 'bbb', seat: 2 },
]

describe('lobby start gate', () => {
  it('matches a seated player by uid, seat, or name', () => {
    expect(peerForRoster(ada, peers)?.name).toBe('Ada')
    expect(peerForRoster({ ...ada, uid: 'zzz' }, peers)?.name).toBe('Ada')
    expect(peerForRoster({ ...ada, uid: 'zzz', seat: 9 }, peers)?.name).toBe('Ada')
  })

  it('lets the host start when both players are ready in the peer lobby', () => {
    expect(pendingJoinNames([ada, vel], peers)).toEqual([])
    expect(canStartMatch({ busy: false, peers, roster: [ada, vel] })).toBe(true)
  })

  it('keeps start locked until every seated player is in the ready lobby', () => {
    expect(canStartMatch({ busy: false, peers: peers.slice(0, 1), roster: [ada, vel] })).toBe(false)
    expect(
      canStartMatch({
        busy: false,
        peers: [peers[0]!, { ...peers[1]!, ready: false }],
        roster: [ada, vel],
      }),
    ).toBe(false)
  })
})
