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
  await openTool(page, 'Log sets')
  await expect(page.getByRole('button', { name: 'Save set', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321)
})

test('More holds the secondary tools, closes on Escape and follows links', async ({ page }) => {
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  const more = navigation.getByRole('button', { name: 'More', exact: true })
  await expect(navigation.getByRole('link')).toHaveCount(4)
  await more.click()
  await expect(navigation.getByRole('link')).toHaveCount(9)
  await page.keyboard.press('Escape')
  await expect(navigation.getByRole('link')).toHaveCount(4)
  await expect(more).toBeFocused()
  await more.click()
  await expect(navigation.getByRole('link', { name: 'Achievements' })).toBeInViewport()
  await navigation.getByRole('link', { name: 'Achievements' }).click()
  await expect(page.getByRole('heading', { name: 'Achievements', exact: true })).toBeVisible()
  await expect(more).toHaveAttribute('aria-expanded', 'false')
})
