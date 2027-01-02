<script lang="ts" setup>
import { useNuxtApp, showError } from '#app';
import { callOnce } from '#imports';
import { useI18n } from 'vue-i18n';
import { useLogger } from '../composables/useLogger';
import { toLocalPath } from '../internal/authUrls';

const { $auth0 } = useNuxtApp();
const { t } = useI18n({ useScope: 'local' });
const logger = useLogger('auth0');

const emit = defineEmits({
  success: (appState?: { target?: string }) => appState === undefined || typeof appState === 'object',
  error: (reason: string) => typeof reason === 'string',
});

const ERROR_TEXTS: Record<string, string> = { access_denied: 'errorAccessDenied', unauthorized: 'errorUnauthorized' }; // Auth0 codes with their own text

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

function handleError() { // OAuth error from Auth0, shown as a 400 with our own text: the query is anyone's link
  logger.warn('callback error', { error, description: params.get('error_description') }); // the description only to the log

  emit('error', error);

  return showError({
    statusCode: 400,
    statusMessage: t(ERROR_TEXTS[error] ?? 'errorDefault'),
  });
}

function handleCode() {
  return void $auth0.handleRedirectCallback()
    .then(result => emit('success', result?.appState)); // appState: where the login started (e.g. { target })
}

callOnce(async () => {
  if (error) {
    return handleError();
  }

  if (code) {
    return handleCode();
  }

  if (invitation && organization) {
    return handleInvite();
  }

  if (organization) {
    return handleOrganization();
  }

  return $auth0.loginWithRedirect({ appState: { target: redirect } });
});
</script>

<template>
  <div class="d-flex gap-3 justify-content-center align-items-center h-100">
    <BSpinner class="text-muted" />
    <span v-text="t('loading')" />
  </div>
</template>

<i18n lang="json">
{
  "en": {
    "errorAccessDenied": "This account can't access this app.",
    "errorDefault": "We couldn't sign you in. Please try again.",
    "errorUnauthorized": "This account is blocked.",
    "loading": "Loading..."
  },
  "es": {
    "errorAccessDenied": "Esta cuenta no tiene acceso a esta aplicación.",
    "errorDefault": "No pudimos iniciar tu sesión. Inténtalo de nuevo.",
    "errorUnauthorized": "Esta cuenta está bloqueada.",
    "loading": "Cargando..."
  },
  "pt": {
    "errorAccessDenied": "Esta conta não tem acesso a este aplicativo.",
    "errorDefault": "Não conseguimos entrar na sua conta. Tente novamente.",
    "errorUnauthorized": "Esta conta está bloqueada.",
    "loading": "Carregando..."
  }
}
</i18n>
