import type {LiveSystem, PublishableFractal} from '@fractal_cloud/sdk';

/**
 * What a one-file project exports for `fractal-sdk deploy`: the Live System to
 * deploy and, optionally, the Fractal whose blueprint it instantiates.
 *
 * - `liveSystem` is what `fractal.toLiveSystem({...})` (or
 *   `fractal.specialize()....toLiveSystem({...})`) returns: offer selection
 *   exactly as the SDK models it.
 * - `fractal` is the base Fractal `createFractal` returns. When present, the
 *   runner registers its blueprint (create, or update in place) before
 *   deploying. Leave it out when the blueprint is registered elsewhere.
 */
export type Deployment = {
  readonly fractal?: PublishableFractal;
  readonly liveSystem: LiveSystem;
};
