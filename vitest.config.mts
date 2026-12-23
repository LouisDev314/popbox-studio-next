import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

// Order dates render in the browser's local zone; pin it so tests are deterministic.
process.env.TZ = 'America/Edmonton';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    exclude: [...configDefaults.exclude, 'tests/e2e/**', '.claude/worktrees/**'],
    setupFiles: ['./tests/setup.ts'],
  },
});
