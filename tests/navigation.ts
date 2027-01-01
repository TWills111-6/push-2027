import { expect, type Page } from '@playwright/test'

/** Open a screen from the main navigation. */
export async function openTool(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true }).click()
}
/** Log a preset amount from the sheet, the way a person does. */
export async function logPreset(page: Page, reps: number) {
  await page.getByRole('button', { name: 'Open quick log' }).click()
  const sheet = page.getByRole('dialog', { name: 'Log set' })
  await sheet.getByRole('button', { name: `Log ${reps} reps`, exact: true }).click()
  await expect(sheet).toHaveCount(0)
}
