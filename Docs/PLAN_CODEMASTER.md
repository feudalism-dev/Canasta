# Code Master family — plan

Sister product to Canasta / Rummy / Trick / Ichi / Skippo / Phase It / Yotsy / Row! Sham! Bo! / Battle Fleet / Warfront. **Same HUD object**, **same GitHub Pages app**, **creator-locked** via hub entitlement (`family=codemaster`).

Brand name **Code Master** (Mastermind-style codebreaking parlor).

## Creator lock

- Hub: Parlor Register / Experience entitlement `codemaster`.
- Dedicated LSL table/display/scores scripts can follow later; web family works on entitled parlor tables today.

## Variants

| Id | Status | Notes |
|----|--------|--------|
| `classic` | ready | 6 colors · 4 slots · 10 guesses · repeats off by default |
| `deluxe` | ready | 8 colors · 5 slots · 12 guesses |
| `cipher` | ready | Letters A–F + digits 0–9 · 5 slots · 12 guesses |
| `digits` | ready | Digits 0–9 · 6 slots · 12 guesses |

BOARD wire prefix (planned): `M1~`. Scoreboard letter (planned): `m`.

## Scoring

- Breaker match points: `(maxGuesses − guessesUsed + 1) × variant rate` (+50 no-dup).
- Local high scores (top 10 per variant / dup house) in HUD `localStorage`.
- Future: shout letter `m` into the parlor scoreboard when LSL boards know that game.

## Multiplayer notes

- 1–4 guessers against one secret code (generated at match start).
- Turn-based guesses; first exact crack wins.
- Empty seats → bots (random legal guesses for v1).
- Future: human Code Maker seat who sets the secret.
