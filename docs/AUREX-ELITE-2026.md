# AUREX ELITE CHAMPIONSHIP 2026

## League table and format
The AUREX Cup view renders the Persian right-to-left standings table with:
رتبه، تیم، بازی، گل زده، گل خورده، تفاضل، برد، مساوی، باخت، امتیاز.
The standings are calculated from completed league fixtures stored in PostgreSQL. Existing match data is retained; no results are fabricated by the bootstrap.

The competition supports 4, 6 or 8 active teams. A six-team group has 15 single round-robin fixtures. Points: win 3, draw 1, loss 0. Ranking: points, goal difference, goals scored, then team name. The top four enter two-legged semi-finals (1st vs 4th, 2nd vs 3rd), followed by a two-legged final and third-place tie. Aggregate goals decide each tie.

## Private 2026 player/team bootstrap
The archive intentionally contains no player passwords. To create the six supplied player accounts and six team records, set the Render Web Service environment variable `AUREX_ELITE_2026_SEED_JSON` to a JSON object with `players` and `teams` arrays. Keep it private; do not commit it to GitHub or paste it into public logs.

Example structure (replace every `CHANGE_ME` value with the matching private password):
```json
{
  "players": [
    {"username":"bx1","password":"CHANGE_ME"},
    {"username":"GUDMAN","password":"CHANGE_ME"},
    {"username":"RYVEN","password":"CHANGE_ME"},
    {"username":"AMIRKAIRO","password":"CHANGE_ME"},
    {"username":"ishin","password":"CHANGE_ME"},
    {"username":"Armin","password":"CHANGE_ME"}
  ],
  "teams": [
    {"name":"Frenchfries","players":["bx1","GUDMAN"],"qualified":true},
    {"name":"Killerfrost","players":["RYVEN","AMIRKAIRO"],"qualified":true},
    {"name":"Terminal Tafrihi ALGDRZ","players":["ishin"],"qualified":true},
    {"name":"Dashagh Bashian","players":["Armin"],"qualified":true},
    {"name":"DESTORYS","players":[],"qualified":false},
    {"name":"STORMDIE","players":[],"qualified":false}
  ]
}
```
The bootstrap runs after the PostgreSQL migrations at server startup. It is idempotent: existing accounts are not overwritten, and existing team records are reused. If an account already exists with a different password, the seed logs an error instead of silently resetting that account. The four qualified teams are marked `active`; the two eliminated teams are marked `approved` so they can remain visible in the pre-start standings list but are not eligible as active entrants. Remove `AUREX_ELITE_2026_SEED_JSON` from Render Environment after the successful seed log appears. The password hashes are stored using the same scrypt password hashing as normal AUREX accounts.

## Important standings note
The bootstrap creates accounts and team records only. It does not invent or import old group-stage scores. To preserve the exact completed table, the original standings/results must already exist in the PostgreSQL database or be imported from the original table/results. If those results were not saved in this database, provide the original table image/results before the knockout is initialized.

## Player account policy
Player accounts are created server-side; passwords are never placed in browser JavaScript or committed source files. Players should change weak or shared passwords after first login.

## Adding a player to an existing team (e.g. Raman → STORMDIE)
Set `AUREX_ELITE_2026_SEED_JSON` on Render to the JSON below (no other passwords are needed), redeploy, then remove the variable again:
```json
{"players":[{"username":"Raman","password":"<the password>"}],
 "teams":[{"name":"STORMDIE","players":["Raman"]}]}
```
Do not add `"qualified": false` for a team that is already in the running league. STORMDIE is out of the knock-out, so its players can only play friendlies; league and play-off matches exist only as announced fixtures.
