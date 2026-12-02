import type {RegisteredBlueprintComponent} from './registered_blueprint_component';

/** A blueprint as registered in the control plane (`cloud.blueprints.get`). */
export type RegisteredBlueprint = {
  /** `<ownerType>/<ownerId>/<boundedContext>/<fractal>:<version>`. */
  fractalId: string;
  description: string;
  isPrivate: boolean;
  /** `Draft`, `Active`, … as the control plane reports it. */
  status: string;
  components: RegisteredBlueprintComponent[];
};
