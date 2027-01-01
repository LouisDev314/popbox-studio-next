import { test, expect } from './fixtures/mock-services';

const productId = '00000000-0000-4000-8000-000000000901';
const fileName = '2ddcc4a3-8e05-4e80-80bd-2fe4bdbde58f-sanrio-my-melody-garden-afternoon-tea-ita-bag.webp';

test('a long image file name stays inside the Media & Images card', async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('Email address').fill('admin@example.com');
  await page.getByLabel('Password').fill('admin-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.route(`**/api/v1/admin/products/${productId}`, (route) => route.fulfill({
    json: {
      code: 200,
      success: true,
      message: 'OK',
      data: {
        id: productId,
        name: 'Garden Afternoon Tea Ita Bag',
        slug: 'garden-afternoon-tea-ita-bag',
        description: null,
        status: 'draft',
        productType: 'kuji',
        priceCents: 8000,
        currency: 'CAD',
        sku: null,
        collections: [],
        tags: [],
        inventory: null,
        kujiPrizes: [],
        images: [{ id: 'image-1', storageKey: `products/${fileName}`, altText: null, sortOrder: 0, url: null }],
        createdAt: '2027-01-01T00:00:00.000Z',
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    },
  }));
  await page.goto(`/admin/products/${productId}`);

  const deleteButton = page.getByRole('button', { name: `Delete ${fileName}` });
  await deleteButton.scrollIntoViewIfNeeded();
  const uploadBox = await page.getByText('Drag files here or click to browse.').locator('xpath=ancestor::label/..').boundingBox();
  const deleteBox = await deleteButton.boundingBox();

  if (!uploadBox || !deleteBox) throw new Error('Unable to measure the Media & Images card.');
  expect(deleteBox.x + deleteBox.width).toBeLessThanOrEqual(uploadBox.x + uploadBox.width);
});
