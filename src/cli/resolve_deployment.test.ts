/**
 * resolve_deployment.test.ts — what a one-file project's export may be.
 */
import {describe, expect, it} from 'vitest';
import {
  AwsSubnet,
  AwsVpc,
  Subnet,
  VirtualNetwork,
  createFractal,
} from '@fractal_cloud/sdk';
import {defineDeployment} from '@fractal_cloud/sdk/deployment';
import {resolveDeployment} from './resolve_deployment';
import {DeploymentContractError} from './deployment_contract_error';
import {localProblems} from './local_problems';
import {withEnvironment} from './environment_override';

const owner = {ownerType: 'Personal', ownerId: 'owner-1'};

const makeFractal = (id = 'net') =>
  createFractal({
    id,
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId: {...owner, name: 'team'},
    blueprint: bp => {
      const network = bp.add(
        VirtualNetwork({id: 'main-network'}).withCidrBlock('10.0.0.0/16'),
      );
      const subnet = bp.add(
        Subnet({id: 'app-subnet'})
          .withCidrBlock('10.0.1.0/24')
          .dependsOn(network),
      );
      return {network, subnet};
    },
  });

const makeDeployment = (name = 'net-dev') => {
  const fractal = makeFractal();
  return defineDeployment({
    fractal,
    liveSystem: fractal.toLiveSystem({
      name,
      environment: {...owner, name: 'dev'},
      select: {'main-network': AwsVpc({}), 'app-subnet': AwsSubnet({})},
    }),
  });
};

describe('defineDeployment', () => {
  it('returns what it is given, so a plain object works the same', () => {
    const d = makeDeployment();
    expect(defineDeployment(d)).toBe(d);
  });
});

describe('resolveDeployment', () => {
  it('takes the default export', () => {
    const d = makeDeployment();
    expect(resolveDeployment({default: d}, undefined)).toBe(d);
  });

  it('accepts a deployment without a fractal (its blueprint is registered elsewhere)', () => {
    const {liveSystem} = makeDeployment();
    expect(resolveDeployment({default: {liveSystem}}, undefined)).toEqual({
      liveSystem,
    });
  });

  it('takes a named export with --name, and lists the deployments when the name is wrong', () => {
    const api = makeDeployment('api');
    const web = makeDeployment('web');
    const mod = {api, web, helper: 42};
    expect(resolveDeployment(mod, 'web')).toBe(web);
    expect(() => resolveDeployment(mod, 'db')).toThrow(
      /no export named 'db'.*api, web/,
    );
  });

  it('names the deployments to choose from when there is no default export', () => {
    const mod = {api: makeDeployment('api'), web: makeDeployment('web')};
    expect(() => resolveDeployment(mod, undefined)).toThrow(
      DeploymentContractError,
    );
    expect(() => resolveDeployment(mod, undefined)).toThrow(
      /no default export.*--name api.*--name web/s,
    );
  });

  it('refuses a bare Live System, saying how to wrap it', () => {
    const {liveSystem} = makeDeployment();
    expect(() => resolveDeployment({default: liveSystem}, undefined)).toThrow(
      /is a Live System.*defineDeployment\(\{fractal, liveSystem\}\)/s,
    );
  });

  it('refuses a specialization in place of the base Fractal', () => {
    const fractal = makeFractal();
    const {liveSystem} = makeDeployment();
    expect(() =>
      resolveDeployment(
        {default: {fractal: fractal.specialize(), liveSystem}},
        undefined,
      ),
    ).toThrow(/'fractal' that is not a base Fractal.*not a specialization/);
  });

  it('refuses anything else, describing the expected shape', () => {
    for (const value of [undefined, null, 42, 'x', {}, {liveSystem: {}}]) {
      expect(() => resolveDeployment({default: value}, undefined)).toThrow(
        /defineDeployment/,
      );
    }
  });
});

describe('localProblems', () => {
  it('passes a deployment built through typed offer selection', () => {
    expect(localProblems(makeDeployment())).toEqual([]);
  });

  it('refuses a Live System that instantiates a different Fractal or version', () => {
    const d = makeDeployment();
    const other = makeFractal('other');
    expect(localProblems({fractal: other, liveSystem: d.liveSystem})).toEqual([
      expect.stringMatching(/instantiates 'net' 1\.0\.0.*'other' 1\.0\.0/),
    ]);
  });

  it("reports the SDK's structure problems of a hand-edited Live System", () => {
    const d = makeDeployment();
    const liveSystem = {
      ...d.liveSystem,
      components: d.liveSystem.components.map(c =>
        c.id === 'app-subnet' ? {...c, dependencies: ['nowhere']} : c,
      ),
    };
    expect(localProblems({fractal: d.fractal, liveSystem})).toEqual([
      expect.stringContaining('nowhere'),
    ]);
  });

  it('refuses a Live System with no environment to deploy to', () => {
    const d = makeDeployment();
    const liveSystem = {...d.liveSystem, environment: {...owner}};
    expect(localProblems({liveSystem})).toEqual([
      expect.stringMatching(/no environment.*--env/),
    ]);
  });
});

describe('withEnvironment', () => {
  it('replaces the environment name and keeps its owner', () => {
    const d = withEnvironment(makeDeployment(), 'prod');
    expect(d.liveSystem.environment).toEqual({...owner, name: 'prod'});
  });

  it('takes a full <ownerType>/<ownerId>/<name> id', () => {
    const d = withEnvironment(makeDeployment(), 'Organizational/org-9/prod');
    expect(d.liveSystem.environment).toEqual({
      ownerType: 'Organizational',
      ownerId: 'org-9',
      name: 'prod',
    });
  });

  it('refuses a malformed id', () => {
    expect(() => withEnvironment(makeDeployment(), 'a/b')).toThrow(/--env/);
    expect(() => withEnvironment(makeDeployment(), 'a//c')).toThrow(/--env/);
  });

  it('never changes the object the file exported', () => {
    const d = makeDeployment();
    withEnvironment(d, 'prod');
    expect(d.liveSystem.environment.name).toBe('dev');
  });
});
