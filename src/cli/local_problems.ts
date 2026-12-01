import {liveSystemProblems} from '@fractal_cloud/sdk';
import type {OwnerRef, Version} from '@fractal_cloud/sdk';
import type {Deployment} from '@fractal_cloud/sdk/deployment';

const versionText = (v: Version): string => `${v.major}.${v.minor}.${v.patch}`;

const ownerText = (o: OwnerRef): string =>
  `${o.ownerType ?? 'Personal'}/${o.ownerId ?? ''}/${o.name ?? ''}`;

const isBlank = (s: string | undefined): boolean =>
  s === undefined || s.trim() === '';

/**
 * Everything the runner can find wrong with a deployment before sending
 * anything: the Live System must instantiate the exported Fractal, name an
 * environment, and pass the SDK's own structure check (`liveSystemProblems`).
 * One line per problem; empty when there is none.
 */
export const localProblems = (deployment: Deployment): string[] => {
  const {fractal, liveSystem: ls} = deployment;
  const problems: string[] = [];
  if (fractal !== undefined) {
    if (
      fractal.fractalName !== ls.fractalName ||
      versionText(fractal.version) !== versionText(ls.version)
    ) {
      problems.push(
        `Live System '${ls.name}' instantiates '${ls.fractalName}' ` +
          `${versionText(ls.version)}, but the exported fractal is ` +
          `'${fractal.fractalName}' ${versionText(fractal.version)}.`,
      );
    } else if (
      ownerText(fractal.boundedContext) !== ownerText(ls.boundedContext)
    ) {
      problems.push(
        `Live System '${ls.name}' belongs to Bounded Context ` +
          `${ownerText(ls.boundedContext)}, but the exported fractal to ` +
          `${ownerText(fractal.boundedContext)}.`,
      );
    }
  }
  if (isBlank(ls.environment.name) || isBlank(ls.environment.ownerId)) {
    problems.push(
      `Live System '${ls.name}' has no environment to deploy to: name one in ` +
        'toLiveSystem({environment}) or pass --env.',
    );
  }
  return [...problems, ...liveSystemProblems(ls)];
};
