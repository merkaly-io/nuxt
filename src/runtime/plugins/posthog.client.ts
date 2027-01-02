import posthog from 'posthog-js';
import type { CaptureResult, LogAttributes, LogAttributeValue } from 'posthog-js';
import { until, useLocalStorage } from '@vueuse/core';
import { computed, watch } from '#imports';
import { defineNuxtPlugin, useError, useRuntimeConfig } from '#app'; // from #imports the plugin type cannot be emitted in the .d.ts
import type { NuxtApp } from '#app';
import { useAuth } from '../composables/useAuth';
import { useLogger } from '../composables/useLogger';
import { useOrganization } from '../composables/useOrganization';
import { getCallbackPath } from '../internal/authUrls';
import type { MerkalyOrganization } from '../internal/state';

const logger = useLogger('posthog');

export interface PosthogOrganizationContext { // merkaly:posthog:organization, each app fills the group properties
  organization: MerkalyOrganization;
  properties: Record<string, unknown>; // `name` is the label PostHog shows for the group
}

const AUTHORIZATION_CLAIM = 'https://merka.ly/authorization'; // roles claim the Auth0 Action adds to the ID token

const groupProperties = async (nuxtApp: NuxtApp, organization?: MerkalyOrganization) => { // empty until the organization loads
  const properties: Record<string, unknown> = {};

  if (organization) {
    await nuxtApp.callHook('merkaly:posthog:organization', { organization, properties });
  }

  return properties;
};

const detailAttributes = (detail: unknown): LogAttributes => { // an Error alone serializes empty: taken apart
  if (!(detail instanceof Error)) {
    return { detail: detail as LogAttributeValue };
  }

  return { 'exception.message': detail.message, 'exception.stacktrace': detail.stack };
};

export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.dev) {
    return; // production only
  }
  if (window.self !== window.top) {
    return; // inside an iframe (store preview of the admin): same as without a key, no events, persons or cookie
  }

  const { public: $config } = useRuntimeConfig();

  if (!$config.merkaly.posthog?.key) {
    logger.warn('merkaly.posthog.key is empty, analytics disabled'); // loud, not fatal
    return;
  }

  const { claims, error: authError, isLoading } = useAuth();
  const { data: organizationData, id: organization } = useOrganization();
  const isCallback = location.pathname === getCallbackPath($config.merkaly.auth0.callbackUrl); // the page was opened by Auth0, with the login data in the URL

  const isStaff = computed(() => { // MK_* roles: Merkaly staff, filtered out as internal in PostHog
    const [role] = (claims.value?.[AUTHORIZATION_CLAIM] as { roles?: string[] } | undefined)?.roles ?? []; // one role per user
    return Boolean(role?.startsWith('MK_'));
  });

  const sentGroup = useLocalStorage('merkaly:posthog:organization', ''); // last group properties sent from this browser

  const registerContext = () => { // super properties on every event, persisted in the shared *.merkaly.store cookie
    posthog.register({ internal: isStaff.value }); // every app, dashboard included

    if (organization.value) {
      posthog.register({ organization_id: organization.value }); // the store the event belongs to
      posthog.group('organization', organization.value); // the store as an entity (group analytics add-on)

      return void groupProperties(nuxtApp, organizationData.value).then((properties) => {
        const group = JSON.stringify({ id: organization.value, properties });

        if (!Object.keys(properties).length || group === sentGroup.value) {
          return;
        }

        posthog.group('organization', organization.value, properties); // $groupidentify only on a change: a rename updates the same group
        sentGroup.value = group;
      });
    }

    posthog.unregister('organization_id'); // no tenant (www, dashboard): never a stale one from the cookie
    posthog.resetGroups();
  };

  const personProperties = () => ({ email: claims.value?.email, name: claims.value?.name });

  const identifyUser = () => { // signed in: the person, before any event of the session
    const sub = claims.value?.sub;

    if (!sub) {
      return; // anonymous visitor (store): merged into the person on login or checkout
    }

    posthog.identify(sub); // email and name go in every $pageview: no $set event on every page load
  };

  const withPerson = (event: CaptureResult) => { // the pageview creates the person with email and name, whatever arrives first
    if (!claims.value?.sub || event.event !== '$pageview') {
      return event;
    }

    event.$set = { ...event.$set, ...personProperties() };

    return event;
  };

  let lastPath: string | undefined; // page of the last $pageview

  const capturePageview = () => { // first load and every navigation that changes the path, with the title of the page already set
    if (document.visibilityState !== 'visible' || location.pathname === lastPath) {
      return; // hidden tab: sent when the visitor comes back
    }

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
      custom_personal_data_properties: ['code', 'error_description', 'state'], // masked in every URL property
      mask_personal_data_properties: isCallback,
      logs: { environment: 'production', serviceName: location.hostname }, // only what goes through useLogger, never the whole console
      rageclick: false,
      ui_host: 'https://us.posthog.com',
    });

    capturePageview();
    nuxtApp.hook('page:loading:end', () => void setTimeout(capturePageview)); // next task: the head writes the title in one; posthog's history_change runs before it
    document.addEventListener('visibilitychange', capturePageview);

    watch([organization, isStaff, organizationData], registerContext); // organization switch, login, logout or the organization reloaded (rename)

    watch(() => claims.value?.sub, (sub, previous) => {
      if (sub) {
        return identifyUser(); // login after the first pageview
      }

      if (!previous) {
        return;
      }

      posthog.reset(); // logout: back to an anonymous visitor
      registerContext(); // reset drops super properties, the store is still the same
    });
  };

  const nuxtError = useError();
  const hasFailed = () => Boolean(authError.value || (isCallback && nuxtError.value)); // MKAuth shows the error Auth0 sends back with showError

  const authResolved = until(isLoading).toBe(false); // session known: signed in or anonymous, before the first event

  const resolveTenant = () => {
    if (!$config.merkaly.auth0.requiresTenant) {
      return authResolved;
    }

    return authResolved.then(() => until(() => Boolean(organization.value) || hasFailed()).toBe(true)); // tenant apps (admin, store): no event without its store, unless the login failed and there is none
  };

  const started = resolveTenant().then(start);

  nuxtApp.hook('merkaly:event', ({ name, properties }) => { // sendEvent and v-event, kept until PostHog starts
    const { href, pathname } = location; // the page and time of the event, not the ones when PostHog starts
    const timestamp = new Date();

    void started.then(() => posthog.capture(name, { ...properties, $current_url: href, $pathname: pathname }, { timestamp }));
  });

  nuxtApp.hook('merkaly:log', ({ detail, group, level, message }) => { // useLogger, kept until PostHog starts
    const attributes: LogAttributes = {
      ...detailAttributes(detail),
      kind: group, // same names as the logger of the backends
      time: new Date().toISOString(), // captureLog takes no time of its own
      'url.full': location.origin + location.pathname, // replaces the one of posthog, which carries the query string (tokens, searches)
    };

    void started.then(() => posthog.captureLog({
      attributes: { ...attributes, ...(organization.value && { organization_id: organization.value }) }, // known by now in the tenant apps
      body: message,
      level,
    }));
  });
});
