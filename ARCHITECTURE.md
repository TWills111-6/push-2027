# Architecture

PUSH 2027 is a static React and TypeScript application built by Vite. In production it has two runtime packages, React and React DOM. The application reads from IndexedDB and can operate without an account or server. Hash navigation supports static subpaths and offline reloads.

| Boundary | Responsibility |
| --- | --- |
| `src/types.ts` | Persisted domain types, milestone thresholds and defaults |
| `src/dates.ts` | Civil date keys and week boundaries |
| `src/planner.ts` | Proposed schedules constrained by training limits |
| `src/catchUp.ts` and `src/Optimizer.tsx` | Missed-rep calculation, added-rep record and the preview on Today |
| `src/energy.ts` and `src/EnergyHistory.tsx` | Energy choices, derived suggestions and their history chart |
| `src/analytics.ts` | Statistics derived from sets and confirmed targets |
| `src/storage.ts` and `src/backup.ts` | Transactions, migrations, backup validation and serialization |
| `src/main.tsx` | Route, active date, IndexedDB state, notifications and install prompt |
| `src/Presentation.tsx` | Shared icons and screen headings |
| `src/Today.tsx` | Today and the log sheet, in the first download |
| `src/History.tsx`, `src/Plan.tsx`, `src/Stats.tsx`, `src/Settings.tsx` | One screen each, loaded after Today is showing |
| `src/shared.tsx` | Form fields, set list, energy picker and segmented control used by several screens |
| `src/Motion.tsx` | Rolling numbers, progress ring and confetti |
| `src/useCloudSync.ts` | Loads the sync client on demand and reports its status |
| `src/StatsCharts.tsx` | Annual progress and training volume charts |
| `src/app.css` | Theme tokens and all styles |
| `scripts/sw.mjs` | Build-time shell precache generation |

The document groups settings, sets, plan snapshots, manual overrides and recovery check-ins under a revision. Updates take a synchronous transformation inside an IndexedDB read/write transaction. The UI renders committed data and uses form-local state until confirmation. Other tabs reload the document on change notification. Settings and plan transforms should spread the current document to retain existing records.

Set IDs identify individual entries. Logging stores a local day key and an ISO timestamp separately so travel and daylight saving transitions preserve the assigned workout day. Relative asset URLs permit GitHub Pages subpaths. Service worker caches contain app files only and are independent of IndexedDB.
