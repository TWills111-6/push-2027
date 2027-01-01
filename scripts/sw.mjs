import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const files = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'maskable-512.png',
  ...(await readdir('dist/assets')).sort().map(name => 'assets/' + name)]
const digest = createHash('sha256')
for (const name of files) digest.update(await readFile('dist/' + name))
digest.update(await readFile(new URL(import.meta.url)))
const version = digest.digest('hex').slice(0, 20)
await writeFile('dist/sw.js', `
const prefix = 'push-2027-shell-' + self.registration.scope + ':'
const cacheName = prefix + ${JSON.stringify(version)}
const files = ${JSON.stringify(files)}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(file =>
    new Request(new URL(file, self.registration.scope), { cache: 'reload' })
  ))))
})
self.addEventListener('message', event => { if (event.data === 'activate') self.skipWaiting() })
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))
  )).then(() => self.clients.claim()))
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (!url.href.startsWith(self.registration.scope)) return
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(new URL('index.html', self.registration.scope))) || fetch(event.request)
    ))
  } else if (files.some(file => new URL(file, self.registration.scope).href === url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(url, { ignoreVary: true })) || fetch(event.request)
    ))
  }
})
`)
await writeFile('dist/.nojekyll', '')
