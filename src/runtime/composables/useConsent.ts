import { computed, defineAsyncComponent, markRaw, useCookie, useState } from '#imports';
import { useModal } from 'bootstrap-vue-next';

export interface ConsentChoice {
  ads: boolean; // personalized ads; without it the app still shows non-personalized ads
}

export interface ConsentCookie extends ConsentChoice {
  at: string; // ISO date of the choice
  v: number;
}

export const CONSENT_COOKIE = 'merkaly_consent';
export const CONSENT_VERSION = 1; // bump to ask every visitor again
const CONSENT_MAX_AGE = 60 * 60 * 24 * 365; // 12 months, in seconds

const ConsentModal = markRaw(defineAsyncComponent(() => import('../components/consent/ConsentModal.vue'))); // chunk downloaded on the first open

export const useConsent = () => { // LGPD cookie consent, shared by every app; call it in setup (useModal injects)
  const cookie = useCookie<ConsentCookie | null>(CONSENT_COOKIE, {
    default: () => null,
    maxAge: CONSENT_MAX_AGE,
    path: '/',
    sameSite: 'lax',
  }); // per host: each store domain asks on its own

  const state = useState<ConsentCookie | null>('merkaly:consent', () => cookie.value ?? null); // one value for every caller

  const current = computed(() => (state.value?.v === CONSENT_VERSION ? state.value : null)); // other version: not decided
  const decided = computed(() => Boolean(current.value));
  const ads = computed(() => current.value?.ads === true);

  const savePreferences = (choice: ConsentChoice) => {
    const value: ConsentCookie = { v: CONSENT_VERSION, ads: choice.ads, at: new Date().toISOString() };

    state.value = value;
    cookie.value = value;
  };

  const acceptAll = () => savePreferences({ ads: true });

  const rejectOptional = () => savePreferences({ ads: false }); // non-personalized ads only

  const $modal = useModal();

  const openPreferences = () => { // banner or footer link; MKApp provides the orchestrator (BApp)
    const modal = $modal.create({ component: ConsentModal });

    modal.show().then(() => modal.destroy()); // resolves on hide: one instance per opening
  };

  return { acceptAll, ads, decided, openPreferences, rejectOptional, savePreferences };
};
