<script lang="ts" setup>
import { computed, ref, useAttrs, watch, watchImmediate } from '#imports';
import type { PropType } from '#imports';
import { AsYouType, getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, validatePhoneNumberLength } from 'libphonenumber-js';
import type { CountryCode } from 'libphonenumber-js';
import examples from 'libphonenumber-js/mobile/examples';
import { getAppLocale } from '../../internal/appLocale';

defineOptions({ inheritAttrs: false }); // class and style go to the group, the rest to the number input

const phone = defineModel({ type: String, default: () => String() }); // E.164 (+5511987654321), empty while there are no digits

const valid = defineModel('valid', { type: Boolean, default: false });

const props = defineProps({
  country: { type: String as PropType<CountryCode>, default: 'BR' }, // selected until the model brings another one
  disabled: { type: Boolean, default: false },
  locale: { type: String, default: undefined }, // country names; falls back to the app language
  size: { type: String as PropType<'sm' | 'lg'>, default: undefined }, // input-group-sm/lg
  state: { type: Boolean as PropType<boolean | null>, default: undefined }, // overrides the automatic one: invalid once long enough
});

const attrs = useAttrs();

const inputAttrs = computed(() => { // id, required, placeholder... without the layout of the group
  const { class: _class, style: _style, ...rest } = attrs;

  return rest;
});

const country = ref<CountryCode>(props.country);

const national = ref(''); // digits typed after the calling code

const toE164 = (code: CountryCode, digits: string) => {
  if (!digits) {
    return '';
  }

  return parsePhoneNumberFromString(digits, code)?.number ?? `+${getCountryCallingCode(code)}${digits}`; // the parser drops trunk prefixes (0)
};

const toFlag = (code: string) => String.fromCodePoint(...[...code].map(letter => 0x1F1E6 + letter.charCodeAt(0) - 65));

const countries = computed(() => {
  const names = new Intl.DisplayNames(props.locale ?? getAppLocale(), { fallback: 'code', type: 'region' });

  return getCountries()
    .map(code => ({ name: names.of(code) ?? code, text: `${toFlag(code)} +${getCountryCallingCode(code)} ${names.of(code) ?? code}`, value: code })) // names only in the open list
    .sort((a, b) => a.name.localeCompare(b.name));
});

const selected = computed(() => `${toFlag(country.value)} +${getCountryCallingCode(country.value)}`); // closed select: flag and code only

const selectStyle = computed(() => ({ width: `calc(${selected.value.length}ch + 2.5rem)` })); // fits the code, room for the arrow

const LABEL_SIZES = { lg: { fontSize: '1.25rem', paddingLeft: '1rem' }, sm: { fontSize: '.875rem', paddingLeft: '.5rem' } }; // as .form-select-lg/sm

const labelStyle = computed(() => (props.size ? LABEL_SIZES[props.size] : { fontSize: '1rem', paddingLeft: '.75rem' })); // same font and padding as the select

const isValid = computed(() => Boolean(phone.value) && Boolean(parsePhoneNumberFromString(phone.value)?.isValid()));

const state = computed(() => {
  if (props.state !== undefined) {
    return props.state;
  }

  if (!phone.value || isValid.value) {
    return null;
  }

  return validatePhoneNumberLength(phone.value) === 'TOO_SHORT' ? null : false; // still typing
});

const display = computed(() => new AsYouType(country.value).input(national.value)); // (11) 98765-4321

const placeholder = computed(() => getExampleNumber(country.value, examples)?.formatNational());

const update = (value: unknown) => {
  const text = String(value ?? '');
  const parsed = text.trim().startsWith('+') ? parsePhoneNumberFromString(text) : undefined; // pasted or autofilled with the calling code

  if (parsed?.country) {
    country.value = parsed.country;
  }

  national.value = parsed ? parsed.nationalNumber : text.replace(/\D/g, '');
  phone.value = toE164(country.value, national.value);
};

const updateCountry = (code: unknown) => {
  country.value = code as CountryCode; // a single select of country codes
  phone.value = toE164(country.value, national.value);
};

watchImmediate(phone, (value) => { // a model set from outside (saved profile, reset)
  if (value === toE164(country.value, national.value)) {
    return;
  }

  const parsed = parsePhoneNumberFromString(value ?? '', country.value); // E.164 or national digits of the current country

  if (parsed?.country) {
    country.value = parsed.country;
  }

  national.value = parsed ? parsed.nationalNumber : String(value ?? '').replace(`+${getCountryCallingCode(country.value)}`, '').replace(/\D/g, ''); // too short to parse: +551
});

watch(() => props.country, (code) => {
  if (!phone.value) {
    country.value = code; // only while empty
  }
});

watchImmediate(isValid, value => (valid.value = value));

defineExpose({ isValid });
</script>

<template>
  <BInputGroup :class="attrs.class" :size="props.size" :style="attrs.style">
    <BFormSelect
        :disabled="props.disabled"
        :model-value="country"
        :options="countries"
        autocomplete="tel-country-code"
        :style="selectStyle"
        class="country-select flex-grow-0 pe-4"
        @update:model-value="updateCountry"
    />

    <span :style="labelStyle" class="country-label position-absolute top-0 bottom-0 start-0 d-flex align-items-center pe-none text-nowrap" v-text="selected" />

    <BFormInput
        :disabled="props.disabled"
        :model-value="display"
        :placeholder="placeholder"
        :state="state"
        autocomplete="tel"
        inputmode="tel"
        type="tel"
        v-bind="inputAttrs"
        @update:model-value="update"
    />
  </BInputGroup>
</template>

<style lang="scss" scoped>
.country-select { // its own text hidden: the label shows flag and code, the open list the names
  color: transparent;
  -webkit-text-fill-color: transparent; // browser autofill forces color with !important

  :deep(option) {
    color: var(--bs-body-color);
    -webkit-text-fill-color: currentcolor;
  }
}

.country-label {
  z-index: 6; // above the focused select (5 in .input-group)
}
</style>
