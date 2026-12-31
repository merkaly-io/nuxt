<script lang="ts" setup>
import { ref, useAuth } from '#imports';
import { useI18n } from 'vue-i18n';

// Mounted once by MKApp: another tab signed in to another store, the requests of this one are held. It can be closed, to
// copy what was not saved; the next request opens it again
const { isOrganizationReplaced, returnToOrganization } = useAuth();
const { t } = useI18n({ useScope: 'local' });

const isRedirecting = ref(false);

function signIn() {
  isRedirecting.value = true;

  returnToOrganization().catch(() => (isRedirecting.value = false)); // stays open, the button can be pressed again
}
</script>

<template>
  <BModal v-model="isOrganizationReplaced" :title="t('title')" centered lazy no-close-on-backdrop>
    <p v-text="t('message')" />
    <p class="mb-0" v-text="t('options')" />

    <template #footer>
      <BButton :disabled="isRedirecting" variant="light" @click="isOrganizationReplaced = false">
        <span v-text="t('close')" />
      </BButton>

      <BButton :loading="isRedirecting" variant="primary" @click="signIn">
        <span v-text="t('signIn')" />
      </BButton>
    </template>
  </BModal>
</template>

<i18n lang="json">
{
  "en": {
    "close": "Stay here",
    "message": "This tab still shows the previous store, so nothing you do here is being saved.",
    "options": "To keep your changes, go back to this store in the other tab and try again here. If you sign in from here, this page reloads and what you have not saved is lost.",
    "signIn": "Sign in to this store",
    "title": "You opened another store in another tab"
  },
  "es": {
    "close": "Seguir aquí",
    "message": "Esta pestaña todavía muestra la tienda anterior, por eso no se guarda nada de lo que hagas aquí.",
    "options": "Para no perder tus cambios, vuelve a esta tienda en la otra pestaña e inténtalo de nuevo aquí. Si entras desde aquí, la página se recarga y se pierde lo que no guardaste.",
    "signIn": "Entrar en esta tienda",
    "title": "Abriste otra tienda en otra pestaña"
  },
  "pt": {
    "close": "Continuar aqui",
    "message": "Esta aba ainda mostra a loja anterior, por isso nada do que você fizer aqui será salvo.",
    "options": "Para não perder suas alterações, volte para esta loja na outra aba e tente de novo aqui. Se entrar por aqui, a página recarrega e o que não foi salvo se perde.",
    "signIn": "Entrar nesta loja",
    "title": "Você abriu outra loja em outra aba"
  }
}
</i18n>
