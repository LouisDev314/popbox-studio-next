import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/mock-services';

async function expectPanelBelowHeader(page: Page, name: string) {
  const panel = page.getByRole('dialog', { name });
  await expect(panel).toBeVisible();
  await expect.poll(async () => {
    const headerBox = await page.getByRole('banner').boundingBox();
    const panelBox = await panel.boundingBox();
    return headerBox && panelBox ? Math.abs(panelBox.y - headerBox.y - headerBox.height) : Infinity;
  }).toBeLessThan(1);
}

test('store menu and search open directly below the header without an announcement', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByLabel('Store announcement')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expectPanelBelowHeader(page, 'Store navigation menu');

  await page.getByRole('button', { name: 'Open search' }).click();
  await expectPanelBelowHeader(page, 'Search PopBox Studio products');
});

test('the open mobile menu follows a wrapping announcement as the viewport changes', async ({ page }) => {
  await page.setViewportSize({ width: 469, height: 844 });
  const message = 'New figures and Ichiban Kuji prizes have arrived. Shop the latest PopBox Studio collections and see what is new this week.';
  await page.route('**/api/v1/settings/store-banner', async (route) => {
    await route.fulfill({
      json: {
        status: 'success', code: 200, success: true,
        data: { enabled: true, items: [{ id: 'test-announcement', message, isActive: true, sortOrder: 0, linkHref: null }] },
      },
    });
  });
  await page.goto('/');
  await expect(page.getByLabel('Store announcement')).toHaveText(message);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expectPanelBelowHeader(page, 'Store navigation menu');
  const header = page.getByRole('banner');
  const heightBeforeResize = await header.evaluate((element) => element.getBoundingClientRect().height);

  await page.setViewportSize({ width: 900, height: 750 });
  await expect.poll(() => header.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThan(heightBeforeResize);
  await expectPanelBelowHeader(page, 'Store navigation menu');

  await page.setViewportSize({ width: 320, height: 600 });
  await expect.poll(() => header.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(heightBeforeResize);
  await expectPanelBelowHeader(page, 'Store navigation menu');
  const showAll = page.getByRole('dialog', { name: 'Store navigation menu' }).getByRole('link', { name: 'Show All' });
  await expect(showAll).toBeInViewport();
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(widths.page).toBe(widths.viewport);
  await showAll.click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole('dialog', { name: 'Store navigation menu' })).toBeHidden();
});
