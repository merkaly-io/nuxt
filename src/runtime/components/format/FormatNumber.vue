<script lang="ts" setup>
import { computed, toRef } from '#imports';
import type { PropType } from '#imports';
import { useCounterUp } from '../../composables/useCounterUp';
import { getAppLocale } from '../../internal/appLocale';

const props = defineProps({
  currency: { type: String, default: () => 'USD' },
  locale: { type: String, default: undefined }, // BCP 47 (`pt-BR`); defaults to the app language, else en-US
  tag: { type: String, default: 'span' },
  value: { type: Number, default: 0 }, // a plain number, never cents (MKFormatMoney divides by 100)
  type: { type: String as PropType<Intl.NumberFormatOptions['style']>, default: undefined },
  maxFractionDigits: {
    type: Number as PropType<Intl.NumberFormatOptions['maximumFractionDigits']>,
    default: undefined,
  },
});

const counter = useCounterUp(toRef(props, 'value'), {
  decimals: (props.maxFractionDigits ?? 0) + (props.type === 'percent' ? 2 : 0), // 0.25 is shown as 25%
});

const number = computed(() =>
  Intl.NumberFormat(props.locale || getAppLocale() || 'en-US', {
    currency: props.currency,
    maximumFractionDigits: props.maxFractionDigits,
    notation: 'compact',
    signDisplay: 'negative', // -0 and values that round to zero never get a minus
    style: props.type,
  }).format(counter.value),
);
</script>

<template>
  <component :is="props.tag" class="format-number">
    <span v-text="number" />
  </component>
</template>

<style lang="scss" scoped>
.format-number {
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum';
}
</style>
