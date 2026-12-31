import { describe, expect, it } from 'vitest'
import { leftLobbyMessage, peerLeftName } from './peerLeave'

describe('peer leave notice', () => {
  it('names the player who left', () => {
    expect(peerLeftName('  Vel  ')).toBe('Vel')
    expect(leftLobbyMessage('Vel')).toBe('Vel has left the game, closing to lobby.')
    expect(leftLobbyMessage('')).toBe('A player has left the game, closing to lobby.')
  })
})
