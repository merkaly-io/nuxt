import { defineNuxtRouteMiddleware, navigateTo, useRuntimeConfig } from '#app';
import { useAuth } from '../composables/useAuth';
import { getCallbackPath, useAuthStarting } from '../internal/authUrls';

export default defineNuxtRouteMiddleware((to) => {
  const { isLoading, isAuthenticated } = useAuth();
  const isStarting = useAuthStarting();
  const { public: $config } = useRuntimeConfig();
  const callbackPath = getCallbackPath($config.merkaly.auth0.callbackUrl);

  if (isLoading.value && !isStarting.value) {
    return; // identity still loading; once known (tenant pending) routes are guarded
  }

  if (to.path === callbackPath) {
    return; // the callback page is never guarded
  }

  const requiresAuth = typeof to.meta.requiresAuth === 'boolean' ? to.meta.requiresAuth : $config.merkaly.auth0.requiresAuth;

  if (!requiresAuth || isAuthenticated.value) {
    return;
  }

  const redirect = to.fullPath;
  const callbackUrl = redirect === '/'
    ? $config.merkaly.auth0.callbackUrl
    : `${$config.merkaly.auth0.callbackUrl}?redirect=${encodeURIComponent(redirect)}`;

  return navigateTo(callbackUrl);
});
