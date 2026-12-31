# Code Master — rules

Break a hidden code before you run out of guesses.

## Feedback pegs (Invicta Mastermind)

After each guess you get key pegs (order of pegs does **not** map to slots):

- **Black** — that many symbols are correct **and** in the correct slot
- **White** — that many symbols appear in the secret, but in a **different** slot

Counting: exact (black) matches are locked first. Remaining guess symbols are then matched against remaining secret symbols by count, so one secret peg cannot score both black and white.

Example: secret `R B G Y`, guess `R G B O` → **1 black** (R), **2 white** (B and G misplaced).

## House rules

| Rule | Default | Notes |
|------|---------|--------|
| Allow repeats | off | When off, the secret and every guess must use unique symbols |

Every slot in the secret and in each guess must be filled. A blank is not a symbol: there is no way to score a blank as right or wrong, or as being in the right or wrong slot.

Key pegs are counts only. Black pegs are shown first, then white pegs. Their positions do not line up with slots in the code.

## Variants

| Variant | Symbol set | Slots | Max guesses |
|---------|------------|-------|-------------|
| Classic | 6 colors | 4 | 10 |
| Deluxe | 8 colors | 5 | 12 |
| Cipher | A–F and 0–9 | 5 | 12 |
| Digits | 0–9 | 6 | 12 |

## Winning

- First player to score all blacks (full exact crack) wins.
- If every player exhausts their guess rows without a crack, the code is revealed (draw).

## Breaker match score (high scores)

Decoder / breaker scoring for multi-game high scores (not the classic two-player codemaker tally):

- Crack in **G** guesses on a board with **M** rows → `(M − G + 1) × rate`
- Rates: Classic 100 · Deluxe 125 · Cipher 150 · Digits 175
- House **no duplicates** → +50
- Fail to crack → 0

Example: Classic crack on guess 3 of 10 → `8 × 100 = 800`.

Local high scores keep the top 10 per variant (and dup / no-dup house), best first.

## Two-player make and break

When two people sit at a Code Master table, they take turns making and breaking.

- Round 1: seat 1 sets a full code. Seat 2 guesses. The maker sees the code; the breaker does not, until the round ends.
- The code must fill every slot with a real symbol. Blanks are not allowed.
- After the round, they swap. Seat 2 sets the next code and seat 1 breaks it.
- After both rounds, the higher total wins. Equal totals are a tie.

Scoring rewards a faster crack and a harder code (more distinct symbols, repeats, length, and alphabet). If the breaker cracks, the breaker gets the usual crack points plus complexity. The maker gets 25 points per guess used, plus complexity. If the code survives the last guess, the breaker gets 0 and the maker gets 40 points per guess row, plus complexity.

## Solo / bots

Solo is you against a generated code. Extra seats on a solo table are bot guessers racing on the same secret.
