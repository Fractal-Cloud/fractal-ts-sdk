/**
 * Everything the runner prints. Status lines follow the SDK's wait-mode log
 * format (`[<ISO time>] LEVEL message  key=value ...`); `print` writes plain
 * text (usage, plans). Every line has the client secret redacted out. A field
 * whose value is undefined is left out.
 */
export type CliOutput = {
  readonly print: (text: string) => void;
  readonly info: (
    message: string,
    fields?: Record<string, string | number | undefined>,
  ) => void;
  readonly check: (
    message: string,
    fields?: Record<string, string | number | undefined>,
  ) => void;
  readonly warn: (
    message: string,
    fields?: Record<string, string | number | undefined>,
  ) => void;
  /** Written to standard error. */
  readonly error: (
    message: string,
    fields?: Record<string, string | number | undefined>,
  ) => void;
};
