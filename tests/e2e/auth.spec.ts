import type { Locator } from '@playwright/test';
import { test, expect } from './fixtures/mock-services';

async function getRequiredBoundingBox(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  if (!box) throw new Error('Expected a visible element with a bounding box.');
  return box;
}

test('account header hydrates into the signed-out control without console errors', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto('/');
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('link', { name: 'Sign in / Create account' })).toBeVisible();
  } else {
    await expect(page.getByRole('link', { name: 'Sign in or create an account' })).toBeVisible();
  }
  expect(consoleErrors).toEqual([]);
});

test('sign-in keeps Google first and exposes accessible password visibility', async ({ page }) => {
  await page.goto('/account/sign-in');
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
  const googleButton = page.getByRole('button', { name: 'Continue with Google' });
  await expect(googleButton).toBeVisible();
  await expect(page.getByText('or', { exact: true })).toBeVisible();
  const password = page.locator('#sign-in-password');
  const forgotPassword = page.getByRole('link', { name: 'Forgot password?' });
  const googleBox = await getRequiredBoundingBox(googleButton);
  const loginBox = await getRequiredBoundingBox(page.getByRole('button', { name: 'Sign in' }));
  const dividerBox = await getRequiredBoundingBox(page.getByText('or', { exact: true }));
  const emailBox = await getRequiredBoundingBox(page.getByLabel('Email'));
  expect(googleBox.y).toBeLessThan(dividerBox.y);
  expect(dividerBox.y).toBeLessThan(emailBox.y);
  expect(googleBox.y).toBeLessThan(emailBox.y);
  expect(googleBox.width).toBe(loginBox.width);
  const passwordBox = await getRequiredBoundingBox(password);
  const forgotPasswordBox = await getRequiredBoundingBox(forgotPassword);
  expect(forgotPasswordBox.y).toBeGreaterThan(passwordBox.y + passwordBox.height);
  expect(Math.abs(
    forgotPasswordBox.x + forgotPasswordBox.width - (passwordBox.x + passwordBox.width),
  )).toBeLessThan(1);
  await expect(forgotPassword).toHaveAttribute('href', '/account/forgot-password?next=%2Faccount');
  await expect(googleButton).toHaveAttribute('data-google-shape', 'pill');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
});

