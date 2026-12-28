import { useRuntimeConfig } from '#imports';
import { httpIntegration, init } from '@sentry/nuxt';
import { getSentryOptions } from './options';

const { dsn } = useRuntimeConfig().public.merkaly.sentry; // NUXT_PUBLIC_MERKALY_SENTRY_DSN

if (dsn && !import.meta.dev) init({
  ...getSentryOptions(dsn),
  integrations: defaults => [...defaults.filter(({ name }) => name !== 'ProcessSession'), httpIntegration({ sessions: false })], // only errors, no visits
});
