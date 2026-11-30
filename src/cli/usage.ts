/** `fractal-sdk --help`. */
export const USAGE = `Usage: fractal-sdk <command> [options]
       npx @fractal_cloud/sdk <command> [options]

Commands:
  fractal-sdk deploy <file>     register the blueprint, deploy the Live System and wait
                                until every component is Active
  fractal-sdk validate <file>   check the deployment locally and with the control plane
  fractal-sdk plan <file>       show what a deploy would create, update or delete
  fractal-sdk destroy <file>    delete the Live System (the blueprint stays registered)
  fractal-sdk init              write a tsconfig.json for editor autocomplete only

<file> is a TypeScript (or JavaScript) file whose default export is
defineDeployment({fractal, liveSystem}) from '@fractal_cloud/sdk/deployment'.

Options:
  --env <name|ownerType/ownerId/name>  environment of a new Live System (default:
                                       $FRACTAL_ENVIRONMENT, then the one the file names); an
                                       existing one in another environment is refused
  --name <export>     use a named export instead of the default export
  --no-wait           deploy/destroy: return once submitted
  --timeout <min>     deploy/destroy: how long to wait (default 30)
  --offline           validate: local checks only, no credentials or network
  --yes               destroy: confirm
  --force             init: overwrite an existing tsconfig.json
  --help              show this text

Credentials come from the environment, never from the file:
  FRACTAL_CLIENT_ID, FRACTAL_CLIENT_SECRET   (or SERVICE_ACCOUNT_ID, SERVICE_ACCOUNT_SECRET)
  FRACTAL_API_URL                            optional control-plane URL

Exit codes: 0 success, 1 failure, 2 bad command line.`;
