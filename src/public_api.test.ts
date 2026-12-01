/**
 * public_api.test.ts — the runner is purely additive.
 *
 * A project that imports `@fractal_cloud/sdk` from its own code, compiled with
 * its own tsconfig, must see exactly the API it saw before the runner existed,
 * and importing the library must never load the runner.
 */
import {readFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import baseline from './public_api_baseline.json';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
  main: string;
  module: string;
  types: string;
  exports: Record<string, unknown>;
  bin?: Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, unknown>;
};

/** Every relative module a source file imports or re-exports, as a file path. */
const relativeImports = (file: string): string[] => {
  const text = readFileSync(file, 'utf8');
  const specifiers = [
    ...text.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/g),
    ...text.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...text.matchAll(/^import\s+['"]([^'"]+)['"]/gm),
  ].map(m => m[1]);
  return specifiers.map(s => {
    if (!s.startsWith('.')) {
      return s;
    }
    const base = resolve(dirname(file), s);
    for (const candidate of [`${base}.ts`, join(base, 'index.ts'), base]) {
      try {
        readFileSync(candidate);
        return candidate;
      } catch {
        // try the next spelling
      }
    }
    throw new Error(`${file}: cannot resolve '${s}'`);
  });
};

/** The library's whole static module graph, from one entry point. */
const moduleGraph = (entry: string): Set<string> => {
  const seen = new Set<string>();
  const queue = [resolve(entry)];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) {
      continue;
    }
    seen.add(file);
    for (const dep of relativeImports(file)) {
      if (dep.startsWith('/')) {
        queue.push(dep);
      } else {
        seen.add(dep);
      }
    }
  }
  return seen;
};

describe('the library entry points are unchanged', () => {
  // Imports the whole library inside the test: on a cold transform cache that
  // alone can pass the default 5 s timeout.
  it('exports exactly the names it exported before the runner', async () => {
    const root = await import('./index');
    const model = await import('./model/index');
    expect(Object.keys(root).sort()).toEqual(baseline.rootExports);
    expect(Object.keys(model).sort()).toEqual(baseline.rootExports);
  }, 60_000);

  it('keeps the package root and ./model import paths and their files', () => {
    expect(pkg.main).toBe('dist/index.cjs');
    expect(pkg.module).toBe('dist/index.mjs');
    expect(pkg.types).toBe('dist/index.d.cts');
    expect(pkg.exports['.']).toEqual({
      import: {types: './dist/index.d.mts', default: './dist/index.mjs'},
      require: {types: './dist/index.d.cts', default: './dist/index.cjs'},
    });
    expect(pkg.exports['./model']).toEqual({
      import: {
        types: './dist/model/index.d.mts',
        default: './dist/model/index.mjs',
      },
      require: {
        types: './dist/model/index.d.cts',
        default: './dist/model/index.cjs',
      },
    });
  });

  it('adds no dependency and no peer dependency', () => {
    expect(pkg.dependencies).toEqual({superagent: expect.any(String)});
    expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.peerDependenciesMeta).toBeUndefined();
  });
});

describe('importing the library does not pull in the runner', () => {
  for (const entry of ['src/index.ts', 'src/model/index.ts']) {
    it(`${entry} reaches no runner module, no module hook and no child process`, () => {
      const graph = [...moduleGraph(entry)];
      const files = graph.filter(f => f.startsWith('/'));
      expect(files.length).toBeGreaterThan(50);
      const runner = files
        .map(f => relative(process.cwd(), f))
        .filter(f => f.startsWith('src/cli/') || f.startsWith('src/deployment/'));
      expect(runner).toEqual([]);
      const packages = graph.filter(f => !f.startsWith('/'));
      expect(packages).not.toContain('node:module');
      expect(packages).not.toContain('node:child_process');
      expect(packages.filter(p => p.startsWith('@fractal_cloud/sdk'))).toEqual([]);
    });
  }

  it('builds the runner as its own entry, kept out of the library build', () => {
    const config = readFileSync('tsdown.config.ts', 'utf8');
    expect(pkg.bin).toEqual({'fractal-sdk': 'dist/cli.mjs'});
    // The library build keeps exactly its two entries.
    expect(config).toContain("entry: ['src/index.ts', 'src/model/index.ts']");
  });
});
