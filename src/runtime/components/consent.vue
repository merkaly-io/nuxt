<script lang="ts" setup>
import { useConsent } from '#imports';
import { useI18n } from 'vue-i18n';
import ConsentPreferences from './consent/ConsentPreferences.vue';

// Mounted once per app: cookie banner until the visitor decides, plus the preferences modal
const props = defineProps({
  policyUrl: { type: String, required: true }, // the app's cookie or privacy policy
});

const { acceptAll, decided, openPreferences, rejectOptional } = useConsent();
const { t } = useI18n({ useScope: 'local' });
</script>

<template>
  <ClientOnly>
    <div v-if="!decided" class="fixed-bottom bg-body text-body border-top shadow-lg">
      <BContainer class="d-flex flex-column flex-lg-row align-items-lg-center gap-3 py-3">
        <p class="small mb-0 flex-grow-1">
          <span v-text="t('message')" />

          <NuxtLink :to="props.policyUrl" class="ms-1">
            <span v-text="t('policy')" />
          </NuxtLink>
        </p>

        <div class="d-flex flex-wrap gap-2 flex-shrink-0">
          <BButton size="sm" variant="link" @click="openPreferences">
            <span v-text="t('customize')" />
          </BButton>

          <BButton size="sm" variant="outline-secondary" @click="rejectOptional">
            <span v-text="t('reject')" />
          </BButton>

          <BButton size="sm" variant="primary" @click="acceptAll">
            <span v-text="t('acceptAll')" />
          </BButton>
        </div>
      </BContainer>
    </div>

    <ConsentPreferences />
  </ClientOnly>
</template>

<i18n lang="json">
{
  "en": {
    "acceptAll": "Accept all",
    "customize": "Customize",
    "message": "We use necessary cookies to run this site and, with your consent, analytics and advertising cookies.",
    "policy": "Cookie policy",
    "reject": "Reject"
  },
  "es": {
    "acceptAll": "Aceptar todo",
    "customize": "Personalizar",
    "message": "Usamos cookies necesarias para que el sitio funcione y, con tu permiso, cookies de análisis y publicidad.",
    "policy": "Política de cookies",
    "reject": "Rechazar"
  },
  "pt": {
    "acceptAll": "Aceitar tudo",
    "customize": "Personalizar",
    "message": "Usamos cookies necessários para o site funcionar e, com o seu aceite, cookies de análise e publicidade.",
    "policy": "Política de cookies",
    "reject": "Rejeitar"
  }
}
</i18n>
