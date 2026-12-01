import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (path: string): string =>
  fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    // The runner (src/cli) imports the library by its package name, the way a
    // one-file project does; tests resolve that name to the sources.
    alias: [
      {
        find: /^@fractal_cloud\/sdk\/deployment$/,
        replacement: source('./src/deployment/index.ts'),
      },
      { find: /^@fractal_cloud\/sdk$/, replacement: source('./src/index.ts') },
    ],
  },
  test: {
    globals: true,
    environment: 'node',
    exclude: ['src/test_utils.test.ts', 'node_modules'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: './coverage',
    },
  },
});
