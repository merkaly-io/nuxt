<script lang="ts" setup>
import { useNuxtApp, showError } from '#app';
import { callOnce } from '#imports';
import { useI18n } from 'vue-i18n';
import { toLocalPath } from '../internal/authUrls';

const { $auth0 } = useNuxtApp();
const { t } = useI18n({ useScope: 'local' });

const emit = defineEmits({
  success: (appState?: { target?: string }) => appState === undefined || typeof appState === 'object',
  error: (reason: string) => typeof reason === 'string',
});

const params = new URLSearchParams(window.location.search); // client only

const code = params.get('code') as string;
const error = params.get('error') as string;
const invitation = params.get('invitation') as string;
const organization = params.get('organization') as string;
const redirect = toLocalPath(params.get('redirect')); // `/` for a missing or foreign target

function handleInvite() { // organization invitation: back to Auth0 with both
  return $auth0.loginWithRedirect({ authorizationParams: { organization, invitation } });
}

function handleOrganization() { // login into one organization, e.g. the store just created on www
  return $auth0.loginWithRedirect({ appState: { target: redirect }, authorizationParams: { organization } });
}

function handleError() { // OAuth error from Auth0, shown as a 400
  const errorDescription = params.get('error_description') ?? 'Auth error';

  emit('error', errorDescription);

  return showError({
    statusCode: 400,
    statusMessage: errorDescription,
  });
}

function handleCode() {
  return void $auth0.handleRedirectCallback()
    .then(result => emit('success', result?.appState)); // appState: where the login started (e.g. { target })
}

callOnce(async () => {
  if (error) return handleError();

  if (code) return handleCode();

  if (invitation && organization) return handleInvite();

  if (organization) return handleOrganization();

  return $auth0.loginWithRedirect({ appState: { target: redirect } });
});
</script>

<template>
  <div class="d-flex gap-3 justify-content-center align-items-center h-100">
    <BSpinner variant="primary" />
    <span v-text="t('loading')" />
  </div>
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
