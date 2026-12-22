/**
 * gateway_timeout.ts — waiting out a gateway timeout on a status read.
 *
 * The gateway can answer 403 when it merely ran out of time asking a service of
 * its own (see `isGatewayTimeout`). The work being asked about carries on, so a
 * status read is asked again until the caller's time limit. For reads only:
 * nothing that changes something goes through here.
 */
import {FractalApiError, isGatewayTimeout} from './api-error';
import {log, sleep, sleepWithin} from './http';

export type GatewayTimeoutWait = {
  /** What is being waited for, to name it in the final error. */
  what: string;
  /** `Date.now()` value after which the status is no longer asked for. */
  deadline: number;
  intervalMs: number;
  quiet: boolean;
  logFields: Record<string, string>;
  /** Ask a second time even when `deadline` has passed. */
  retryAtLeastOnce?: boolean;
  /** Told of each gateway timeout `read` answers. */
  onGatewayTimeout?: () => void;
};

/**
 * The error for a wait that ran out on gateway timeouts, `answers` of them in a
 * row. It keeps the type and fields of the last one, so a caller branching on
 * them still can.
 */
export const gatewayTimeoutError = (
  what: string,
  last: FractalApiError,
  answers: number,
): FractalApiError =>
  new FractalApiError(
    `${what} timed out: the gateway ${answers > 1 ? 'kept timing' : 'timed'} ` +
      `out on the status request. Last answer: ${last.message}`,
    last,
  );

/** `read`, repeated while the gateway times out on it. */
export const readThroughGatewayTimeouts = async <T>(
  read: () => Promise<T>,
  wait: GatewayTimeoutWait,
): Promise<T> => {
  for (let answers = 1; ; answers++) {
    try {
      return await read();
    } catch (err) {
      if (!isGatewayTimeout(err)) {
        throw err;
      }
      wait.onGatewayTimeout?.();
      log(
        wait.quiet,
        'WARN',
        'Gateway timed out on a status request, retrying',
        wait.logFields,
      );
      const owed = answers === 1 && wait.retryAtLeastOnce === true;
      await (owed
        ? sleep(wait.intervalMs)
        : sleepWithin(wait.intervalMs, wait.deadline));
      if (!owed && Date.now() >= wait.deadline) {
        const error = gatewayTimeoutError(wait.what, err, answers);
        log(wait.quiet, 'ERROR', error.message, wait.logFields);
        throw error;
      }
    }
  }
};
