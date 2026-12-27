# PulseCore V1.0

Personal Arabic RTL iPhone PWA. PC-01A provides an empty shell and local storage. No diagnosis or dosage advice.

## Run

Use Node 22.23.3 and npm 10.9.9. Run `npm ci`, then `npm run dev`.
Check with `npm run lint`, `npm run typecheck` and `npm test`.
Run `npm run build` then `npm run preview` for the static build.
For browser tests after building, run `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium --only-shell` and `npm run test:browser` on Ubuntu.
Vitest uses isolated in-memory databases. Playwright starts its own preview with fresh browser contexts.

## Runtime

React, strict TypeScript, Vite, Tailwind CSS, Zod and Dexie over IndexedDB.
Serve only dist/ at the root of a dedicated HTTPS origin. Revalidate index.html and sw.js.
Open online once in Safari and use Add to Home Screen. Workbox precaches local assets.
Updates wait for existing clients to close. There is no server API, analytics, remote font or sync.

## PulseCoreDB v1

- profile and settings hold local preferences and personal details. Card order follows array order.
- blood_pressure_records and weight_records retain original units. Derive age from birth date, current weight from the newest measurement and baseline from the earliest valid measurement on or after the Riyadh tracking date.
- medications, medication_logs and medication_changes keep prescriptions, unique occurrences and immutable history. Archive medications.
- fasting_sessions allows one open session via a unique sparse index.

UUID keys, UTC ISO instants with milliseconds, YYYY-MM-DD dates and Asia/Riyadh HH:mm schedules (Monday = 1). Use LocalRecords for validated writes and atomic operations. Removal marks records deleted. Add later Dexie versions with explicit migrations, preserving v1. Never reset storage on upgrade.

Health data stays in the current device and origin. Clearing site data or losing the device can erase it. Persistence support varies. Backup and export are future work. Keep personal files and credentials outside the repository.
