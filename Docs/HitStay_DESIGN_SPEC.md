Hit, Stay — Second Life MoAP HUD Multiplayer Design Spec
1. Overview & Architecture

Hit, Stay is a 2-to-5 player competitive card-and-betting game inspired by The Devil's Plan, built to run inside a Second Life Media on a Prim (MoAP) browser HUD.

Tech Stack
Frontend: React (Vite) + TypeScript + Tailwind CSS (compiled to static assets served at 1920x1080 16:9 responsive scaling).
Backend: Node.js + Express + Socket.IO (server-authoritative game state, zero client trust).
Persistence: MariaDB (match history, player stats, leaderboards, active room snapshots).
Second Life Bridge: LSL HUD script passing identity via URL query parameters and optional llHTTPRequest callbacks on match completion.
Security & Anti-Cheat Invariant

The server is strictly authoritative. No client may ever receive another player's hidden (hole) card values prior to the SHOWDOWN phase. Every WebSocket broadcast sends a player-filtered state projection per socket.

2. Game Rules & Exact Constants
2.1 Components
Players: 2 to 5 (seats 0..4). Optional bot seats can fill empty slots if enabled in the lobby.
Deck (35 Cards Total):
export const DECK_COMPOSITION: Record<number, number> = {
  [-1]: 7,
  1: 7,
  2: 6,
  3: 5,
  4: 4,
  5: 3,
  6: 2,
  7: 1,
};
// Sum of counts = 35 cards
Limit Die: Uniform random integer in [5, 12] (8-sided die).
Starting Chips: 30 per player.
Base Ante: 1 chip. Every 10 completed rounds (roundNumber % 10 === 1 after round 10), ante increments by +1.
2.2 Round State Machine

Every active table transitions strictly through these states:

LOBBY
Wait for 2–5 players. Host (or auto-start timer) begins match.
Assign firstPlayerSeat randomly.
ANTE_AND_ROLL (auto-advances after brief animation delay, ~1.5s)
Increment roundNumber.
Calculate currentAnte = 1 + Math.floor((roundNumber - 1) / 10).
For each player with chips > 0: deduct Math.min(currentAnte, player.chips) into pot and record in currentBet.
Roll targetLimit = randomInt(5, 12).
Build & Fisher-Yates shuffle the 35-card deck.
Deal 3 cards face-down (isPublic: false) to each active player.
CHOOSE_REVEAL (15s timer)
All active players simultaneously pick 1 of their 3 cards to flip face-up (isPublic: true).
On timeout, server auto-selects index 0 for any player who hasn't chosen.
Once all active players have revealed 1 card, transition to BETTING_1.
BETTING_1 (25s turn timer)
Turn order starts at firstPlayerSeat (or next non-folded, non-eliminated seat clockwise).
Valid actions:
FOLD: Sets folded = true. If only 1 non-folded player remains, jump immediately to ROUND_END (award pot without showdown).
CHECK / CALL: Matches tableHighBet.
RAISE: Increases tableHighBet by at least 1 chip.
Shortest-Stack Cap: maxTotalBetThisRound for any single player cannot exceed the total chip stack (chips + currentBet) of the shortest-stacked active (non-folded) player at the table.
Phase ends when every non-folded player has acted at least once AND either matched tableHighBet or is all-in (capped).
HIT_STAY (20s turn timer)
Reset stayed = false for all non-folded players.
Starting at firstPlayerSeat clockwise, each non-folded, non-stayed player chooses:
HIT: Pop 1 card from deck, append to player's hand with isPublic: true.
STAY: Set stayed = true (player is skipped on all future passes this round).
Crucial rule: Each player gets only 1 card per pass (round-robin), not consecutive hits.
If deck.length === 0, immediately set stayed = true for everyone and advance.
Transition to BETTING_2 when all non-folded players have stayed === true or deck.length === 0.
BETTING_2 (25s turn timer)
Identical mechanics and shortest-stack cap as BETTING_1.
Reset actedThisBettingRound = false for all active players.
If only 1 non-folded player remains, award pot immediately and jump to ROUND_END.
SHOWDOWN (6s reveal pause)
Reveal all cards (isPublic: true) for non-folded players.
Evaluate hands:
sum = hand.reduce((acc, c) => acc + c.value, 0)
isBust = sum > targetLimit
Non-busted players beat all busted players.
Among non-busted players, highest sum (closest to targetLimit without going over) wins.
Tiebreaker #1: Highest hand.length (more cards wins).
Tiebreaker #2 (Chop): If both sum and hand.length tie—OR if all remaining players busted—split pot evenly among the tied/remaining players. Distribute odd remainder chips (pot % winners.length) one by one clockwise starting from firstPlayerSeat.
ROUND_END / GAME_OVER
Eliminate any player with chips === 0 (eliminated = true).
Advance firstPlayerSeat clockwise to the next non-eliminated seat.
If only 1 player has chips > 0, transition to GAME_OVER, persist match results to MariaDB, and notify optional SL callback URL.
Otherwise, wait 3s and loop to ANTE_AND_ROLL.
3. Data Models (TypeScript)
export type Phase =
  | 'LOBBY'
  | 'ANTE_AND_ROLL'
  | 'CHOOSE_REVEAL'
  | 'BETTING_1'
  | 'HIT_STAY'
  | 'BETTING_2'
  | 'SHOWDOWN'
  | 'ROUND_END'
  | 'GAME_OVER';

