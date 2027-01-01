import type { Page } from '@playwright/test'

/** Open a screen from the main navigation, through More when it is a secondary tool. */
export async function openTool(page: Page, name: string) {
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  const link = navigation.getByRole('link', { name, exact: true })
  if (!await link.isVisible()) await navigation.getByRole('button', { name: 'More', exact: true }).click()
  await link.click()
}
