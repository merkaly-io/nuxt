<script lang="ts" setup>
import { reactive, useConsent, watch } from '#imports';
import { useI18n } from 'vue-i18n';
import type { ConsentChoice } from '../../composables/useConsent';

// Mounted by MKConsent: per category choice, opened by the banner or by useConsent().openPreferences()
const { acceptAll, ads, analytics, decided, isPreferencesOpen, savePreferences } = useConsent();
const { t } = useI18n({ useScope: 'local' });

const choice = reactive<ConsentChoice>({ analytics: false, ads: false });

const OPTIONAL_CATEGORIES: (keyof ConsentChoice)[] = ['analytics', 'ads'];

watch(isPreferencesOpen, (open) => { // every opening starts from the saved choice
  if (!open) return;

  choice.analytics = decided.value ? analytics.value : true; // undecided: every category on by default
  choice.ads = decided.value ? ads.value : true;
});
</script>

<template>
  <BModal v-model="isPreferencesOpen" :title="t('title')" centered>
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

    <template #footer>
      <BButton variant="outline-secondary" @click="savePreferences({ ...choice })">
        <span v-text="t('save')" />
      </BButton>

      <BButton variant="primary" @click="acceptAll">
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
      "description": "Show ads and measure their performance. They may be set by advertising partners.",
      "title": "Advertising"
    },
    "analytics": {
      "description": "Help us understand how the site is used (pages visited, clicks) to improve it.",
      "title": "Analytics"
    },
    "intro": "Choose which optional cookies we may use. You can change this at any time.",
    "necessary": {
      "description": "Required for the site to work: session, security and remembering this choice. Always on.",
      "title": "Necessary"
    },
    "save": "Save",
    "title": "Cookie preferences"
  },
  "es": {
    "acceptAll": "Aceptar todo",
    "ads": {
      "description": "Mostrar anuncios y medir su rendimiento. Pueden ser definidas por socios de publicidad.",
      "title": "Publicidad"
    },
    "analytics": {
      "description": "Nos ayudan a entender cómo se usa el sitio (páginas visitadas, clics) para mejorarlo.",
      "title": "Análisis"
    },
    "intro": "Elige qué cookies opcionales podemos usar. Puedes cambiarlo cuando quieras.",
    "necessary": {
      "description": "Necesarias para que el sitio funcione: sesión, seguridad y recordar esta elección. Siempre activas.",
      "title": "Necesarias"
    },
    "save": "Guardar",
    "title": "Preferencias de cookies"
  },
  "pt": {
    "acceptAll": "Aceitar tudo",
    "ads": {
      "description": "Exibir anúncios e medir o desempenho deles. Podem ser definidos por parceiros de publicidade.",
      "title": "Publicidade"
    },
    "analytics": {
      "description": "Nos ajudam a entender como o site é usado (páginas visitadas, cliques) para melhorá-lo.",
      "title": "Análise"
    },
    "intro": "Escolha quais cookies opcionais podemos usar. Você pode mudar isso quando quiser.",
    "necessary": {
      "description": "Necessários para o site funcionar: sessão, segurança e lembrar esta escolha. Sempre ativos.",
      "title": "Necessários"
    },
    "save": "Salvar",
    "title": "Preferências de cookies"
  }
}
</i18n>
