# Orbit source code

GitHub: https://github.com/aliaaofffi0-byte/ORBIT-SCIENTIFIC-WEB (holds the older V25 review copy; this zip is the launch version of 10 Dec 2026).

Code only: no database, no user uploads, no passwords or keys, no node_modules, no old backup copies.

| Folder | On the server | Files |
| --- | --- | --- |
| backend | /root/backend (Node 22 + Express + SQLite, run by pm2 as orbit-backend on 127.0.0.1:4010) | 143 |
| frontend-site | /var/www/html (orbitiraq.com) | 132 |
| frontend-dashboard | /var/www/orbit-dashboard (dashboard.orbitiraq.com) | 42 |
| server-config | nginx: serves the two frontends and forwards /api/ to the backend | 1 |

How they connect: the browser loads pages from nginx; every page calls `/api/...` on the same domain; nginx passes `/api/` to the backend on port 4010; the backend reads and writes `data/orbit.db`. See API_MAP.md for every call matched to its route.

Also here: `database/schema.sql` (tables and indexes, no data), `backend/.env.example` (variable names only), `CHANGELOG.md` (developer notes on what changed), `STAGING.md` (test site link and one test account per role).

Run locally: `cd backend && npm install && cp .env.example .env` (fill it in), create the database from `database/schema.sql` at `backend/data/orbit.db`, then `node server.js`.

## Files left out because they looked like they contain a key or password

- backend/ORBIT_PHASE8_ZAINCASH_U08_COMPREHENSIVE_TESTS_v2.js
