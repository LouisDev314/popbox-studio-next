import { expect, test } from './fixtures/mock-services';

test('the Filters drawer keeps keyboard focus and returns it to its button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/products');
  const filtersButton = page.getByRole('button', { name: /^Filters/ });
  const drawer = page.getByRole('dialog', { name: 'Filters' });
  const isFocusInDrawer = () => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));

  await expect(async () => {
    await filtersButton.press('Enter');
    await expect(drawer).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect.poll(isFocusInDrawer).toBe(true);
  for (let step = 0; step < 8; step += 1) await page.keyboard.press('Tab');
  expect(await isFocusInDrawer()).toBe(true);

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(filtersButton).toBeFocused();
});
