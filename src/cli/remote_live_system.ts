import type {RemoteComponent} from './remote_component';

/** A deployed Live System, as the control plane reports it. */
export type RemoteLiveSystem = {
  readonly status: string;
  /**
   * `<ownerType>/<ownerId>/<name>` of the environment it is deployed in;
   * absent when the control plane did not say.
   */
  readonly environment?: string;
  /**
   * Its current mutation. Every accepted deploy creates a new one, so a
   * different id after a deploy means the control plane picked it up.
   */
  readonly mutationId?: string;
  /** The components of its current mutation. */
  readonly components: readonly RemoteComponent[];
};
