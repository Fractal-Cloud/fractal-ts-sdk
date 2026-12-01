import type {LiveSystem} from '@fractal_cloud/sdk';

/** Submitting a Live System: the one write `deploy` makes on its own. */
export type SubmitApi = {
  /**
   * Create (`exists` false: `POST /livesystems`) or update (`PUT`) the Live
   * System; resolves to the id of the mutation the control plane created for
   * this submission, or undefined when its answer names none.
   */
  readonly submit: (
    ls: LiveSystem,
    exists: boolean,
  ) => Promise<string | undefined>;
};
