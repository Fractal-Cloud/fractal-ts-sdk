const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether `FRACTAL_API_URL` would send the client secret in clear text to
 * another machine: not https, and not this one. An unset or unparsable value
 * is not (the default is https; a bad URL fails on the first request).
 */
export const isInsecureApiUrl = (value: string | undefined): boolean => {
  if (value === undefined || value === '') {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol !== 'https:' && !LOCAL_HOSTS.has(url.hostname);
};
