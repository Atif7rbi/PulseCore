# PulseCore V1.0

Personal Arabic RTL iPhone PWA with local health records, reminders, offline education, reports and backups. No diagnosis or dosage advice.

## Run

Use Node 22.23.3 and npm 10.9.9. Run `npm ci`, then `npm run dev`.
Check with `npm run lint`, `npm run typecheck` and `npm test`.
Run `npm run build` then `npm run preview` for the static build.
For browser tests after building, run `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium webkit --only-shell` and `PC_WEBKIT=1 npm run test:browser` on Ubuntu.
Vitest uses isolated in-memory databases. Playwright starts its own preview with fresh browser contexts.

## Runtime

React, strict TypeScript, Vite, Tailwind CSS, Zod and Dexie over IndexedDB.
Serve only dist/ at the root of a dedicated HTTPS origin. Revalidate index.html and sw.js.
Open online once in Safari and use Add to Home Screen. Workbox precaches local assets.
Updates wait for existing clients to close. There is no server API, analytics, remote font or sync.

## PulseCoreDB v2

- profile and settings hold local preferences and personal details. Card order follows array order.
- blood_pressure_records and weight_records retain original units. Derive age from birth date, current weight from the newest valid measurement and baseline from the earliest valid measurement on or after the Riyadh tracking date.
- medications, medication_logs and medication_changes keep prescriptions, unique occurrences and immutable history. Archive medications.
- fasting_sessions allows one open session via a unique sparse index.

- meal_logs, water_logs, sleep_logs, activity_logs, lab_results and injection_logs extend v1 without replacing its eight stores.
- Reminder preferences live in settings. Daily reminder status and the last backup download start are local to the browser.

UUID keys, UTC ISO instants with milliseconds, YYYY-MM-DD dates and Asia/Riyadh HH:mm schedules (Monday = 1). Use LocalRecords for validated writes and atomic operations. Removal marks records deleted. Add later Dexie versions with explicit migrations, preserving v1. Never reset storage on upgrade.

### Measurement checks

New and edited values use broad entry limits for adults, separate from clinical categories. Weight accepts 10–700 kg after converting pounds at 0.45359237 kg/lb. The low bound catches misplaced decimals and the upper bound leaves room for extreme documented weights. These are product checks, not healthy-weight targets. SpO₂ accepts 70–100% based on the usual pulse oximeter accuracy range. Values below 95% within that range show a low-reading warning. The additional pressure alert uses inclusive thresholds of 180 systolic or 120 diastolic, per the product specification.

Legacy values remain editable. Each invalid indicator is excluded separately from statistics and charts. Both pressure values must form a valid reading. A comparison links two opposite-arm readings using an optional shared UUID. Its mean is display-only.

Health data stays in the current device and origin. Clearing site data or losing the device can erase it. Persistence support varies. Export PDF or Markdown reports for sharing. Keep a separate JSON backup, optionally encrypted. Restoring a validated backup replaces local records after confirmation. Keep personal files and credentials outside the repository.
