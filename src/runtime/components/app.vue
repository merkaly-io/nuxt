<script lang="ts" setup>
import { useRoute } from '#app';
import { computed, useAuth, useError, useOrganization, watchOnce, addRouteMiddleware, useNuxtApp, useRuntimeConfig } from '#imports';
import AuthMiddleware from '../middleware/auth';
import { useNavigation } from '../composables/useNavigation';
import AuthError from './auth/AuthError.vue';
import AuthExpired from './auth/AuthExpired.vue';
import AuthOrganizationReplaced from './auth/AuthOrganizationReplaced.vue';
import ConsentBanner from './consent/ConsentBanner.vue';
import { useColorMode } from '@vueuse/core';
import { defu } from 'defu';
import { Notivue, NotificationProgress, Notification, pastelTheme } from 'notivue';
import { useI18n } from 'vue-i18n';

const $route = useRoute();
const { clear, error, isLoading, logout, retry, switchOrganization } = useAuth();
const { fromServer } = useOrganization();
const { hook } = useNuxtApp();
const { public: $config } = useRuntimeConfig();

useColorMode({ attribute: 'data-bs-theme' });

const { t } = useI18n({ useScope: 'local' });

const defaults = computed(() => ({ BButton: { loadingText: t('loading') } })); // BootstrapVueNext texts in the app language

const keepAppDefaults = (app: object, module: object) => defu(app, module); // the app bootstrap.config wins

const waitsForAuth = $config.merkaly.auth0.requiresAuth || $config.merkaly.auth0.requiresTenant;
const blocking = computed(() => waitsForAuth && isLoading.value && !fromServer.value); // public apps and SSR pages render right away (SEO)

const nuxtError = useError(); // error.vue (createError / showError)

const shouldShowConsent = computed(() => { // the cookie banner, never over loading or error screens
  if (!$config.merkaly.consent?.enabled) {
    return false; // merkaly.consent.enabled: false
  }

  if (blocking.value) {
    return false; // loading screen
  }

  if (error.value) {
    return false; // session error (AuthError or the #error slot)
  }

  if (nuxtError.value) {
    return false; // error.vue, 404 included
  }

  if ($route.meta.consent === false) {
    return false; // custom error page: definePageMeta({ consent: false })
  }

  return true;
});

watchOnce(isLoading, () => AuthMiddleware($route, $route)); // guards the current route once auth settles

const { defer, regenerate } = useNavigation(); // breadcrumbs

addRouteMiddleware('navigation', (to) => defer(to), { global: true });

hook('page:finish', () => regenerate());
</script>

<template>
  <main>
    <NuxtLoadingIndicator color="var(--bs-primary)" :height="3" />

    <NuxtRouteAnnouncer />

    <Notivue v-slot="item">
      <Notification :item="item" :theme="pastelTheme" title>
        <NotificationProgress :item="item" />
      </Notification>
    </Notivue>

    <BApp :defaults="defaults" :merge-defaults="keepAppDefaults">
      <slot v-if="blocking" name="loading" />

      <slot
          v-else-if="error"
          :clear="clear"
          :error="error"
          :logout="logout"
          :retry="retry"
          :switch-organization="switchOrganization"
          name="error"
      >
        <AuthError :error="error" @logout="logout" @retry="retry" @switch-organization="switchOrganization" />
      </slot>

      <slot v-else>
        <NuxtPage />
      </slot>

      <AuthExpired />

      <AuthOrganizationReplaced />

      <ConsentBanner v-if="shouldShowConsent" />
    </BApp>
  </main>
</template>

<i18n lang="json">
{
  "en": {
    "loading": "Loading..."
  },
  "es": {
    "loading": "Cargando..."
  },
  "pt": {
    "loading": "Carregando..."
  }
}
</i18n>

<style>
:root {
  --nv-z: 1090; /* toasts above Bootstrap sticky/fixed headers (1020/1030) and modals (1055), like .toast-container */
}
</style>
