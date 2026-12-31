# Parlor hub — multi-game table + purchase registration

Free (or paid) tables use one **hub** script set. Buying a game registers that family in Experience; any hub table owned by that avatar can play it.

## LSL (new — do not remove standalone `*_Table` SKUs until cutover)

| Script | Role |
|--------|------|
| `Parlor_Register.lsl` | On rez/attach: merge `GRANT_FAMILY` into `cn.ent.<ownerUUID>`. Edit `GRANT_FAMILY` per SKU. Ship **no-mod / no-transfer**. |
| `Parlor_Table.lsl` | Seats, HUD rez, sit/stand. **Mono only**. Writes `cn.seats` for Lock. Syncs family via `FAMSET\|`. |
| `Parlor_Lock.lsl` | Game lock, lobby, grace, and HTTP actions. **Mono only**. Sends compact status pipes (not JSON). Same prim as Table. |
| `Parlor_Http.lsl` | JSONP + status JSON expand. Injects `hub` / `family` / `entitlements` from linkset data. Same prim as Table, Lock, and Xp. |
| `Parlor_Xp.lsl` | Experience entitlements, shared free list, and `set_family`. Same prim. Compile Mono + Experience. |
| `Parlor_Display.lsl` | Furware + MoAP; family from LSD / `91007`. |
| `Parlor_Scores.lsl` | Shouts the HUD's match result to the scoreboard. |
| `Canasta_HUD.lsl` | Shared; listens for `CN_FAMILY\|tableId\|family`. |

**Experience value:** `v1|canasta,rummy,trick` (comma-separated families).  
**Free games:** `FREE_FAMILIES` in `Parlor_Xp.lsl` and `Parlor_Http.lsl` (currently `rowshambo`) is built in. Beyond that, every hub table reads one shared Experience key, `cn.free` (`v1|greedy,yotsy`), before its owner's list, so a new free game needs no table update and no Register box.  
**Changing the shared list:** edit `FREE_FAMILIES` in `Parlor_Grant_Free.lsl`, run it once in a prim on our own land (Mono + the same Experience; never shipped), then pick it up. It replaces `cn.free` and also adds the games to every existing `cn.ent.<owner>` list, for older tables that do not read `cn.free`. That second part is permanent.  
**LSD cache:** `cn.ent` (CSV), `cn.fam` (selected family).  
**Parse note:** Experience dataserver replies are `1,<value>` — split on the **first** comma only (`llCSV2List` breaks once a second family is stored).  
**Refresh:** Sit / enter / idle status polls re-read Experience (short soft cache) so a Register HUD worn after sitting still unlocks tiles.

**Owner change:** LSD survives `llResetScript`. On `CHANGED_OWNER`, Http clears `cn.ent` / `cn.fam` and re-reads `cn.ent.<newOwner>`; Register re-runs for the new owner; Table/Display/Scores drop the old selected family.

## Web

- Status `hub:true` + empty `family` → **Game selection** card grid (`*_ad.jpg` in `public/assets/`).
- Owned families clickable; others grayed (“Not registered”).
- Idle lobby: **All games** clears family and returns to the picker.

## Product packing

1. Free hub: Parlor Table/Lock/Http/Xp/Display/Scores (+ HUD/Bots) — **no** Register. Table, Lock, Http, and Xp must share one prim. Xp is required; without it the game picker cannot unlock games. Lock is required; without it sit and HTTP actions have no game controller.  
2. Paid Canasta box/table: same hub scripts + Register with `GRANT_FAMILY = "canasta"`.  
3. Repeat Register constant for each family SKU. Dominoes & More is `GRANT_FAMILY = "dominoes"`.
