import { useNuxtApp, useRuntimeConfig } from '#imports';
import { captureException, init } from '@sentry/nuxt';
import { getSentryOptions } from './options';

const { dsn } = useRuntimeConfig().public.merkaly.sentry; // NUXT_PUBLIC_MERKALY_SENTRY_DSN

function reportStartupErrors() { // the listeners of @sentry/nuxt come after the other plugins
  const { hook } = useNuxtApp();
  const stop = hook('app:error', error => void captureException(error));

  hook('app:created', stop);
}

if (dsn && !import.meta.dev) {
  init({
    ...getSentryOptions(dsn),
    integrations: defaults => defaults.filter(({ name }) => name !== 'BrowserSession'), // only errors, no visits
  });
  reportStartupErrors();
}
