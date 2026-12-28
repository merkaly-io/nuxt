import type { ErrorEvent } from '@sentry/nuxt';

const withoutQuery = (path: string) => path.split('?')[0]!;

function removeQueries(event: ErrorEvent) { // the server error hook of @sentry/nuxt skips urlQueryParams
  const context = event.contexts?.nuxt;

  if (event.transaction) event.transaction = withoutQuery(event.transaction);
  if (typeof context?.path === 'string') context.path = withoutQuery(context.path);

  return event;
}

export function getSentryOptions(dsn: string) { // errors only: no tracing, no replay
  return {
    beforeSend: removeQueries,
    dataCollection: { // on by default since Sentry 11
      cookies: false,
      databaseQueryData: false,
      httpBodies: [],
      httpHeaders: false,
      stackFrameVariables: false,
      urlQueryParams: false, // the Auth0 callback carries the login code
      userInfo: false,
    },
    dsn,
    tracePropagationTargets: [], // no sentry-trace header in the api calls
  };
}
