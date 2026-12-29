# Multiplayer

Canasta multiplayer is **table-only** in Second Life. The public web client is solo vs computer. Match traffic goes through our own **relay** on the NAS (`relay/`, served at `wss://myslife.net/parlor/relay`). If the relay is down, guests fall back to a direct **PeerJS** connection. The host’s HUD still runs the rules.

**Always four hands, teams from seating.** Opposite chairs are partners (Players **1+3** vs **2+4**). Adjacent chairs are opponents. Empty chairs are computers — the host HUD plays them. 2, 3, or 4 humans can play; sit where you want the teams to be **before** Join or Start.

| Who sits | What you get |
| --- | --- |
| 1 human | Solo (use Play Solo). |
| 2 opposite | Co-op vs two computers. |
| 2 adjacent | Versus: each has a computer partner. |
| 3 | The opposite pair are a team; the singleton gets a computer opposite them. |
| 4 | Two vs two. |

The HUD shows a chair map during Create / Join so you can see who is on which team. Switch seats in AVsitter if you want a different partner — the table does not move people for you.

1. Sit at the table (HUD auto-enters)
2. Check the chair map. Switch seats if the teams are wrong.
3. Host: Create Multiplayer → share code with seated Actives
4. Guests: Join as your player number → Ready (toggle; click again for Not ready). If MoAP/PeerJS is flaky, use **Play match in browser** (minted link; host stays on HUD).
5. Host: Start Match (picks Canasta or Hand and Foot first) — **host always plays on the HUD**

Everyone sitting must Join before Start. Ready is optional signaling; Start only checks Join. **Leave lobby** undoes Join (and tears down PeerJS) but keeps you Active at the table so you can Join again. If the **host** leaves, the table lobby ends for everyone.

Seated browser match details: [BROWSER_MP_DESIGN.md](BROWSER_MP_DESIGN.md).

Host is authoritative (applies moves, including computer turns, and broadcasts state).

Going out in Hand and Foot with a human partner pauses for **May I go out?** consent on the partner HUD. A computer partner auto-allows.

Relay health check: `https://myslife.net/parlor/health`. To test locally, run `node relay/server.mjs` with `ALLOWED_ORIGINS=http://localhost:5173`; the dev site uses `ws://localhost:3020` by itself.
