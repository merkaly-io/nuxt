import posthog from 'posthog-js';
import type { CaptureResult } from 'posthog-js';
import { until } from '@vueuse/core';
import { computed, watch } from '#imports';
import { defineNuxtPlugin, useRuntimeConfig } from '#app'; // from #imports the plugin type cannot be emitted in the .d.ts
import type { NuxtApp } from '#app';
import { useAuth } from '../composables/useAuth';
import { useOrganization } from '../composables/useOrganization';
import type { MerkalyOrganization } from '../internal/state';

export interface PosthogOrganizationContext { // merkaly:posthog:organization, each app fills the group properties
  organization: MerkalyOrganization;
  properties: Record<string, unknown>; // `name` is the label PostHog shows for the group
}

const AUTHORIZATION_CLAIM = 'https://merka.ly/authorization'; // roles claim the Auth0 Action adds to the ID token

const groupProperties = async (nuxtApp: NuxtApp, organization?: MerkalyOrganization) => { // empty until the organization loads
  const properties: Record<string, unknown> = {};

  if (organization) await nuxtApp.callHook('merkaly:posthog:organization', { organization, properties });

  return properties;
};

export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.dev) return; // production only

  const { public: $config } = useRuntimeConfig();

  if (!$config.merkaly.posthog?.key) {
    console.warn('[posthog] merkaly.posthog.key is empty, analytics disabled'); // loud, not fatal
    return;
  }

  const { claims, isLoading } = useAuth();
  const { data: organizationData, id: organization } = useOrganization();

  const isStaff = computed(() => { // MK_* roles: Merkaly staff, filtered out as internal in PostHog
    const [role] = (claims.value?.[AUTHORIZATION_CLAIM] as { roles?: string[] } | undefined)?.roles ?? []; // one role per user
    return Boolean(role?.startsWith('MK_'));
  });

  const registerContext = () => { // super properties on every event, persisted in the shared *.merkaly.store cookie
    posthog.register({ internal: isStaff.value }); // every app, dashboard included

    if (organization.value) {
      posthog.register({ organization_id: organization.value }); // the store the event belongs to
      posthog.group('organization', organization.value); // the store as an entity (group analytics add-on)

      return void groupProperties(nuxtApp, organizationData.value).then((properties) => {
        if (Object.keys(properties).length) posthog.group('organization', organization.value, properties); // $groupidentify: a rename updates the same group
      });
    }

    posthog.unregister('organization_id'); // no tenant (www, dashboard): never a stale one from the cookie
    posthog.resetGroups();
  };

  const personProperties = () => ({ email: claims.value?.email, name: claims.value?.name });

  const identifyUser = () => { // signed in: the person, before any event of the session
    const sub = claims.value?.sub;

    if (!sub) return; // anonymous visitor (store): merged into the person on login or checkout

    posthog.identify(sub, personProperties());
  };

  const withPerson = (event: CaptureResult) => { // the pageview creates the person with email and name, whatever arrives first
    if (!claims.value?.sub || event.event !== '$pageview') return event;

    event.$set = { ...event.$set, ...personProperties() };

    return event;
  };

  const start = () => {
    posthog.init($config.merkaly.posthog.key, {
      api_host: '/phog', // first-party proxy
      autocapture: false, // only pageviews are automatic, every other event is an explicit capture()
      before_send: withPerson,
      capture_dead_clicks: false, // the explicit false wins over the project settings, here and below
      capture_exceptions: false,
      capture_heatmaps: false,
      capture_pageleave: true,
      capture_pageview: 'history_change', // client navigations too, not only the first load
      capture_performance: false, // no $web_vitals
      disable_session_recording: true, // audience measurement only (LGPD legitimate interest): no session replay
      bootstrap: claims.value?.sub ? { distinctID: claims.value.sub, isIdentifiedID: true } : undefined, // first event already on the Auth0 id
      loaded: () => { // runs before the initial pageview: it carries the store and the person
        registerContext();
        identifyUser();
      },
      rageclick: false,
      ui_host: 'https://us.posthog.com',
    });

    watch([organization, isStaff, organizationData], registerContext); // organization switch, login, logout or the organization reloaded (rename)

    watch(() => claims.value?.sub, (sub, previous) => {
      if (sub) return identifyUser(); // login after the first pageview

      if (!previous) return;

      posthog.reset(); // logout: back to an anonymous visitor
      registerContext(); // reset drops super properties, the store is still the same
    });
  };

  const authResolved = until(isLoading).toBe(false); // session known: signed in or anonymous, before the first event

  if (!$config.merkaly.auth0.requiresTenant) return void authResolved.then(start);

  authResolved.then(() => until(organization).toBeTruthy()).then(start); // tenant apps (admin, store): no event without its store
});
