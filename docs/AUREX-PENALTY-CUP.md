# AUREX PENALTY CUP (replaces the 7-vs-7 idea inside AUREX CHAMPIONSHIP)

Only the AUREX Championship section is touched. Accounts, teams, sessions, club selection and every other game mode are unchanged.

## What it is
- `/aurex-pen` – the live duel. Two players from two **different, active** AUREX teams: one shoots, one keeps goal, roles swap every kick.
- `/aurex#/cup` – table, latest results and the Play button. `/aurex#/admin/league` – owner: **Start league**, announce matches, set times, walkovers.

## Rules (server-side, `aurex/pen-rules.js`)
Coin toss, 5 kicks each (early finish when one side can no longer be caught), sudden death after equal kicks, and **a draw if still level after 10 kicks each**.
Table: win 3, draw 1, loss 0; tie-break goal difference, goals for, name. Leaving a started match = forfeit (3–0).

## League format (owner panel → Penalty league)
1. **Start league** works with exactly **4, 6 or 8 ACTIVE teams**; those teams are frozen into the league.
2. **Announce the matches.** Every team plays every other team **once**. The owner picks the two teams and the date/time (or presses *Create all missing pairings* and sets the times afterwards). **The game picks the room code** of each match (5 characters, always starting with a digit, so it can never clash with a friendly room code).
3. **The room opens at the announced time.** Before that the code answers "room opens on …". Only the registered players of the two teams can enter, and only until the match has a result. Both teams can also use the *Enter match* button on the cup page.
4. **Table:** win 3, draw 1, loss 0; tie-break goal difference, goals for, name. Only announced **league fixtures** count; matches from the lobby (quick queue / private code) are **always friendlies**.
5. **After the last league match** the game moves on by itself:
   - **4 teams:** the table leader is the champion.
   - **6 teams:** top 3 go through. 2nd v 3rd play the semi-final; the winner meets the 1st-placed team in the final.
   - **8 teams:** top 4 go through. 1st v 4th and 2nd v 3rd in the semi-finals; the winners meet in the final.
   Semi-finals/final are created automatically (with their room codes); the owner only announces their time. Play-off matches never touch the league table.
6. **Drawn knock-out** (still level after 10 kicks each): the team that finished higher in the league table goes through.
7. **A team does not show up:** the owner awards a **3–0 walkover** (match row → "X wins 3–0"). Leaving a started match is still a 3–0 forfeit.

Room codes are visible only to the owner and to the two teams of that match. A fixture can carry exactly one result (database-enforced); nothing is ever counted twice. Everything the owner does is written to the activity log.

## Cup page extras
- **Next match card** with a live countdown (server clock); at the announced time it switches to *ROOM OPEN* and enables **Enter match** for the two teams.
- **Play-off bracket** (6 and 8 teams): projected from the current table during the round robin, real pairings and scores afterwards, champion slot at the end.
- **Champions ceremony:** trophy, crest, confetti, shown once per browser when the league finishes (button *Replay ceremony*; reduced-motion users get no confetti).
- **Share cards:** 1080×1350 PNG (`aurex-share.js`) of any played match, of the final result on the match end screen, and of the champions. Uses the share sheet on phones, a download elsewhere.
- **Sudden death in the match:** darker edges, a throbbing red rim and a tag (`SCORE OR LOSE`, `SCORE TO WIN`, `SAVE TO WIN`, `SAVE OR LOSE`) on the deciding kick, a heartbeat and a hushed crowd, a gasp on a post or a late save.

## Deleting teams (owner)
Owner panel → Teams: **Delete team completely** on a team, or tick several teams and press **Delete selected**. You must type `DELETE`. A deleted team disappears from the table, its penalty matches, fixtures, logo, club and the link to its players are removed; the players keep their accounts and can register a new team. If a deleted team is in the running league, the game asks a second time: the **whole league is reset** (all announced matches and league results erased, league can be started again). Logged as `team.delete`.

## AI referee + VAR (`aurex/pen-ai.js`)
Rule-based and deterministic, run on the server (IFAB Law 14): goalkeeper off his line, illegal feint, goal-line (whole ball over the whole line). The on-field referee calls clear offences; **VAR is called only for suspicious kicks** (grey-zone keeper position, grey-zone feint, tight goal-line calls). The VAR verdict is what is stored.

## New files / tables
`aurex/pen-rules.js, pen-physics.js, pen-ai.js, pen-room.js`, `aurex-pen.html/.css/.js`, `aurex-pen-3d.js`, `aurex-scoreboard.webp`, tests `test/pen-core.js, pen-room.js, ui/harness.js`.
Additive DB tables (created at boot, idempotent): `aurex_pen_league`, `aurex_pen_matches`, `aurex_pen_fixtures` (new columns on the two penalty tables are added with `ADD COLUMN IF NOT EXISTS`). Accounts/teams tables are not altered. A league that was started under the old rules is simply restarted by the new *Start league* (its old matches have no fixture, so they never count).

