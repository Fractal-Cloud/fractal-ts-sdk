import {environmentText, liveSystemPath} from '../api_paths';
import type {CliCommand} from '../cli_command';
import type {CliDeps} from '../cli_deps';
import type {CliOutput} from '../cli_output';
import {credentialsFromEnv} from '../credentials_from_env';
import {loadCheckedDeployment} from '../load_checked_deployment';
import {reportValidation} from '../report_validation';
import {watchDeployment} from '../watch_deployment';

/**
 * `fractal-sdk deploy <file>`: the local checks; register the blueprint (when
 * the file exports the Fractal); the control plane's validation; submit the
 * Live System; then stream component status until all are Active (0) or
 * something fails (1). `--no-wait` returns once submitted.
 */
export const deployCommand = async (
  cmd: CliCommand,
  deps: CliDeps,
  out: CliOutput,
): Promise<number> => {
  const deployment = await loadCheckedDeployment(cmd, deps, out);
  if (deployment === null) {
    return 1;
  }
  const {fractal, liveSystem: ls} = deployment;
  const cfg = credentialsFromEnv(deps.env);
  const client = deps.createClient(cfg);
  const system = liveSystemPath(ls);
  if (fractal !== undefined) {
    const v = fractal.version;
    out.info('Registering blueprint', {
      fractal: `${fractal.fractalName}:${v.major}.${v.minor}.${v.patch}`,
    });
    await client.blueprints.create(fractal);
  }
  if (!reportValidation(await client.liveSystems.validate(ls), system, out)) {
    return 1;
  }
  out.info('Deploying Live System', {
    system,
    environment: environmentText(ls),
    components: ls.components.length,
  });
  // Validated just above, with every issue printed; the SDK's fire-and-forget
  // deploy would repeat it silently.
  await client.liveSystems.deploy(ls, {
    mode: 'fire-and-forget',
    skipValidation: true,
  });
  if (!cmd.wait) {
    out.info('Submitted; not waiting (--no-wait)', {system});
    return 0;
  }
  return watchDeployment(
    ls,
    system,
    deps.createReadApi(cfg),
    deps,
    out,
    cmd.timeoutMinutes,
  );
};
