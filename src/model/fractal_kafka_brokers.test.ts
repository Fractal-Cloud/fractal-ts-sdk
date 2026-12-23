/**
 * FractalKafka's `brokers` against its `replicas`, the controller quorum: the
 * agent refuses fewer brokers than the quorum, and cannot manage a cluster it
 * has scaled beyond it. Also the parity of `replicas`, for Kafka and Artemis.
 */
import {describe, it, expect} from 'vitest';
import {createFractal} from './core';
import type {LiveSystemComponent} from './core';
import {Broker} from './components/messaging';
import {FractalArtemis, FractalKafka} from './offers/fractal_cloud_messaging';
import {secretRef} from './secret';
import {refuseReplicaParity} from './offers/fractal_cloud_rules';
import {refuseUnusableBrokers} from './offers/fractal_kafka_brokers';

/** A standalone broker with `config`: the designated families need no cluster. */
const build = (
  config: Record<string, unknown>,
  offer: typeof FractalKafka | typeof FractalArtemis = FractalKafka,
): LiveSystemComponent =>
  createFractal({
    id: 'managed',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId: {id: 'managed-team'},
    blueprint: bp => ({service: bp.add(Broker({id: 'service'}))}),
  })
    .toLiveSystem({
      name: 'acme-managed',
      environment: {},
      select: {service: offer(config as never)},
    })
    .components.find(c => c.id === 'service')!;

const SCALED = 'cannot manage a Kafka cluster after it scales';

describe('FractalKafka brokers and replicas', () => {
  it.each([
    ['neither', {}],
    ['replicas alone', {replicas: 5}],
    ['brokers at the default quorum', {brokers: 3}],
    ['brokers at the quorum', {brokers: 5, replicas: 5}],
    ['brokers 0, which the agent reads as unset', {brokers: 0}],
  ])('keeps %s as written', (_, config) => {
    expect(build(config).parameters).toMatchObject(config);
  });

  it.each([
    [{brokers: 4}, 3],
    [{brokers: 9}, 3],
    [{brokers: 7, replicas: 5}, 5],
  ])('refuses %o, more brokers than the quorum', (config, replicas) => {
    expect(() => build(config)).toThrow(SCALED);
    expect(() => build(config)).toThrow(
      `lower brokers to ${replicas} or remove it`,
    );
  });

  it('refuses fewer brokers than the quorum', () => {
    expect(() => build({brokers: 3, replicas: 5})).toThrow(
      'brokers is 3, below the controller quorum of 5 (replicas)',
    );
  });

  it.each([
    {brokers: secretRef('size')},
    {brokers: 5, replicas: secretRef('size')},
    {replicas: secretRef('size')},
  ])('refuses an environment-secret reference: %o', config => {
    expect(() => build(config)).toThrow(
      'cannot be an environment-secret reference',
    );
  });
});

describe('broker replicas parity', () => {
  it.each([3, 5, 7, 9])('keeps %i Kafka replicas, an odd number', replicas => {
    expect(build({replicas}).parameters).toMatchObject({replicas});
  });

  it.each([{replicas: 4}, {replicas: 8}, {replicas: 4, brokers: 4}])(
    'refuses %o, an even number of Kafka replicas',
    config => {
      expect(() => build(config)).toThrow(
        `replicas is ${config.replicas}, and a Kafka controller quorum is odd`,
      );
    },
  );

  it.each([6, 8, 10, 12])(
    'keeps %i Artemis replicas, an even number',
    replicas => {
      expect(build({replicas}, FractalArtemis).parameters).toMatchObject({
        replicas,
      });
    },
  );

  it.each([7, 9, 11])(
    'refuses %i Artemis replicas, an odd number',
    replicas => {
      expect(() => build({replicas}, FractalArtemis)).toThrow(
        `replicas is ${replicas}, and Artemis runs primary/backup pairs`,
      );
    },
  );

  it('adds no replicas to a broker that sets none', () => {
    expect(build({}).parameters).not.toHaveProperty('replicas');
    expect(build({}, FractalArtemis).parameters).not.toHaveProperty('replicas');
  });

  it('refuses an environment-secret reference for Artemis replicas', () => {
    expect(() => build({replicas: secretRef('size')}, FractalArtemis)).toThrow(
      'cannot be an environment-secret reference',
    );
  });
});

// The checks on their own, without the contract check that runs before them.
describe('replicas and brokers that are not whole numbers', () => {
  const component = (
    parameters: Record<string, unknown>,
  ): LiveSystemComponent => ({id: 'service', parameters}) as never;

  const NOT_WHOLE = ['abc', '3', '', NaN, Infinity, 3.5, null, {}, [3], true];

  it.each(NOT_WHOLE)('refuses brokers %o', brokers => {
    expect(() => refuseUnusableBrokers(component({brokers}))).toThrow(
      'brokers must be a whole number',
    );
  });

  it.each(NOT_WHOLE)('refuses replicas %o beside brokers', replicas => {
    expect(() =>
      refuseUnusableBrokers(component({brokers: 3, replicas})),
    ).toThrow('replicas must be a whole number');
  });

  it.each(NOT_WHOLE)('refuses replicas %o in the parity check', replicas => {
    for (const parity of ['odd', 'even'] as const) {
      expect(() =>
        refuseReplicaParity(parity, 'why')(component({replicas})),
      ).toThrow('replicas must be a whole number');
    }
  });
});
