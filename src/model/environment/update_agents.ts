/**
 * environment/update_agents.ts — update the cloud agents of an environment tree.
 *
 * An UPDATE is not a re-initialization. `POST .../initializer/{provider}/update`
 * appends steps to the agent's existing initialization run — its role and
 * permission assignments, its credential mirror, its compute — and a redeploy
 * on the latest published version, then drives only those. That is how an
 * existing agent receives a permission granted after it was initialized. The
 * request has no body and answers 202; the run is then read back through the
 * same `GET .../initializer/{provider}/status` initialization uses.
 *
 * The control plane offers it for AWS, Azure and GCP agents only.
 */
import {withRetryLogging} from '../retry';
import superagent from 'superagent';
import {collectSecrets, redactSecrets, send} from '../api-error';
import {readThroughGatewayTimeouts} from '../gateway_timeout';
import {
  authHeaders,
  elapsedSec,
  log,
  sleepWithin,
  type ApiConfig,
  type LabeledSecret,
} from '../http';
import type {CloudAgent} from './cloud_agents';
import type {CloudAgentTarget} from './cloud_agent_target';
import {
  resolveEnvironment,
  type ManagementEnvironmentNode,
  type ResolvedEnvironment,
} from './environment';
import {
  agentAccountId,
  checkCredentialShape,
  envUri,
  fetchInitializationStatus,
  initHeaders,
  logSteps,
  partialAwsCredentials,
  providerCredentialsFor,
  providerPath,
  resolveFederatedToken,
  withVersionHint,
  type InitializationRun,
} from './service';
import {formatEnvironmentId, type ProviderCredentials} from './types';
import type {ProviderCredentialsInput} from './provider_credentials_input';
import type {UpdateEnvironmentAgentsOptions} from './update_environment_agents_options';
import type {EnvironmentUpdateResult} from './environment_update_result';

const DEFAULT_POLL_INTERVAL_MS = 30_000;
const DEFAULT_TIMEOUT_MS = 55 * 60_000;

/** The providers whose agents the control plane can update. */
const UPDATABLE: ReadonlySet<CloudAgent['provider']> = new Set([
  'AWS',
  'AZURE',
  'GCP',
]);

const updateFailure = (provider: string, run: InitializationRun): string => {
  const lines = (run.steps ?? [])
    .filter(s => s.status === 'Failed')
    .map(
      s =>
        `      - ${s.resourceName ?? '(unknown)'}: ${s.lastOperationStatusMessage ?? 'Failed'}`,
    );
  return `${provider} cloud-agent update failed:\n${lines.join('\n')}`;
};

/** How far a run's steps reach: their count and their highest order. */
const extent = (run: InitializationRun): {count: number; maxOrder: number} => {
  const steps = run.steps ?? [];
  return {
    count: steps.length,
    maxOrder: steps.reduce((max, s) => Math.max(max, s.order ?? 0), 0),
  };
};

/** True when `run` carries steps `before` did not: the update's. */
const hasUpdateSteps = (
  run: InitializationRun,
  before: InitializationRun,
): boolean => {
  const now = extent(run);
  const then = extent(before);
  return now.count > then.count || now.maxOrder > then.maxOrder;
};

/** True when `credentials` carry anything for `agent`'s provider. */
const coversProvider = (
  credentials: ProviderCredentialsInput | undefined,
  agent: CloudAgent,
): credentials is ProviderCredentialsInput =>
  credentials !== undefined &&
  credentials !== null &&
  Boolean(
    credentials[agent.provider.toLowerCase() as keyof ProviderCredentialsInput],
  );

