import posthog from 'posthog-js';
import type { CaptureResult } from 'posthog-js';
import { until, useLocalStorage } from '@vueuse/core';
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

const RESEND_MS = 24 * 60 * 60 * 1000; // a lost event is repaired the next day

const useSendOnce = (key: string) => { // skips what this browser already sent today, unless it changed
  const sent = useLocalStorage(key, { at: 0, value: '' });

  return (value: string, send: () => void) => {
    if (sent.value.value === value && Date.now() - sent.value.at < RESEND_MS) return;

    send();
    sent.value = { at: Date.now(), value };
  };
};

const groupProperties = async (nuxtApp: NuxtApp, organization?: MerkalyOrganization) => { // empty until the organization loads
  const properties: Record<string, unknown> = {};

  if (organization) await nuxtApp.callHook('merkaly:posthog:organization', { organization, properties });

  return properties;
};

export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.dev) return; // production only
  if (window.self !== window.top) return; // inside an iframe (store preview of the admin): same as without a key, no events, persons or cookie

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

  const sendPerson = useSendOnce('merkaly:posthog:person');
  const sendOrganization = useSendOnce('merkaly:posthog:organization');

  const registerContext = () => { // super properties on every event, persisted in the shared *.merkaly.store cookie
    posthog.register({ internal: isStaff.value }); // every app, dashboard included

    if (organization.value) {
      posthog.register({ organization_id: organization.value }); // the store the event belongs to
      posthog.group('organization', organization.value); // the store as an entity (group analytics add-on)

      return void groupProperties(nuxtApp, organizationData.value).then((properties) => {
        if (!Object.keys(properties).length) return;

        sendOrganization(JSON.stringify({ id: organization.value, properties }), () => posthog.group('organization', organization.value, properties)); // $groupidentify: a rename updates the same group
      });
    }

    posthog.unregister('organization_id'); // no tenant (www, dashboard): never a stale one from the cookie
    posthog.resetGroups();
  };

  const personProperties = () => ({ email: claims.value?.email, name: claims.value?.name });

  const identifyUser = () => { // signed in: the person, before any event of the session
    const sub = claims.value?.sub;

    if (!sub) return; // anonymous visitor (store): merged into the person on login or checkout

    posthog.identify(sub); // no properties: no $set event on every page load
    sendPerson(sub, () => posthog.setPersonProperties(personProperties())); // a changed name arrives with the next $pageview
  };

  const withPerson = (event: CaptureResult) => { // the pageview creates the person with email and name, whatever arrives first
    if (!claims.value?.sub || event.event !== '$pageview') return event;

    event.$set = { ...event.$set, ...personProperties() };

    return event;
  };

  let lastPath: string | undefined; // page of the last $pageview

  const capturePageview = () => { // first load and every navigation that changes the path, with the title of the page already set
    if (document.visibilityState !== 'visible' || location.pathname === lastPath) return; // hidden tab: sent when the visitor comes back

    lastPath = location.pathname;
    posthog.capture('$pageview', { title: document.title });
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
      capture_pageview: false, // capturePageview, once each page finished loading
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

    capturePageview();
    nuxtApp.hook('page:loading:end', () => void setTimeout(capturePageview)); // next task: the head writes the title in one; posthog's history_change runs before it
    document.addEventListener('visibilitychange', capturePageview);

    watch([organization, isStaff, organizationData], registerContext); // organization switch, login, logout or the organization reloaded (rename)

    watch(() => claims.value?.sub, (sub, previous) => {
      if (sub) return identifyUser(); // login after the first pageview

      if (!previous) return;

      posthog.reset(); // logout: back to an anonymous visitor
      registerContext(); // reset drops super properties, the store is still the same
    });
  };

  const authResolved = until(isLoading).toBe(false); // session known: signed in or anonymous, before the first event

  const tenantResolved = $config.merkaly.auth0.requiresTenant
    ? authResolved.then(() => until(organization).toBeTruthy()) // tenant apps (admin, store): no event without its store
    : authResolved;

  const started = tenantResolved.then(start);

  nuxtApp.hook('merkaly:event', ({ name, properties }) => { // sendEvent and v-event, kept until PostHog starts
    const { href, pathname } = location; // the page and time of the event, not the ones when PostHog starts
    const timestamp = new Date();

    void started.then(() => posthog.capture(name, { ...properties, $current_url: href, $pathname: pathname }, { timestamp }));
  });
});
