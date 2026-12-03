import type { Ref } from 'vue';
import { tryUseNuxtApp, useState } from '#imports';
import type { MoneyDefaults } from '../composables/useMoneyFormat';

interface I18nLike {
  locale?: Ref<string>;
  localeProperties?: Ref<{ language?: string }>;
}

// App language for dates/numbers: i18n locale (reactive) > setMoneyDefaults() > merkaly.money.locale; undefined lets Intl/NuxtTime decide
export function getAppLocale(): string | undefined {
  const nuxtApp = tryUseNuxtApp(); // outside a component there is no app

  if (!nuxtApp) return undefined;

  const i18n = (nuxtApp as { $i18n?: I18nLike }).$i18n; // i18n is optional in the module
  const i18nLocale = i18n?.localeProperties?.value?.language || i18n?.locale?.value; // `language` is BCP 47 (`pt-BR`), the code may be `pt`

  if (i18nLocale) return i18nLocale;

  const money = nuxtApp.runWithContext(() => useState<MoneyDefaults>('merkaly:money', () => ({}))).value;
  const config = (nuxtApp.$config.public.merkaly as { money?: MoneyDefaults } | undefined)?.money;

  return money.locale || config?.locale || undefined;
}
