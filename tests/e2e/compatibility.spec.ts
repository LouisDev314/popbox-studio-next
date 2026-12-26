import { expect, test } from './fixtures/mock-services';

test('Kuji prizes hydrate and open without Array.prototype.toSorted', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(Array.prototype, 'toSorted', {
      configurable: true,
      value: undefined,
      writable: true,
    });
  });

  await page.goto('/products/second-featured-kuji');
  await expect(page.getByRole('heading', { name: 'Prizes List', exact: true })).toBeVisible();
  // Last One first, then one grid in tier order, with prize codes sorted by number: A2 before A10.
  const prizes = page.getByRole('button', { name: /(Second Prize|Tenth Prize|Last One Bonus)/ });
  await expect(prizes).toHaveText([/Last One Bonus/, /Second Prize/, /Tenth Prize/]);
  await prizes.filter({ hasText: 'Second Prize' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('heading', { name: /Second Prize/ })).toBeVisible();
  expect(errors).toEqual([]);
});
