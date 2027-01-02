import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, sign } from 'node:crypto';
import { expect, test as base } from '@playwright/test';

interface IAuthMockState {
  accessToken: () => string;
  collectionOrderIds: string[];
  featuredOrderIds: string[];
  googleNonceValidated: boolean;
  profileRequests: number;
  verifyRequests: Array<{ tokenHash: string; type: string }>;
  passwordUpdates: number;
  revealedResultIds: Set<string>;
  reset: () => void;
  expiredSessionCookieValue: () => string;
  sessionCookieValue: () => string;
  triggerFeaturedConflict: () => void;
}

const confirmedAt = '2026-07-15T18:00:00.000Z';
const playwrightOrigin = `http://localhost:${process.env.PLAYWRIGHT_PORT ?? '3001'}`;
const jwtPrivateKey = process.env.PLAYWRIGHT_JWT_PRIVATE_KEY;
const jwtPublicJwk = process.env.PLAYWRIGHT_JWT_PUBLIC_JWK;

if (!jwtPrivateKey || !jwtPublicJwk) {
  throw new Error('Playwright JWT keys must be initialized by playwright.config.ts.');
}

const jwtSigningKey: string = jwtPrivateKey;
const jwtPublicKey = {
  ...(JSON.parse(jwtPublicJwk) as JsonWebKey),
  alg: 'RS256',
  kid: 'e2e-account-key',
  use: 'sig',
};
const customerUser = {
  id: '11111111-1111-4111-8111-111111111111',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'confirmed@example.com',
  email_confirmed_at: confirmedAt,
  phone: '',
  confirmed_at: confirmedAt,
  last_sign_in_at: confirmedAt,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  identities: [{ id: 'email-identity', user_id: '11111111-1111-4111-8111-111111111111', identity_data: { email: 'confirmed@example.com' }, provider: 'email', created_at: confirmedAt, updated_at: confirmedAt }],
  created_at: confirmedAt,
  updated_at: confirmedAt,
  is_anonymous: false,
};

function encodeJwtPart(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function createAccessToken(expiresAt?: number) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const signingInput = [
    encodeJwtPart({ alg: 'RS256', kid: 'e2e-account-key', typ: 'JWT' }),
    encodeJwtPart({
      aud: 'authenticated',
      email: customerUser.email,
      amr: [{ method: 'password', timestamp: issuedAt }],
      exp: expiresAt ?? issuedAt + 3600,
      iat: issuedAt,
      is_anonymous: false,
      role: 'authenticated',
      session_id: 'e2e-session',
      sub: customerUser.id,
      user_metadata: {},
      app_metadata: customerUser.app_metadata,
    }),
  ].join('.');

  return `${signingInput}.${sign('RSA-SHA256', Buffer.from(signingInput), jwtSigningKey).toString('base64url')}`;
}

function createSession(expiresAt = Math.floor(Date.now() / 1000) + 3600) {
  return {
    access_token: createAccessToken(expiresAt),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: 'e2e-refresh-token',
    user: customerUser,
  };
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function sendJson(response: ServerResponse, data: unknown, status = 200) {
  response.writeHead(status, {
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'authorization, content-type, idempotency-key, apikey, x-client-info, x-supabase-api-version',
    'Access-Control-Allow-Origin': playwrightOrigin,
    Connection: 'close',
    'Content-Type': 'application/json',
  });
  response.end(JSON.stringify(data));
}

function apiData(data: unknown) {
  return { status: 'success', code: 200, success: true, message: 'OK', data };
}

function featuredMembershipSignature(productIds: string[]) {
  return createHash('sha256').update(JSON.stringify([...productIds].sort())).digest('hex');
}

const accountTaxBreakdown = {
  countryCode: 'CA', provinceCode: 'AB', taxableAmountCents: 5000,
  gstRatePpm: 50000, pstRatePpm: 0, hstRatePpm: 0, qstRatePpm: 0,
  gstCents: 250, pstCents: 0, hstCents: 0, qstCents: 0, totalTaxCents: 250,
};

const revealedPrize = {
  prizeCode: 'A', prizeTier: 'A', name: 'Hero Figure', description: 'A premium revealed prize.', imageUrl: null,
};

const hiddenPrize = {
  prizeCode: 'S', prizeTier: 'S', name: 'Secret Prize', description: 'This must never appear before reveal.', imageUrl: null,
};

const featuredCollection = {
  id: '00000000-0000-4000-8000-000000000100',
  name: 'Featured',
  slug: 'featured',
  description: 'Homepage products',
  sortOrder: 0,
  isActive: true,
};

const adminCollections = [
  featuredCollection,
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Kuji Picks',
    slug: 'kuji-picks',
    description: 'Curated kuji products',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'New Arrivals',
    slug: 'new-arrivals',
    description: 'Recently added products',
    sortOrder: 2,
    isActive: true,
  },
];

