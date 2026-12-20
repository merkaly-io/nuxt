import { computed, useCookie, useState } from '#imports';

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

export const useConsent = () => { // LGPD cookie consent, shared by every app; MKConsentBanner renders the bar and MKConsentModal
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
  const ads = computed(() => current.value?.ads === true);

  const savePreferences = (choice: ConsentChoice) => {
    const value: ConsentCookie = { v: CONSENT_VERSION, ads: choice.ads, at: new Date().toISOString() };

    state.value = value;
    cookie.value = value;
    isPreferencesOpen.value = false;
  };

  const acceptAll = () => savePreferences({ ads: true });

  const rejectOptional = () => savePreferences({ ads: false }); // non-personalized ads only

  const openPreferences = () => {
    isPreferencesOpen.value = true; // MKConsentBanner must be mounted
  };

  return { acceptAll, ads, decided, isPreferencesOpen, openPreferences, rejectOptional, savePreferences };
};
