import { isNuxtError, useNuxtApp, useRuntimeConfig } from '#imports';
import { captureException, init } from '@sentry/nuxt';
import { getSentryOptions } from './options';

const { dsn } = useRuntimeConfig().public.merkaly.sentry; // NUXT_PUBLIC_MERKALY_SENTRY_DSN; empty: Sentry starts and sends nothing

function reportStartupErrors() { // the listeners of @sentry/nuxt come after the other plugins
  const { hook } = useNuxtApp();
  const stop = hook('app:error', (error) => {
    if (isNuxtError(error) && (error.statusCode ?? 500) < 500) return; // a 404 page is not a failure, same as @sentry/nuxt

    captureException(error);
  });

  hook('app:created', stop);
}

if (!import.meta.dev) {
  init({
    ...getSentryOptions(dsn),
    integrations: defaults => defaults.filter(({ name }) => name !== 'BrowserSession'), // only errors, no visits
  });
  reportStartupErrors();
}
