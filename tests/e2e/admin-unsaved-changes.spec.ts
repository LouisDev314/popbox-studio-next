import { expect, test } from './fixtures/mock-services';

// Runs in a real browser because jsdom calls popstate listeners in a different order.
test('the Back button asks before unsaved product details are lost', async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('Email address').fill('admin@example.com');
  await page.getByLabel('Password').fill('admin-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/products');

  await page.locator('a[href="/admin/products/new"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/admin\/products\/new$/);
  const name = page.locator('#new-product-name');
  await name.fill('Half-finished figure');

  const messages: string[] = [];
  let shouldLeave = false;
  page.on('dialog', async (dialog) => {
    messages.push(dialog.message());
    await (shouldLeave ? dialog.accept() : dialog.dismiss());
  });

  await page.evaluate(() => window.history.back());
  await expect.poll(() => messages).toEqual(['You have unsaved changes. Leave without saving them?']);
  await expect(page).toHaveURL(/\/admin\/products\/new$/);
  await expect(name).toHaveValue('Half-finished figure');

  shouldLeave = true;
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(/\/admin\/products$/);
  expect(messages).toHaveLength(2);
});
