import {environmentText, liveSystemPath} from '../api_paths';
import type {CliCommand} from '../cli_command';
import type {CliDeps} from '../cli_deps';
import type {CliOutput} from '../cli_output';
import {credentialsFromEnv} from '../credentials_from_env';
import {environmentProblem} from '../environment_problem';
import {loadCheckedDeployment} from '../load_checked_deployment';
import {reportValidation} from '../report_validation';
import {watchDeployment} from '../watch_deployment';

/**
 * `fractal-sdk deploy <file>`: the local checks; read the deployed Live System,
 * if any, and refuse (2) when it is in another environment; register the
 * blueprint (when the file exports the Fractal); the control plane's
 * validation; submit the Live System; then stream component status until this
 * submission's mutation has settled (0) or something fails (1). `--no-wait`
 * returns once submitted.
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
  const api = deps.createReadApi(cfg);
  const system = liveSystemPath(ls);
  // Read before anything is written: what it is now decides both whether this
  // deploy may go ahead and, afterwards, when its outcome is this deploy's.
  const before = await api.liveSystem(system);
  if (before !== null) {
    const problem = environmentProblem(ls, system, before);
    if (problem !== null) {
      out.error(problem);
      return 2;
    }
  }
  const client = deps.createClient(cfg);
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
  // Submitted by the runner, not the client's deploy: the control plane answers
  // with this submission's mutation, which is what the wait below is for.
  const mutationId = await deps
    .createSubmitApi(cfg)
    .submit(ls, before !== null);
  if (!cmd.wait) {
    out.info('Submitted; not waiting (--no-wait)', {
      system,
      mutation: mutationId,
    });
    return 0;
  }
  return watchDeployment(
    ls,
    system,
    {before, mutationId},
    api,
    deps,
    out,
    cmd.timeoutMinutes,
  );
};
