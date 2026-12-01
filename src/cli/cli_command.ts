/** A parsed `fractal-sdk` command line. */
export type CliCommand = {
  readonly command:
    'deploy' | 'validate' | 'plan' | 'destroy' | 'init' | 'help';
  /** The project file; absent only for `init` and `help`. */
  readonly file?: string;
  /** `--env`: an environment name, or a full `<ownerType>/<ownerId>/<name>` id. */
  readonly env?: string;
  /** `--name`: a named export to use instead of the default export. */
  readonly name?: string;
  /** False with `--no-wait`. */
  readonly wait: boolean;
  /** `--offline`: `validate` runs the local checks only. */
  readonly offline: boolean;
  /** `--timeout`: how long `deploy` and `destroy` wait, in minutes. */
  readonly timeoutMinutes: number;
  /** `--yes`: confirms `destroy`. */
  readonly yes: boolean;
  /** `--force`: `init` overwrites an existing tsconfig.json. */
  readonly force: boolean;
};
