<script lang="ts" setup>
import type { PropType } from '#imports';
import { computed, useSlots } from '#imports';

const props = defineProps({
  fallback: { type: String, required: false, default: () => undefined },
  tag: { type: String, default: () => 'span' },
  template: { type: String, required: true },
  values: { type: Object as PropType<object>, required: false, default: () => ({}) },
});

const slots = useSlots();

const contentParts = computed(() => {
  const regex = /:([a-zA-Z0-9_]+):/g; // :key: tokens
  const parts: (string | { slotName: string })[] = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while((match = regex.exec(props.template)) !== null) {
    const [fullMatch] = match;
    const key = match[1] as string; // the regex always captures group 1
    const index = match.index;

    if (index > lastIndex) {
      parts.push(props.template.slice(lastIndex, index));
    }

    if (slots[key]) { // a slot wins over values
      parts.push({ slotName: key });
    } else {
      const value = (props.values as Record<string, unknown>)?.[key];
      parts.push(value != null ? String(value) : props.fallback ?? fullMatch);
    }

    lastIndex = index + fullMatch.length;
  }

  if (lastIndex < props.template.length) {
    parts.push(props.template.slice(lastIndex));
  }

  return parts;
});
</script>

<template>
  <component :is="props.tag">
    <template v-for="(part, i) in contentParts" :key="i">
      <template v-if="typeof part === 'string'">
        <span v-text="part" />
      </template>

      <template v-else>
        <slot :name="part.slotName" />
      </template>
    </template>
  </component>
</template>
