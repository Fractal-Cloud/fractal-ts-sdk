import type {Deployment} from './deployment';

/**
 * Declare a one-file project's deployment. Returns its argument unchanged: it
 * exists so the export is type-checked in an editor, and a plain
 * `{fractal, liveSystem}` object works the same.
 *
 * ```ts
 * export default defineDeployment({
 *   fractal,
 *   liveSystem: fractal.toLiveSystem({name, environment, select: {...}}),
 * });
 * ```
 */
export const defineDeployment = <D extends Deployment>(deployment: D): D =>
  deployment;
