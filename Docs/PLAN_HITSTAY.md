# Hit, Stay family — plan

Sister product to the parlor hub. **Same HUD object**, **same GitHub Pages app**, **creator-locked** via hub entitlement (`family=hitstay`).

Brand name **Hit, Stay** (Devil’s Plan-style limit betting + hit/stay).

## Creator lock

- Hub: Parlor Register / Experience entitlement `hitstay`.
- Dedicated LSL table/display/scores scripts can follow later; web family works on entitled parlor tables today.

## Rules snapshot

See `Docs/RULES_HITSTAY.md`. Engine lives in `src/core/hitstay/` (pure state machine). Solo vs bots is the first playable loop; peer rooms follow the same parlor PeerJS pattern as Battle Fleet / Warfront.

Humans take the four table seats (0–3). Seat 4 is always a computer and is added with the optional extra computer player setting (`addExtraBot`).

## Scoring

Match winner is the last player with chips. Local HUD does not yet shout a scoreboard letter.