test('Google GIS keeps the nonce-bound session flow through logout and login again', async ({ page, authMock }, testInfo) => {
  authMock.reset();
  await page.goto('/account/sign-in?next=%2Faccount');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  const storefrontOrigin = new URL(page.url()).origin;
  const googleConfiguration = await page.evaluate(() => (
    window as Window & { __googleIdentityConfiguration?: Record<string, unknown> }
  ).__googleIdentityConfiguration);

  expect(googleConfiguration).not.toHaveProperty('use_fedcm_for_button');

  await page.getByRole('button', { name: 'Continue with Google' }).click();

  await expect(page).toHaveURL(/\/account$/);
  expect(new URL(page.url()).origin).toBe(storefrontOrigin);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  expect(authMock.googleNonceValidated).toBe(true);
  expect(authMock.profileRequests).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();

  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('dialog', { name: 'Store navigation menu' })
      .getByRole('button', { name: 'Sign Out' })
      .click();
  } else {
    await page.getByRole('button', { name: 'Open account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  }
  // Leaving before sign-out finishes would keep the session.
  await page.waitForURL(/\/account\/sign-in/);

  await page.goto('/account/sign-in?next=%2Faccount');
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
});

test('sign-in names empty fields on submit and keeps every other failure generic, without native browser validation', async ({ page }) => {
  await page.goto('/account/sign-in');
  const form = page.locator('form[novalidate]');
  const email = page.getByLabel('Email');
  const password = page.getByLabel('Password', { exact: true });
  await expect(form).toHaveAttribute('novalidate', '');
  await expect(email).not.toHaveAttribute('required', '');
  await email.focus();
  await email.blur();
  await expect(page.getByText('Email is required.')).toHaveCount(0);
  await email.fill('not-an-email');
  await password.fill('x');
  await password.blur();
  await expect(page.getByText('Enter a valid email address.')).toHaveCount(0);
  await expect(page.getByText(/Password must/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-form-error')).toHaveText('Incorrect email or password.');

  await email.fill('');
  await password.fill('');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-email-error')).toHaveText('Email is required.');
  await expect(page.locator('#sign-in-password-error')).toHaveText('Password is required.');
  await expect(page.locator('#sign-in-form-error')).toHaveCount(0);
  await expect(email).toBeFocused();
});

test('all normal credential failures have one private error and raw provider text stays hidden', async ({ page }) => {
  for (const [email, password] of [
    ['unknown@example.com', 'wrong'],
    ['confirmed@example.com', 'wrong'],
    ['unconfirmed@example.com', 'valid123'],
  ]) {
    await page.goto('/account/sign-in');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('#sign-in-form-error')).toHaveText('Incorrect email or password.');
    await expect(page.getByText(/Invalid login credentials|Email not confirmed|User not found/)).toHaveCount(0);
  }
});

test('clear service failures use the availability message', async ({ page }) => {
  await page.goto('/account/sign-in');
  await page.getByLabel('Email').fill('service@example.com');
  await page.getByLabel('Password', { exact: true }).fill('x');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-form-error')).toHaveText('Unable to sign in right now. Please try again.');
  await expect(page.getByText('raw upstream outage detail')).toHaveCount(0);
});

test('sign-up has one password input and a live password checklist', async ({ page }) => {
  await page.goto('/account/sign-up');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(1);
  await expect(page.getByLabel(/confirm password/i)).toHaveCount(0);
  const checklist = page.getByRole('list', { name: 'Password requirements' });
  const minimum = checklist.getByText('At least 8 characters').locator('..');
  const letter = checklist.getByText('Contains a letter').locator('..');
  const number = checklist.getByText('Contains a number').locator('..');
  await expect(minimum).toHaveAttribute('data-state', 'unmet');
  const password = page.locator('#sign-up-password');
  await password.fill('abcdefgh');
  await expect(minimum).toHaveAttribute('data-state', 'met');
  await expect(letter).toHaveAttribute('data-state', 'met');
  await expect(number).toHaveAttribute('data-state', 'unmet');
  await password.fill('abcdefgh1');
  await expect(number).toHaveAttribute('data-state', 'met');
});

test('auth pages do not overflow compact mobile widths', async ({ page }) => {
  for (const width of [320, 375, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/account/sign-up');
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(hasOverflow).toBe(false);
  }
});

test('callback shows a safe error without reflecting query values', async ({ page }) => {
  await page.goto('/auth/callback?error_description=secret-provider-detail');
  await expect(page.getByText('This sign-in link is invalid or expired.')).toBeVisible();
  await expect(page.getByText('secret-provider-detail')).toHaveCount(0);
});

test('signup confirmation callback reconciles the customer and restores the protected next route', async ({ page, authMock }, testInfo) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  authMock.reset();

  await page.goto('/account/sign-up?next=%2Faccount%2Forders');
  await page.getByLabel('Email').fill('confirmed@example.com');
  await page.getByLabel('Password', { exact: true }).fill('valid123');
  await page.getByRole('button', { name: 'Sign up' }).click();

  await expect(page).toHaveURL(/\/account\/check-email\?next=%2Faccount%2Forders$/);
  await expect(page.getByText('Open the email to activate your account.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Check Your Email' })).toBeVisible();

  await page.goto('/auth/callback?code=confirmed-code&next=%2Faccount%2Forders');
  await expect(page).toHaveURL(/\/account\/orders$/);
  await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
  await expect(page.getByText('Open the email to activate your account.')).toHaveCount(0);
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('link', { name: 'My Orders' })).toBeVisible();
    await page.keyboard.press('Escape');
  } else {
    await expect(page.getByRole('button', { name: 'Open account menu' })).toBeVisible();
  }
  expect(authMock.profileRequests).toBeGreaterThanOrEqual(2);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('link', { name: 'My Orders' })).toBeVisible();
    await page.keyboard.press('Escape');
  } else {
    await expect(page.getByRole('button', { name: 'Open account menu' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Open search' }).click();
  await expect(page.getByRole('dialog', { name: 'Search PopBox Studio products' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(consoleErrors).toEqual([]);
});

// The Supabase Auth email buttons open /auth/confirm with the template values unencoded:
// token_hash={{ .TokenHash }}&type=<type>&redirect_to={{ .RedirectTo }}.
const confirmLink = (tokenHash: string, type: string, next: string) =>
  `/auth/confirm?token_hash=${tokenHash}&type=${type}&redirect_to=https://www.popboxstudio.com/auth/callback?next=${encodeURIComponent(next)}`;

test('sign-up email link confirms on another device only after a click', async ({ page, authMock }) => {
  authMock.reset();
  await page.goto(confirmLink('valid-signup-hash', 'email', '/account/orders'));

  await expect(page.getByRole('heading', { name: 'Confirm Your Email' })).toBeVisible();
  expect(authMock.verifyRequests).toEqual([]);

  await page.getByRole('button', { name: 'Confirm Email' }).click();
  await expect(page).toHaveURL(/\/account\/orders$/);
  await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
  expect(authMock.verifyRequests).toEqual([{ tokenHash: 'valid-signup-hash', type: 'email' }]);
});

test('password reset email link updates the password and keeps the customer signed in', async ({ page, authMock }) => {
  authMock.reset();
  await page.goto(confirmLink('valid-recovery-hash', 'recovery', '/account/reset-password'));

  await expect(page.getByRole('heading', { name: 'Reset Your Password' })).toBeVisible();
  expect(authMock.verifyRequests).toEqual([]);
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/\/account\/reset-password$/);
  await page.getByLabel('New Password').fill('valid123');
  await page.getByRole('button', { name: 'Update Password' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText('Your password has been updated.')).toBeVisible();
  expect(authMock.verifyRequests).toEqual([{ tokenHash: 'valid-recovery-hash', type: 'recovery' }]);
  expect(authMock.passwordUpdates).toBe(1);
});

test('an expired email link shows a safe error and a way to request a new one', async ({ page, authMock }) => {
  authMock.reset();
  await page.goto(confirmLink('expired-hash', 'recovery', '/account/reset-password'));
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('This link is invalid or expired.')).toBeVisible();
  await expect(page.getByText('raw token has expired detail')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Request a New Link' })).toHaveAttribute('href', '/account/forgot-password');
});

test('a malformed email link never calls Supabase', async ({ page, authMock }) => {
  authMock.reset();
  await page.goto('/auth/confirm?token_hash=valid-hash&type=signup');

  await expect(page.getByText('This link is invalid or expired.')).toBeVisible();
  expect(authMock.verifyRequests).toEqual([]);
});

test('a successful callback cannot restore an external next destination', async ({ page }) => {
  await page.goto('/account/sign-up');
  const expectedOrigin = new URL(page.url()).origin;
  await page.getByLabel('Email').fill('confirmed@example.com');
  await page.getByLabel('Password', { exact: true }).fill('valid123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.goto('/auth/callback?code=confirmed-code&next=https%3A%2F%2Fevil.example');

  await expect(page).toHaveURL(/\/account$/);
  expect(new URL(page.url()).origin).toBe(expectedOrigin);
});

test.describe('before the app code loads', () => {
  // A slow connection: the page and its inline scripts are there, the bundles that handle submits are not.
  test.beforeEach(async ({ page }) => {
    await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  });

  for (const { path, button, hasPassword } of [
    { path: '/account/sign-in', button: 'Sign in', hasPassword: true },
    { path: '/account/sign-up', button: 'Sign up', hasPassword: true },
    { path: '/account/forgot-password', button: 'Send Reset Link', hasPassword: false },
  ]) {
    test(`submitting ${path} keeps credentials out of the URL`, async ({ page }) => {
      await page.goto(`${path}?next=%2Faccount%2Forders`);
      await page.getByLabel('Email').fill('confirmed@example.com');
      if (hasPassword) {
        await page.getByLabel('Password', { exact: true }).fill('valid123');
      }

      const submission = page.waitForRequest((request) => request.isNavigationRequest());
      await page.getByRole('button', { name: button, exact: true }).click();
      expect((await submission).method()).toBe('POST');

      // The page comes back ready for another try, still knowing where to go next.
      await expect(page.getByLabel('Email')).toHaveValue('');
      const url = new URL(page.url());
      expect(url.pathname).toBe(path);
      expect([...url.searchParams]).toEqual([['next', '/account/orders']]);
    });
  }

  test('submitting the contact form keeps the message out of the URL', async ({ page }) => {
    await page.goto('/contact');
    const form = page.locator('#contact-form');
    await form.locator('[name="firstName"]').fill('Confirmed');
    await form.locator('[name="email"]').fill('confirmed@example.com');
    await form.locator('[name="message"]').fill('A private question.');

    const submission = page.waitForRequest((request) => request.isNavigationRequest());
    await form.locator('[type="submit"]').click();
    expect((await submission).method()).toBe('POST');

    await expect(form.locator('[name="message"]')).toHaveValue('');
    expect(new URL(page.url()).search).toBe('');
  });
});
