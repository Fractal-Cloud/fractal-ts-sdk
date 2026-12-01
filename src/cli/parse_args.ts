import {parseArgs} from 'node:util';
import type {CliCommand} from './cli_command';
import {CliUsageError} from './cli_usage_error';

const FILE_COMMANDS = ['deploy', 'validate', 'plan', 'destroy'] as const;
const DEFAULT_TIMEOUT_MINUTES = 30;

const isFileCommand = (
  value: string,
): value is (typeof FILE_COMMANDS)[number] =>
  (FILE_COMMANDS as readonly string[]).includes(value);

const timeoutMinutes = (raw: string | undefined): number => {
  if (raw === undefined) {
    return DEFAULT_TIMEOUT_MINUTES;
  }
  const minutes = Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    throw new CliUsageError(
      `--timeout takes a positive number of minutes, not '${raw}'.`,
    );
  }
  return minutes;
};

/** Parse `fractal-sdk` arguments (without the node and script paths). */
export const parseCliArgs = (argv: readonly string[]): CliCommand => {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        env: {type: 'string'},
        name: {type: 'string'},
        'no-wait': {type: 'boolean'},
        timeout: {type: 'string'},
        offline: {type: 'boolean'},
        yes: {type: 'boolean'},
        force: {type: 'boolean'},
        help: {type: 'boolean', short: 'h'},
      },
    });
  } catch (err) {
    throw new CliUsageError((err as Error).message);
  }
  const {values, positionals} = parsed;
  const [command, ...rest] = positionals;
  const common = {
    env: values.env,
    name: values.name,
    wait: !(values['no-wait'] ?? false),
    offline: values.offline ?? false,
    timeoutMinutes: timeoutMinutes(values.timeout),
    yes: values.yes ?? false,
    force: values.force ?? false,
  };
  if (values.help || command === undefined || command === 'help') {
    return {...common, command: 'help'};
  }
  if (command === 'init') {
    if (rest.length > 0) {
      throw new CliUsageError(`init takes no file, got '${rest.join(' ')}'.`);
    }
    return {...common, command: 'init'};
  }
  if (!isFileCommand(command)) {
    throw new CliUsageError(
      `Unknown command '${command}'. Commands: ${[...FILE_COMMANDS, 'init'].join(', ')}.`,
    );
  }
  if (rest.length === 0) {
    throw new CliUsageError(
      `${command} needs the file to run, e.g. 'fractal-sdk ${command} infra.ts'.`,
    );
  }
  if (rest.length > 1) {
    throw new CliUsageError(
      `${command} takes one file, got ${rest.length}: ${rest.join(' ')}.`,
    );
  }
  return {...common, command, file: rest[0]};
};
