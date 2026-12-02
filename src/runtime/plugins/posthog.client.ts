import posthog from 'posthog-js';
import { watchImmediate } from '@vueuse/core';
import { defineNuxtPlugin, useRuntimeConfig } from '#app';
import { useAuth } from '../composables/useAuth';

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

  watchImmediate(() => claims.value?.sub, (sub, previous) => {
    if (sub && maskPersonalData) return posthog.identify(sub); // opaque Auth0 id only
    if (sub) return posthog.identify(sub, { email: claims.value?.email, name: claims.value?.name }); // Auth0 id after login

    if (previous) posthog.reset(); // logout: back to an anonymous visitor
  });
});
