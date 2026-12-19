/** Query parameter with the page to open after signing in. */
export const RETURN_TO = 'returnTo';

/** The page to open after signing in. Anything but a path on this instance becomes the start page. */
export function toReturnAddress(returnTo: string | null): string {
  return returnTo?.startsWith('/') && isOnThisInstance(returnTo)
    ? returnTo
    : '/';
}

/** Resolves the path as a browser would, which reads `/\example.com` as another site, for example. */
function isOnThisInstance(path: string): boolean {
  const instance = 'http://instance.invalid';
  const url = URL.parse(path, instance);
  return url?.origin === instance && !url.pathname.startsWith('//');
}
