/**
 * A conditional deploy (`cloud.liveSystems.deploy(ls, {ifMatch})`) the control
 * plane refused because the Live System is no longer the one that was read:
 * it changed since (HTTP 412), or it does not exist. Nothing was written.
 *
 * Read the Live System again (`cloud.liveSystems.outputs`), apply the change to
 * what it now holds, and deploy with its new `etag`.
 */
export class LiveSystemConflictError extends Error {
  readonly liveSystemId: string;

  constructor(liveSystemId: string, reason: string) {
    super(
      `Live System '${liveSystemId}' ${reason}. Nothing was written: read it ` +
        'again with `cloud.liveSystems.outputs`, apply the change to what it ' +
        'now holds, and deploy with its new etag.',
    );
    this.name = 'LiveSystemConflictError';
    this.liveSystemId = liveSystemId;
  }
}
