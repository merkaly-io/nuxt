<script lang="ts" setup>
import { computed } from '#imports';
import type { PropType } from '#imports';
import { getAppLocale } from '../../internal/appLocale';

const props = defineProps({
  date: { type: [String, Date], default: () => new Date() },
  format: { type: String as PropType<'short' | 'relative'>, default: () => null },
  locale: { type: String, default: undefined }, // BCP 47 (`pt-BR`); defaults to the app language
});

const bindAttrs = computed(() => {
  const attrs: Record<string, unknown> = {
    day: 'numeric',
    locale: props.locale || getAppLocale(), // undefined: NuxtTime uses the browser language
    month: 'short',
    relative: props.format === 'relative' || undefined,
    year: 'numeric',
  };

  if (props.format !== 'short') {
    attrs['hour'] = 'numeric';
    attrs['minute'] = 'numeric';
  }

  return attrs;
});
</script>

<template>
  <NuxtTime :datetime="props.date" class="small" v-bind="bindAttrs" />
</template>
