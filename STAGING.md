# Staging (test site)

- Site: https://staging.orbitiraq.com
- Dashboard: https://staging-dashboard.orbitiraq.com
- Separate backend (pm2 `orbit-staging`) and separate database; emails do not leave the server (local mail sink).
- Gets every change before the live site (see `server-config/deploy.sh`).
- Review accounts (student x2, instructor, admin) are given by the owner directly, not stored in the repository. The admin must turn on 2FA at first sign-in.
