import type { Composer } from 'vue-i18n';
import { defineNuxtPlugin } from '#app';
import { captureException } from '@sentry/nuxt';
import { useLogger } from '../composables/useLogger';

const logger = useLogger('i18n');

const reported = new Set<string>(); // once per page load in the browser, once per process on the server

function reportMissingTranslation(locale: string, key: string) {
  const id = `${locale}:${key}`;

  if (reported.has(id)) {
    return;
  }

  reported.add(id);

  const error = new Error(`[i18n] Missing translation "${key}" (${locale})`);

  logger.error(`Missing translation "${key}" (${locale})`, error);
  captureException(error, {
    fingerprint: ['i18n-missing', locale, key], // same stack for every key: without it Sentry groups them in one issue
    tags: { 'i18n.key': key, 'i18n.locale': locale },
  });
}

export default defineNuxtPlugin({
  name: 'merkaly:i18n:missing',
  // @ts-expect-error The plugin names of @nuxtjs/i18n aren't typed in this package
  dependsOn: ['i18n:plugin'], // addPlugin puts this one before it
  setup({ $i18n }) {
    if (import.meta.dev) {
      return; // vue-i18n already warns in dev
    }

    const composer = $i18n as Composer;

    composer.setMissingHandler((locale, key) => { // returns nothing: the text on screen stays the same
      if (!Object.keys(composer.getLocaleMessage(composer.locale.value)).length) {
        return; // the messages did not load: not one report per key
      }

      reportMissingTranslation(locale, key);
    });
  },
});
