/**
 * api_paths.ts — control-plane ids, spelled the way the client spells them
 * (each segment percent-encoded; a missing owner type is `Personal`).
 */
import type {
  LiveSystem,
  OwnerRef,
  PublishableFractal,
} from '@fractal_cloud/sdk';

const segment = (value: string): string => encodeURIComponent(value);

const ownerPath = (o: OwnerRef): string =>
  [o.ownerType ?? 'Personal', o.ownerId ?? '', o.name ?? '']
    .map(segment)
    .join('/');

/** `<ownerType>/<ownerId>/<boundedContext>/<name>`, the Live System's id. */
export const liveSystemPath = (ls: LiveSystem): string =>
  `${ownerPath(ls.boundedContext)}/${segment(ls.name)}`;

/** `/blueprints/<boundedContext>/<fractal>/<version>`. */
export const blueprintPath = (f: PublishableFractal): string =>
  `/blueprints/${ownerPath(f.boundedContext)}/${segment(f.fractalName)}/` +
  `${f.version.major}.${f.version.minor}.${f.version.patch}`;

/** `<ownerType>/<ownerId>/<name>` of the environment, for log lines. */
export const environmentText = (ls: LiveSystem): string =>
  `${ls.environment.ownerType ?? 'Personal'}/${ls.environment.ownerId ?? ''}/${ls.environment.name ?? ''}`;
