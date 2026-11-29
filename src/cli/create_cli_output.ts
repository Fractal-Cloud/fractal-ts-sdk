import {redactSecrets} from '@fractal_cloud/sdk';
import type {CliOutput} from './cli_output';

/** A field value, quoted when it would otherwise run into the next field. */
const fieldValue = (value: string | number): string => {
  const text = String(value);
  return /[\s"]/.test(text) || text === '' ? JSON.stringify(text) : text;
};

/**
 * The runner's output. `secrets` are redacted out of every line, whatever
 * produced it: an error message, a file name, a value the control plane
 * echoed.
 */
export const createCliOutput = (
  sinks: {
    readonly write: (line: string) => void;
    readonly writeError: (line: string) => void;
    readonly now: () => number;
  },
  secrets: readonly string[],
): CliOutput => {
  const nonEmpty = secrets.filter(s => s !== '');
  const safe = (text: string): string =>
    nonEmpty.length === 0 ? text : redactSecrets(text, nonEmpty);
  const line =
    (level: string, sink: (line: string) => void) =>
    (
      message: string,
      fields: Record<string, string | number | undefined> = {},
    ): void => {
      const fieldText = Object.entries(fields)
        .filter((entry): entry is [string, string | number] => {
          return entry[1] !== undefined;
        })
        .map(([k, v]) => `${k}=${fieldValue(v)}`)
        .join(' ');
      const ts = new Date(sinks.now()).toISOString();
      sink(
        safe(
          `[${ts}] ${level.padEnd(5)} ${message}${fieldText ? '  ' + fieldText : ''}`,
        ),
      );
    };
  return {
    print: text => {
      for (const l of text.split('\n')) {
        sinks.write(safe(l));
      }
    },
    info: line('INFO', sinks.write),
    check: line('CHECK', sinks.write),
    warn: line('WARN', sinks.write),
    error: line('ERROR', sinks.writeError),
  };
};
