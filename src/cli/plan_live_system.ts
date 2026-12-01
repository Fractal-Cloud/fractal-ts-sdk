import type {LiveSystem, LiveSystemComponent} from '@fractal_cloud/sdk';
import type {PlanEntry} from './plan_entry';
import type {RemoteComponent} from './remote_component';
import type {RemoteLiveSystem} from './remote_live_system';

/** JSON with object keys sorted, so key order is never a difference. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );

const sortedStable = (values: readonly unknown[]): string =>
  stable(values.map(v => stable(v)).sort());

/**
 * Which parts of a component differ from what is deployed. A part the control
 * plane did not report is not compared.
 */
const differences = (
  local: LiveSystemComponent,
  remote: RemoteComponent,
): string[] => {
  const changes: string[] = [];
  if (remote.type !== undefined && remote.type !== local.type) {
    changes.push('type');
  }
  if (
    remote.parameters !== undefined &&
    stable(remote.parameters) !== stable(local.parameters)
  ) {
    changes.push('parameters');
  }
  if (
    remote.dependencies !== undefined &&
    sortedStable(remote.dependencies) !== sortedStable(local.dependencies)
  ) {
    changes.push('dependencies');
  }
  if (
    remote.links !== undefined &&
    sortedStable(remote.links) !==
      sortedStable(
        local.links.map(l => ({
          componentId: l.componentId,
          settings: l.settings,
        })),
      )
  ) {
    changes.push('links');
  }
  return changes;
};

/**
 * What deploying `ls` would do, against the Live System deployed under its id
 * (null when there is none: everything is created). A deploy sends the whole
 * Live System, so a deployed component the file no longer has is deleted.
 */
export const planLiveSystem = (
  ls: LiveSystem,
  remote: RemoteLiveSystem | null,
): PlanEntry[] => {
  const deployed = new Map(
    (remote?.components ?? []).map(c => [c.id, c] as const),
  );
  const local = new Set(ls.components.map(c => c.id));
  const entries: PlanEntry[] = ls.components.map(c => {
    const current = deployed.get(c.id);
    if (current === undefined) {
      return {action: 'create', id: c.id, type: c.type, changes: []};
    }
    const changes = differences(c, current);
    return {
      action: changes.length > 0 ? 'update' : 'unchanged',
      id: c.id,
      type: c.type,
      changes,
    };
  });
  for (const c of remote?.components ?? []) {
    if (!local.has(c.id)) {
      entries.push({
        action: 'delete',
        id: c.id,
        type: c.type ?? '',
        changes: [],
      });
    }
  }
  return entries;
};
