# Parlor scoreboard (MOAP)

A wall panel near the tables. It **hears** finished matches, stores the boards, and draws them on **media** (same GitHub Pages app as the HUD). Game, range and period buttons are on the page.

## What it stores

Results count at **match end** (not after every hand). Computers are never listed. Each board shows the top **10**.

- **High-score boards** keep each player's best score in one match. Solo games count.
- **Win boards** count matches won. A win counts only if at least one real person lost, so solo games, and two people partnered against bots, do not count. If an opponent leaves and a bot takes over, the win still counts.

| Code | Board | Ranks |
|------|--------|-------|
| `c` | Classic Canasta | High score |
| `h` | Hand & Foot | High score |
| `s` | Samba | High score |
| `b` | Bolivia | High score |
| `y` | Yotsy | High score |
| `m` | Code Master (solo only, code-breaking points) | High score |
| `r` | Rummy | Wins |
| `t` | Trick Games (Hearts, Rooster, Spades, Euchre, Oh Hell) | Wins |
| `i` | Ichi | Wins |
| `o` | Skippo | Wins |
| `p` | Phase It | Wins |
| `w` | Row! Sham! Bo! | Wins |
| `f` | Battle Fleet | Wins |
| `v` | Warfront | Wins |
| `g` | Greedy | Wins |
| `x` | Hit, Stay | Wins |
| `d` | Dominoes & More | Wins |
| `k` | Tile Rummy (reserved, game not built yet) | Wins |
| `a` | Parcheesi (reserved, game not built yet) | Wins |

The letters and the split live in `src/sl/scoresApi.ts` and in `GAMES` / `WIN_GAMES` in the scoreboard scripts. Keep them the same. Reserved letters are only in the scripts, so those games can be added later without replacing scoreboards; the web page lists a game once it exists.

| Board | Where | Window |
|--------|--------|---------|
| This parlor · Weekly / Monthly / Lifetime | Linkset Data on the scoreboard prim | Calendar week (Mon-aligned Unix week) / calendar month / forever |
| Network · Weekly / Monthly / Lifetime | Experience Key-Value | Same windows, shared by every scoreboard compiled with that Experience |

Experience keys are `cn.sc.<code>.*` (e.g. `cn.sc.t.w.…` for Trick Games weekly). Rows are `uid~name~score`, or `uid~name~wins~time` on win boards. Win boards store more rows than they show (20 parlor, 40 network) so new players can build up wins. The time stops one win being counted twice when several scoreboards hear it.

## Table side (shout)

The HUD works out the result (`src/sl/matchResult.ts`) and sends it to the table once per match:

```
RESULT|<code>|<s or w>|<id>|<seat>:<value>,<seat>:<value>
```

`Parlor_Scores.lsl` in the hub table (Mono, root is fine) matches seats to avatars and **`llShout`s** (100 m) one line per person on channel **`-18475021`**:

```
CN_SCORE|y|<avatar-uuid>|Bandor Tyrell|268
CN_WIN|g|<avatar-uuid>|Bandor Tyrell|<unix time>
```

The scoreboard is a **separate, unlinked** object. It ignores a score for a win board and a win for a high-score board. Older single-game tables with their own `*_Scores.lsl` still work for the Canasta family and Yotsy; for the win boards, put `Parlor_Scores.lsl` in the table instead of the old script.

**Adding Dominoes & More:** replace the three scoreboard scripts. Hub tables need nothing new.

**Updating from an older version:** replace all three scoreboard scripts (Core compiled with your Experience, Http, Admin) and `Parlor_Scores.lsl` in each table. Saved Canasta, Hand & Foot, Samba and Bolivia scores are kept.

## Scoreboard object (3-prim linkset)

Recommended link order (select all, then **click the frame last** so it becomes root):

| Prim | Name (exact) | Scripts |
|------|----------------|---------|
| **Frame** (root) | `frame` (any name ok) | `Canasta_Scoreboard.lsl` (Mono + Experience) **and** `Canasta_Scoreboard_Http.lsl` (Mono) |
| **Screen** (display) | **`screen`** (required) | none — Http finds this name and sets MoAP on face 0 |
| **Gear** (admin) | `gear` (any name ok) | `Canasta_Scoreboard_Admin.lsl` — Mono |

HTTP-IN and MoAP live in the thin **Http** script so JSONP has enough Mono heap. The core only stores scores / Experience / admin. If the panel shows “cannot reach scoreboard” after a reset, check owner chat for `HTTP-IN ready` **and** `Free=` on the Http script (needs thousands of bytes free, not ~1k).

1. Media is applied to the child named **`screen`**, face **0** (`MEDIA_FACE`). Default media size is **1024×720** (landscape). Reshape the screen prim to roughly that aspect, then reset the **Http** script.
2. Parcel must allow the Experience (needed for Network). Local parlor scores still work without it.
3. Whitelist `feudalism-dev.github.io` for media on the parcel.
4. Touch the **gear** (owner or super-user) for admin menus — not the MoAP screen.
5. After editing scripts: drop/reset **both** Core and Http on the frame (Http owns the URL the MoAP page calls).

The MoAP page has a **button for each game**, plus **This parlor** / **Network**, and **Weekly** / **Monthly** / **Lifetime**. Spectators use the screen; admins use the gear. The board on screen refreshes from Experience every few seconds; the others take turns over a few minutes.

Bump `public/asset-rev.txt` when Pages deploys so MoAP reloads **without** recompiling scripts. Script `PAGE_ASSET_REV` values are fallbacks only.

The MoAP page **caches** the last successful parlor/network snapshot in the viewer’s local storage. If HTTP-IN drops (region restart, stale URL), it keeps showing that cache and retries in the background until the link works again.

## Admin (touch the gear)

`Canasta_Scoreboard_Admin.lsl` on the gear opens `llDialog` menus and talks to the core over link `93001`/`93002` (`LINK_SET`).

| Who | Local (this parlor LSD) | Network (Experience) |
|-----|-------------------------|----------------------|
| **Super-user** (hard-coded UUID in the Admin script) | Clear / remove / set | Clear / remove / set |
| **Object owner** | Clear / remove / set | Refresh cache only — no writes |
| Everyone else | No menu | No menu |

Menus: Local or Network → game (two pages) → period (or all periods) → Clear board / Remove player / Set score (or Set wins). Text box: `Name|number` or `uuid|Name|number`. Admin set/remove bypasses the normal “keep higher only” rule.

## Test shouter

Drop `lsl/Canasta_Score_Test.lsl` on any nearby prim (owner or super-user). Touch, pick a game, then send two samples or a result as yourself. Samples also reach the Network boards, so remove them from the gear menu afterwards. Stay within **100 m** of the scoreboard. Remove the prim when you are done testing.

## Placement

Keep the scoreboard **within shout range (100 m)** of the tables. It is not linked to the table.