export interface Card {
  id: string;        // unique per deal, e.g., "c_0".."c_34"
  value: number;     // -1, 1, 2, 3, 4, 5, 6, 7
  isPublic: boolean;
}

export interface PlayerState {
  seatIndex: number; // 0..4
  uuid: string;      // Second Life avatar UUID
  displayName: string;
  chips: number;
  currentBet: number;
  hand: Card[];
  hasRevealedInitial: boolean;
  folded: boolean;
  stayed: boolean;
  eliminated: boolean;
  connected: boolean;
  actedThisBettingRound: boolean;
}

export interface RoomState {
  roomId: string;
  phase: Phase;
  roundNumber: number;
  currentAnte: number;
  targetLimit: number;     // 5..12
  pot: number;
  tableHighBet: number;
  shortestStackCap: number;
  firstPlayerSeat: number;
  activeSeat: number | null;
  turnDeadlineMs: number | null;
  deckRemaining: number;   // server holds actual Card[] privately
  players: PlayerState[];
  lastWinners: { seatIndex: number; amount: number; reason: string }[];
}

// Sanitized per-viewer payload sent over Socket.IO
export interface ClientCardView {
  id: string;
  value: number | null; // null if hidden from this viewer
  isPublic: boolean;
}
4. Network Protocol (Socket.IO Events)
Client → Server
room:join { roomId, uuid, displayName }
room:start {} (host only)
action:reveal { cardId: string } (during CHOOSE_REVEAL)
action:bet { type: 'FOLD' | 'CHECK' | 'CALL' | 'RAISE', raiseTo?: number } (during BETTING_1 / BETTING_2)
action:turn { type: 'HIT' | 'STAY' } (during HIT_STAY)
Server → Client
state:update (sanitizedRoomState) — emitted on every state transition or action.
action:error { message: string } — emitted directly to offending socket on invalid move.
toast:event { text: string, tone: 'info' | 'win' | 'bust' } — e.g., "Alice hit +3", "Bob busted!".
5. Second Life MoAP Integration
5.1 URL Handshake

The LSL HUD script sets the prim face media URL on attach/reset:

string url = "https://your-domain.com/hitstay/?room=" + roomId
           + "&uuid=" + (string)llGetOwner()
           + "&name=" + llEscapeURL(llGetDisplayName(llGetOwner()));
llSetPrimMediaParams(FACE_HUD, [
    PRIM_MEDIA_CURRENT_URL, url,
    PRIM_MEDIA_HOME_URL, url,
    PRIM_MEDIA_WIDTH_PIXELS, 1920,
    PRIM_MEDIA_HEIGHT_PIXELS, 1080,
    PRIM_MEDIA_AUTO_PLAY, TRUE,
    PRIM_MEDIA_AUTO_ZOOM, FALSE,
    PRIM_MEDIA_FIRST_CLICK_INTERACT, TRUE
]);

