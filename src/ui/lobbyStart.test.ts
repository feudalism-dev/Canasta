import { describe, expect, it } from 'vitest'
import { canStartMatch, peerForRoster, startBlockReason } from './lobbyStart'

const ada = { seat: 0, uid: 'aaa', name: 'Ada', joined: false }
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

  it('lets the host start when both connected players are ready', () => {
    expect(canStartMatch({ busy: false, peers })).toBe(true)
    expect(startBlockReason({ busy: false, peers })).toBe('')
  })

  it('keeps start locked until two players are connected and ready', () => {
    expect(canStartMatch({ busy: false, peers: peers.slice(0, 1) })).toBe(false)
    expect(
      canStartMatch({
        busy: false,
        peers: [peers[0]!, { ...peers[1]!, ready: false }],
      }),
    ).toBe(false)
    expect(canStartMatch({ busy: true, peers })).toBe(false)
  })
})
