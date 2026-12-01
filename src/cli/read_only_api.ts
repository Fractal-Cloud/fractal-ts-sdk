import type {PublishableFractal} from '@fractal_cloud/sdk';
import type {RemoteLiveSystem} from './remote_live_system';

/**
 * The reads `plan` and the status stream need, beyond what the client offers.
 * GET requests only: nothing here can change anything.
 */
export type ReadOnlyApi = {
  /** Whether this Fractal version's blueprint is registered. */
  readonly blueprintExists: (fractal: PublishableFractal) => Promise<boolean>;
  /** The deployed Live System with this id; null when there is none. */
  readonly liveSystem: (id: string) => Promise<RemoteLiveSystem | null>;
};