## Teams of 1 or 2 players
A team may play with one member (he takes every kick and every keeper turn) or with both registered members. Only the team's registered members can join their team's side (they enter the same room code). Kicks rotate: a team's n-th kick is taken by member n mod 2, the opposing keeper rotates the same way, so each kick is one shooter vs one keeper; the other two watch. If a member drops, his teammate covers; a team only forfeits when every member has been gone for 60 s.

## Team profile (`/aurex#/teams/<id>`)
Every approved/active team has a public profile: logo, name, Team ID, status, captain, squad (captain first), selected football club, league position and points, penalty record (played/won/drawn/lost, goals for/against, goal difference, win rate, form), next announced match (no room code) and the last 10 results. Open it from **Teams**, from the cup table / match lists (team names are links) or from **My team → View team profile**.
API: `GET /api/aurex/teams/:id/profile` (public). Pending, rejected and suspended teams are only visible to their own players and the owner. Code: `core.teamProfile` (`aurex/core.js`), `viewTeamProfile` (`aurex-ui.js`), test `test/team-profile.js`.

## Reporter / گزارشگر (live spectating)
Open **📺 Reporter** in the AUREX menu (or *Watch live matches* on the cup page) = `/aurex-pen?mode=reporter` (optionally `&code=ROOM` to jump straight into one match).
- **Pick a match:** the page lists every running match (friendly, league, semi-final, final) with team names, players, score and viewer count; it refreshes every 4 s. Click one to watch it live.
- **9 camera angles** (keys `1`–`9`, `C` / `→` next, `←` previous, or the buttons): Auto (the normal director), Broadcast, Kicker, Keeper, Net cam, Goal cam, Side, Top view, Ball cam. A chosen angle stays when the next kick starts and is also used for replays.
- **Replays:** every goal is replayed automatically; `R` replays the last kick between kicks, `M` slow-motion on/off, `Esc` stops a replay, `S` mutes the sound. `EXIT` returns to the live list.
- **Joining late is fine:** the server sends a snapshot (score, current kick, ball path so far) so you see the kick that is in the air.
- **Security:** a reporter must be signed in to AUREX (a team is *not* needed). It connects with `?mode=reporter`, which gives it its own socket with **no game handlers at all** (it can never shoot, dive, ready up or take a seat), and it never replaces a player's own game tab. Max 300 reporters per match; list/watch requests are rate-limited. When a room is destroyed all its reporters are released, so a re-used room code can never leak events.
- **Server events (namespace `/aurex-pen`, reporter sockets only):** `spec:list` → `{ list }`, `spec:watch {code}` → `spec:start` (snapshot) then the same `turn / runup / kick / ball / dive / var:start / result / end` events the players get, `spec:leave`, `spec:error`, `spec:end`.


