<script lang="ts" setup>
import { reactive, useConsent, useRuntimeConfig } from '#imports';
import { useI18n } from 'vue-i18n';
import type { ConsentChoice } from '../../composables/useConsent';

// MKConsentModal, created by useConsent().openPreferences() with useModal (async chunk); closes itself after saving
const { acceptAll, ads, decided, savePreferences } = useConsent();
const { mergeLocaleMessage, t } = useI18n({ useScope: 'local' });
const { public: $config } = useRuntimeConfig();

Object.entries($config.merkaly.consent?.messages ?? {}).forEach(([locale, messages]) => mergeLocaleMessage(locale, messages)); // texts of the app

const choice = reactive<ConsentChoice>({ ads: decided.value ? ads.value : true }); // created on every opening: saved choice, or on by default

const OPTIONAL_CATEGORIES: (keyof ConsentChoice)[] = ['ads'];
</script>

<template>
  <BModal :title="t('title')" centered>
    <p class="small text-body-secondary" v-text="t('intro')" />

    <div class="border rounded p-3 mb-3">
      <BFormCheckbox :model-value="true" disabled switch>
        <span class="fw-semibold" v-text="t('necessary.title')" />
      </BFormCheckbox>

      <p class="small text-body-secondary mb-0 mt-1" v-text="t('necessary.description')" />
    </div>

    <template v-for="category in OPTIONAL_CATEGORIES" :key="category">
      <div class="border rounded p-3 mb-3">
        <BFormCheckbox v-model="choice[category]" switch>
          <span class="fw-semibold" v-text="t(`${category}.title`)" />
        </BFormCheckbox>

        <p class="small text-body-secondary mb-0 mt-1" v-text="t(`${category}.description`)" />
      </div>
    </template>

    <template #footer="{ hide }">
      <BButton variant="outline-secondary" @click="savePreferences({ ...choice }), hide()">
        <span v-text="t('save')" />
      </BButton>

      <BButton variant="primary" @click="acceptAll(), hide()">
        <span v-text="t('acceptAll')" />
      </BButton>
    </template>
  </BModal>
</template>

<i18n lang="json">
{
  "en": {
    "acceptAll": "Accept all",
    "ads": {
      "description": "Ads chosen from your interests (Google AdSense). Without this consent you still see ads, but non-personalized ones, which only use cookies to limit how often they show, measure them and prevent fraud.",
      "title": "Personalized ads"
    },
    "intro": "Ads always show in free plan stores. Here you choose whether they may be personalized. You can change this at any time.",
    "necessary": {
      "description": "Needed for the site to work: session, security, audience measurement (visit statistics) and remembering this choice. Always on.",
      "title": "Necessary"
    },
    "save": "Save",
    "title": "Cookie preferences"
  },
  "es": {
    "acceptAll": "Aceptar todo",
    "ads": {
      "description": "Anuncios elegidos según tus intereses (Google AdSense). Sin este permiso igual ves anuncios, pero no personalizados, que solo usan cookies para limitar cuántas veces aparecen, medirlos y prevenir fraude.",
      "title": "Anuncios personalizados"
    },
    "intro": "Los anuncios siempre aparecen en las tiendas del plan gratuito. Aquí eliges si pueden ser personalizados. Puedes cambiarlo cuando quieras.",
    "necessary": {
      "description": "Necesarias para que el sitio funcione: sesión, seguridad, medición de audiencia (estadísticas de visitas) y recordar esta elección. Siempre activas.",
      "title": "Necesarias"
    },
    "save": "Guardar",
    "title": "Preferencias de cookies"
  },
  "pt": {
    "acceptAll": "Aceitar tudo",
    "ads": {
      "description": "Anúncios escolhidos pelos seus interesses (Google AdSense). Sem este aceite você continua vendo anúncios, mas não personalizados, que só usam cookies para limitar quantas vezes aparecem, medi-los e prevenir fraudes.",
      "title": "Anúncios personalizados"
    },
    "intro": "Os anúncios sempre aparecem nas lojas do plano gratuito. Aqui você escolhe se eles podem ser personalizados. Você pode mudar isso quando quiser.",
    "necessary": {
      "description": "Necessários para o site funcionar: sessão, segurança, medição de audiência (estatísticas de visitas) e lembrar esta escolha. Sempre ativos.",
      "title": "Necessários"
    },
    "save": "Salvar",
    "title": "Preferências de cookies"
  }
}
</i18n>
