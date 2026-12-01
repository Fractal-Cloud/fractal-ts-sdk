/** What a deploy would do to one component. */
export type PlanEntry = {
  readonly action: 'create' | 'update' | 'unchanged' | 'delete';
  readonly id: string;
  readonly type: string;
  /** For `update`: which of type, parameters, dependencies and links differ. */
  readonly changes: readonly string[];
};
