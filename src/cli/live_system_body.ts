/**
 * live_system_body.ts — the body of `POST /livesystems` and
 * `PUT /livesystems/{id}`, exactly as the SDK client sends it.
 *
 * The runner submits the Live System itself, because the control plane answers
 * with the new mutation and the client's deploy does not return it (see
 * fetch_submit_api.ts). This mirrors the client's private `buildBody`; the test
 * "sends the same request body the SDK client sends" compares the two.
 */
import type {LiveSystem} from '@fractal_cloud/sdk';
import {liveSystemPath} from './api_paths';

const segment = (value: string): string => encodeURIComponent(value);

export const liveSystemBody = (ls: LiveSystem): Record<string, unknown> => {
  const bc = ls.boundedContext;
  const bcPath = [bc.ownerType ?? 'Personal', bc.ownerId ?? '', bc.name ?? '']
    .map(segment)
    .join('/');
  const v = ls.version;
  return {
    liveSystemId: liveSystemPath(ls),
    fractalId: `${bcPath}/${segment(ls.fractalName)}:${v.major}.${v.minor}.${v.patch}`,
    blueprintMap: Object.fromEntries(
      ls.components.map(c => [
        c.id,
        {
          type: c.type,
          id: c.id,
          displayName: c.displayName,
          provider: c.provider,
          deliveryModel: c.deliveryModel,
          ...(c.reference === undefined
            ? {}
            : {
                reference: {
                  liveSystemId: c.reference.liveSystemId,
                  componentId: c.reference.componentId,
                },
              }),
          parameters: c.parameters,
          dependencies: [...c.dependencies],
          links: c.links.map(l => ({
            componentId: l.componentId,
            settings: l.settings,
          })),
        },
      ]),
    ),
    environment: {
      id: {
        type: ls.environment.ownerType ?? 'Personal',
        ownerId: ls.environment.ownerId ?? '',
        shortName: ls.environment.name ?? '',
      },
      parameters: {},
    },
  };
};