function orderedAdminCollections(collectionOrderIds: string[]) {
  return collectionOrderIds.flatMap((collectionId, sortOrder) => {
    const collection = adminCollections.find(({ id }) => id === collectionId);
    return collection ? [{ ...collection, sortOrder }] : [];
  });
}

const adminFeaturedProducts = [
  { id: '00000000-0000-4000-8000-000000000201', name: 'First Featured Figure', slug: 'first-featured-figure', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000202', name: 'Second Featured Kuji', slug: 'second-featured-kuji', productType: 'kuji' as const },
  { id: '00000000-0000-4000-8000-000000000203', name: 'Final Featured Plush', slug: 'final-featured-plush', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000204', name: 'Featured Acrylic Stand', slug: 'featured-acrylic-stand', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000205', name: 'Featured Character Badge', slug: 'featured-character-badge', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000206', name: 'Featured Prize Kuji', slug: 'featured-prize-kuji', productType: 'kuji' as const },
  { id: '00000000-0000-4000-8000-000000000207', name: 'Featured Art Board', slug: 'featured-art-board', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000208', name: 'Featured Mascot Plush', slug: 'featured-mascot-plush', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000209', name: 'Featured Towel Set', slug: 'featured-towel-set', productType: 'standard' as const },
  { id: '00000000-0000-4000-8000-000000000210', name: 'Featured Anniversary Kuji', slug: 'featured-anniversary-kuji', productType: 'kuji' as const },
];

const addableAdminProducts = Array.from({ length: 13 }, (_, index) => {
  const position = index + 1;
  const suffix = String(300 + position).padStart(12, '0');
  const isFinalProduct = position === 13;

  return {
    id: `00000000-0000-4000-8000-${suffix}`,
    name: isFinalProduct ? 'Beyond First Page Product' : `Addable Product ${String(position).padStart(2, '0')}`,
    slug: isFinalProduct ? 'beyond-first-page-product' : `addable-product-${position}`,
    productType: 'standard' as const,
  };
});

const adminCatalogProducts = [...adminFeaturedProducts, ...addableAdminProducts];
const adminOrders = Array.from({ length: 26 }, (_, index) => {
  const position = index + 1;
  const paddedPosition = String(position).padStart(3, '0');

  return {
    id: `10000000-0000-4000-8000-${String(position).padStart(12, '0')}`,
    publicId: `PBX-ADMIN-${paddedPosition}`,
    status: position % 2 === 0 ? 'paid' : 'pending_payment',
    attention: null,
    customerNote: null,
    includesLastOnePrize: false,
    totalCents: 2000 + position * 100,
    currency: 'CAD',
    placedAt: `2026-07-${String(Math.min(position, 28)).padStart(2, '0')}T18:00:00.000Z`,
    createdAt: `2026-07-${String(Math.min(position, 28)).padStart(2, '0')}T18:00:00.000Z`,
    customer: {
      id: `20000000-0000-4000-8000-${String(position).padStart(12, '0')}`,
      email: `admin-customer-${position}@example.com`,
      firstName: 'Admin',
      lastName: `Customer ${position}`,
    },
  };
});

function adminFeaturedOrderItem(productId: string, sortOrder: number) {
  const product = adminCatalogProducts.find((candidate) => candidate.id === productId);
  if (!product) return null;

  return {
    id: product.id,
    name: product.name,
    status: 'active',
    productType: product.productType,
    sortOrder,
    isSoldOut: false,
    collections: [{ id: featuredCollection.id, name: featuredCollection.name, slug: featuredCollection.slug }],
    primaryImage: null,
  };
}

function adminProductListItem(product: typeof adminCatalogProducts[number], isFeatured = true) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    status: 'active',
    productType: product.productType,
    priceCents: 4999,
    currency: 'CAD',
    sku: null,
    collections: isFeatured
      ? [{ id: featuredCollection.id, name: featuredCollection.name, slug: featuredCollection.slug }]
      : [],
    inventory: null,
    isSoldOut: false,
    tags: [],
    primaryImage: null,
    updatedAt: confirmedAt,
  };
}

