import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

// Order dates render in the browser's local zone; pin it so tests are deterministic.
process.env.TZ = 'America/Edmonton';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      // Next.js resolves this package itself. It only stops browser code from importing a server module.
      'server-only': fileURLToPath(new URL('./node_modules/next/dist/compiled/server-only/empty.js', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    // The mocked backend answers on jsdom's own origin, whatever API address the shell or CI sets.
    env: { NEXT_PUBLIC_API_BASE_URL: 'http://localhost:3000' },
    exclude: [...configDefaults.exclude, 'tests/e2e/**', '.claude/worktrees/**'],
    setupFiles: ['./tests/setup.ts'],
  },
});
