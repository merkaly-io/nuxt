import { useRuntimeConfig } from '#imports';
import { init } from '@sentry/nuxt';

const { dsn } = useRuntimeConfig().public.merkaly.sentry; // NUXT_PUBLIC_MERKALY_SENTRY_DSN

init({ dsn: import.meta.dev ? '' : dsn }); // dev never sends; undefined would fall back to SENTRY_DSN
