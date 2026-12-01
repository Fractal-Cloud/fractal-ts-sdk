/** One component of a deployed Live System, as the control plane reports it. */
export type RemoteComponent = {
  readonly id: string;
  readonly status: string;
  readonly type?: string;
  readonly parameters?: Record<string, unknown>;
  readonly dependencies?: readonly string[];
  readonly links?: readonly unknown[];
  /** What the agent last said about this component, e.g. why it failed. */
  readonly lastOperationStatusMessage?: string;
  readonly errorCode?: string;
};
