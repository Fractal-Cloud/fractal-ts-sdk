import {join} from 'node:path';
import type {CliCommand} from '../cli_command';
import type {CliDeps} from '../cli_deps';
import type {CliOutput} from '../cli_output';

/**
 * `fractal-sdk init`: write a `tsconfig.json` an editor reads for autocomplete
 * and type errors. The runner itself never reads it. It points the SDK's types
 * at the runner's own installation, so it works with no `npm install`, and it
 * allows only TypeScript that Node.js can run by stripping types.
 */
export const initCommand = async (
  cmd: CliCommand,
  deps: CliDeps,
  out: CliOutput,
): Promise<number> => {
  const target = join(deps.cwd, 'tsconfig.json');
  if (deps.fileExists(target) && !cmd.force) {
    out.error('tsconfig.json already exists; pass --force to overwrite it', {
      file: target,
    });
    return 1;
  }
  const root = deps.sdkPackageRoot.replace(/[\\/]+$/, '');
  const config = {
    compilerOptions: {
      target: 'esnext',
      module: 'preserve',
      moduleResolution: 'bundler',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      allowImportingTsExtensions: true,
      erasableSyntaxOnly: true,
      verbatimModuleSyntax: true,
      paths: {
        '@fractal_cloud/sdk': [`${root}/dist/index.d.mts`],
        '@fractal_cloud/sdk/deployment': [
          `${root}/dist/deployment/index.d.mts`,
        ],
      },
    },
  };
  deps.writeFile(target, `${JSON.stringify(config, null, 2)}\n`);
  out.info(
    'Wrote tsconfig.json (for the editor only; the runner does not read it)',
    {
      file: target,
      sdk: root,
    },
  );
  return 0;
};
