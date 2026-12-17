/** Only a path inside this app: no other site, no protocol-relative "//host", not the pages outside the shell. */
export function safeReturnUrl(url: string | undefined): string {
  return url &&
    url.startsWith('/') &&
    !url.startsWith('//') &&
    !url.startsWith('/login') &&
    !url.startsWith('/change-password')
    ? url
    : '/';
}

/** Query parameters that bring the user back to the URL afterwards; none for the home page. */
export function returnUrlParams(url: string | undefined): { returnUrl?: string } {
  const returnUrl = safeReturnUrl(url);
  return returnUrl === '/' ? {} : { returnUrl };
}
