#!/usr/bin/env node
/**
 * fractal-sdk — runs a one-file Fractal project:
 *
 *   npx @fractal_cloud/sdk deploy infra.ts --env dev
 *
 * The package's `bin`, built to `dist/cli.mjs` by its own tsdown entry. It
 * imports the library by its package name, so the library's own entry points
 * never reference it and importing `@fractal_cloud/sdk` never loads it.
 */
import {nodeCliDeps} from './node_cli_deps';
import {runCli} from './run_cli';

process.exitCode = await runCli(
  process.argv.slice(2),
  nodeCliDeps(import.meta.url),
);