/** Poll an update to a terminal status, ignoring the run it was started over. */
const awaitUpdate = async (
  env: ResolvedEnvironment,
  agent: CloudAgent,
  cfg: ApiConfig,
  before: InitializationRun,
  opts: {
    quiet: boolean;
    pollIntervalMs: number;
    timeoutMs: number;
    /** Time the snapshot spent waiting out gateway timeouts, out of `timeoutMs`. */
    spentMs: number;
  },
): Promise<void> => {
  const envId = formatEnvironmentId(env.id);
  const provider = agent.provider;
  const startMs = Date.now();
  const deadline = startMs + opts.timeoutMs - opts.spentMs;
  let round = 0;
  // An update APPENDS its steps to the agent's existing run, which is usually
  // Completed. Until a read shows those steps, the run is the one the update was
  // started over, and its status says nothing about the update — so only a run
  // with more steps (or a higher step order) than the snapshot is judged. Any
  // other difference (a timestamp, a retried step) is not proof of the update.
  let pickedUp = false;
  // Read at least once, however little of the limit is left.
  while (round === 0 || Date.now() < deadline) {
    round++;
    const run = await readThroughGatewayTimeouts(
      () => fetchInitializationStatus(env, provider, cfg),
      {
        what: `${provider} cloud-agent update`,
        deadline,
        intervalMs: opts.pollIntervalMs,
        quiet: opts.quiet,
        logFields: {env: envId, provider},
      },
    );
    if (run === null) {
      log(opts.quiet, 'CHECK', 'Initialization run not found', {
        env: envId,
        provider,
        round,
        elapsed: elapsedSec(startMs),
      });
      await sleepWithin(opts.pollIntervalMs, deadline);
      continue;
    }
    pickedUp = pickedUp || hasUpdateSteps(run, before);
    if (!pickedUp) {
      log(opts.quiet, 'CHECK', 'Waiting for the cloud-agent update to start', {
        env: envId,
        provider,
        round,
        status: run.status,
        elapsed: elapsedSec(startMs),
      });
      await sleepWithin(opts.pollIntervalMs, deadline);
      continue;
    }
    logSteps(opts.quiet, envId, provider, run);
    if (run.status === 'Completed') {
      log(opts.quiet, 'INFO', 'Cloud-agent update completed', {
        env: envId,
        provider,
        elapsed: elapsedSec(startMs),
      });
      return;
    }
    if (run.status === 'Cancelled') {
      log(opts.quiet, 'ERROR', 'Cloud-agent update cancelled', {
        env: envId,
        provider,
        elapsed: elapsedSec(startMs),
      });
      throw new Error(`${provider} cloud-agent update was cancelled.`);
    }
    // A run reads Failed as soon as a step does, but only a Failed step is a
    // verdict: with none yet the drive is still working, so keep polling.
    if (
      run.status === 'Failed' &&
      (run.steps ?? []).some(s => s.status === 'Failed')
    ) {
      log(opts.quiet, 'ERROR', 'Cloud-agent update failed', {
        env: envId,
        provider,
        elapsed: elapsedSec(startMs),
      });
      throw new Error(updateFailure(provider, run));
    }
    log(opts.quiet, 'CHECK', 'Polling cloud-agent update', {
      env: envId,
      provider,
      round,
      status: run.status,
      elapsed: elapsedSec(startMs),
    });
    await sleepWithin(opts.pollIntervalMs, deadline);
  }
  log(opts.quiet, 'ERROR', 'Cloud-agent update timed out', {
    env: envId,
    provider,
    elapsed: elapsedSec(startMs),
    timeoutMs: opts.timeoutMs,
  });
  throw new Error(`${provider} cloud-agent update timed out.`);
};

/**
 * Update the cloud agents an environment tree declares (all of them, or those
 * `only` selects): management environment first, then each operational
 * environment, one agent at a time. Writes no environment — deploy the tree
 * first if it changed.
 */
