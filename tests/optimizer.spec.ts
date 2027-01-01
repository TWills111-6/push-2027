import { test, expect, type Page } from '@playwright/test'

async function buildPlan(page: Page) {
  await page.goto('/#planner')
  await page.getByLabel('Training model').selectOption('linear')
  await page.getByLabel(/starting baseline/i).fill('150')
  await page.getByLabel(/daily build increment/i).fill('2')
  await page.getByLabel(/daily limit/i).fill('600')
  await page.getByLabel(/weekly limit/i).fill('3000')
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
  await expect(optimizer.getByText('You are on plan')).toBeVisible()
  await expect(days.getByRole('row', { name: 'Tue, Jan 12 152 +2' })).toBeVisible()

  await page.clock.setFixedTime(new Date('2027-01-11T22:00:00Z'))
  await page.reload()
  await expect(optimizer.getByText('150 reps to make up')).toBeVisible()
  await expect(days.getByRole('row', { name: 'Thu, Jan 14 154 +2 +1 155' })).toBeVisible()
  // The preview alone changes nothing.
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('154')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('154')

  await optimizer.getByRole('button', { name: 'Add to plan' }).click()
  await expect(optimizer.getByText('Saved in your plan', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thursday, January 14' })).toContainText('155')
  await page.reload()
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
  await page.getByRole('button', { name: '+20 reps', exact: true }).click()
  await expect(optimizer.getByText('130 reps to make up')).toBeVisible()
})

test('stats charts switch range and keep exact values', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-10T22:00:00Z'))
  await page.goto('/')
  await page.getByRole('button', { name: '+20 reps', exact: true }).click()
  await page.getByRole('link', { name: 'Analytics', exact: true }).click()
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
