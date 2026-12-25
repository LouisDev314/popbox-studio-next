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
    exclude: [...configDefaults.exclude, 'tests/e2e/**', '.claude/worktrees/**'],
    setupFiles: ['./tests/setup.ts'],
  },
});
