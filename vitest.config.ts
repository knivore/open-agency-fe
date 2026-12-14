import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(rootDir),
    },
  },
  test: {
    environment: 'jsdom',
    // Match the wake worker bundle's JSON handling for the pronunciation dictionary.
    server: {deps: {inline: ['phonemize']}},
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['**/*.test.ts', '**/*.test.tsx'],
    // Standalone builds may trace test sources; run only the working source inventory.
    exclude: [...configDefaults.exclude, '**/.next/**'],
  },
});
