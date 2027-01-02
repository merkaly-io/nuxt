import type { User } from '@auth0/auth0-spa-js';
import { computed, useNuxtApp, useState } from '#imports';
import { useLoginTarget } from '../internal/loginTarget';
import { useBootstrapStage } from '../internal/state';
import { useLogger } from './useLogger';

const logger = useLogger('auth');

export type AuthErrorStage = 'callback' | 'token' | 'session' | 'tenant' | 'organization' | 'user';

export interface AuthError {
  message: string;
  stage: AuthErrorStage;
  status?: number;
  url?: string;
}

export interface AuthErrorContext {
  clear: () => void;
  error: AuthError;
  logout: () => Promise<void>;
  retry: () => Promise<void>;
  switchOrganization: () => Promise<void>;
}

export const useAuth = () => {
  const nuxtApp = useNuxtApp();

  const claims = useState<User | undefined>('auth:claims', () => undefined); // Auth0 ID token user (sub, email, name, picture)
  const token = useState<string | null>('auth:token', () => null);
  const isLoading = useState('auth:loading', () => true);
  const error = useState<AuthError | undefined>('auth:error', () => undefined);
  const isExpired = useState('auth:expired', () => false); // the session ended while the app was open, MKApp shows MKAuthExpired
  const isOrganizationReplaced = useState('auth:replaced', () => false); // another tab signed in to another organization, MKApp shows MKAuthOrganizationReplaced

  const isAuthenticated = computed(() => Boolean(claims.value?.sub));

  const user = useBootstrapStage(nuxtApp, 'user'); // the app's /auth/me, loaded after the organization when signed in

  const clear = () => (error.value = undefined);

  const logout = () => nuxtApp.$auth0.logout();

  const expire = (reason = 'no reason given') => { // drops the dead token and asks for a new login (never a logout), one modal and one log however many calls fail
    if (!isExpired.value) {
      logger.warn(`session expired: ${reason}`);
    }

    token.value = null;
    isExpired.value = true;
    isOrganizationReplaced.value = false; // no session at all, one modal is enough
  };

  const relogin = () => nuxtApp.$auth0.loginWithRedirect({ appState: { target: location.pathname + location.search } });

  const returnToOrganization = () => nuxtApp.$auth0.loginWithRedirect({ // the one this tab started with, on the same page
    appState: { target: location.pathname + location.search },
    authorizationParams: { organization: claims.value?.org_id },
  });

  const switchOrganization = () => nuxtApp.$auth0.loginWithRedirect({ appState: { target: '/' } }); // without an organization: Auth0 asks which one

  const signup = ({ redirectTo = '/' }: { redirectTo?: string } = {}) => nuxtApp.$auth0.loginWithRedirect({
    appState: { target: redirectTo },
    authorizationParams: { screen_hint: 'signup' },
  });

  const retry = async () => { // re-runs the auth bootstrap in the loading state: never renders without a tenant
    if (error.value?.stage === 'callback') { // the login state is gone: start a new one, to where the failed one was going
      return nuxtApp.$auth0.loginWithRedirect({ appState: { target: useLoginTarget().value || '/' } });
    }

    isLoading.value = true;
    clear();

    return Promise.resolve(nuxtApp.callHook('merkaly:auth:retry')).finally(() => { // callHook may return void
      isLoading.value = false;
    });
  };

  const fail = async (reason: AuthError) => { // never a logout: MKApp renders the error slot, each app reacts in merkaly:auth:error
    error.value = reason;

    logger.error(`${reason.stage} failed`, reason);

    await nuxtApp.callHook('merkaly:auth:error', { clear, error: reason, logout, retry, switchOrganization });
  };

  return {
    claims,
    clear,
    error,
    expire,
    fail,
    isAuthenticated,
    isExpired,
    isLoading,
    isOrganizationReplaced,
    logout,
    meta: user.meta, // the /me response meta, e.g. meta.value.memberships
    relogin,
    retry,
    returnToOrganization,
    signup,
    switchOrganization,
    token,
    user,
  };
};
