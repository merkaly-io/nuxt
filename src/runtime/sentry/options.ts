import type { Breadcrumb } from '@sentry/nuxt';

const NOISY_BREADCRUMBS = ['console', 'ui.click', 'ui.input']; // logs and element titles can carry names, emails and urls

export function getSentryOptions(dsn: string) { // errors only: no tracing, no replay
  return {
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => NOISY_BREADCRUMBS.includes(breadcrumb.category ?? '') ? null : breadcrumb,
    dataCollection: { // on by default since Sentry 11
      cookies: false,
      databaseQueryData: false,
      httpBodies: [],
      httpHeaders: false,
      stackFrameVariables: false,
      urlQueryParams: false, // the Auth0 callback carries the login code
      userInfo: false,
    },
    dsn: import.meta.dev ? '' : dsn, // dev never sends; undefined would fall back to SENTRY_DSN
    tracePropagationTargets: [], // no sentry-trace header in the api calls
  };
}