function storefrontProductCard(productId: string) {
  const product = adminCatalogProducts.find((candidate) => candidate.id === productId);
  if (!product) return null;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: null,
    updatedAt: confirmedAt,
    productType: product.productType,
    status: 'active',
    priceCents: 4999,
    minPriceCents: 4999,
    maxPriceCents: 4999,
    hasPriceRange: false,
    isSoldOut: false,
    defaultVariantId: product.productType === 'standard'
      ? '00000000-0000-4000-8000-000000000301'
      : null,
    hasVariantChoices: false,
    currency: 'CAD',
    collections: [{ id: featuredCollection.id, name: featuredCollection.name, slug: featuredCollection.slug }],
    images: [],
    inventory: null,
  };
}

const standardVariantProduct = {
  ...storefrontProductCard(adminFeaturedProducts[0].id)!,
  description: 'A figure with two customer-selectable sizes.',
  sku: null,
  tags: [],
  kujiPrizes: [],
  createdAt: confirmedAt,
  priceCents: 2499,
  minPriceCents: 2499,
  maxPriceCents: 4499,
  hasPriceRange: true,
  defaultVariantId: '00000000-0000-4000-8000-000000000301',
  hasVariantChoices: true,
  priceRange: { minCents: 2499, maxCents: 4499, isRange: true },
  variants: [
    {
      id: '00000000-0000-4000-8000-000000000301',
      name: 'Small',
      priceCents: 2499,
      sortOrder: 0,
      isAvailable: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000302',
      name: 'Large',
      priceCents: 3499,
      sortOrder: 1,
      isAvailable: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000303',
      name: 'Collector',
      priceCents: 4499,
      sortOrder: 2,
      isAvailable: false,
    },
  ],
};

const compatibilityKujiProduct = {
  ...storefrontProductCard(adminFeaturedProducts[1].id)!,
  description: 'A Kuji product for browser compatibility checks.',
  sku: null,
  tags: [],
  ticketSummary: { remainingTickets: 8, totalTickets: 10 },
  createdAt: confirmedAt,
  kujiPrizes: [
    { id: 'compat-lo', prizeCode: 'LO', prizeTier: 'LO', name: 'Last One Bonus', initialQuantity: 1, remainingQuantity: 1 },
    { id: 'compat-a10', prizeCode: 'A10', prizeTier: 'A', name: 'Tenth Prize', initialQuantity: 5, remainingQuantity: 4 },
    { id: 'compat-a2', prizeCode: 'A2', prizeTier: 'A', name: 'Second Prize', initialQuantity: 5, remainingQuantity: 4 },
  ].map((prize) => ({ ...prize, description: null, imageUrl: null, sortOrder: 0 })),
};

function accountKujiResult(id: string, revealed: boolean) {
  return {
    id,
    createdAt: confirmedAt,
    revealedAt: revealed ? confirmedAt : null,
    voidedAt: null,
    voidReason: null,
    prize: revealed ? (id === 'result-revealed' ? revealedPrize : hiddenPrize) : null,
  };
}

function accountOrderDetail(state: IAuthMockState) {
  return {
    publicId: 'PBX-ACCOUNT-1', status: 'paid', includesLastOnePrize: false, currency: 'CAD',
    subtotalCents: 5000, taxCents: 250, taxBreakdown: accountTaxBreakdown, shippingCents: 0,
    discountCents: 0, totalCents: 5250, customerNote: null, createdAt: confirmedAt, placedAt: confirmedAt,
    paidAt: confirmedAt, cancelledAt: null, refundedAt: null,
    shippingAddress: { fullName: 'Confirmed Customer', line1: '1 Main Street', city: 'Edmonton', province: 'AB', postalCode: 'T5J 0N3', countryCode: 'CA' },
    billingAddress: null,
    customer: { email: customerUser.email, firstName: 'Confirmed', lastName: 'Customer', phone: null },
    shipment: null,
    items: [
      {
        productId: 'standard-1', productName: 'Active Figure', productType: 'standard', productSlug: 'active-figure',
        variantId: '00000000-0000-4000-8000-000000000301', variantName: 'Small', variantSku: 'FIG-S',
        isStorefrontAccessible: true, unitPriceCents: 2000, quantity: 1, lineTotalCents: 2000, imageUrl: null,
        imageAltText: null, kujiResults: [],
      },
      {
        productId: 'kuji-1', productName: 'Archived Kuji Snapshot', productType: 'kuji', productSlug: 'archived-kuji',
        isStorefrontAccessible: false, unitPriceCents: 1500, quantity: 2, lineTotalCents: 3000, imageUrl: null,
        imageAltText: null,
        kujiResults: [
          accountKujiResult('result-revealed', true),
          accountKujiResult('result-hidden', state.revealedResultIds.has('result-hidden')),
        ],
      },
    ],
  };
}

