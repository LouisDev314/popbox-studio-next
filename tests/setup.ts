import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  vi,
} from 'vitest';
import { server } from './msw/server';
import { resetStores } from './test-utils';

// Unit SEO fixtures use one deterministic site origin, independent of local or
// production-build verification environment variables.
vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost:3001');

// The default second is too short for multi-step checkout tests on a busy CI machine.
configure({ asyncUtilTimeout: 3000 });

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
});

afterEach(() => {
  cleanup();
  resetStores();
  server.resetHandlers();
  // Vitest 4 only restores spies here, so mock functions need their own reset between tests.
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});