export async function updateEnvironmentAgents(
  management: ManagementEnvironmentNode,
  apiConfig: ApiConfig,
  opts: UpdateEnvironmentAgentsOptions = {},
): Promise<EnvironmentUpdateResult> {
  const cfg = withRetryLogging(apiConfig, opts.quiet ?? false);
  const tree = resolveEnvironment(management);
  const quiet = opts.quiet ?? false;
  const mode = opts.agentUpdate ?? 'fire-and-forget';
  const pollIntervalMs = opts.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const managementEnvId = formatEnvironmentId(tree.management.id);

  const target = (
    env: ResolvedEnvironment,
    agent: CloudAgent,
  ): CloudAgentTarget => ({
    environment: {...env.id},
    tier:
      formatEnvironmentId(env.id) === managementEnvId
        ? 'management'
        : 'operational',
    provider: agent.provider,
    accountId: agentAccountId(agent),
    region: agent.region,
  });

  const selected = [tree.management, ...tree.operationals].flatMap(env =>
    env.cloudAgents
      .filter(agent => (opts.only ? opts.only(target(env, agent)) : true))
      .map(agent => ({env, agent})),
  );

  // Everything that can be refused without the control plane is refused before
  // the first request, so a bad call updates nothing rather than half the tree.
  // (A resolver's credentials only exist once it is asked, right before each
  // agent's update, so what IT returns is checked there.)
  if (selected.length === 0) {
    throw new Error(
      `No cloud agent to update: the tree of '${managementEnvId}' declares none` +
        (opts.only ? ' that `only` selects.' : '.'),
    );
  }
  const notUpdatable = selected.filter(
    ({agent}) => !UPDATABLE.has(agent.provider),
  );
  if (notUpdatable.length > 0) {
    const names = notUpdatable
      .map(
        ({env, agent}) => `${agent.provider} (${formatEnvironmentId(env.id)})`,
      )
      .join(', ');
    throw new Error(
      `${names} cannot be updated: the control plane updates AWS, Azure and GCP agents only. ` +
        'Leave them out with `only`.',
    );
  }
  const source = opts.providerCredentials;
  const staticCredentials = typeof source === 'function' ? undefined : source;
  if (staticCredentials !== undefined) {
    const covered = selected.filter(({agent}) =>
      coversProvider(staticCredentials, agent),
    );
    for (const {agent} of covered) {
      // Throws on the shapes initialize refuses too (static and federated mixed,
      // a malformed token). Shape only: no token provider is called here.
      checkCredentialShape(agent, staticCredentials, 'update');
    }
    if (covered.some(({agent}) => agent.provider === 'AWS')) {
      const problem = partialAwsCredentials(staticCredentials);
      if (problem !== null) {
        throw new Error(`providerCredentials.aws: ${problem}`);
      }
    }
  }

  // Every credential this call sends, attached to the config so a server quoting
  // one back from ANY later request (a status poll included) is redacted.
  const secrets: LabeledSecret[] = [
    ...collectSecrets(staticCredentials, 'providerCredentials'),
  ];
  const scopedCfg: ApiConfig = {...cfg, extraSecrets: secrets};
  const result: EnvironmentUpdateResult = {started: [], skipped: []};
  const credentialsFor = providerCredentialsFor(
    source,
    managementEnvId,
    secrets,
    'update',
    'none',
    // This run holds no credentials for the agent's cloud: the job holding
    // them updates it, exactly as a deploy leaves it to that job.
    (env, agent, err) => {
      const message = redactSecrets(
        `Skipped the ${agent.provider} agent of '${formatEnvironmentId(env.id)}': this run holds ` +
          `no ${agent.provider} credentials (${err.message}). The job holding ` +
          `${agent.provider} credentials updates it.`,
        secrets,
      );
      result.skipped.push({
        environment: {...env.id},
        provider: agent.provider,
        reason: 'missing-credentials',
        message,
      });
      if (opts.reporter !== undefined) {
        opts.reporter.notice(message);
      } else {
        log(quiet, 'WARN', message, {
          env: formatEnvironmentId(env.id),
          provider: agent.provider,
        });
      }
    },
  );

  for (const {env, agent} of selected) {
    const envId = formatEnvironmentId(env.id);
    const provider = agent.provider;
    const initializerPath = `initializer/${providerPath[provider]}`;

    // A provider the caller supplies nothing for is updated without provider
    // headers, with the credentials the control plane already holds.
    let providerHeaders: Record<string, string> = {};
    let sent: ProviderCredentials | undefined;
    let credentials: ProviderCredentialsInput | undefined;
    if (source !== undefined) {
      const found = await credentialsFor(env, agent);
      if (found === null) {
        continue;
      }
      credentials = found;
    }

    // Snapshot right before the request, so nothing that happens to the run
    // between the read and the update can pass for the update's own progress.
    // Only minting a federated token comes after it.
    let before: InitializationRun | null = null;
    let snapshotWaitedMs = 0;
    if (mode === 'wait') {
      let timedOutAt: number | undefined;
      before = await readThroughGatewayTimeouts(
        () => fetchInitializationStatus(env, provider, scopedCfg),
        {
          what: `${provider} cloud-agent update`,
          deadline: Date.now() + timeoutMs,
          intervalMs: pollIntervalMs,
          quiet,
          logFields: {env: envId, provider},
          onGatewayTimeout: () => {
            timedOutAt ??= Date.now();
          },
        },
      );
      snapshotWaitedMs = timedOutAt === undefined ? 0 : Date.now() - timedOutAt;
      if (before === null) {
        throw new Error(
          `The ${provider} cloud agent of environment '${envId}' has no initialization run to ` +
            'update. Initialize it first (cloud.environments.deploy).',
        );
      }
    }

    if (coversProvider(credentials, agent)) {
      sent = await resolveFederatedToken(
        credentials,
        agent,
        envId,
        secrets,
        'update',
      );
      providerHeaders = initHeaders(agent, sent, 'update');
    }

    log(quiet, 'INFO', 'Starting cloud-agent update', {
      env: envId,
      provider,
      credentials: Object.keys(providerHeaders).length > 0 ? 'sent' : 'none',
    });
    await withVersionHint(
      agent,
      sent,
      send(
        scopedCfg,
        () =>
          superagent
            .post(envUri(scopedCfg, env, `${initializerPath}/update`))
            .ok(r => r.status === 202)
            .set(authHeaders(scopedCfg))
            .set(providerHeaders),
        collectSecrets(providerHeaders),
      ),
    );
    result.started.push({environment: {...env.id}, provider});

    if (before !== null) {
      await awaitUpdate(env, agent, scopedCfg, before, {
        quiet,
        pollIntervalMs,
        timeoutMs,
        spentMs: snapshotWaitedMs,
      });
    }
  }
  return result;
}
