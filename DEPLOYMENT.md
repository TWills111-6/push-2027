# Deployment

The GitHub Pages workflow is manual. To publish from a GitHub repository with Pages available, push the source, select GitHub Actions in the repository's Pages settings, then run **Deploy PUSH 2027 to Pages**. The workflow runs unit tests, builds `dist` and publishes it. GitHub Pages is available for public repositories on GitHub Free. Build a static preview with `npm run build` and `npm run preview`.

The relative asset base, manifest scope, start URL and the service worker work together under a project subpath. Keep that deployed origin and path stable. Before moving, export a JSON backup and restore on the new host. IndexedDB is origin scoped and browsers can evict local data. App updates replace only scoped application caches. When a new version is waiting, the app shows an Update button that activates it and reloads. Closing all open instances and reopening does the same.

In Android Chrome, open the HTTPS URL while online, wait for the offline status in the footer, then use the app's install button if offered, or Chrome's menu and **Install app**. Open the installed app, then verify offline access with airplane mode. Run this on the physical device after the first deployment.

References

- [Vite static deployment](https://vite.dev/guide/static-deploy.html)
- [PWA installation](https://web.dev/learn/pwa/installation)
