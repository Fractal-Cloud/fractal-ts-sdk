/**
 * blueprint/service.ts — reading and deleting a registered blueprint
 * (fractal-blueprints `BlueprintsController`, route
 * `/blueprints/{ownerType}/{ownerId}/{boundedContext}/{fractal}/{version}`).
 * Registering one is `cloud.blueprints.create` (client.ts).
 */
import superagent from 'superagent';
import type {PublishableFractal} from '../core';
import {
  apiUrl,
  authHeaders,
  bcString,
  pathSegment,
  versionString,
} from '../http';
import type {ApiConfig} from '../http';
import {send} from '../api-error';
import type {RegisteredBlueprint} from './registered_blueprint';
import type {RegisteredBlueprintComponent} from './registered_blueprint_component';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isPathPart = (p: string): boolean =>
  p !== '' && p !== '.' && p !== '..' && !p.includes('/');

/**
 * The API path of a blueprint given as the Fractal or as its id string
 * `<ownerType>/<ownerId>/<boundedContext>/<fractal>:<version>`. Each part of a
 * string id is percent-encoded; an id of another shape is refused, since it
 * would name another path.
 */
export const blueprintPath = (target: PublishableFractal | string): string => {
  if (typeof target !== 'string') {
    return `/blueprints/${bcString(target.boundedContext)}/${pathSegment(target.fractalName)}/${versionString(target.version)}`;
  }
  const colon = target.lastIndexOf(':');
  const parts = target.slice(0, colon).split('/');
  const version = target.slice(colon + 1);
  if (
    colon < 0 ||
    parts.length !== 4 ||
    ![...parts, version].every(isPathPart)
  ) {
    throw new Error(
      `'${target}' is not a Fractal id: expected ` +
        '<ownerType>/<ownerId>/<boundedContext>/<fractal>:<version>.',
    );
  }
  return `/blueprints/${[...parts, version].map(pathSegment).join('/')}`;
};

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

const toComponent = (
  raw: Record<string, unknown>,
): RegisteredBlueprintComponent => ({
  id: asString(raw.id),
  type: asString(raw.type),
  displayName: asString(raw.displayName),
  parameters: isRecord(raw.parameters) ? raw.parameters : {},
  dependencies: Array.isArray(raw.dependencies)
    ? raw.dependencies.filter((d): d is string => typeof d === 'string')
    : [],
  links: Array.isArray(raw.links)
    ? raw.links.filter(isRecord).map(l => ({
        componentId: asString(l.componentId),
        settings: isRecord(l.settings) ? l.settings : {},
      }))
    : [],
});

/** Read a registered blueprint; `null` when it is not registered. */
export async function getBlueprint(
  target: PublishableFractal | string,
  cfg: ApiConfig,
): Promise<RegisteredBlueprint | null> {
  const path = blueprintPath(target);
  const res = await send(cfg, () =>
    superagent
      .get(apiUrl(cfg, path))
      .ok(r => r.status === 200 || r.status === 404)
      .set(authHeaders(cfg)),
  );
  if (res.status === 404) {
    return null;
  }
  const body: unknown = res.body;
  const raw = isRecord(body) ? body : {};
  return {
    fractalId: asString(raw.fractalId),
    description: asString(raw.description),
    isPrivate: raw.isPrivate === true,
    status: asString(raw.status),
    components: Array.isArray(raw.components)
      ? raw.components.filter(isRecord).map(toComponent)
      : [],
  };
}

/**
 * Delete a registered blueprint version. Destroy the Live Systems that
 * instantiate it first. Deleting one that is not registered changes nothing.
 */
export async function deleteBlueprint(
  target: PublishableFractal | string,
  cfg: ApiConfig,
): Promise<void> {
  const path = blueprintPath(target);
  await send(cfg, () =>
    superagent.delete(apiUrl(cfg, path)).set(authHeaders(cfg)),
  );
}
