# Claude handoff

The product and design references are [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md). The app uses a Liquid Glass-inspired visual system for navigation and selected surfaces. Keep interactive and data-heavy regions readable in light and dark themes, including with transparency or motion reduced.

Presentation starts in `src/main.tsx` for navigation and the shell, `src/Presentation.tsx` for icons and headings, `src/Training.tsx` for logging, goals, calendar and planner, and `src/Reports.tsx` for analytics, milestones, settings and backups. The shared visual tokens and layout live in `src/styles.css` and `src/training.css`. Keep chart data tables available and preserve labelled forms, touch targets, keyboard focus and live feedback.

Screen props supply a committed `Data` snapshot, today's local key, the selected date, date selection, a transaction-backed `save` callback and navigation. The planner keeps draft inputs separate from the confirmed schedule. Continue to check the document revision before replacing a plan. Preserve explicit confirmation for destructive actions.

Keep `Data.catchUp` in step with `Data.plan`: change targets through `src/catchUp.ts` and `src/planner.ts`. Preserve the interfaces and data invariants in `src/types.ts`, `src/dates.ts`, `src/planner.ts`, `src/analytics.ts`, `src/storage.ts` and `src/backup.ts`. Follow [Testing](TESTING.md) when changing the UI. The app has one local browser profile and origin per data store. Backups are user-managed and projections depend on future activity. Browser install UX depends on browser eligibility.