function accountOrderSummary(publicId: string, status: 'paid' | 'packed' | 'shipped' | 'refunded', unrevealedTicketCount = 0) {
  return {
    publicId, status, createdAt: confirmedAt, placedAt: confirmedAt, currency: 'CAD',
    subtotalCents: 5000, shippingCents: 0, taxCents: 250, taxBreakdown: accountTaxBreakdown,
    discountCents: 0, totalCents: 5250, unrevealedTicketCount, shipment: null,
    products: [
      { productId: 'standard-1', productName: 'Active Figure', productType: 'standard', productSlug: 'active-figure', isStorefrontAccessible: true, quantity: 1, imageUrl: null, imageAltText: null },
      { productId: 'kuji-1', productName: 'Archived Kuji Snapshot', productType: 'kuji', productSlug: 'archived-kuji', isStorefrontAccessible: false, quantity: 2, imageUrl: null, imageAltText: null },
    ],
  };
}

function accountOrderDetailFor(
  state: IAuthMockState,
  publicId: string,
  status: 'paid' | 'packed' | 'shipped',
  kind: 'standard' | 'kuji' | 'mixed',
) {
  const detail = accountOrderDetail(state);
  const kujiOnlyItem = {
    ...detail.items[1],
    kujiResults: [
      accountKujiResult('result-revealed', true),
      accountKujiResult('kuji-only-hidden', false),
    ],
  };
  const items = kind === 'standard'
    ? [detail.items[0]]
    : kind === 'kuji'
      ? [kujiOnlyItem]
      : detail.items;

  return { ...detail, publicId, status, items };
}

