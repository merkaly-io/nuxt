<script lang="ts" setup>
import { computed, useConsent, useNuxtApp, useRuntimeConfig } from '#imports';
import { useI18n } from 'vue-i18n';

// MKConsentBanner, mounted by MKApp: floating cookie bar until the visitor decides; Personalizar opens MKConsentModal
const { acceptAll, decided, openPreferences, rejectOptional } = useConsent();
const { mergeLocaleMessage, t } = useI18n({ useScope: 'local' });
const { public: $config } = useRuntimeConfig();
const { $localePath } = useNuxtApp() as { $localePath?: (path: string) => string }; // only with i18n

Object.entries($config.merkaly.consent?.messages ?? {}).forEach(([locale, messages]) => mergeLocaleMessage(locale, messages)); // texts of the app

const policyUrl = $config.merkaly.consent?.policyUrl; // an app path or an absolute URL; unset: no link

const isExternalPolicy = Boolean(policyUrl?.startsWith('http')); // another site (http or https): new tab

const policyLink = computed(() => {
  if (!policyUrl) {
    return undefined;
  }

  if (isExternalPolicy || !$localePath) {
    return policyUrl;
  }

  return $localePath(policyUrl); // prefix strategy: /pt/...
});
</script>

<template>
  <ClientOnly>
    <div v-if="!decided" class="position-fixed bottom-0 start-50 translate-middle-x mb-3 p-3 bg-body text-body border rounded-3 shadow-lg d-flex flex-column flex-lg-row align-items-lg-center gap-3" style="width: calc(100% - 2rem); max-width: 1140px; z-index: 1045">
      <p class="small mb-0 flex-grow-1">
        <span v-text="t('message')" />

        <NuxtLink v-if="policyLink" :to="policyLink" :external="isExternalPolicy" :target="isExternalPolicy ? '_blank' : undefined" :rel="isExternalPolicy ? 'noopener' : undefined" class="ms-1">
          <span v-text="t('policy')" />
        </NuxtLink>
      </p>

      <div class="d-flex flex-wrap align-items-center gap-2 flex-shrink-0">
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
    </div>

  </ClientOnly>
</template>

<i18n lang="json">
{
  "en": {
    "acceptAll": "Accept all",
    "customize": "Customize",
    "message": "We use necessary and audience measurement cookies. With your consent, ads can also be personalized; without it, any ads shown are non-personalized.",
    "policy": "Cookie policy",
    "reject": "Reject"
  },
  "es": {
    "acceptAll": "Aceptar todo",
    "customize": "Personalizar",
    "message": "Usamos cookies necesarias y de medición de audiencia. Con tu permiso, los anuncios también pueden ser personalizados; sin él, los anuncios que se muestren serán no personalizados.",
    "policy": "Política de cookies",
    "reject": "Rechazar"
  },
  "pt": {
    "acceptAll": "Aceitar tudo",
    "customize": "Personalizar",
    "message": "Usamos cookies necessários e de medição de audiência. Com o seu aceite, os anúncios também podem ser personalizados; sem ele, os anúncios exibidos são não personalizados.",
    "policy": "Política de cookies",
    "reject": "Rejeitar"
  }
}
</i18n>
