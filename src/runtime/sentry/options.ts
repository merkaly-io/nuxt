import type { Breadcrumb, ErrorEvent } from '@sentry/nuxt';

const NOISY_BREADCRUMBS = ['console', 'ui.click', 'ui.input']; // logs and element titles can carry names, emails and urls

const withoutQuery = (text: string) => text.replace(/\?[^\s"]*/g, '');

function removePersonalData(event: ErrorEvent) { // urlQueryParams skips the server error hook of @sentry/nuxt and the url in a FetchError message
  const context = event.contexts?.nuxt;

  if (event.transaction) event.transaction = withoutQuery(event.transaction);
  if (typeof context?.path === 'string') context.path = withoutQuery(context.path);

  if (event.message) event.message = withoutQuery(event.message);

  delete event.extra?.__serialized__; // a thrown object, e.g. the body of an api response

  event.exception?.values?.forEach((exception) => {
    if (exception.value) exception.value = withoutQuery(exception.value);

    exception.stacktrace?.frames?.forEach((frame) => {
      if (frame.filename) frame.filename = withoutQuery(frame.filename); // the page url when the error has no stack
    });
  });

  return event;
}

export function getSentryOptions(dsn: string) { // errors only: no tracing, no replay
  return {
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => NOISY_BREADCRUMBS.includes(breadcrumb.category ?? '') ? null : breadcrumb,
    beforeSend: removePersonalData,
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
