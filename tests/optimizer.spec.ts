import { test, expect, type Page } from '@playwright/test'
import { logPreset } from './navigation.ts'

async function buildPlan(page: Page) {
  await page.goto('/#planner')
  await page.getByLabel('Daily start').fill('150')
  await page.getByLabel('Daily increase').fill('2')
  await page.getByLabel('Daily limit').fill('600')
  await page.getByLabel('Weekly limit').fill('3000')
  await page.getByRole('checkbox', { name: /reviewed the comparison/i }).check()
  await page.getByRole('button', { name: /confirm and apply plan/i }).click()
  await expect(page.getByText('Plan confirmed and saved.')).toBeVisible()
  await page.getByRole('link', { name: 'Today', exact: true }).click()
}

test('a missed day is previewed live, applied deliberately, kept stable and removable', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.setFixedTime(new Date('2027-01-10T22:00:00Z')) // Monday 11 January in Sydney
  await buildPlan(page)
  const optimizer = page.getByRole('region', { name: 'Plan optimizer' })
  const days = optimizer.getByRole('table', { name: 'Next training days' })
  await expect(optimizer.getByRole('heading', { name: 'On plan' })).toBeVisible()
  await optimizer.getByRole('button', { name: 'Details' }).click()
  await expect(days.getByRole('row', { name: 'Tue, Jan 12 152 +2' })).toBeVisible()

  await page.clock.setFixedTime(new Date('2027-01-11T22:00:00Z'))
  await page.reload()
  await expect(optimizer.getByText('150 reps to make up')).toBeVisible()
  await expect(days).toHaveCount(0)
  await optimizer.getByRole('button', { name: 'Fix it' }).click()
  await expect(days.getByRole('row', { name: 'Thu, Jan 14 154 +2 +1 155' })).toBeVisible()
  // The preview alone changes nothing.
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('154')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('154')
  await optimizer.getByRole('button', { name: 'Fix it' }).click()

  await optimizer.getByRole('button', { name: 'Add to plan' }).click()
  await expect(optimizer.getByText('Saved in your plan', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('155')
  await page.reload()
  await optimizer.getByRole('button', { name: 'Details' }).click()
  await expect(days.getByRole('row', { name: 'Thu, Jan 14 154 +2 +1 155' })).toBeVisible()
  await expect(optimizer.getByRole('button', { name: /add to plan|update plan/i })).toHaveCount(0)

  await optimizer.getByText('See the full breakdown').click()
  await expect(optimizer.getByRole('table', { name: 'Missed days' }).getByRole('row', { name: 'Mon, Jan 11 150 0 150' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)

  await optimizer.getByRole('button', { name: 'Remove added reps' }).click()
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('154')
  await expect(optimizer.getByRole('button', { name: 'Add to plan' })).toBeVisible()
  expect(errors).toEqual([])
})

test('partial sessions and repaid reps update the preview without a reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-10T22:00:00Z'))
  await buildPlan(page)
  await page.clock.setFixedTime(new Date('2027-01-11T22:00:00Z'))
  await page.reload()
  const optimizer = page.getByRole('region', { name: 'Plan optimizer' })
  await expect(optimizer.getByText('150 reps to make up')).toBeVisible()
  await page.getByRole('button', { name: 'Monday, January 11' }).click()
  await logPreset(page, 20)
  await expect(optimizer.getByText('130 reps to make up')).toBeVisible()
})

test('stats charts switch range and keep exact values', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-10T22:00:00Z'))
  await page.goto('/')
  await logPreset(page, 20)
  await page.getByRole('link', { name: 'Analytics', exact: true }).click()
  await page.getByRole('button', { name: 'Volume', exact: true }).click()
  const volume = page.getByRole('region', { name: 'Training volume' })
  await volume.getByText('View volume data').click()
  const table = volume.getByRole('table', { name: 'Training volume values' })
  await expect(table.getByRole('row', { name: '2027-W02 20 0' })).toBeVisible()
  await volume.getByRole('button', { name: '14 days' }).click()
  await expect(table.getByRole('row', { name: '2027-01-11 20 0' })).toBeVisible()
  await volume.getByRole('button', { name: '12 months' }).click()
  await expect(table.getByRole('row')).toHaveCount(13)
  await expect(volume.getByText('This month: 20 of 0 planned reps.')).toBeVisible()
})
