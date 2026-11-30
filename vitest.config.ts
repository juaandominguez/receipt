import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@receipt/schema': fileURLToPath(new URL('./packages/schema/src/index.ts', import.meta.url)),
      '@receipt/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
      '@receipt/extract': fileURLToPath(
        new URL('./packages/extract/src/index.ts', import.meta.url),
      ),
      '@receipt/scan': fileURLToPath(new URL('./packages/scan/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportOnFailure: true,
      thresholds: {
        statements: 87,
        branches: 80,
        functions: 95,
        lines: 89,
      },
      include: [
        'packages/schema/src/**/*.ts',
        'packages/core/src/**/*.ts',
        'packages/extract/src/**/*.ts',
        'packages/scan/src/**/*.ts',
      ],
      exclude: [
        'packages/core/src/regex-worker.ts',
        'packages/core/src/structural-worker.ts',
        'packages/schema/src/generate.ts',
      ],
    },
  },
});
