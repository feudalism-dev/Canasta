# Dominoes & More — how it is built

Hub family `dominoes`. Register boxes use `GRANT_FAMILY = "dominoes"`. Existing hub tables need no new script. Rules: `Docs/RULES_DOMINOES.md`.

| Part | Where |
|------|-------|
| Rules, computer players | `src/core/dominoes/engine.ts`, `bot.ts`, `variants.ts`, `triangle.ts`, `crossroads.ts` |
| Where each tile goes in the row | `src/core/dominoes/layout.ts` |
| Tabletop board (`D1~…`, under 700 characters) | `src/core/dominoes/publicBoard.ts`, `src/core/table/observer.ts` |
| Solo and multiplayer | `src/net/dominoSession.ts` |
| Screens | `src/ui/DominoSetup.tsx`, `DominoBoard.tsx`, `DominoTiles.tsx`, `src/styles/dominoes.css` |

- The host runs the game and sends each guest only their own hand. A player away for 45 seconds is played by the computer until they come back.
- The row is laid out by replaying the tiles in order, so tiles don't move once placed. If an arm is ever boxed in, the row is laid again with more room.
- Crossroads tiles sit on a square grid, two squares each. To change its scoring, edit `crossPoints` in `crossroads.ts` and the rules text in `variants.ts`.
- Scoreboard letter `d`, ranked by matches won.
- "Triangle Dominoes" is our own name. Don't use the brand name of the commercial game in the product or its art.
- Cover: `public/assets/dominoes_ad.jpg`. The picker crops it to a square, so keep the title in the middle.