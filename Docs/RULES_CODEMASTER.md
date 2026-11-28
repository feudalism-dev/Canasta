# Code Master — rules

Break a hidden code before you run out of guesses.

## Feedback

After each guess you get:

- **Exact** (black / filled) — right symbol in the right slot
- **Near** (white / hollow) — right symbol in the wrong slot

Exact matches are scored first; near matches use the leftovers (standard Mastermind marking). Order of near pegs does not encode positions.

## Variants

| Variant | Symbol set | Slots | Max guesses |
|---------|------------|-------|-------------|
| Classic | 6 colors | 4 | 10 |
| Deluxe | 8 colors | 5 | 12 |
| Cipher | A–F and 0–9 | 5 | 12 |
| Digits | 0–9 | 6 | 12 |

Duplicates are allowed in the secret and in guesses.

## Winning

- First player to score **all Exact** wins.
- If every player exhausts their guess rows without a crack, the code is revealed and nobody wins (draw), or the closest attempt is noted in the log.

## Solo / bots

Solo is you against the code. Extra seats are bot guessers racing on the same secret.
