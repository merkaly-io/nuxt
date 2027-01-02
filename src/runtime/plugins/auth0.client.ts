import type { GenericError, User, RedirectConnectAccountOptions } from '@auth0/auth0-spa-js';
import { Auth0Client, createAuth0Client } from '@auth0/auth0-spa-js';
import { defineNuxtPlugin, useRuntimeConfig, useNuxtApp } from '#imports';
import { navigateTo } from '#app';
import { defu } from 'defu';
import type { Ref } from '#imports';
import { useAuth } from '../composables/useAuth';
import { useLogger } from '../composables/useLogger';
import { getCallbackPath, toAbsoluteUrl, toLocalPath, useAuthStarting } from '../internal/authUrls';
import { runBootstrap } from '../internal/bootstrap';
import { useLoginTarget } from '../internal/loginTarget';
import { readTokenPayload } from '../internal/tokenPayload';

type AppI18n = { localeProperties: Ref<{ code?: string; language?: string }> }; // @nuxtjs/i18n, optional per app

const logger = useLogger('auth0');

const NO_SESSION_ERRORS = ['consent_required', 'interaction_required', 'invalid_grant', 'login_required', 'missing_refresh_token']; // no session, not a failure

export default defineNuxtPlugin(async (nuxtApp) => {
  const { callHook, hook } = nuxtApp;
  const { public: $config } = useRuntimeConfig();
  const callbackPath = getCallbackPath($config.merkaly.auth0.callbackUrl);

  const auth0 = await createAuth0Client({
    cacheLocation: 'localstorage',
    clientId: $config.merkaly.auth0.client,
    domain: $config.merkaly.auth0.domain,
    useRefreshTokens: true,
  });

  const { claims, error, expire, isLoading, isOrganizationReplaced, token, fail } = useAuth();
  const loginTarget = useLoginTarget();
  const isStarting = useAuthStarting();

  const self0 = Object.assign(Object.create(Object.getPrototypeOf(auth0)), auth0); // original methods, before the overrides below

  let tokenError: GenericError | undefined;
  let organization: string | undefined; // the one this tab started with: a login in another tab replaces the session of every tab

  const isOfAnotherOrganization = (id?: string) => Boolean(organization) && id !== organization;

  auth0.getUser = () => self0.getUser()
    .then((result: User) => result && isOfAnotherOrganization(result.org_id) ? claims.value : (claims.value = result))
    .catch((reason: Error) => logger.error('getUser failed', reason));

  auth0.getTokenSilently = (options = {}) =>
    self0.getTokenSilently(defu({ authorizationParams: { audience: $config.merkaly.auth0.audience } }, options))
      .then((result: string) => {
        tokenError = undefined;
        isOrganizationReplaced.value = Boolean(organization) && isOfAnotherOrganization(readTokenPayload(result).org_id); // the token itself: it is stored apart from the user

        return isOrganizationReplaced.value ? token.value : (token.value = result); // never takes the token of the other one
      })
      .catch((err: GenericError) => {
        tokenError = err;

        if (NO_SESSION_ERRORS.includes(err.error)) {
          return token.value ? expire(`Auth0 refused the renewal (${err.error})`) : undefined; // had a session: revoked or rotated; none: signed out, quietly
        }

        logger.warn('getTokenSilently failed – fallback, user logged in?', err);
      });

  const resolveIdentity = () => Promise.allSettled([auth0.getUser(), auth0.getTokenSilently()])
    .then(() => void (organization ??= claims.value?.org_id)); // a retry keeps it: the data already loaded is of that one

  const initTenantContext = () => Promise.resolve() // session (tenant + auth hooks), then organization and user
    .then(() => callHook('merkaly:tenant', claims.value))
    .then(() => callHook('merkaly:auth', claims.value))
    .catch((reason) => { // a throwing handler must not leave the app stuck: the error slot, unless the app already called fail(...)
      if (!error.value) {
        return fail({ message: (reason as Error)?.message || String(reason), stage: 'tenant' });
      }
    })
    .then(() => runBootstrap(nuxtApp)); // stops on an earlier failure

  const isPublicPage = () => { // same rule as the auth middleware, for the page being opened
    const { requiresAuth } = nuxtApp.$router.resolve(location.pathname + location.search).meta;

    return !(typeof requiresAuth === 'boolean' ? requiresAuth : $config.merkaly.auth0.requiresAuth);
  };

  const login = () => {
    if (isStarting.value && location.pathname === callbackPath) {
      return; // boot: the auth middleware got here first and MKAuth logs in with the page asked for
    }

    return auth0.loginWithRedirect({ appState: { target: location.pathname + location.search } });
  };

  const startSession = async () => {
    if (claims.value && !token.value && tokenError && !NO_SESSION_ERRORS.includes(tokenError.error)) {
      if (!isPublicPage()) {
        return fail({ message: tokenError.error_description || tokenError.message, stage: 'token' }); // a known user without a token is a real failure
      }

      logger.warn('token failed on a public page, continuing anonymous', tokenError); // transient (network, Auth0 down): the page still renders
      claims.value = undefined; // anonymous for this visit; the Auth0 cache stays for the next load
    }

    if (claims.value && !token.value && tokenError) { // cached user without a session: drop the stale cache
      claims.value = undefined;
      await self0.logout({ openUrl: false });

      if ($config.merkaly.auth0.requiresAuth) { // protected surface: back to login, never a tokenless session call
        return login();
      }
    }

    if (!claims.value && $config.merkaly.auth0.requiresAuth) { // anonymous on a protected surface: to login, never a tokenless session call (401 shown as "Access denied")
      return login();
    }

    return initTenantContext();
  };

  hook('merkaly:auth:retry', () => resolveIdentity().then(startSession));

  auth0.handleRedirectCallback = () => self0.handleRedirectCallback()
    .then(async (result: RedirectConnectAccountOptions) => {
      const { appState } = result;

      loginTarget.value = null; // landed: a later retry starts from scratch
      await resolveIdentity();
      await startSession();

      void navigateTo(toLocalPath(appState?.target)); // navigateTo refuses other origins and the page would spin forever

      return result; // MKAuth emits its appState on success
    }, (reason: GenericError) => fail({ message: reason.error_description || reason.message, stage: 'callback' }));

  const resolveUiLocales = () => { // Universal Login in the app language ('pt-BR pt'), first one enabled in the tenant
    const { code, language } = (nuxtApp.$i18n as AppI18n | undefined)?.localeProperties.value ?? {};

    return [...new Set([language, code].filter(Boolean))].join(' ') || undefined; // no i18n: tenant default
  };

  auth0.loginWithRedirect = (options = {}) => {
    loginTarget.value = (options.appState as { target?: string } | undefined)?.target ?? null; // kept for retrying a failed callback (e.g. invalid state)

    return self0.loginWithRedirect(defu(options, {
      authorizationParams: {
        audience: $config.merkaly.auth0.audience,
        ui_locales: resolveUiLocales(),
        redirect_uri: toAbsoluteUrl($config.merkaly.auth0.callbackUrl),
        scope: 'openid profile email offline_access', // offline_access: refresh tokens for the API
      },
    }));
  };

  auth0.logout = () => self0.logout({
    logoutParams: {
      returnTo: toAbsoluteUrl($config.merkaly.auth0.logoutUrl),
    },
  });

  let linkingClient: Auth0Client | undefined; // created on first use, no checkSession on page load

  const getLinkingClient = () => linkingClient ??= new Auth0Client({
    authorizationParams: {
      redirect_uri: toAbsoluteUrl($config.merkaly.auth0.callbackUrl),
    },
    cacheLocation: 'memory', // separate instance: the popup never replaces the app session
    clientId: $config.merkaly.auth0.linkingClient || $config.merkaly.auth0.client, // own client; apps with a required organization pass one without organizations
    domain: $config.merkaly.auth0.domain,
  });

  // @ts-expect-error linkWithConnection is ours, typed in MerkalyAuth0Client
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

    if (failure) {
      throw new Error(String(failure.message || 'Failed to link the account')); // callers handle it in .catch
    }

    return linked;
  };

  const isAuthCallback = window.location.pathname === callbackPath;

  if (isAuthCallback) { // must render to run handleRedirectCallback: never gated
    isLoading.value = false;

    return { provide: { auth0 } };
  }

  await resolveIdentity();

  isStarting.value = true; // identity known: the middleware guards routes, the app keeps loading until the tenant

  hook('app:created', () => Promise.resolve().then(startSession).finally(() => { // always leave the loading state: failures are rendered by the error slot
    isStarting.value = false;
    isLoading.value = false;
  }));

  return { provide: { auth0 } };
});
