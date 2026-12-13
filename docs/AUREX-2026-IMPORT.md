# AUREX ELITE CHAMPIONSHIP 2026 import

This project update adds support for an imported, completed group-stage table. It does **not** invent or recreate the 15 group match scorelines. The exact standings supplied for the six clubs are stored as a standings snapshot; the original match history remains untouched.

## Teams and qualification

1. Dashagh Bashian — 9 pts
2. French Fries — 8 pts
3. Killer Frost — 7 pts
4. Terminal Tafrihi ALGDRZ — 7 pts
5. DESTORYS — 6 pts (eliminated)
6. STORMDIE — 5 pts (eliminated)

All six remain in the standings. Only the top four are eligible in the knockout bracket.

## Knockout format

- Semi-final 1: Dashagh Bashian vs Terminal Tafrihi ALGDRZ
- Semi-final 2: French Fries vs Killer Frost
- Both semi-finals are home-and-away (two legs).
- The aggregate score across both legs determines qualification. If aggregate scores are level, the existing game logic uses the higher group-stage rank as the tie-break.
- The existing cup engine then creates the two-legged final and third-place tie.

## Import player accounts and activate the tournament

The importer finds the six existing team records by name, creates/updates the six player accounts, hashes passwords with the same scrypt routine used by login, attaches players to the four qualified teams, saves the exact standings snapshot, and creates the four semi-final fixtures. DESTORYS and STORMDIE do not need player accounts.

Run from the `proj` directory after the database is migrated:

```bash
export DATABASE_URL='postgresql://...'
export AUREX_SEED_PLAYERS_JSON='[
  {"username":"Armin","password":"<set-Armin-password>","team":"Dashagh Bashian"},
  {"username":"bx1","password":"<set-bx1-password>","team":"French Fries"},
  {"username":"GUDMAN","password":"<set-GUDMAN-password>","team":"French Fries"},
  {"username":"RYVEN","password":"<set-RYVEN-password>","team":"Killer Frost"},
  {"username":"AMIRKAIRO","password":"<set-AMIRKAIRO-password>","team":"Killer Frost"},
  {"username":"ishin","password":"<set-ishin-password>","team":"Terminal Tafrihi ALGDRZ"}
]'
node scripts/seed-aurex-2026.js
```

Replace the placeholders with the passwords supplied by the tournament owner before running. Passwords are passed through the environment and stored only as salted scrypt hashes. Do not commit the environment value or share deployment logs containing it.

The importer is transactional: if a required team is missing or any step fails, the transaction rolls back. It is safe to rerun before any semi-final has been played; it removes only unplayed obsolete knockout fixtures and retains historical group results.
