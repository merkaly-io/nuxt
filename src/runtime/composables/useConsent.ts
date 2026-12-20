import { computed, useCookie, useState } from '#imports';

export interface ConsentChoice {
  ads: boolean;
  analytics: boolean;
}

export interface ConsentCookie extends ConsentChoice {
  at: string; // ISO date of the choice
  v: number;
}

export const CONSENT_COOKIE = 'merkaly_consent';
export const CONSENT_VERSION = 1; // bump to ask every visitor again
const CONSENT_MAX_AGE = 60 * 60 * 24 * 365; // 12 months, in seconds

export const useConsent = () => { // LGPD cookie consent, shared by every app; MKConsent renders the banner and the modal
  const cookie = useCookie<ConsentCookie | null>(CONSENT_COOKIE, {
    default: () => null,
    maxAge: CONSENT_MAX_AGE,
    path: '/',
    sameSite: 'lax',
  }); // per host: each store domain asks on its own

  const state = useState<ConsentCookie | null>('merkaly:consent', () => cookie.value ?? null); // one value for every caller
  const isPreferencesOpen = useState<boolean>('merkaly:consent:preferences', () => false);

  const current = computed(() => (state.value?.v === CONSENT_VERSION ? state.value : null)); // other version: not decided
  const decided = computed(() => Boolean(current.value));
  const analytics = computed(() => current.value?.analytics === true);
  const ads = computed(() => current.value?.ads === true);

  const savePreferences = (choice: ConsentChoice) => {
    const value: ConsentCookie = { v: CONSENT_VERSION, analytics: choice.analytics, ads: choice.ads, at: new Date().toISOString() };

    state.value = value;
    cookie.value = value;
    isPreferencesOpen.value = false;
  };

  const acceptAll = () => savePreferences({ analytics: true, ads: true });

  const rejectOptional = () => savePreferences({ analytics: false, ads: false }); // necessary cookies only

  const openPreferences = () => {
    isPreferencesOpen.value = true; // MKConsent must be mounted
  };

  return { acceptAll, ads, analytics, decided, isPreferencesOpen, openPreferences, rejectOptional, savePreferences };
};
