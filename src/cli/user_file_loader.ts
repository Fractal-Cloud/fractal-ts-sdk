/**
 * user_file_loader.ts — imports a one-file project with Node.js itself.
 *
 * No tsconfig and no compile step: Node.js 22.18 and later strip TypeScript
 * types natively, so `import()` of a `.ts` file just works. What a project
 * directory with no `node_modules` lacks is `@fractal_cloud/sdk` itself; a
 * resolution hook answers that import (and its subpaths) from the runner's own
 * installation, so the project and the runner share one copy of the SDK.
 *
 * Imports only `node:` modules, so it runs unbundled too (its tests import it
 * in a plain `node` child process).
 */
import * as nodeModule from 'node:module';
import {pathToFileURL} from 'node:url';

const SDK = '@fractal_cloud/sdk';

/** The minimum Node.js the runner states: native type stripping plus `registerHooks`. */
const MINIMUM_NODE = '22.18';

/**
 * Why this Node.js cannot run a `.ts` project, or null when it can. Inputs are
 * `process.features`, `process.versions.node` and whether `module.registerHooks`
 * exists, passed in so every branch is testable on one Node.js.
 */
export const typeScriptSupportProblem = (
  features: {typescript?: unknown},
  nodeVersion: string,
  hasRegisterHooks: boolean,
): string | null => {
  if (
    (features.typescript === 'strip' || features.typescript === 'transform') &&
    hasRegisterHooks
  ) {
    return null;
  }
  return (
    `fractal-sdk needs Node.js ${MINIMUM_NODE} or later, which runs TypeScript ` +
    `files natively; this is Node.js ${nodeVersion}. Upgrade Node.js, or, if ` +
    'type stripping was turned off with --no-experimental-strip-types, turn it ' +
    'back on.'
  );
};

/** The problem with the running Node.js, or null. */
export const currentTypeScriptSupportProblem = (): string | null =>
  typeScriptSupportProblem(
    process.features as {typescript?: unknown},
    process.versions.node,
    typeof nodeModule.registerHooks === 'function',
  );

/**
 * Resolve `@fractal_cloud/sdk` and its subpaths as if imported by `anchorUrl`
 * (the runner's own file), whatever file imports them. Every other specifier
 * resolves normally. Returns a function that removes the hook.
 */
export const registerSdkResolution = (anchorUrl: string): (() => void) => {
  const hooks = nodeModule.registerHooks({
    resolve: (specifier, context, nextResolve) => {
      if (specifier === SDK || specifier.startsWith(`${SDK}/`)) {
        return nextResolve(specifier, {...context, parentURL: anchorUrl});
      }
      return nextResolve(specifier, context);
    },
  });
  return () => hooks.deregister();
};

/** Import the project file and return its module namespace. */
export const importUserFile = async (
  absolutePath: string,
): Promise<Record<string, unknown>> =>
  (await import(pathToFileURL(absolutePath).href)) as Record<string, unknown>;
