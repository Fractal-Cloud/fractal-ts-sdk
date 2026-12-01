import {defineConfig} from 'tsdown';

/** The runner and its contract import the library by package name, never bundle it. */
const SDK = [/^@fractal_cloud\/sdk(\/.*)?$/];

export default defineConfig([
  // The library. Unchanged by the runner: its entries reach no runner module,
  // and tsconfig.build.json leaves the runner out of its declaration build, so
  // that build sees the same program it always did.
  {
    entry: ['src/index.ts', 'src/model/index.ts'],
    tsconfig: 'tsconfig.build.json',
    clean: true,
    format: ['cjs', 'esm'],
    dts: true,
  },
  // `@fractal_cloud/sdk/deployment`: the export contract of a one-file project.
  {
    entry: {'deployment/index': 'src/deployment/index.ts'},
    clean: false,
    format: ['cjs', 'esm'],
    dts: true,
    deps: {neverBundle: SDK},
  },
  // The `fractal-sdk` bin. ESM only (top-level await, `import.meta.url`).
  {
    entry: {cli: 'src/cli/main.ts'},
    clean: false,
    format: ['esm'],
    platform: 'node',
    dts: false,
    deps: {neverBundle: SDK},
  },
]);
