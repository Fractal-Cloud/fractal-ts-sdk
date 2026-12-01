import type {ApiConfig, FractalCloudClient} from '@fractal_cloud/sdk';
import type {ReadOnlyApi} from './read_only_api';
import type {SubmitApi} from './submit_api';

/** What the runner touches outside itself; tests replace each part. */
export type CliDeps = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly cwd: string;
  /** Standard output, one line at a time. */
  readonly write: (line: string) => void;
  /** Standard error, one line at a time. */
  readonly writeError: (line: string) => void;
  /** Import the project file (an absolute path); its module namespace. */
  readonly loadModule: (
    absolutePath: string,
  ) => Promise<Record<string, unknown>>;
  readonly createClient: (cfg: ApiConfig) => FractalCloudClient;
  readonly createReadApi: (cfg: ApiConfig) => ReadOnlyApi;
  readonly createSubmitApi: (cfg: ApiConfig) => SubmitApi;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
  readonly fileExists: (path: string) => boolean;
  readonly writeFile: (path: string, text: string) => void;
  /** The directory of the `@fractal_cloud/sdk` package the runner belongs to. */
  readonly sdkPackageRoot: string;
};
