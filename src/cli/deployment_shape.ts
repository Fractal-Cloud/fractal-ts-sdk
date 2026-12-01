/**
 * deployment_shape.ts — runtime checks of what a project file exports.
 *
 * The file is run with its types stripped, never type-checked, so the runner
 * checks the shape itself before reading any of it.
 */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isVersion = (v: unknown): boolean =>
  isRecord(v) &&
  typeof v.major === 'number' &&
  typeof v.minor === 'number' &&
  typeof v.patch === 'number';

/** What `fractal.toLiveSystem({...})` returns. */
export const looksLikeLiveSystem = (v: unknown): boolean =>
  isRecord(v) &&
  typeof v.name === 'string' &&
  typeof v.fractalName === 'string' &&
  isVersion(v.version) &&
  isRecord(v.boundedContext) &&
  isRecord(v.environment) &&
  Array.isArray(v.components);

/** What `createFractal({...})` returns (a specialization does not qualify). */
export const looksLikeFractal = (v: unknown): boolean =>
  isRecord(v) &&
  typeof v.fractalName === 'string' &&
  isVersion(v.version) &&
  isRecord(v.boundedContext) &&
  isRecord(v.blueprint) &&
  Array.isArray(v.blueprint.components);

const describe = (v: unknown): string => {
  if (v === null) {
    return 'null';
  }
  if (Array.isArray(v)) {
    return 'an array';
  }
  return typeof v === 'object' ? 'an object' : `a ${typeof v}`;
};

/** Why `value` is not a deployment, or null when it is one. */
export const deploymentShapeProblem = (value: unknown): string | null => {
  if (!isRecord(value)) {
    return `is ${describe(value)}, not a deployment`;
  }
  if (looksLikeLiveSystem(value)) {
    return (
      'is a Live System, not a deployment: wrap it, with the Fractal it ' +
      'instantiates, in defineDeployment({fractal, liveSystem})'
    );
  }
  if (looksLikeFractal(value)) {
    return (
      'is a Fractal, not a deployment: select its offers with ' +
      'fractal.toLiveSystem({...}) and export defineDeployment({fractal, liveSystem})'
    );
  }
  if (!('liveSystem' in value)) {
    return "has no 'liveSystem'";
  }
  if (!looksLikeLiveSystem(value.liveSystem)) {
    return "has a 'liveSystem' that is not a Live System (what fractal.toLiveSystem({...}) returns)";
  }
  if (value.fractal !== undefined && !looksLikeFractal(value.fractal)) {
    return (
      "has a 'fractal' that is not a base Fractal: pass what createFractal " +
      'returns, not a specialization of it'
    );
  }
  return null;
};
