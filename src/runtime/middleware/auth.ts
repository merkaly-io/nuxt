import { defineNuxtRouteMiddleware, navigateTo, useRuntimeConfig, useState } from '#app';
import { useAuth } from '../composables/useAuth';

export default defineNuxtRouteMiddleware((to) => {
  const { isLoading, isAuthenticated } = useAuth();
  const isStarting = useState('auth:starting', () => false);
  const { public: $config } = useRuntimeConfig();
  const callbackPath = URL.canParse($config.merkaly.auth0.callbackUrl)
    ? new URL($config.merkaly.auth0.callbackUrl).pathname
    : $config.merkaly.auth0.callbackUrl;

  if (isLoading.value && !isStarting.value) return; // identity still loading; once known (tenant pending) routes are guarded

  if (to.path === callbackPath) return; // the callback page is never guarded

  const requiresAuth = typeof to.meta.requiresAuth === 'boolean' ? to.meta.requiresAuth : $config.merkaly.auth0.requiresAuth;

  if (!requiresAuth || isAuthenticated.value) return;

  const redirect = to.fullPath;
  const callbackUrl = redirect === '/'
    ? $config.merkaly.auth0.callbackUrl
    : `${$config.merkaly.auth0.callbackUrl}?redirect=${encodeURIComponent(redirect)}`;

  return navigateTo(callbackUrl);
});
