# Code Master — rules

Break a hidden code before you run out of guesses.

## Feedback pegs

After each guess you get key pegs (order of pegs does **not** map to slots):

- **White** — that many symbols are correct **and** in the correct slot
- **Black** — that many symbols appear in the secret, but in a **different** slot

Counting: exact (white) matches are locked first. Remaining guess symbols are then matched against remaining secret symbols by count, so one secret peg cannot score both white and black.

Example: secret `R B G Y`, guess `R G B O` → **1 white** (R), **2 black** (B and G misplaced).

## House rules

| Rule | Default | Notes |
|------|---------|--------|
| Allow duplicates | on | When off, the secret and every guess must use unique symbols |

## Variants

| Variant | Symbol set | Slots | Max guesses |
|---------|------------|-------|-------------|
| Classic | 6 colors | 4 | 10 |
| Deluxe | 8 colors | 5 | 12 |
| Cipher | A–F and 0–9 | 5 | 12 |
| Digits | 0–9 | 6 | 12 |

## Winning

- First player to score all whites (full exact crack) wins.
- If every player exhausts their guess rows without a crack, the code is revealed (draw).

## Solo / bots

Solo is you against the code. Extra seats are bot guessers racing on the same secret.
