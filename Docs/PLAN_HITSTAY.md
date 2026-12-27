# Hit, Stay family — plan

Sister product to the parlor hub. **Same HUD object**, **same GitHub Pages app**, **creator-locked** via hub entitlement (`family=hitstay`).

Brand name **Hit, Stay** (Devil’s Plan-style limit betting + hit/stay).

## Creator lock

- Hub: Parlor Register / Experience entitlement `hitstay`.
- Dedicated LSL table/display/scores scripts can follow later; web family works on entitled parlor tables today.

## Rules snapshot

See `Docs/RULES_HITSTAY.md`. Engine lives in `src/core/hitstay/` (pure state machine). Solo vs bots runs locally. Multiplayer is a host-authoritative PeerJS room (`src/net/hitstayPeerSession.ts`) that sends each guest only their own sanitized view and enforces turn timers.

Humans take the four table seats (0–3). Seat 4 is always a computer and is added with the optional extra computer player setting (`addExtraBot`).

## Scoring

Match winner is the last player with chips. Local HUD does not yet shout a scoreboard letter.
