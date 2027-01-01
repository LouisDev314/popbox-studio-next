import { expect, test } from './fixtures/mock-services';

test('desktop recommendations show all four products without cropping the last', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones and tablets scroll this row on purpose.');
  await page.goto('/products/first-featured-figure');

  const carousel = page.getByRole('region', { name: 'Recommended products' });
  await expect(carousel.getByTestId('product-card')).toHaveCount(4);

  for (const width of [1024, 1280, 1536, 1920, 2400, 2560, 3840]) {
    await page.setViewportSize({ width, height: 1000 });
    const { scrollWidth, clientWidth } = await carousel.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(scrollWidth, `row overflow at ${width}px`).toBeLessThanOrEqual(clientWidth);
  }

  await carousel.scrollIntoViewIfNeeded();
});
