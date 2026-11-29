/**
 * parse_args.test.ts — the runner's command line.
 */
import {describe, expect, it} from 'vitest';
import {parseCliArgs} from './parse_args';
import {CliUsageError} from './cli_usage_error';

describe('parseCliArgs', () => {
  it('parses a deploy with its file, environment and export name', () => {
    expect(
      parseCliArgs(['deploy', 'infra.ts', '--env', 'dev', '--name', 'api']),
    ).toEqual({
      command: 'deploy',
      file: 'infra.ts',
      env: 'dev',
      name: 'api',
      wait: true,
      offline: false,
      timeoutMinutes: 30,
      yes: false,
      force: false,
    });
  });

  it('reads --no-wait, --timeout, --offline, --yes and --force', () => {
    const parsed = parseCliArgs([
      'destroy',
      'infra.ts',
      '--no-wait',
      '--timeout',
      '5',
      '--yes',
    ]);
    expect(parsed.wait).toBe(false);
    expect(parsed.timeoutMinutes).toBe(5);
    expect(parsed.yes).toBe(true);
    expect(parseCliArgs(['validate', 'x.ts', '--offline']).offline).toBe(true);
    expect(parseCliArgs(['init', '--force']).force).toBe(true);
  });

  it('accepts every subcommand', () => {
    for (const command of ['deploy', 'validate', 'plan', 'destroy']) {
      expect(parseCliArgs([command, 'infra.ts']).command).toBe(command);
    }
    expect(parseCliArgs(['init']).command).toBe('init');
  });

  it('treats no arguments, help and --help as a request for usage', () => {
    expect(parseCliArgs([]).command).toBe('help');
    expect(parseCliArgs(['help']).command).toBe('help');
    expect(parseCliArgs(['deploy', '--help']).command).toBe('help');
  });

  it('refuses an unknown command, an unknown flag, a missing file and extra arguments', () => {
    expect(() => parseCliArgs(['apply', 'infra.ts'])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['deploy', 'infra.ts', '--bogus'])).toThrow(
      CliUsageError,
    );
    expect(() => parseCliArgs(['deploy'])).toThrow(/needs the file/);
    expect(() => parseCliArgs(['deploy', 'a.ts', 'b.ts'])).toThrow(
      CliUsageError,
    );
    expect(() => parseCliArgs(['init', 'a.ts'])).toThrow(CliUsageError);
  });

  it('refuses a timeout that is not a positive number of minutes', () => {
    expect(() => parseCliArgs(['deploy', 'a.ts', '--timeout', '0'])).toThrow(
      /--timeout/,
    );
    expect(() => parseCliArgs(['deploy', 'a.ts', '--timeout', 'x'])).toThrow(
      /--timeout/,
    );
  });
});
