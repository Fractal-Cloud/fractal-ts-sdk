import type {RemoteComponent} from './remote_component';

/** A deployed Live System, as the control plane reports it. */
export type RemoteLiveSystem = {
  readonly status: string;
  readonly components: readonly RemoteComponent[];
};
