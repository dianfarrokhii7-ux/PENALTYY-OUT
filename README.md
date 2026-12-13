# PENALTY OUT
Online 3D football for two real players — **Penalty Shootout** (`/`), **Friendly Match 6v6** (`/friendly.html`), plus **Pro League & Ranked** (`/competitive.html`).
Three.js + Node + Express + Socket.IO. Teams: Barcelona, Real Madrid, Mashin Jadid.

## Run locally
1. Node 18+ → `npm install` → `npm start` → open http://localhost:3000 in two tabs / devices (LAN: `http://YOUR-PC-IP:3000`).
2. First visit asks for a **username** (saved in the browser, shown to your opponent; tap the “Player: …” button to change it).
3. Player 1: Create Room and share the 4-letter code. Player 2: Join Room. Pick a team, press Ready.

`npm test` runs the headless simulation (`test/sim.js`), the dribble-rate check and a real two-client socket test.

## Deploy on Render
Upload all files (not the ZIP) to the root of the GitHub repo → Render › New › Web Service → Build `npm install`, Start `npm start`.
Health check URL: `/health`. After updating, both players must close old tabs and create a NEW room.

## v6 changes
- **6v6** friendly (was 5v5). Formations: 2-2-1, 2-1-2, 3-1-1, 1-3-1, 1-2-2 + CUSTOM sliders.
- **Player ratings** (OVR, PAC, SHO, PAS, DRI, DEF; goalkeepers have a GK rating) that change the game:
  PAC = run speed · SHO = shot power and accuracy · PAS = pass speed and accuracy · DEF = tackle success and fewer fouls (vs the carrier's DRI) · GK = reaction time, dive error and save chance (also in penalties).
  Edit all squads/ratings in **`shared.js`** (`SQUADS`). Index 0 of every squad is the goalkeeper; the first 6 entries are the default XI, the rest the bench.
- **Bench & substitutions**: Real Madrid +Ferland Mendy, Raúl Asencio, David Jiménez, Federico Valverde, Vinícius Júnior; Barcelona +Pedri, Jules Koundé, Pau Cubarsí, Álvaro Cortés, Frenkie de Jong, Karim Adeyemi, Anthony Gordon. Build your XI in the line-up screen (tap a slot, then a bench player) and make up to 5 substitutions during the match while play is stopped (SUBS button / **B**).
- **Mashin Jadid**: Kairo (GK), Kalbas, Ryven, Bati, Ishin + bench Amir X Mod, Mohammad Gimer, Mohammad Iron, Parham Gameplay, Kiasha. Available in both modes (the penalty shootout uses Kalbas, Ryven, Bati, Ishin and Kairo as keeper-taker). Kit colours: black/gold.
- **Dribble** button: **R** on PC, DRIBBLE on mobile. 40 % the skill move works (burst past nearby defenders), 60 % the touch is too heavy and the ball runs loose. 1.4 s cooldown.
- **Classic ball** (black pentagons) in both modes — procedural, `ball.glb` is no longer used (you may delete it).
- **Mobile graphics**: shadows on phones, up to 2× pixel ratio with an automatic resolution scaler that holds ~50+ fps, sharper pitch texture.
- Usernames, match statistics screen (possession, shots, passes, tackles, fouls, dribbles), auto-switch to the nearest defender, smarter zone AI (shifts with the ball, marks, presses, offers passing angles).
- Server hardening: only client files are served (no `server.js` / `package.json`), input rate-limits, sanitised names, `/health`.

## Controls
PC: WASD move · Shift sprint · F pass · E cross · Space shoot/header (hold) · **R dribble** · C tackle · V switch · **B subs**.
Mobile: joystick + SWITCH / TACKLE / CROSS / PASS / **DRIBBLE** / SHOOT / SPRINT, SUBS button (top right).
Penalties inside a match: shooter camera behind the ball (aim, hold SHOOT); defender controls the keeper from behind the goal. Free kicks: behind-the-ball camera for the taker only.
Penalty shootout mode: aim with arrows, hold Space; keeper A/D + arrows to dive (touch pad on mobile).
**Gamepad** (PS4/PS5/Xbox, Bluetooth or USB; press any button once so the browser detects it): see the table below.

| Gamepad | Friendly match | Shootout – shooter | Shootout – keeper |
|---|---|---|---|
| Left stick / D-pad | move | aim | move |
| Cross / A | pass | charge + shoot | jump (high, centre) |
| Circle / B | shoot (hold) | charge + shoot | dive right |
| Square / X | cross | charge + shoot | dive left |
| Triangle / Y | dribble | charge + shoot | high dive (hold with a dive) |
| L1 / LB | switch player | – | dive left |
| R1 / RB, R2 / RT | sprint | R2 charge + shoot | R1 dive right |
| L2 / LT | tackle | – | – |
| Start | substitutions | – | – |
| Right stick | – | – | dive left / right (up = high) |

## v8 changes — match settings (6v6)
After both players are connected **and** have confirmed their line-ups, the host sees a *Match settings* screen (the guest sees the choices live, read-only):
- **Time of day**: Day / Night (sky, lights, floodlights, pitch brightness).
- **Extra time**: on/off — if level after full time, 2 short halves (1:00 each, sides swap).
- **Penalty shootout**: on/off — if still level, both players are moved into the normal **penalty-shootout mode** (same room logic, camera, aiming, keeper dive, 5 kicks each + sudden death, same teams and names). If one player is offline the match simply ends as a draw.

## v7 changes
- **Mashin Jadid squad**: Kairo (GK), Kalbas, Ryven, Bati, Ishin are the starting players; Amir X Mod (6th man), Mohammad Gimer, Mohammad Iron, Parham Gameplay and Kiasha stay in the squad.
- **Advanced line-up screen** (`lineup.js`): drag players on a pitch to build any system (turns into CUSTOM, snapped and clamped), tap-to-swap / bring on bench players, **AUTO XI** (best players for each role), **MIRROR**, **RESET**, 3 **save slots per team** (stored on the device, validated on load), live team ratings (OVR / ATT / DEF / PACE / PASS) and a bench sorted by overall with stat bars.
- **Mobile performance pass** (`friendly-game.js`): shared geometries/materials/kit textures (far fewer draw calls), static scenery matrices frozen, no per-frame allocations (no GC stutter), DOM updated only when values change, shadows refreshed at 30 fps and without boots/hands, lighter crowd on phones, MSAA skipped on ≥2× screens (the pixel ratio already hides jaggies), adaptive resolution plus a last-resort shadow switch-off below ~36 fps.
- **Code quality**: formations live in `shared.js` (one source for server and clients), new tests (`test/squads.js`, `test/lineup.js`), CI workflow, `render.yaml`, ESLint config, `docs/ARCHITECTURE.md`.

- **Scoreboard**: new artwork (`scoreboard.png`) used in both modes: team names and usernames in the side bars, scores in the small hexagons, clock (or PENALTY) in the centre; kick dots sit under the names in the shootout.

## Pro League & Ranked (v8 update)
- Open `/competitive.html` from the main menu to view Ranked rating/leaderboard and Pro League season table.
- Queue for a competitive 6v6 match with `FIND RANKED MATCH` or `PLAY LEAGUE MATCH`; two players in the same queue mode are paired.
- Ranked uses an Elo-style rating (starting at 1000); Pro League awards 3/1/0 points.
- Completed competitive 6v6 match results are saved in `competitive-data.json` on the server.
- The page refreshes leaderboards every 15 seconds.

## v9 additions
- **📺 Reporter / گزارشگر** (`/friendly.html?mode=reporter`, linked from the home page and the friendly menu): pick any running match (friendly, ranked, pro league) from a live list and watch it read-only. Six camera angles (keys `1`–`6`, `C`/arrows or the on-screen buttons): Broadcast, Sideline, Top view, Behind goal, Ball cam, Player cam. Every goal is replayed automatically with a slow-motion segment; `R` replays on demand, `M` turns slow-motion on/off, `Space` skips the slow-motion part, `Esc` closes the replay. Server: `spec:list` / `spec:watch` / `spec:leave`.
- **Long shots**: from more than 13 m away only 20 % of shots can beat the keeper; the rest go wide or straight at him (`LONG_D`, `LONG_P` in `friendly.js`).
- **Corners**: 3 attackers run into the box and head the cross at goal, 3 defenders mark them.
- **Penalties in a match**: 5 s wait after the penalty is announced (HUD countdown) before the kick is allowed (`PEN_WAIT`).
- Fix: a keeper holding the ball can no longer carry it over his own goal line.


## AUREX CHAMPIONSHIP
Accounts, team registration with owner approval and an owner panel, backed by PostgreSQL. See [docs/AUREX.md](docs/AUREX.md) for Render setup (`DATABASE_URL`, `AUREX_OWNER_KEY`) and the security model.

### 📺 Reporter in AUREX CHAMPIONSHIP (گزارشگر)
**Reporter** (menu link in AUREX and button on the Penalty cup page → `/aurex-pen?mode=reporter`) lists the AUREX Penalty Cup matches that are running right now. Pick one and watch it live from 9 camera angles (keys `1`–`9`, `C`, arrows), with automatic goal replays (`R` replay, `M` slow-mo, `Esc` stop, `S` mute). Read-only: a reporter can never influence the match. Details in [docs/AUREX-PENALTY-CUP.md](docs/AUREX-PENALTY-CUP.md).



## AUREX ELITE CHAMPIONSHIP 2026 update

The project now supports importing the completed six-team group standings snapshot and launching the two-legged top-four semi-finals. See `docs/AUREX-2026-IMPORT.md` and run `npm run seed:aurex-2026` with the deployment database and player credentials supplied through `AUREX_SEED_PLAYERS_JSON`.
