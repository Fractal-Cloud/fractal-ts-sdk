import type {ParameterValidationResult} from '@fractal_cloud/sdk';
import type {CliOutput} from './cli_output';

/**
 * Print the control plane's parameter validation: one line per skipped
 * component and per issue (blocking ones as errors), then the verdict. True
 * when nothing blocks the deploy. No result (an older control plane) is a
 * warning, not a failure: the deploy itself still validates.
 */
export const reportValidation = (
  result: ParameterValidationResult | undefined,
  system: string,
  out: CliOutput,
): boolean => {
  if (result === undefined) {
    out.warn('Control-plane validation unavailable', {system});
    return true;
  }
  for (const c of result.components) {
    if (c.validated === false) {
      out.warn('Validation skipped a component', {
        component: c.componentId,
        reason: c.unvalidatedReason ?? 'unknown',
      });
    }
  }
  const issues = [
    ...result.liveSystemIssues.map(issue => ({
      issue,
      component: undefined,
      field: undefined,
    })),
    ...result.components.flatMap(c =>
      c.fields.flatMap(f =>
        f.issues.map(issue => ({
          issue,
          component: c.componentId,
          field: f.field,
        })),
      ),
    ),
  ];
  for (const {issue, component, field} of issues) {
    const fields = {component, field, code: issue.code};
    if (issue.blocking) {
      out.error(`Validation error: ${issue.message}`, fields);
    } else {
      const kind =
        issue.severity === 'warn' ? 'warning' : 'error (not enforced)';
      out.warn(`Validation ${kind}: ${issue.message}`, fields);
    }
  }
  const summary = {
    system,
    errors: result.summary.errors,
    warnings: result.summary.warnings,
  };
  if (result.valid) {
    out.info('Validation passed', summary);
  } else {
    out.error('Validation failed', summary);
  }
  return result.valid;
};
