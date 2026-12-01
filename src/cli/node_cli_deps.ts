import {existsSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createFractalCloudClient} from '@fractal_cloud/sdk';
import type {CliDeps} from './cli_deps';
import {createFetchReadOnlyApi} from './fetch_read_only_api';
import {createFetchSubmitApi} from './fetch_submit_api';
import {
  currentTypeScriptSupportProblem,
  importUserFile,
  registerSdkResolution,
} from './user_file_loader';

/**
 * The real process, file system and network. `selfUrl` is the runner's own
 * module URL (`dist/cli.mjs`): the project file's `@fractal_cloud/sdk` imports
 * resolve from there, and the package root is its parent directory.
 */
export const nodeCliDeps = (selfUrl: string): CliDeps => {
  let resolutionRegistered = false;
  return {
    env: process.env,
    cwd: process.cwd(),
    write: line => process.stdout.write(`${line}\n`),
    writeError: line => process.stderr.write(`${line}\n`),
    loadModule: async absolutePath => {
      const problem = currentTypeScriptSupportProblem();
      if (problem !== null) {
        throw new Error(problem);
      }
      if (!resolutionRegistered) {
        registerSdkResolution(selfUrl);
        resolutionRegistered = true;
      }
      return importUserFile(absolutePath);
    },
    createClient: cfg => createFractalCloudClient(cfg),
    createReadApi: cfg => createFetchReadOnlyApi(cfg),
    createSubmitApi: cfg => createFetchSubmitApi(cfg),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    now: () => Date.now(),
    fileExists: path => existsSync(path),
    writeFile: (path, text) => writeFileSync(path, text),
    sdkPackageRoot: fileURLToPath(new URL('..', selfUrl)),
  };
};