## Opening ceremony (مراسم افتتاحیه)
The **first announced league match of the cup** (the earliest fixture by time, and only while no league match has been played yet) opens the cup with a ceremony. Friendlies, later league matches, semi-finals and the final keep the normal 10 s intro.
- **Server** (`aurex/pen-room.js`): `openingCeremony(room)` builds the data from `core.penCup()` and adds it to `match:start` as `ceremony` (`opening, year, matchNo, matchTotal, teamCount, standings, next, reporters, preMs`). The intro is longer by `openingExtraMs` (default 18 000 ms); kick 1 waits for it. Reporters who join later get the same object in `spec:start` plus `introMs` / `introLeftMs`, so they see the rest of the ceremony.
- **Scenes** (`aurex-ceremony.js`, markup `#cer` in `aurex-pen.html`, styles at the end of `aurex-pen.css`): title with fireworks and fanfare → pairing → team A card → team B card (club colours, team ID, players) → league table at 0 (the two playing teams highlighted) → **next match** (teams + local date/time from the owner's schedule). A lower third shows the **reporter / commentator names** (`COMMENTARY · گزارشگر`, updated live by `ceremony:reporters` when a reporter joins or leaves; `LIVE ON AUREX TV` when nobody is watching) and `REFEREE · AI REFEREE + VAR`.
- **3D** (`aurex-pen-3d.js`): before the walk-out the camera circles the empty stadium around a spinning golden trophy (`startIntro(t0, durMs, preMs)`). **SKIP** (button) jumps to the walk-out; it never changes the server clock.
- Reduced-motion users get no fireworks. No inline styles are used (page CSP: `style-src 'self'`).
- Test: `test/pen-room.js` (opening match carries the ceremony with a 0-point table and the next match; the second match does not).

**Semi-finals and the final** get a short ceremony too (`finalExtraMs`, default 9 000 ms): title (`THE FINAL` / `SEMI-FINAL`) → pairing → fair play → (semi-finals) the other semi-final as "next match". The league opening has an extra **FAIR PLAY** scene (respect / sportsmanship) between the team cards and the table. `ceremony.kind` is `league | semi | final`.

## Owner as host + reporter of league matches (اونر در اتاق بازی)
Announced matches (league, semi-finals, final) are **started by the owner**. Friendlies from the lobby are unchanged (they start when everybody is ready).
1. Owner panel → Penalty league → match row → **🎙 Host match** (= `/aurex-pen?mode=reporter&host=ROOMCODE`). The owner can enter before the announced time; the room is created for him and the two teams join it as usual once it opens.
2. The owner sees both teams and who is ready. The players' lobby shows *"waiting for the owner…"* / *"OWNER x IS IN THE ROOM"*.
3. When **every player of both teams** pressed Ready, the owner's **▶ START MATCH** button turns on. Only he can start the match (players pressing Ready never start it).
4. After START the owner is moved into the stand as a **reporter**: opening ceremony, 9 camera angles, replays. His name appears in the ceremony lower third as commentator.
- Server (`aurex/pen-room.js`): reporter sockets of an `OWNER` account get `host:join {code}`, `host:start`, `host:leave` (events back: `host:joined`, `host:error`, `host:end`, `host:watch`); nobody else has these handlers. The room's `lobby` payload carries `needsHost`, `host`, `awaitingHost`. A match that is already running opens as a normal reporter view. An owner whose own team plays in the match cannot host it. A 2nd owner tab replaces the 1st.
- If the owner never comes the match does not start (use the walkover buttons). Option `attach(..., { requireHost: false })` restores the old auto-start (tests only).
- Test: `test/pen-room.js` (players cannot start, owner start, reporter view, no game handlers).


## AUREX FIRST PERSON INTRO (مراسم ورود اول‌شخص)
Every online penalty match opens with a 90–120 s (default **100 s**) cinematic entrance. Every human player sees it **through the eyes of his own character**; reporters watch the same show from a director camera.
- **One clock.** `match:start` (and `sync` / `spec:start` for reconnects and late reporters) carries `fp = { v, introAt, introMs, openers }`. `introAt` is the server time of the start; every client computes the ceremony second from its synchronised clock, so a slow or late client lands on the right second instead of starting over. `openers` = the two people who take kick 1 (the ceremony walks them to the run-up start and to the goal line). Kick 1 starts only after `introMs`.
- **Steps (100 s base, scaled to the real length):** stadium 0–12 · crowd & floodlights 12–24 · players' tunnel 24–36 · walk-out onto the pitch 36–52 · team presentation 52–68 · referee, ball, whistle, coin 68–78 · AUREX ELITE official intro 78–88 · positions 88–96 · ready 96–100.
- **Choreography** is a pure module, `aurex-fp-intro.js` (also loaded by `test/fp-intro.js`): tunnel line-up, walk paths, gait (distance-based, no foot sliding), referee with the ball, assistants, gaze guide, giant-screen script, lights, fire and fireworks cues, sound events and the synthesised score. Nothing is random.
- **Camera / head.** The camera sits at the eye of the player's own body (own arms and shirt visible when looking down, head hidden). The player only turns his **head**: mouse (click captures it, Esc frees it, drag also works), touch (drag the screen or the on-screen stick), gamepad right stick, arrow keys. Limits: ±109° sideways, 63° up, 69° down; smoothed. Body, walking and position are scripted and cannot be influenced; head angles are never sent, so nobody's head turn affects anybody else's view. *AUTO-LOOK* (key `G`) gently guides the head to the show after ~3.5 s without input; `K` / SKIP jumps this client to the positions step.
- **End.** In the last 2 s the head input is locked and the head returns to the penalty spot. The first `turn` ends the ceremony: first-person input off, then a 1.3 s smooth cinematic blend to the unchanged match camera (`shooter` / `keeper`). Shooting, aiming, power, keeper control, rules, results and statistics are untouched. If no `turn` arrives 6 s after the end the client releases itself (never stuck).
- **Cup opening / semi-final / final:** the existing overlay cards (`aurex-ceremony.js`) run on top of the first seconds, inside the same ceremony.
- **Config.** `timing.fpIntroMs` (tests) or env `AUREX_FP_INTRO_SECONDS` (90–120; `0` = the classic short intro, which is kept as the fallback).
- **Scene.** Players' tunnel through the left stand (the stand, boards and spectators are cut open around it), floodlights that come on one by one, dynamic giant screen (logo, team crests/names/players, VS), fire jets at the tunnel mouth, fireworks, referee + two assistants, footsteps with tunnel echo, crowd and score.
- Tests: `test/fp-intro.js` (choreography), `test/fp-room.js` (server clock, openers, sync, reporter), `test/ui/fp-harness.js` (browser smoke with a stubbed three.js: late join, reconnect, no game input, hand-over).
