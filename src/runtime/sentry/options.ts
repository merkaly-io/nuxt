import type { Breadcrumb, ErrorEvent } from '@sentry/nuxt';

const withoutQuery = (text: string) => text.replace(/\?[^\s"']*/g, '');

function removeQueries(event: ErrorEvent) { // urlQueryParams skips the server error hook of @sentry/nuxt and the url in a FetchError message
  const context = event.contexts?.nuxt;

  if (event.transaction) event.transaction = withoutQuery(event.transaction);
  if (typeof context?.path === 'string') context.path = withoutQuery(context.path);

  event.exception?.values?.forEach((exception) => {
    if (exception.value) exception.value = withoutQuery(exception.value);
  });

  return event;
}

export function getSentryOptions(dsn: string) { // errors only: no tracing, no replay
  return {
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => breadcrumb.category === 'console' ? null : breadcrumb, // logs can carry urls and form data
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
