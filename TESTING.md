# Testing

Run with Node 24.12 or newer.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:browser
```

The Node suite covers challenge boundaries, ISO weeks, planning models, volume limits, overrides and recovery, annual shortfalls, statistics and streaks, migration of an existing IndexedDB document, concurrent updates, validation, duplicates, JSON round trips and CSV safety. The browser suite uses isolated Chromium contexts with a fixed 2027 clock and Australia/Sydney timezone. It exercises navigation, responsive reflow, chart tables, offline reload, real IndexedDB persistence, duplicate prevention, backups and installability metadata.

Before publishing, validate the installation on a physical Pixel 8. Install from Android Chrome at the final HTTPS origin. Launch from the home screen, toggle airplane mode, record a set, close and relaunch, then verify the set and a JSON export. A browser viewport and Chromium installability diagnostics do not exercise the Android launcher.

`tests/catchUp.test.ts` covers the missed-rep calculation: partial and missed days, equal shares, daily, weekly and monthly limits, ineligible days, repeat previews without compounding, removal, replanning, backups and sync with older app versions. `tests/optimizer.spec.ts` covers the preview, apply, reload and remove flow on Today, and the Stats range control. `tests/navigation.ts` opens secondary screens through More.

## Verified build

The production build and 48 Node tests passed on Windows. The Chromium suite passed 47 cases, with four skips where tests target a specific viewport or desktop-only release flow. It used a 393 x 873 Pixel 8-sized viewport, an 820 x 1180 tablet viewport and a desktop viewport. Backdated logging and edits, locked target moves, network-disconnected startup and a staged service worker upgrade under a project subpath were exercised. Chromium reported no installability errors. The JavaScript and CSS total about 106 kB compressed with gzip.

The release test stages a new shell and service worker locally. It verifies IndexedDB data survives activation and reloads offline. GitHub Pages deployment and installation from the Android Chrome menu have not been exercised.

## Visual design regression coverage

The browser suite checks skip-to-content focus, theme changes and persistence, narrow-screen layout, and access to secondary training tools from the mobile navigation, and saving and dismissing the quick-log sheet. The functional suite still exercises the same planning, logging, calendar and offline workflows with the redesigned interface. Use [DESIGN.md](DESIGN.md) for the presentation rules and [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md) for component ownership.
