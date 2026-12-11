# Staging (test site)

- Site: https://staging.orbitiraq.com
- Dashboard: https://staging-dashboard.orbitiraq.com
- Separate backend (pm2 `orbit-staging`) and separate database; emails do not leave the server (local mail sink).
- Gets every change before the live site (see `server-config/deploy.sh`).
- Review accounts (student x2, instructor, admin) are given by the owner directly, not stored in the repository. The admin must turn on 2FA at first sign-in.

## Plan (second review, point 4)
Staging stays on the live server, isolated (user `orbit-staging`, own `node_modules`, no access to live settings or data), only until the independent re-check is finished. Then it is removed from this server with `server-config/fix65/remove-staging.sh` (keeps a small archive). A future staging goes on a separate server.
