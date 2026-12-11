import { test, expect } from './fixtures/mock-services';

for (const viewport of [{ width: 820, height: 1180 }, { width: 1180, height: 820 }]) {
  test(`event drawing recovers and clears on an iPad-sized viewport ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    let unlocked = false;
    let paid = false;
    let revealed = false;
    let closed = false;
    let confirmations = 0;
    const confirmation = Promise.withResolvers<void>();
    const reveal = Promise.withResolvers<void>();
    const singleTicket = viewport.height > viewport.width;
    const publicId = 'PBX-CONVENTION';
    const ticket = {
      id: 'db4969b0-2284-4fcd-a76d-f72e3c0137f1',
      ticketNumber: 'tkt_convention',
      revealedAt: null,
      voidedAt: null,
      voidReason: null,
      prize: null,
      kujiProduct: { id: 'kuji-set', name: 'Holiday Kuji', slug: 'holiday-kuji', imageUrl: null, imageAltText: null },
      createdAt: '2026-11-01T18:00:00.000Z',
    };
    const prize = { id: 'prize', prizeCode: 'C', prizeTier: 'C', name: 'Holiday prize', description: null, imageUrl: null };
    const draw = () => {
      const revealedTicket = { ...ticket, revealedAt: ticket.createdAt, prize };
      return {
        publicId,
        completedAt: revealed ? ticket.createdAt : null,
        includesLastOnePrize: false,
        tickets: [revealed ? revealedTicket : ticket],
        revealed: revealed ? [revealedTicket] : [],
        unrevealed: revealed ? [] : [ticket],
        counts: { total: 1, revealed: revealed ? 1 : 0, unrevealed: revealed ? 0 : 1 },
      };
    };

    await page.route('**/api/v1/event/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace('/api/v1/event', '');
      const ok = (data: unknown) => route.fulfill({ json: { code: 200, success: true, status: 'success', data } });
      if (path === '/session') {
        unlocked = true;
        return ok(null);
      }
      if (!unlocked) return route.fulfill({ status: 401, json: { code: 401, success: false, message: 'Unlock Event Mode' } });
      if (path === '/catalog') return ok({ name: 'Rakku-Con', products: [{
        ...ticket.kujiProduct, productType: 'kuji', status: 'active', priceCents: 1500, currency: 'CAD',
        images: [], kujiPrizes: [{ ...prize, remainingQuantity: 1, initialQuantity: 1, sortOrder: 0 }],
        inventory: { onHand: 1, reserved: 0, available: 1, lowStockThreshold: 0 },
      }] });
      if (path === '/draw' && route.request().method() === 'POST') {
        confirmations += 1;
        expect(route.request().postDataJSON()).toMatchObject({
          quantity: 1, displayedTotalCents: 1500, paymentMethod: 'square', pin: '0812',
        });
        await confirmation.promise;
        paid = true;
        return route.abort('failed');
      }
      if (path === '/draw/reveal') {
        const body = route.request().postDataJSON();
        expect(body).toEqual(singleTicket ? { publicId, ticketId: ticket.id } : { publicId });
        await reveal.promise;
        revealed = true;
        return ok(draw());
      }
      if (path === '/draw/next') {
        closed = true;
        return ok(null);
      }
      if (url.searchParams.has('publicId') && closed) {
        return route.fulfill({ status: 404, json: { code: 404, success: false, message: 'Drawing not found' } });
      }
      return ok(paid && !closed ? draw() : null);
    });

    await page.goto('/event');
    await page.getByLabel('Event password').fill('kuji2026');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByRole('link', { name: /Holiday Kuji/ }).click();
    await page.getByLabel('Payment received via').selectOption('square');
    const pinInput = page.getByLabel('Staff PIN');
    await expect(pinInput).toHaveAttribute('type', 'text');
    await expect(pinInput).toHaveAttribute('autocomplete', 'off');
    await expect(pinInput).toHaveCSS('-webkit-text-security', 'disc');
    await pinInput.fill('0812');
    await page.getByRole('button', { name: 'Start Drawing' }).click();
    await expect(page.getByRole('button', { name: 'preparing draws' })).toBeDisabled();
    confirmation.resolve();
    await expect(page).toHaveURL(`/event/draw/${publicId}`);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your Tickets' })).toBeVisible();
    await expect(page.getByText('Holiday prize')).toHaveCount(0);
    await page.getByRole('button', { name: singleTicket ? 'Reveal ticket for Holiday Kuji' : 'Reveal All' }).click();
    const revealVideo = page.getByTestId('kuji-reveal-video');
    const variant = singleTicket ? 'mobile' : 'desktop';
    await expect(revealVideo).toHaveAttribute('data-reveal-variant', variant);
    await expect(revealVideo).toHaveAttribute('src', `/kuji-reveal-${variant}.mp4`);
    await revealVideo.dispatchEvent('ended');
    await expect(page.getByText(singleTicket ? 'Preparing your result' : 'Preparing your results', { exact: true })).toBeVisible();
    reveal.resolve();
    await expect(page.getByText('Holiday prize')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Congratulations' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Next Customer' }).click();
    await expect(page).toHaveURL('/event');
    await expect(page.getByRole('heading', { name: 'Rakku-Con' })).toBeVisible();
    await page.goto(`/event/draw/${publicId}`);
    await expect(page.getByText('This drawing is unavailable.')).toBeVisible();
    await expect(page.getByText('Holiday prize')).toHaveCount(0);
    expect(confirmations).toBe(1);
  });
}
