/**
 * @fractal_cloud/sdk/deployment — the export contract of a one-file project run
 * by `npx @fractal_cloud/sdk deploy <file>`.
 *
 * A separate entry point on purpose: the package root and `./model` are
 * unchanged by the runner, and importing them never loads it.
 */
export type {Deployment} from './deployment';
export {defineDeployment} from './define_deployment';
