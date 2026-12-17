import posthog from 'posthog-js';
import { until, watchImmediate } from '@vueuse/core';
import { computed, watch } from '#imports';
import { defineNuxtPlugin, useRuntimeConfig } from '#app'; // from #imports the plugin type cannot be emitted in the .d.ts
import { useAuth } from '../composables/useAuth';
import { useOrganization } from '../composables/useOrganization';

const AUTHORIZATION_CLAIM = 'https://merka.ly/authorization'; // roles claim the Auth0 Action adds to the ID token

export default defineNuxtPlugin(() => {
  if (import.meta.dev) return; // production only

  const { public: $config } = useRuntimeConfig();

  if (!$config.merkaly.posthog?.key) {
    console.warn('[posthog] merkaly.posthog.key is empty, analytics disabled'); // loud, not fatal
    return;
  }

  const maskPersonalData = $config.merkaly.posthog?.maskPersonalData === true; // on: no email, name nor page text leave the browser

  const { claims } = useAuth();
  const { id: organization } = useOrganization();

  const isStaff = computed(() => { // MK_* roles: Merkaly staff, filtered out as internal in PostHog
    const [role] = (claims.value?.[AUTHORIZATION_CLAIM] as { roles?: string[] } | undefined)?.roles ?? []; // one role per user
    return Boolean(role?.startsWith('MK_'));
  });

  const registerContext = () => { // super properties on every event, persisted in the shared *.merkaly.store cookie
    posthog.register({ internal: isStaff.value }); // every app, dashboard included

    if (organization.value) {
      posthog.register({ organization_id: organization.value }); // the store the event belongs to
      posthog.group('organization', organization.value); // the store as an entity (group analytics add-on)

      return;
    }

    posthog.unregister('organization_id'); // no tenant (www, dashboard): never a stale one from the cookie
    posthog.resetGroups();
  };

  const start = () => {
    posthog.init($config.merkaly.posthog.key, {
      api_host: '/phog', // first-party proxy
      loaded: registerContext, // runs before the initial pageview: it never carries another store's id
      ui_host: 'https://us.posthog.com',
      ...(maskPersonalData ? {
        mask_all_element_attributes: true, // autocapture without attributes (hrefs, values)
        mask_all_text: true, // autocapture without element text (names, addresses)
        session_recording: { maskAllInputs: true, maskTextSelector: '*' }, // replays without any text
      } : {}),
    });

    watch([organization, isStaff], registerContext); // organization switch, login or logout

    watchImmediate(() => claims.value?.sub, (sub, previous) => {
      if (sub && maskPersonalData) return posthog.identify(sub); // opaque Auth0 id only
      if (sub) return posthog.identify(sub, { email: claims.value?.email, name: claims.value?.name }); // Auth0 id after login

      if (!previous) return;

      posthog.reset(); // logout: back to an anonymous visitor
      registerContext(); // reset drops super properties, the store is still the same
    });
  };

  if (!$config.merkaly.auth0.requiresTenant) return start();

  until(organization).toBeTruthy().then(start); // tenant apps (admin, store): no event without its store
});
