import { watchDebounced } from '@vueuse/core';
import type { MaybeRefOrGetter } from 'vue';
import { ref, toValue } from 'vue';

export interface CepAddress { // fields a CEP fills; number and complement stay with the person
  city?: string;
  district?: string;
  state?: string; // UF, e.g. SP
  street?: string;
}

export type CepError = 'notFound' | 'unavailable'; // the CEP does not exist / no service answered

export interface UseCepOptions<T> {
  debounce?: number; // ms after the last keystroke; defaults to 300
  field?: keyof T & string; // where the CEP lives in the address; defaults to `postalCode`
}

const CEP_TIMEOUT = 5000; // the whole lookup, every service included

const onlyCepDigits = (value: unknown) => String(value ?? '').replace(/\D/g, '');

const isNotFound = (reason: { type?: string, errors?: { message?: string }[] }) => reason?.type === 'validation_error'
  || Boolean(reason?.errors?.some((error) => /n[aã]o encontrado/i.test(error.message ?? ''))); // a service that answered said so

// Fills street, district, city and state from the CEP of an address, only the empty ones; straight from the browser
export function useCep<T extends CepAddress>(address: MaybeRefOrGetter<T>, options: UseCepOptions<T> = {}) {
  const field = options.field ?? 'postalCode';
  const loading = ref(false);
  const error = ref<CepError>();

  let current = ''; // the CEP looked up last: a slower answer of an older one is dropped

  const readCep = () => onlyCepDigits((toValue(address) as Record<string, unknown>)[field]);

  function fillEmptyAddress(found: Required<CepAddress>) {
    const target = toValue(address);

    (Object.keys(found) as (keyof CepAddress)[]).forEach((key) => {
      if (!target[key] && found[key]) (target as CepAddress)[key] = found[key]; // never replaces what was typed
    });
  }

  function searchCepAddress(cep: string) {
    const digits = onlyCepDigits(cep);

    if (digits.length !== 8 || import.meta.server) return Promise.resolve();

    current = digits;
    loading.value = true;
    error.value = undefined;

    return import('cep-promise') // loaded on the first lookup, out of the page bundle
      .then(({ default: findCep }) => findCep(digits, { timeout: CEP_TIMEOUT }))
      .then((found) => {
        if (current !== digits) return;

        fillEmptyAddress({ city: found.city, district: found.neighborhood, state: found.state, street: found.street });
      })
      .catch((reason) => {
        if (current === digits) error.value = isNotFound(reason) ? 'notFound' : 'unavailable';
      })
      .finally(() => {
        if (current === digits) loading.value = false;
      });
  }

  watchDebounced(readCep, (cep) => {
    if (cep.length === 8) return searchCepAddress(cep);

    current = ''; // an incomplete CEP: no lookup and no stale warning
    loading.value = false;
    error.value = undefined;
  }, { debounce: options.debounce ?? 300 });

  return { error, loading, searchCepAddress };
}
