import type { NuxtApp } from '#app';
import { useNuxtApp } from '#imports';
import { useLogger } from './useLogger';

const logger = useLogger('event');

export type EventProperties = Record<string, unknown>;

export function useEvent(nuxtApp: NuxtApp = useNuxtApp()) { // product events with a fixed name, the EVENT enum of each app; v-event sends through here too
  function sendEvent(name: string, properties?: EventProperties) {
    if (import.meta.server) {
      return;
    }

    if (import.meta.dev) {
      return logger.info(name, properties ?? {}); // dev never sends
    }

    void nuxtApp.callHook('merkaly:event', { name, properties }); // the PostHog plugin listens; without a key nobody does
  }

  return { sendEvent };
}
