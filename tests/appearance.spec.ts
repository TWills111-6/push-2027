import { expect, test } from '@playwright/test'
import { openTool } from './navigation.ts'

test('keyboard navigation and appearance preference remain usable after redesign', async ({ page }) => {
  await page.goto('/')
  const skip = page.getByRole('link', { name: /skip to content/i })
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()

  await openTool(page, 'Settings')
  const appearance = page.getByRole('combobox', { name: /appearance/i })
  await appearance.selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(appearance).toHaveValue('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await appearance.selectOption('light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('320px view has no horizontal page overflow and keeps the logging action reachable', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'Pixel 8 viewport', 'Narrow reflow case')
  await page.setViewportSize({ width: 320, height: 760 })
  await page.clock.setFixedTime(new Date('2027-07-01T00:00:00Z'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Add set', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save set', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321)
})

test('links to screens that were merged still open the right place', async ({ page }) => {
  for (const [hash, heading] of [['goal', 'Plan'], ['achievements', 'Stats'], ['backup', 'Settings'], ['log', 'Today']]) {
    await page.goto('/#' + hash)
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link')).toHaveCount(5)
})