Setting PRIM_MEDIA_FIRST_CLICK_INTERACT to TRUE ensures the first click immediately triggers buttons rather than just focusing the webview.

5.2 Optional Match-End Callback

When phase === 'GAME_OVER', the backend POSTs match results to an optional stored callbackUrl (Second Life HTTP-IN URL registered by the table/HUD) so in-world scoreboards, prizes, or XP systems can update automatically.

6. UI / UX Layout (16:9 MoAP Widescreen)
Viewport: Locked 100vw × 100vh, overflow: hidden. Target 1920x1080 aspect ratio with fluid scaling (clamp() / flex-grid).
Visual Theme: High-contrast dark casino/noir felt table (deep slate/charcoal #0f172a with subtle gold/amber accents #f59e0b and crisp white typography for readability on SL prims).
No Hover-Only UI: All critical info and tooltips must be permanently visible or tap-to-toggle, as hover states are unreliable inside MoAP.
Screen Zones
Top Bar:
Round & Ante: Round 4 • Ante 1
Target Limit Badge: Large, high-contrast 8-sided die badge displaying LIMIT: 9.
Pot Total: Prominent chip stack counter.
Deck Counter Strip: Compact horizontal tracker showing remaining count in deck (18 left) and public tally of each card rank (-1 through 7) visible across all players' up-cards (aids card counting).
Opponent Arc (Top/Left/Right — up to 4 seats):
Player name, chip stack, current bet pill, status badge (TURN, STAYED, FOLDED, BUST).
Hidden hole cards shown as crisp card backs; face-up cards fanned cleanly with a Visible: +5 badge.
Animated radial or bar countdown timer on the active seat.
Hero Zone (Bottom Center):
Large interactive display of the wearer's own cards (distinct visual border separating PUBLIC up-card from PRIVATE hole cards).
Exact private calculation badge: Total: 7 / Limit: 9 (turns red/warning if > limit).
Contextual Action Bar:
During CHOOSE_REVEAL: Glowing border on all 3 cards + prompt "Select 1 card to show the table".
During BETTING_1 / BETTING_2: Large buttons for FOLD, CHECK / CALL, and RAISE with quick presets (+1, Half Pot, Max Cap).
During HIT_STAY: Two large high-contrast buttons: HIT (Draw 1) and STAY (Lock).
7. MariaDB Schema
CREATE TABLE hs_matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id VARCHAR(64) NOT NULL,
  rounds_played INT NOT NULL,
  winner_uuid VARCHAR(36) NOT NULL,
  winner_name VARCHAR(128) NOT NULL,
  started_at DATETIME NOT NULL,
  ended_at DATETIME NOT NULL
);

CREATE TABLE hs_match_players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  match_id INT NOT NULL,
  avatar_uuid VARCHAR(36) NOT NULL,
  display_name VARCHAR(128) NOT NULL,
  final_chips INT NOT NULL,
  placement INT NOT NULL,
  FOREIGN KEY (match_id) REFERENCES hs_matches(id) ON DELETE CASCADE
);
8. Suggested Repository Structure
hit-stay-moap/
Copy path
server/
Copy path
index.ts
 Express + Socket.IO entrypoint
Copy path
gameEngine.ts
 Pure, unit-testable state machine & evaluator
Copy path
roomManager.ts
 Active rooms, timers, disconnects
Copy path
sanitizer.ts
 Per-player card hiding projection
Copy path
db.ts
 MariaDB pool & match logging
Copy path
client/
Copy path
index.html
Copy path
src/
Copy path
App.tsx
Copy path
types.ts
 Shared types
Copy path
socket.ts
 Socket.IO client wrapper
Copy path
components/
Copy path
TopBar.tsx
Copy path
CardDeckTracker.tsx
Copy path
OpponentSeat.tsx
Copy path
HeroHand.tsx
Copy path
ActionControls.tsx
Copy path
lsl/
Copy path
hit_stay_hud.lsl
 MoAP attach & URL query setup
Copy path
Prompting Tip for Cursor

You can paste this spec as DESIGN_SPEC.md and ask Cursor in Agent mode:
