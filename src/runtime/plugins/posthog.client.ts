import posthog from 'posthog-js';
import { watchImmediate } from '@vueuse/core';
import { computed } from '#imports';
import { defineNuxtPlugin, useRuntimeConfig } from '#app';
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

  posthog.init($config.merkaly.posthog.key, {
    api_host: '/phog', // first-party proxy
    ui_host: 'https://us.posthog.com',
    ...(maskPersonalData ? {
      mask_all_element_attributes: true, // autocapture without attributes (hrefs, values)
      mask_all_text: true, // autocapture without element text (names, addresses)
      session_recording: { maskAllInputs: true, maskTextSelector: '*' }, // replays without any text
    } : {}),
  });

  const { claims } = useAuth();
  const { id: organization } = useOrganization();

  const isStaff = computed(() => { // MK_* roles: Merkaly staff, filtered out as internal in PostHog
    const [role] = (claims.value?.[AUTHORIZATION_CLAIM] as { roles?: string[] } | undefined)?.roles ?? []; // one role per user
    return Boolean(role?.startsWith('MK_'));
  });

  const registerOrganization = () => { // super properties: every event carries the store it belongs to
    if (organization.value) return posthog.register({ internal: isStaff.value, organization_id: organization.value });

    ['internal', 'organization_id'].forEach(name => posthog.unregister(name)); // apps without a tenant (www, dashboard) never tag one
  };

  watchImmediate([organization, isStaff], registerOrganization);

  watchImmediate(() => claims.value?.sub, (sub, previous) => {
    if (sub && maskPersonalData) return posthog.identify(sub); // opaque Auth0 id only
    if (sub) return posthog.identify(sub, { email: claims.value?.email, name: claims.value?.name }); // Auth0 id after login

    if (!previous) return;

    posthog.reset(); // logout: back to an anonymous visitor
    registerOrganization(); // reset drops super properties, the store is still the same
  });
});
