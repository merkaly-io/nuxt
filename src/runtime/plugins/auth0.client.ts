import type { GenericError, User, RedirectConnectAccountOptions } from '@auth0/auth0-spa-js';
import { Auth0Client, createAuth0Client } from '@auth0/auth0-spa-js';
import { defineNuxtPlugin, useRuntimeConfig, useNuxtApp, useState } from '#imports';
import { navigateTo } from '#app';
import { defu } from 'defu';
import type { Ref } from 'vue';
import { useAuth } from '../composables/useAuth';
import { runBootstrap } from '../internal/bootstrap';
import { useLoginTarget } from '../internal/loginTarget';

type AppI18n = { localeProperties: Ref<{ code?: string; language?: string }> }; // @nuxtjs/i18n, optional per app

// Auth0 errors meaning "there is no session", not "something broke"
const NO_SESSION_ERRORS = ['consent_required', 'interaction_required', 'invalid_grant', 'login_required', 'missing_refresh_token'];

export default defineNuxtPlugin(async (nuxtApp) => {
  const { callHook, hook } = nuxtApp;
  const { public: $config } = useRuntimeConfig();
  const callbackPath = URL.canParse($config.merkaly.auth0.callbackUrl)
    ? new URL($config.merkaly.auth0.callbackUrl).pathname
    : $config.merkaly.auth0.callbackUrl;

  const auth0 = await createAuth0Client({
    cacheLocation: 'localstorage',
    clientId: $config.merkaly.auth0.client,
    domain: $config.merkaly.auth0.domain,
    useRefreshTokens: true,
  });

  const { claims, error, expire, isLoading, token, fail } = useAuth();
  const loginTarget = useLoginTarget();
  // Internal: true while the bootstrap session (tenant + auth hooks) is running
  const isStarting = useState('auth:starting', () => false);

  // clone while keeping prototype & methods
  const self0 = Object.assign(Object.create(Object.getPrototypeOf(auth0)), auth0);

  let tokenError: GenericError | undefined;

  auth0.getUser = () => self0.getUser()
    .then((result: User) => (claims.value = result))
    .catch((reason: Error) => console.error('[Auth0] getUser failed', reason));

  auth0.getTokenSilently = (options = {}) =>
    self0.getTokenSilently(defu({ authorizationParams: { audience: $config.merkaly.auth0.audience } }, options))
      .then((result: string) => {
        tokenError = undefined;

        return (token.value = result);
      })
      .catch((err: GenericError) => {
        tokenError = err;

        if (NO_SESSION_ERRORS.includes(err.error)) return token.value ? expire() : undefined; // had a session: revoked or rotated; none: signed out, quietly

        console.warn('[Auth0] getTokenSilently failed – fallback, user logged in?', err);
      });

  const resolveIdentity = () => Promise.allSettled([auth0.getUser(), auth0.getTokenSilently()]);

  const initTenantContext = () => Promise.resolve() // session (tenant + auth hooks), then organization and user
    .then(() => callHook('merkaly:tenant', claims.value))
    .then(() => callHook('merkaly:auth', claims.value))
    .catch((reason) => { // a throwing handler must not leave the app stuck: the error slot, unless the app already called fail(...)
      if (!error.value) return fail({ message: (reason as Error)?.message || String(reason), stage: 'tenant' });
    })
    .then(() => runBootstrap(nuxtApp)); // stops on an earlier failure

  // A known user without a token is a real failure; a missing Auth0 session is not
  // (anonymous visitors and the auth middleware already handle that case)
  const startSession = async () => {
    if (claims.value && !token.value && tokenError && !NO_SESSION_ERRORS.includes(tokenError.error)) {
      return fail({ message: tokenError.error_description || tokenError.message, stage: 'token' });
    }

    // A cached user whose session is gone (e.g. missing refresh token) is logged out: drop the
    // stale cache so protected pages send to login instead of calling the API without a token
    if (claims.value && !token.value && tokenError) {
      claims.value = undefined;
      await self0.logout({ openUrl: false });

      if ($config.merkaly.auth0.requiresAuth) { // protected surface: back to login, never a tokenless session call
        return auth0.loginWithRedirect({ appState: { target: location.pathname + location.search } });
      }
    }

    if (!claims.value && $config.merkaly.auth0.requiresAuth) { // anonymous on a protected surface: to login, never a tokenless session call (401 shown as "Access denied")
      return auth0.loginWithRedirect({ appState: { target: location.pathname + location.search } });
    }

    return initTenantContext();
  };

  hook('merkaly:auth:retry', () => resolveIdentity().then(startSession));

  // ---------- Callback ----------
  auth0.handleRedirectCallback = () => self0.handleRedirectCallback()
    .then(async (result: RedirectConnectAccountOptions) => {
      const { appState } = result;

      loginTarget.value = null; // landed: a later retry starts from scratch
      await resolveIdentity();
      await startSession();

      void navigateTo(appState?.target || '/');

      return result; // MKAuth emits its appState on success
    }, (reason: GenericError) => fail({ message: reason.error_description || reason.message, stage: 'callback' }));

  const resolveUiLocales = () => { // Universal Login in the app language ('pt-BR pt'), first one enabled in the tenant
    const { code, language } = (nuxtApp.$i18n as AppI18n | undefined)?.localeProperties.value ?? {};

    return [...new Set([language, code].filter(Boolean))].join(' ') || undefined; // no i18n: tenant default
  };

  // ---------- Login ----------
  auth0.loginWithRedirect = (options = {}) => {
    loginTarget.value = (options.appState as { target?: string } | undefined)?.target ?? null; // kept for retrying a failed callback (e.g. invalid state)

    return self0.loginWithRedirect(defu(options, {
      authorizationParams: {
        audience: $config.merkaly.auth0.audience,
        ui_locales: resolveUiLocales(),
        redirect_uri: URL.canParse($config.merkaly.auth0.callbackUrl)
          ? $config.merkaly.auth0.callbackUrl
          : location.origin.concat($config.merkaly.auth0.callbackUrl),
        scope: 'openid profile email offline_access', // necesario aquí para API
      },
    }));
  };

  auth0.logout = () => self0.logout({
    logoutParams: {
      returnTo: URL.canParse($config.merkaly.auth0.logoutUrl)
        ? $config.merkaly.auth0.logoutUrl
        : location.origin.concat($config.merkaly.auth0.logoutUrl),
    },
  });

  // ---------- Account Linking ----------
  let linkingClient: Auth0Client | undefined; // created on first use, no checkSession on page load

  const getLinkingClient = () => linkingClient ??= new Auth0Client({
    authorizationParams: {
      redirect_uri: URL.canParse($config.merkaly.auth0.callbackUrl)
        ? $config.merkaly.auth0.callbackUrl
        : location.origin.concat($config.merkaly.auth0.callbackUrl),
    },
    cacheLocation: 'memory', // separate instance: the popup never replaces the app session
    clientId: $config.merkaly.auth0.linkingClient ?? $config.merkaly.auth0.client, // own client; apps with a required organization pass one without organizations
    domain: $config.merkaly.auth0.domain,
  });

  // @ts-expect-error Creating a lnkWthCntn fn
  auth0.linkWithConnection = async (connection: string) => {
    const client = getLinkingClient(); // sync until the popup opens, avoids popup blockers

    await client.loginWithPopup({ authorizationParams: { connection } });
    const idClaims = await client.getIdTokenClaims();

    if (!idClaims?.__raw) {
      throw new Error('Failed to get ID token for linking');
    }

    const { $api } = useNuxtApp();
    let failure: { message?: unknown } | undefined;

    const linked = await $api('/auth/identities', { // the api verifies it and derives the identity
      body: { idToken: idClaims.__raw },
      global: true,
      method: 'POST',
      onError: (reason: Error) => void (failure = reason ?? {}), // api error body
      onFatal: (reason: Error) => void (failure = reason ?? {}), // network or aborted
    });

    if (failure) throw new Error(String(failure.message || 'Failed to link the account')); // callers handle it in .catch

    return linked;
  };

  // ---------- Bootstrap ----------
  const isAuthCallback = window.location.pathname === callbackPath;

  // The callback page must render to run `handleRedirectCallback`, so it is never gated
  if (isAuthCallback) {
    isLoading.value = false;

    return { provide: { auth0 } };
  }

  await resolveIdentity();

  // Identity is known: the auth middleware may run from here on (see middleware/auth.ts),
  // but the app stays in the loading state until the tenant context exists
  isStarting.value = true;

  hook('app:created', () => Promise.resolve().then(startSession).finally(() => { // always leave the loading state: failures are rendered by the error slot
    isStarting.value = false;
    isLoading.value = false;
  }));

  return { provide: { auth0 } };
});
