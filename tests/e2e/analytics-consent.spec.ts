import { expect, test } from './fixtures/mock-services';

const isAnalyticsEnabled = Boolean(
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
  && process.env.NEXT_PUBLIC_GA_DEBUG === 'true',
);

test.describe('analytics consent hydration', () => {
  test.skip(!isAnalyticsEnabled, 'Run with Google Analytics enabled to mount the consent component.');

  for (const consent of ['accepted', 'declined'] as const) {
    test(`does not flash the banner on a hard refresh with ${consent} consent`, async ({ page }) => {
      await page.route('https://www.googletagmanager.com/**', async (route) => {
        await route.fulfill({ body: '', contentType: 'text/javascript' });
      });
      await page.addInitScript((storedConsent) => {
        window.localStorage.setItem('popbox_analytics_consent', storedConsent);

        const consentWindow = window as typeof window & { __consentBannerSeen?: boolean };
        consentWindow.__consentBannerSeen = false;

        const detectBanner = () => {
          if (document.querySelector('[aria-label="Analytics cookie preferences"]')) {
            consentWindow.__consentBannerSeen = true;
          }
        };

        new MutationObserver(detectBanner).observe(document, { childList: true, subtree: true });
        detectBanner();
      }, consent);

      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Analytics cookie preferences' })).toHaveCount(0);
      expect(await page.evaluate(() => (window as typeof window & { __consentBannerSeen?: boolean }).__consentBannerSeen)).toBe(false);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('main')).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Analytics cookie preferences' })).toHaveCount(0);
      expect(await page.evaluate(() => (window as typeof window & { __consentBannerSeen?: boolean }).__consentBannerSeen)).toBe(false);
    });
  }

  test('saves the link that brought the shopper only after they accept', async ({ page }) => {
    await page.route('https://www.googletagmanager.com/**', async (route) => {
      await route.fulfill({ body: '', contentType: 'text/javascript' });
    });
    const readSource = () => page.evaluate(() => (
      JSON.parse(window.localStorage.getItem('popbox_visit_source') ?? 'null')?.value ?? null
    ));

    await page.goto('/?utm_source=tiktok&utm_medium=social&utm_campaign=bio');
    const banner = page.getByRole('dialog', { name: 'Analytics cookie preferences' });
    await expect(banner).toBeVisible();
    expect(await readSource()).toBeNull();

    await banner.getByRole('button', { name: 'Accept' }).click();
    await expect.poll(readSource).toMatchObject({ source: 'tiktok', campaign: 'bio' });

    await page.goto('/products');
    await expect(page.locator('main')).toBeVisible();
    expect(await readSource()).toMatchObject({ source: 'tiktok', campaign: 'bio' });
  });

  test('keeps the phone Add to Cart bar clear while the banner waits for an answer', async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'The bar shows on phones and tablets only.');

    await page.goto('/products/first-featured-figure');
    const banner = page.getByRole('dialog', { name: 'Analytics cookie preferences' });
    const bar = page.getByTestId('sticky-add-to-cart');
    await expect(banner).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(bar).toBeVisible();

    // Polled, because the bar slides in.
    await expect.poll(async () => {
      const [bannerBox, barBox] = await Promise.all([banner.boundingBox(), bar.boundingBox()]);
      return bannerBox && barBox ? barBox.y - (bannerBox.y + bannerBox.height) : null;
    }).toBeGreaterThanOrEqual(0);

    await bar.getByRole('button', { name: /^Add to Cart/ }).click();
    await expect(banner).toBeVisible();
  });
});
