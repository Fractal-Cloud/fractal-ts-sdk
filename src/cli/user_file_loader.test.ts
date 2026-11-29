/**
 * user_file_loader.test.ts — a one-file project is imported by Node itself:
 * no tsconfig, no compile step, and no node_modules beside it.
 *
 * Runs in a child `node` process on purpose. Inside vitest a dynamic `import()`
 * goes through vite's module runner, which strips types and resolves packages
 * on its own, so a test there would prove nothing about the real loader.
 */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {afterAll, describe, expect, it} from 'vitest';

const loaderUrl = pathToFileURL(resolve('src/cli/user_file_loader.ts')).href;
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) {
    rmSync(root, {recursive: true, force: true});
  }
});

/** A user project: one TypeScript file, nothing else. */
const userProject = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'fractal-one-file-'));
  roots.push(dir);
  writeFileSync(
    join(dir, 'infra.ts'),
    [
      "import {marker} from '@fractal_cloud/sdk';",
      "import {helper} from '@fractal_cloud/sdk/deployment';",
      "import type {Unused} from '@fractal_cloud/sdk';",
      'type Shape = {marker: string; helper: string; count: number};',
      'const count: number = 3;',
      'const value: Shape = {marker, helper: helper(), count};',
      'export const named: Unused | undefined = undefined;',
      'export default value;',
      '',
    ].join('\n'),
  );
  return dir;
};

/** Where the runner is installed: a stand-in SDK package the hook must find. */
const runnerInstall = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'fractal-runner-'));
  roots.push(dir);
  const pkg = join(dir, 'node_modules', '@fractal_cloud', 'sdk');
  mkdirSync(pkg, {recursive: true});
  writeFileSync(
    join(pkg, 'package.json'),
    JSON.stringify({
      name: '@fractal_cloud/sdk',
      exports: {'.': './index.mjs', './deployment': './deployment.mjs'},
    }),
  );
  writeFileSync(join(pkg, 'index.mjs'), "export const marker = 'runner-sdk';\n");
  writeFileSync(
    join(pkg, 'deployment.mjs'),
    "export const helper = () => 'runner-helper';\n",
  );
  writeFileSync(join(dir, 'cli.mjs'), '');
  return dir;
};

const run = (script: string): string =>
  execFileSync(
    process.execPath,
    [
      // The loader's own source sits under this repository's package.json,
      // which declares no module type; a user's project never does.
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
      '--input-type=module',
      '-e',
      script,
    ],
    {
      encoding: 'utf8',
      env: {...process.env, NODE_OPTIONS: ''},
      // stderr piped, so a failure's message carries it and passing runs print nothing.
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

describe('importUserFile', () => {
  it('imports a .ts file with no tsconfig and no node_modules, resolving the SDK from the runner', () => {
    const project = userProject();
    const install = runnerInstall();
    expect(existsSync(join(project, 'tsconfig.json'))).toBe(false);
    expect(existsSync(join(project, 'node_modules'))).toBe(false);
    const anchor = pathToFileURL(join(install, 'cli.mjs')).href;
    const out = run(
      `import {registerSdkResolution, importUserFile} from ${JSON.stringify(loaderUrl)};
       registerSdkResolution(${JSON.stringify(anchor)});
       const mod = await importUserFile(${JSON.stringify(join(project, 'infra.ts'))});
       console.log(JSON.stringify({value: mod.default, keys: Object.keys(mod).sort()}));`,
    );
    expect(JSON.parse(out)).toEqual({
      value: {marker: 'runner-sdk', helper: 'runner-helper', count: 3},
      keys: ['default', 'named'],
    });
  });

  it('cannot find the SDK without the resolution hook (the hook is what makes it work)', () => {
    const project = userProject();
    expect(() =>
      run(
        `import {importUserFile} from ${JSON.stringify(loaderUrl)};
         await importUserFile(${JSON.stringify(join(project, 'infra.ts'))});`,
      ),
    ).toThrow(/Cannot find package '@fractal_cloud\/sdk'/);
  });

  it('reports a Node.js without type stripping plainly', () => {
    const out = run(
      `import {typeScriptSupportProblem} from ${JSON.stringify(loaderUrl)};
       console.log(JSON.stringify([
         typeScriptSupportProblem({typescript: false}, '22.5.0', true),
         typeScriptSupportProblem({typescript: 'strip'}, '22.18.0', false),
         typeScriptSupportProblem({typescript: 'strip'}, '26.0.0', true),
       ]));`,
    );
    const [noStrip, noHooks, ok] = JSON.parse(out) as (string | null)[];
    expect(noStrip).toMatch(/Node\.js 22\.18 or later.*22\.5\.0/);
    expect(noHooks).toMatch(/Node\.js 22\.18 or later/);
    expect(ok).toBeNull();
  });
});
