import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { logPreset } from './navigation.ts'
import { basename, extname, resolve } from 'node:path'

for (const way of ['reopening', 'the Update button']) test(`static project subpath and service worker release by ${way} preserve local records`, async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'Desktop Chromium', 'One origin-scoped release test')
  const types: Record<string, string> = {
    '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
    '.webmanifest': 'application/manifest+json', '.html': 'text/html'
  }
  let update = false
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    if (!path.startsWith('/push-2027/')) { response.writeHead(404).end(); return }
    const file = path.endsWith('/') ? 'index.html' : basename(path)
    try {
      let body: string | Buffer = await readFile(resolve('dist', path.includes('/assets/') ? 'assets' : '', file))
      if (update && file === 'sw.js') body = body.toString().replace(/"([a-f0-9]{20})"/, '"release-test-v2"')
      if (update && file === 'index.html') body = body.toString().replace('</head>', '<meta name="release-test" content="v2"></head>')
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Local static server failed to start')
  const url = 'http://127.0.0.1:' + address.port + '/push-2027/'
  try {
    await page.clock.setFixedTime(new Date('2027-01-09T22:00:00Z'))
    await page.goto(url)
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await logPreset(page, 5)
    await expect(page.getByText('5 reps', { exact: true })).toBeVisible()
    update = true
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting))
    const button = page.getByRole('button', { name: 'Update', exact: true })
    await expect(button).toBeVisible()
    let upgraded = page
    if (way === 'reopening') {
      await page.close()
      upgraded = await context.newPage()
      await upgraded.clock.setFixedTime(new Date('2027-01-09T22:00:00Z'))
      await expect.poll(async () => {
        await upgraded.goto(url)
        return upgraded.locator('meta[name="release-test"]').count()
      }).toBe(1)
    } else {
      await button.click()
      await expect(page.locator('meta[name="release-test"]')).toHaveCount(1)
    }
    await upgraded.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await context.setOffline(true)
    await upgraded.reload()
    await expect(upgraded.getByText('5 reps', { exact: true })).toBeVisible()
    await upgraded.close()
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
