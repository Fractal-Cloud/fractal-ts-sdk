/** The project file does not export a deployment the runner can use (exit code 1). */
export class DeploymentContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeploymentContractError';
  }
}
