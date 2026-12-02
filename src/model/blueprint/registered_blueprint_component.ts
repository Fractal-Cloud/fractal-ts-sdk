/**
 * One component of a registered blueprint, as the control plane stores it: an
 * abstract Component contract (`Storage.ObjectStorage`), never an offer.
 */
export type RegisteredBlueprintComponent = {
  id: string;
  type: string;
  displayName: string;
  parameters: Record<string, unknown>;
  dependencies: string[];
  links: {componentId: string; settings: Record<string, unknown>}[];
};
