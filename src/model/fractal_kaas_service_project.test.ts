/**
 * fractal_kaas_service_project.test.ts — `serviceProject` on `FractalKaaS`
 * (aria-agent-wiit v0.2.0).
 */
import {describe, it, expect} from 'vitest';
import {createFractal} from './core';
import {ContainerPlatform} from './components/network_and_compute';
import {FractalKaaS} from './offers/network_and_compute';
import {secretRef} from './secret';

const BASE = {
  controlPlaneFlavor: 'cp.small',
  workerFlavor: 'w.medium',
  image: 'talos-1.14',
};

/** A Live System with one cluster per entry of `projects`. */
const clusters = (...projects: unknown[]) =>
  createFractal({
    id: 'managed',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId: {id: 'managed-team'},
    blueprint: bp =>
      Object.fromEntries(
        projects.map((_, i) => [
          `cluster-${'abc'[i]}`,
          bp.add(ContainerPlatform({id: `cluster-${'abc'[i]}`})),
        ]),
      ),
  }).toLiveSystem({
    name: 'acme-managed',
    environment: {},
    select: Object.fromEntries(
      projects.map((serviceProject, i) => [
        `cluster-${'abc'[i]}`,
        FractalKaaS(
          (serviceProject === undefined
            ? BASE
            : {...BASE, serviceProject}) as never,
        ),
      ]),
    ) as never,
  }).components;

describe('serviceProject on FractalKaaS', () => {
  it('is not sent unless set', () => {
    expect(clusters(undefined)[0].parameters).toEqual(BASE);
  });

  it.each(['kafka', 'ab', 'a1', 'open-search', 'a'.repeat(22)])(
    'reaches the agent as written: %s',
    name => {
      expect(clusters(name)[0].parameters).toEqual({
        ...BASE,
        serviceProject: name,
      });
    },
  );

  it.each([
    '',
    ' ',
    'a',
    'Kafka',
    '1kafka',
    'kafka-',
    '-kafka',
    'kafka_one',
    'a'.repeat(23),
    secretRef('project'),
    3,
  ])('refuses %j', name => {
    expect(() => clusters(name)).toThrow(/serviceProject/);
  });

  it('refuses two clusters naming one service', () => {
    expect(() => clusters('kafka', 'valkey', 'kafka')).toThrow(
      /'cluster-c'.*serviceProject 'kafka'|'cluster-a'.*serviceProject 'kafka'/,
    );
    expect(() => clusters('kafka', 'valkey', undefined)).not.toThrow();
  });
});
