import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'src-shared': fileURLToPath(new URL('./src-shared', import.meta.url)),
    },
  },
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
});
