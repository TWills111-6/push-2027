import { expect, test } from '@playwright/test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { build } from 'vite'

// The normal test build has no account service, so this one is built against a stand-in.
const service = 'https://stand-in.example'
let folder: string, server: Server, url: string
test.beforeAll(async () => {
  process.env.VITE_PUSH_SUPABASE_URL = service
  process.env.VITE_PUSH_SUPABASE_KEY = 'test'
  folder = await mkdtemp(join(tmpdir(), 'push-sign-in-'))
  await build({ logLevel: 'error', build: { outDir: folder, emptyOutDir: true } })
  const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }
  server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    try {
      const body = await readFile(join(folder, path === '/' ? 'index.html' : path))
      response.writeHead(200, { 'Content-Type': types[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body)
    } catch { response.writeHead(404).end() }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Local static server failed to start')
  url = `http://127.0.0.1:${address.port}/`
})
test.afterAll(async () => {
  delete process.env.VITE_PUSH_SUPABASE_URL
  delete process.env.VITE_PUSH_SUPABASE_KEY
  await new Promise(resolve => server.close(resolve))
  await rm(folder, { recursive: true, force: true })
})

test('signing in comes before the app, and only once', async ({ page, context }, testInfo) => {
  let ended = false
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const session = (seconds: number) => {
    const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', email: 'a@example.com', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' }
    const expires_at = Math.floor(Date.now() / 1000) + seconds
    return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp: expires_at })}.c2ln`, refresh_token: 'refresh', token_type: 'bearer', expires_in: seconds, expires_at, user }
  }
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await context.route(service + '/**', async route => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.url().includes('/token')) {
      const good = request.url().includes('refresh_token') ? !ended : request.postDataJSON().password === 'right-password'
      return route.fulfill({ status: good ? 200 : 400, headers, json: good ? session(3600) : { code: 400, error_code: ended ? 'refresh_token_not_found' : 'invalid_credentials', msg: 'Invalid login credentials' } })
    }
    return route.fulfill({ status: 200, headers, json: request.method() === 'GET' ? [] : { version: 1 } })
  })
  const title = page.getByRole('heading', { name: 'Sign in to start' }), app = page.getByRole('button', { name: 'Open quick log' })
  await page.goto(url + '#settings')
  await expect(title).toBeVisible()
  await expect(app).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(title).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('sign-in.png') })
  await page.getByLabel('Email').fill('a@example.com')
  await page.getByLabel('Password').fill('wrong-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Invalid login credentials')).toBeVisible()
  await page.getByLabel('Password').fill('right-password')
  await page.getByLabel('Password').press('Enter')
  await expect(app).toBeVisible()
  await page.reload()
  await expect(app).toBeVisible()
  await expect(title).toHaveCount(0)

  // An expired sign-in with no connection still opens the app.
  const key = 'sb-stand-in-auth-token'
  const expire = () => page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, JSON.stringify(session(-60))])
  await expire()
  await context.route(service + '/**', route => route.abort())
  await page.reload()
  await expect(app).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(app).toBeVisible()

  // One the service has ended goes back to the sign-in screen.
  await context.unroute(service + '/**')
  ended = true
  await context.route(service + '/**', route => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers })
    : route.fulfill({ status: 400, headers, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }))
  await expire()
  await page.reload()
  await expect(title).toBeVisible()
})