function createRequestHandler(state: IAuthMockState) {
  // eslint-disable-next-line complexity -- One local HTTP boundary keeps the auth journey fixture deterministic and easy to reset.
  return async function handleRequest(request: IncomingMessage, response: ServerResponse) {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'authorization, content-type, idempotency-key, apikey, x-client-info, x-supabase-api-version',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
        'Access-Control-Allow-Origin': playwrightOrigin,
        Connection: 'close',
      });
      response.end();
      return;
    }

    const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1:4010');
    const pathname = requestUrl.pathname;

    if (pathname === '/auth/v1/.well-known/jwks.json' && request.method === 'GET') {
      sendJson(response, { keys: [jwtPublicKey] });
      return;
    }

    if (pathname === '/auth/v1/signup' && request.method === 'POST') {
      sendJson(response, {
        user: { ...customerUser, email_confirmed_at: null, confirmed_at: null },
        session: null,
      });
      return;
    }

    if (pathname === '/auth/v1/token' && request.method === 'POST') {
      const grantType = requestUrl.searchParams.get('grant_type');
      const body = await readJson(request);

      if (grantType === 'password') {
        const email = typeof body.email === 'string' ? body.email : '';
        if (email === 'admin@example.com') {
          sendJson(response, createSession());
          return;
        }

        // After a password reset the form signs the customer back in with the new password.
        if (email === customerUser.email && state.passwordUpdates > 0 && body.password === 'valid123') {
          sendJson(response, createSession());
          return;
        }

        if (email === 'service@example.com') {
          sendJson(response, { code: 'unexpected_failure', message: 'raw upstream outage detail' }, 503);
          return;
        }

        const error = email === 'unconfirmed@example.com'
          ? { code: 'email_not_confirmed', message: 'Email not confirmed' }
          : { code: 'invalid_credentials', message: email === 'unknown@example.com' ? 'User not found' : 'Invalid login credentials' };
        sendJson(response, error, 400);
        return;
      }

      if (grantType === 'id_token') {
        const nonce = typeof body.nonce === 'string' ? body.nonce : '';
        const expectedToken = nonce
          ? `e2e-google-id-token:${createHash('sha256').update(nonce).digest('hex')}`
          : '';

        if (body.provider !== 'google' || body.id_token !== expectedToken) {
          sendJson(response, {
            error: 'invalid request',
            error_description: 'Passed nonce and nonce in id_token should either both exist or not.',
          }, 400);
          return;
        }

        state.googleNonceValidated = true;
        sendJson(response, createSession());
        return;
      }

      if (grantType === 'pkce' || grantType === 'refresh_token') {
        sendJson(response, createSession());
        return;
      }
    }

    if (pathname === '/auth/v1/user' && request.method === 'GET') {
      sendJson(response, customerUser);
      return;
    }

    if (pathname === '/auth/v1/user' && request.method === 'PUT') {
      state.passwordUpdates += 1;
      sendJson(response, customerUser);
      return;
    }

    // Email links open /auth/confirm, which verifies the token hash only after a click.
    if (pathname === '/auth/v1/verify' && request.method === 'POST') {
      const body = await readJson(request);
      const tokenHash = typeof body.token_hash === 'string' ? body.token_hash : '';
      const type = typeof body.type === 'string' ? body.type : '';
      state.verifyRequests.push({ tokenHash, type });
      if (tokenHash.startsWith('valid-')) {
        sendJson(response, createSession());
        return;
      }
      sendJson(response, { code: 'otp_expired', message: 'raw token has expired detail' }, 403);
      return;
    }

    if (pathname === '/auth/v1/logout' && request.method === 'POST') {
      response.writeHead(204, {
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Origin': playwrightOrigin,
        Connection: 'close',
      });
      response.end();
      return;
    }

    if (pathname === '/auth/v1/resend' && request.method === 'POST') {
      sendJson(response, {});
      return;
    }

    if (pathname === '/api/v1/account/profile') {
      state.profileRequests += 1;
      sendJson(response, apiData({
        account: {
          id: customerUser.id,
          email: customerUser.email,
          emailVerified: true,
          createdAt: confirmedAt,
        },
        profile: {
          firstName: 'Confirmed',
          lastName: 'Customer',
          phone: null,
          createdAt: confirmedAt,
          updatedAt: confirmedAt,
        },
      }));
      return;
    }

    if (pathname === '/api/v1/account/orders') {
      sendJson(response, apiData({
        items: [
          accountOrderSummary('PBX-ACCOUNT-1', 'paid', state.revealedResultIds.has('result-hidden') ? 0 : 1),
          accountOrderSummary('PBX-STANDARD-ONLY', 'packed'),
          accountOrderSummary('PBX-KUJI-ONLY', 'shipped', 1),
          accountOrderSummary('PBX-REFUNDED', 'refunded'),
        ],
        nextCursor: null,
      }));
      return;
    }

    if (pathname === '/api/v1/account/orders/PBX-ACCOUNT-1' && request.method === 'GET') {
      sendJson(response, apiData(accountOrderDetailFor(state, 'PBX-ACCOUNT-1', 'paid', 'mixed')));
      return;
    }

    if (pathname === '/api/v1/account/orders/PBX-STANDARD-ONLY' && request.method === 'GET') {
      sendJson(response, apiData(accountOrderDetailFor(state, 'PBX-STANDARD-ONLY', 'packed', 'standard')));
      return;
    }

    if (pathname === '/api/v1/account/orders/PBX-KUJI-ONLY' && request.method === 'GET') {
      sendJson(response, apiData(accountOrderDetailFor(state, 'PBX-KUJI-ONLY', 'shipped', 'kuji')));
      return;
    }

    if (
      ['PBX-EXPIRED', 'PBX-CANCELLED', 'PBX-PAYMENT-REVIEW'].some((publicId) => (
        pathname === `/api/v1/account/orders/${publicId}`
        || pathname.startsWith(`/api/v1/account/orders/${publicId}/tickets/`)
      ))
    ) {
      sendJson(response, {
        status: 'error', code: 404, success: false, message: 'Order not found', data: null,
        errors: { code: 'ORDER_NOT_FOUND' },
      }, 404);
      return;
    }

    const revealTicketId = pathname.match(/^\/api\/v1\/account\/orders\/PBX-ACCOUNT-1\/tickets\/(result-hidden|history-hidden)\/reveal$/)?.[1];
    if (revealTicketId && request.method === 'POST') {
      state.revealedResultIds.add(revealTicketId);
      sendJson(response, apiData(accountKujiResult(revealTicketId, true)));
      return;
    }

    if (pathname === '/api/v1/account/orders/PBX-ACCOUNT-1/tickets/reveal-all' && request.method === 'POST') {
      state.revealedResultIds.add('result-hidden');
      sendJson(response, apiData({
        results: [accountKujiResult('result-revealed', true), accountKujiResult('result-hidden', true)],
      }));
      return;
    }

    if (pathname === '/api/v1/account/kuji-history') {
      sendJson(response, apiData({
        items: [
          {
            ...accountKujiResult('history-revealed', true),
            order: { publicId: 'PBX-ACCOUNT-1', placedAt: confirmedAt },
            product: { productId: 'kuji-active', name: 'Active History Kuji', slug: 'active-history-kuji', isStorefrontAccessible: true, imageUrl: null, imageAltText: null },
          },
          {
            ...accountKujiResult('history-hidden', state.revealedResultIds.has('history-hidden')),
            order: { publicId: 'PBX-ACCOUNT-1', placedAt: confirmedAt },
            product: { productId: 'kuji-active', name: 'Active History Kuji', slug: 'active-history-kuji', isStorefrontAccessible: true, imageUrl: null, imageAltText: null },
          },
        ],
        nextCursor: null,
      }));
      return;
    }

    if (pathname === '/api/v1/admin/collections' && request.method === 'GET') {
      sendJson(response, apiData(orderedAdminCollections(state.collectionOrderIds)));
      return;
    }

    if (pathname === '/api/v1/admin/collections/reorder' && request.method === 'PATCH') {
      const body = await readJson(request);
      const collectionIds = Array.isArray(body.collectionIds)
        ? body.collectionIds.filter((collectionId): collectionId is string => typeof collectionId === 'string')
        : [];
      const submittedMembership = [...collectionIds].sort();
      const currentMembership = [...state.collectionOrderIds].sort();

      if (
        new Set(collectionIds).size !== collectionIds.length
        || JSON.stringify(submittedMembership) !== JSON.stringify(currentMembership)
      ) {
        sendJson(response, {
          status: 'error',
          code: 409,
          success: false,
          message: 'Collection membership changed',
          data: null,
          errors: { code: 'COLLECTION_MEMBERSHIP_CHANGED' },
        }, 409);
        return;
      }

      state.collectionOrderIds = collectionIds;
      sendJson(response, apiData(orderedAdminCollections(state.collectionOrderIds)));
      return;
    }

    // Clearing the saved store data after an admin change checks access with this read.
    if (pathname === '/api/v1/admin/settings/store-banner' && request.method === 'GET') {
      sendJson(response, apiData({}));
      return;
    }

    if (pathname === '/api/v1/admin/products' && request.method === 'GET') {
      const excludedCollectionId = requestUrl.searchParams.get('excludeCollectionId');
      const search = requestUrl.searchParams.get('search')?.trim().toLocaleLowerCase() ?? '';
      const cursor = requestUrl.searchParams.get('cursor');

      if (excludedCollectionId === featuredCollection.id) {
        const eligibleProducts = addableAdminProducts.filter((product) => (
          !state.featuredOrderIds.includes(product.id)
          && (!search || product.name.toLocaleLowerCase().includes(search))
        ));
        const pageStart = cursor === 'addable-page-2' ? 12 : 0;
        const pageItems = eligibleProducts.slice(pageStart, pageStart + 12);

        sendJson(response, apiData({
          items: pageItems.map((product) => adminProductListItem(product, false)),
          nextCursor: pageStart === 0 && eligibleProducts.length > 12 ? 'addable-page-2' : null,
          totalCount: eligibleProducts.length,
        }));
        return;
      }

      const visibleProducts = adminCatalogProducts.filter((product) => (
        !search || product.name.toLocaleLowerCase().includes(search)
      ));
      const pageStart = cursor === 'catalog-page-2' ? 12 : 0;

      sendJson(response, apiData({
        items: visibleProducts.slice(pageStart, pageStart + 12).map((product) => (
          adminProductListItem(product, state.featuredOrderIds.includes(product.id))
        )),
        nextCursor: pageStart === 0 && visibleProducts.length > 12 ? 'catalog-page-2' : null,
        totalCount: visibleProducts.length,
      }));
      return;
    }

    if (pathname === '/api/v1/admin/overview' && request.method === 'GET') {
      const noSales = { orderCount: 0, netCents: 0 };
      const noItems = { count: 0, items: [] };

      sendJson(response, apiData({
        currency: 'CAD',
        sales: {
          last7Days: { online: noSales, event: noSales },
          last30Days: { online: noSales, event: noSales },
        },
        ordersToShip: noItems,
        ordersNeedingAttention: noItems,
        soldOut: noItems,
        lowStock: noItems,
      }));
      return;
    }

    if (pathname === '/api/v1/admin/orders' && request.method === 'GET') {
      const search = requestUrl.searchParams.get('search')?.trim().toLocaleLowerCase() ?? '';
      const status = requestUrl.searchParams.get('status');
      const cursor = requestUrl.searchParams.get('cursor');
      const visibleOrders = adminOrders.filter((order) => {
        const matchesSearch = !search || [
          order.publicId,
          order.customer.email,
          order.customer.firstName,
          order.customer.lastName,
        ].some((value) => value.toLocaleLowerCase().includes(search));
        const matchesStatus = !status || status === 'all' || order.status === status;
        return matchesSearch && matchesStatus;
      });
      const pageStart = cursor === 'orders-page-2' ? 12 : 0;

      sendJson(response, apiData({
        items: pageStart === 0
          ? visibleOrders.slice(0, 12)
          : visibleOrders.slice(pageStart),
        nextCursor: pageStart === 0 && visibleOrders.length > 12 ? 'orders-page-2' : null,
      }));
      return;
    }

    const adminProductMatch = pathname.match(/^\/api\/v1\/admin\/products\/([^/]+)$/);
    if (adminProductMatch && request.method === 'PATCH') {
      const productId = adminProductMatch[1];
      const body = await readJson(request);
      const collectionIds = Array.isArray(body.collectionIds)
        ? body.collectionIds.filter((collectionId): collectionId is string => typeof collectionId === 'string')
        : [];

      if (collectionIds.includes(featuredCollection.id) && !state.featuredOrderIds.includes(productId)) {
        state.featuredOrderIds.push(productId);
      }

      sendJson(response, apiData({ id: productId }));
      return;
    }

    if (pathname === '/api/v1/admin/tags' && request.method === 'GET') {
      sendJson(response, apiData([]));
      return;
    }

    if (pathname === '/api/v1/admin/collections/featured/order' && request.method === 'GET') {
      sendJson(response, apiData({
        items: state.featuredOrderIds.flatMap((productId, index) => {
          const product = adminFeaturedOrderItem(productId, index);
          return product ? [product] : [];
        }),
        membershipSignature: featuredMembershipSignature(state.featuredOrderIds),
      }));
      return;
    }

    if (pathname === '/api/v1/admin/collections/featured/order' && request.method === 'PUT') {
      const body = await readJson(request);
      if (body.membershipSignature !== featuredMembershipSignature(state.featuredOrderIds)) {
        sendJson(response, {
          status: 'error',
          code: 409,
          success: false,
          message: 'Featured membership changed',
          data: null,
          errors: { code: 'FEATURED_MEMBERSHIP_CHANGED' },
        }, 409);
        return;
      }

      const productIds = Array.isArray(body.productIds)
        ? body.productIds.filter((productId): productId is string => typeof productId === 'string')
        : [];
      if (productIds.some((productId) => !state.featuredOrderIds.includes(productId))) {
        sendJson(response, {
          status: 'error', code: 409, success: false, message: 'Featured membership changed', data: null,
          errors: { code: 'FEATURED_MEMBERSHIP_CHANGED' },
        }, 409);
        return;
      }
      state.featuredOrderIds = productIds;
      sendJson(response, apiData({
        items: state.featuredOrderIds.flatMap((productId, index) => {
          const product = adminFeaturedOrderItem(productId, index);
          return product ? [product] : [];
        }),
        membershipSignature: featuredMembershipSignature(state.featuredOrderIds),
      }));
      return;
    }

    if (pathname === '/api/v1/home/photos' && request.method === 'GET') {
      sendJson(response, apiData({ images: [], prizes: [] }));
      return;
    }

    if (pathname === '/api/v1/home' && request.method === 'GET') {
      const featured = state.featuredOrderIds.flatMap((productId) => {
        const product = storefrontProductCard(productId);
        return product ? [product] : [];
      });
      sendJson(response, apiData({ featured, trendingNow: [], allProductsPreview: [] }));
      return;
    }

    if (pathname === `/api/v1/products/${standardVariantProduct.slug}` && request.method === 'GET') {
      sendJson(response, apiData(standardVariantProduct));
      return;
    }

    if (pathname === `/api/v1/products/${standardVariantProduct.slug}/recommendations` && request.method === 'GET') {
      const items = adminCatalogProducts
        .filter((product) => product.id !== standardVariantProduct.id)
        .slice(0, 4)
        .map((product) => storefrontProductCard(product.id));
      sendJson(response, apiData({ items, meta: { count: items.length, limit: 4 } }));
      return;
    }

    if (pathname === `/api/v1/products/${compatibilityKujiProduct.slug}` && request.method === 'GET') {
      sendJson(response, apiData(compatibilityKujiProduct));
      return;
    }

    if (pathname === `/api/v1/products/${compatibilityKujiProduct.slug}/recommendations` && request.method === 'GET') {
      sendJson(response, apiData({ items: [], meta: { count: 0, limit: 4 } }));
      return;
    }

    if (pathname === '/api/v1/collections') {
      sendJson(response, apiData(orderedAdminCollections(state.collectionOrderIds)));
      return;
    }

    if (pathname === '/api/v1/settings/store-banner') {
      sendJson(response, apiData({ enabled: false, message: '', href: null }));
      return;
    }

    if (pathname === '/api/v1/settings/email-alerts') {
      sendJson(response, apiData({ enabled: false }));
      return;
    }

    if (pathname === '/api/v1/settings/shipping') {
      sendJson(response, apiData({
        flatShippingCents: 1500,
        calgaryFreeShippingThresholdCents: 7500,
        albertaFreeShippingThresholdCents: 8500,
        freeShippingThresholdCents: 15000,
        currency: 'CAD',
      }));
      return;
    }

    sendJson(response, { status: 'error', code: 404, success: false, message: 'Not found', data: null, errors: { code: 'NOT_FOUND' } }, 404);
  };
}

