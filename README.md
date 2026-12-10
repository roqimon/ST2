# ST II — Bina Pertiwi

Source code for the ST II expense, Surat Tugas, Review Kelengkapan, overtime, and account PWA. The production app is hosted separately at `https://st2.bpservice.web.id/`.

## Stack

- Node.js 22 or newer
- Express 4
- SQLite (`node:sqlite`)
- Browser frontend: HTML, CSS, and JavaScript
- Progressive Web App service worker

## Run locally

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and set local values. Do not reuse production secrets.
3. Run `npm ci`.
4. Run `npm start`.
5. Open `http://localhost:3006/` when using the example port.

The application creates a local SQLite database and an application encryption key when first started. Keep both private. `DEEPSEEK_API_KEY` is optional and is only needed for receipt scanning; it can incur provider usage charges.

For existing installations, preserve the original application key. If older encrypted records require another key, supply it privately as `LEGACY_APP_SECRET`. There is no built-in shared fallback key. Startup fails if neither `APP_SECRET` nor a readable/writable `.app-secret` is available. Run `node --test tests/crypto-utils.test.js` to check encryption and legacy-key compatibility.

## Important data boundary

ST II has its own application database. Logging in or syncing Work Order data from Bina Pertiwi does not import expenses from the older ST application. Expenses and receipt uploads are scoped to the signed-in app account.

The public repository contains code and operational guidance only. It must never contain production databases, receipt files, passwords, API keys, application keys, login tokens, backups, or exports. See [DATA_RECOVERY.md](DATA_RECOVERY.md) before investigating missing records or making a migration.

## Project layout

- `backend/` — API, database setup, integrations, and background jobs
- `public/` — PWA screens, styling, assets, and browser logic
- `DATA_RECOVERY.md` — read-only audit and safe backup / restore guidance
- `.env.example` — names of optional environment settings, with no credentials

## Deployment notes

Run ST II as an isolated service with its own port, database, application key, uploads directory, and allowed origin. Do not point it at the older ST database or upload directory. Deploy frontend assets only to the ST II site and invalidate/update its PWA cache when changing the frontend.

The repository is public for source discovery. Public visibility does not grant permission to use Bina Pertiwi names or logos, or imply that this code has an open-source license.
