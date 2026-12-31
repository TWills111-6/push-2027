# PUSH 2027

Track push-up sets throughout 2027, build and preview a plan within your own training limits, and keep a local backup. The default annual aspiration is 100,000. Set your baseline, daily and weekly limits, and rest preferences in Planner before confirming a schedule. Milestones are tracking benchmarks. Set the training boundaries you want the app to enforce.

Use Node 24.12 or newer and npm.

```powershell
cd C:\Users\thoma\push-2027
npm.cmd ci
npm.cmd run dev
```

For an installable, offline-capable local build, run `npm.cmd run build` and then `npm.cmd run preview`. Open the address Vite prints. Dev mode omits the service worker.

- [Product brief](PRODUCT.md)
- [Design system](DESIGN.md)
- [Implementation plan](IMPLEMENTATION_PLAN.md)
- [Architecture](ARCHITECTURE.md)
- [Algorithms](ALGORITHMS.md)
- [Testing](TESTING.md)
- [Deployment](DEPLOYMENT.md)
- [Cross-device sync](SYNC.md)
- [Claude handoff](CLAUDE_HANDOFF.md)

Data lives in the browser profile and origin. Export a full JSON backup in Backups and save it separately. CSV is for reviewing workout sets in a spreadsheet.
