/**
 * A read the runner made failed. Carries the HTTP status and the request's
 * method and path only: never a header, so never a credential.
 */
export class ReadOnlyApiError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status: number | undefined) {
    super(message);
    this.name = 'ReadOnlyApiError';
    this.status = status;
  }
}