async function startMockServices(state: IAuthMockState) {
  const server = createServer(createRequestHandler(state));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(4010, '127.0.0.1', resolve);
  });
  return server;
}

export const test = base.extend<{ authMock: IAuthMockState; googleIdentity: void; mockServices: void }>({
  authMock: async ({}, applyFixture) => {
    const state: IAuthMockState = {
      accessToken() {
        return createAccessToken();
      },
      collectionOrderIds: adminCollections.map((collection) => collection.id),
      featuredOrderIds: adminFeaturedProducts.map((product) => product.id),
      googleNonceValidated: false,
      profileRequests: 0,
      verifyRequests: [],
      passwordUpdates: 0,
      revealedResultIds: new Set<string>(),
      reset() {
        this.collectionOrderIds = adminCollections.map((collection) => collection.id);
        this.featuredOrderIds = adminFeaturedProducts.map((product) => product.id);
        this.googleNonceValidated = false;
        this.profileRequests = 0;
        this.verifyRequests = [];
        this.passwordUpdates = 0;
        this.revealedResultIds.clear();
      },
      expiredSessionCookieValue() {
        const expiredAt = Math.floor(Date.now() / 1000) - 60;
        return `base64-${Buffer.from(JSON.stringify(createSession(expiredAt))).toString('base64url')}`;
      },
      sessionCookieValue() {
        return `base64-${Buffer.from(JSON.stringify(createSession())).toString('base64url')}`;
      },
      triggerFeaturedConflict() {
        this.featuredOrderIds = this.featuredOrderIds.slice(0, -1);
      },
    };
    await applyFixture(state);
  },
  googleIdentity: [async ({ page }, applyFixture) => {
    await page.route('https://accounts.google.com/gsi/client', async (route) => {
      await route.fulfill({
        contentType: 'application/javascript',
        body: `
          (() => {
            let configuration;
            window.google = window.google || {};
            window.google.accounts = window.google.accounts || {};
            window.google.accounts.id = {
              initialize(nextConfiguration) {
                configuration = nextConfiguration;
                window.__googleIdentityConfiguration = nextConfiguration;
              },
              renderButton(parent, options) {
                const button = document.createElement('button');
                button.type = 'button';
                button.setAttribute('aria-label', 'Continue with Google');
                button.textContent = 'Continue with Google';
                button.dataset.googleShape = options.shape;
                Object.assign(button.style, {
                  background: '#ffffff', border: '1px solid #747775',
                  borderRadius: options.shape === 'pill' ? '9999px' : '4px',
                  color: '#1f1f1f', cursor: 'pointer', font: '500 14px Arial, sans-serif',
                  height: '40px', width: options.width + 'px'
                });
                button.addEventListener('click', () => {
                  configuration.callback({
                    credential: 'e2e-google-id-token:' + configuration.nonce,
                    select_by: 'btn'
                  });
                });
                parent.replaceChildren(button);
              }
            };
          })();
        `,
      });
    });
    await applyFixture();
  }, { auto: true }],
  mockServices: [async ({ authMock }, applyFixture) => {
    const server = await startMockServices(authMock);
    await applyFixture();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }, { auto: true }],
});

export { expect };
