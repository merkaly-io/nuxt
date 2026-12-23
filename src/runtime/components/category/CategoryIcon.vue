<script lang="ts" setup>
import type { PropType } from '#imports';
import { computed } from '#imports';
import { categoryDrawing, categoryDrawingUrl, categoryFontAwesomeName } from '../../utils/categoryDrawings';
import FormatIcon from '../format/FormatIcon.vue';

const icon = defineModel<string | null>({ default: null }); // the one chosen by the merchant

const props = defineProps({
  drawing: { type: String as PropType<string | null>, default: null }, // by default, from the category type
});

const fontAwesome = computed(() => categoryFontAwesomeName(icon.value));

const drawingStyle = computed(() => {
  const drawing = categoryDrawing(icon.value || props.drawing);

  return { backgroundColor: drawing.background, backgroundImage: `url("${categoryDrawingUrl(drawing)}")` };
});
</script>

<template>
  <span v-if="fontAwesome" class="mk-category-icon bg-body-tertiary text-body-secondary">
    <FormatIcon :name="fontAwesome" />
  </span>

  <span v-else :style="drawingStyle" class="mk-category-icon" />
</template>

<style scoped>
.mk-category-icon {
  align-items: center;
  background-position: center;
  background-repeat: no-repeat;
  background-size: auto 72%; /* the drawing follows the size of its box */
  display: flex;
  height: 100%;
  justify-content: center;
  width: 100%;
}
</style>
