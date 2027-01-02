<script generic="G" lang="ts" setup>
import { sentenceCase } from 'change-case';
import { breakpointsBootstrapV5, createReusableTemplate, useBreakpoints, useLocalStorage } from '@vueuse/core';
import type { PropType } from '#imports';
import { computed, getCurrentInstance, useSlots } from '#imports';
import { useI18n } from 'vue-i18n';
import DropdownIcon from '../dropdown/DropdownIcon.vue';
import FormatIcon from '../format/FormatIcon.vue';
import FormatText from '../format/FormatText.vue';
import InputSearch from '../input/InputSearch.vue';
import type { DataGrid } from '../../composables/useDatagrid';
import { useLogger } from '../../composables/useLogger';

type FetchReason = 'paginate' | 'refresh' | 'search' | 'sort' | 'filter';
type DatagridRow = G & { _checked?: boolean; _showDetails?: boolean }; // row ui state lives on the item

const emit = defineEmits({
  fetch: (reason: FetchReason) => Boolean(reason),
  'toggle:item': (item: G, expanded: boolean) => Boolean(item) && typeof expanded === 'boolean',
});

const logger = useLogger('MKTableDatagrid');
const slots = useSlots();

const props = defineProps({
  breakpoint: { type: String as PropType<'sm' | 'md' | 'lg' | 'xl' | 'xxl'>, default: undefined }, // the table from here up, the `breakpoint` slot below; lg without it
  emptyText: { type: String, default: undefined },
  hideHeader: { type: Boolean, default: false },
  hideFooter: { type: Boolean, default: false },
  hidePagination: { type: Boolean, default: false },
  hideSelect: { type: Boolean, default: false },
  name: { type: String, default: undefined }, // remembers the page size of this table in the browser
});

const $datagrid = defineModel<DataGrid<G>>({ type: Object, required: true });
const rows = computed(() => $datagrid.value.items as DatagridRow[]);

const savedLimit = props.name ? useLocalStorage(`datagrid:${props.name}:limit`, $datagrid.value.limit, { writeDefaults: false }) : undefined;

if (savedLimit && savedLimit.value !== $datagrid.value.limit && $datagrid.value.limits.includes(savedLimit.value)) {
  $datagrid.value.limit = savedLimit.value;
  emit('fetch', 'paginate'); // in setup: it replaces the first read of the page before that one leaves the browser
}

const { t } = useI18n({ useScope: 'local' });

const [DefinePlaceholder, ReusePlaceholder] = createReusableTemplate({ inheritAttrs: false }); // no rows: the same in the table and in the list

const isBelowBreakpoint = useBreakpoints(breakpointsBootstrapV5).smaller(() => props.breakpoint ?? 'lg');
const isList = computed(() => Boolean(slots['breakpoint']) && isBelowBreakpoint.value); // only one of the two views is mounted

if (import.meta.dev && props.breakpoint && !slots['breakpoint']) {
  logger.warn(`breakpoint="${props.breakpoint}" does nothing without the #breakpoint slot: the table always shows`);
}

const instance = getCurrentInstance();
const canFetch = Boolean(instance?.vnode?.props?.onFetch);
const canFilter = Boolean(slots.filters);

const hasDetailsSlot = computed(() => Boolean(slots['details']));
const hasActionsSlot = computed(() => Boolean(slots['actions']));
const hasBulkSlot = computed(() => Boolean(slots['bulk']));

const visibleColumns = computed(() => Object.entries($datagrid.value.columns).filter(({ 1: column }) => column.visible !== false)); // hidden only when visible is false

const tableColspan = computed(() => {
  const baseColumns = 2; // left + right empty columns
  const selectColumn = props.hideSelect ? 0 : 1;
  return visibleColumns.value.length + baseColumns + selectColumn;
});

const paginationText = computed(() => {
  const page = $datagrid.value.page || 1;
  const limit = $datagrid.value.limit || 10;
  const total = $datagrid.value.total || $datagrid.value.items.length;

  let start = (page - 1) * limit + 1;

  if (!$datagrid.value.items.length) {
    start = 0;
  }

  const end = Math.min(page * limit, total);

  return {
    template: t('pagination'),
    values: {
      current: start,
      final: end,
      total,
    },
  };
});

const canChangeLimit = computed(() => {
  const [smallest] = $datagrid.value.limits;

  return paginationText.value.values.total > smallest! || $datagrid.value.limit !== smallest; // a failed load leaves total at 0: still a way back to the smallest
});

const isFirstPage = computed(() => $datagrid.value.page <= 1);
const isLastPage = computed(() => paginationText.value.values.final >= paginationText.value.values.total);

const visibleItems = computed(() => {
  if (canFetch) {
    return rows.value;
  }

  const start = Math.max(0, paginationText.value.values.current - 1);

  return rows.value.slice(start, paginationText.value.values.final);
});

const isFirstLoad = computed(() => $datagrid.value.loading && !visibleItems.value.length); // no rows yet: the spinner takes their place
const isReloading = computed(() => $datagrid.value.loading && !isFirstLoad.value); // the rows stay, dimmed

const selectionState = computed(() => {
  const selectedItems: G[] = [];

  for (const item of rows.value) {
    if (item._checked) {
      selectedItems.push(item);
    }
  }

  const selectedCount = selectedItems.length;
  const totalCount = $datagrid.value.items.length;
  const allChecked = totalCount > 0 && selectedCount === totalCount;
  const someChecked = selectedCount > 0;

  return {
    allChecked,
    checkboxAllAttrs: {
      checked: allChecked,
      indeterminate: !allChecked && someChecked,
    },
    selectedCount,
    selectedItems,
  };
});

function toggleCheckAll() {
  const allChecked = rows.value.every((it) => it._checked);
  rows.value.forEach(it => it._checked = !allChecked);
}

function getItemValue(item: G, key: string): unknown {
  return (item as Record<string, unknown>)[key];
}

function toggleDetails(item: G) {
  const record = item as Record<string, unknown>;
  record._showDetails = !record._showDetails;
  emit('toggle:item', item, Boolean(record._showDetails));
}

function emitSearch() {
  $datagrid.value.page = 1;
  emit('fetch', 'search');
}

function changePage(page: number) {
  if (page === $datagrid.value.page) {
    return; // BPagination also emits when the page size changes
  }

  $datagrid.value.page = page;
  emit('fetch', 'paginate');
}

function changeLimit(limit: number) {
  $datagrid.value.page = 1;
  $datagrid.value.limit = limit;
  if (savedLimit) {
    savedLimit.value = limit;
  }

  emit('fetch', 'paginate');
}

function getRowKey(item: G, idx: number): string | number {
  return $datagrid.value.row?.(item, idx)?.key ?? idx;
}

function getRowAttrs(item: G, idx: number): Record<string, unknown> {
  const row = $datagrid.value.row?.(item, idx);

  return {
    ...(row?.attrs ?? {}),
    ...(row?.class ? { class: row.class } : {}),
  };
}
</script>

<template>
  <BCard no-body>
    <DefinePlaceholder>
      <div v-if="isFirstLoad" class="text-center py-4">
        <BSpinner :label="t('loading')" class="text-body-secondary" small />
      </div>

      <slot v-else name="empty">
        <div class="text-center text-muted" v-text="$datagrid.error ? t('error') : (props.emptyText ?? t('empty'))" />
      </slot>
    </DefinePlaceholder>

    <BCardHeader v-if="!props.hideHeader" class="d-flex flex-wrap justify-content-between align-items-center">
      <BCardTitle class="d-flex align-items-center my-2 me-2">
        <div v-if="hasBulkSlot && !props.hideSelect && selectionState.selectedCount" class="w-35px">
          <DropdownIcon icon="caret-down" toggle-class="p-2">
            <slot name="bulk" v-bind="{ items: selectionState.selectedItems, count: selectionState.selectedCount }" />
          </DropdownIcon>
        </div>

        <slot name="search">
          <InputSearch
            v-model="$datagrid.search"
            :disabled="$datagrid.loading"
            class="max-w-250px"
            @change="emitSearch()" />
        </slot>
      </BCardTitle>

      <div class="card-toolbar d-flex flex-wrap flex-fill flex-row-fluid align-items-center justify-content-end gap-3 m-0">
        <slot :list="isList" name="toolbar" />

        <template v-if="canFilter">
          <BDropdown
            :disabled="$datagrid.loading"
            auto-close="outside"
            menu-class="w-400px pb-0"
            no-caret
            toggle-class="btn-icon h-40px w-40px"
            variant="light">
            <template #button-content>
              <FormatIcon name="bars-filter" />
            </template>

            <BDropdownHeader :text="t('filters')" />
            <BDropdownDivider />

            <BDropdownForm>
              <slot name="filters" />
            </BDropdownForm>
          </BDropdown>
        </template>

        <template v-if="canFetch">
          <BButton
            :disabled="$datagrid.loading"
            class="h-40px w-40px btn-icon border"
            size="sm"
            variant="active-light"
            @click="emit('fetch', 'refresh')">
            <FormatIcon :spin="$datagrid.loading" name="rotate" variant="muted" />
          </BButton>
        </template>
      </div>
    </BCardHeader>

    <BCardBody>
      <BOverlay
        :aria-busy="$datagrid.loading"
        :blur="null"
        :class="{ 'h-100': !visibleItems.length }"
        :show="isReloading"
        variant="transparent">
        <template #overlay>
          <BSpinner :label="t('loading')" class="text-body-secondary" small />
        </template>

        <template v-if="isList">
          <ReusePlaceholder v-if="!visibleItems.length" />

          <BListGroup v-else :class="{ 'opacity-50': $datagrid.loading }" :inert="$datagrid.loading" flush>
            <template v-for="(item, idx) in visibleItems" :key="getRowKey(item, idx)">
              <BListGroupItem class="bg-transparent px-0" v-bind="getRowAttrs(item, idx)">
                <div class="d-flex align-items-center gap-3">
                  <BButton v-if="hasDetailsSlot" class="p-0" size="sm" variant="none" @click="toggleDetails(item)">
                    <FormatIcon :name="item._showDetails ? 'chevron-down' : 'chevron-right'" size="sm" variant="muted" />
                  </BButton>

                  <BFormCheckbox
                    v-if="!props.hideSelect"
                    v-model="item._checked"
                    :disabled="$datagrid.loading"
                    class="form-check-sm form-check-custom" />

                  <div class="flex-fill min-w-0">
                    <slot :index="idx" :item="item" name="breakpoint" />
                  </div>

                  <BDropdown v-if="hasActionsSlot" auto-close="outside" no-caret size="sm" variant="light-dark">
                    <template #button-content>
                      <FormatIcon name="ellipsis-v" />
                      <span class="visually-hidden" v-text="t('actions')" />
                    </template>

                    <slot :index="idx" :item="item" name="actions" />
                  </BDropdown>
                </div>
              </BListGroupItem>

              <BListGroupItem v-if="hasDetailsSlot && item._showDetails" class="bg-transparent px-0">
                <slot
                  :index="idx"
                  :item="item"
                  :toggle-details="() => toggleDetails(item)"
                  name="details" />
              </BListGroupItem>
            </template>
          </BListGroup>

          <BTableSimple v-if="slots.tfoot" class="mb-0" responsive>
            <BTfoot>
              <slot name="tfoot" />
            </BTfoot>
          </BTableSimple>
        </template>

        <BTableSimple
          v-else
          :class="{ 'h-100': !visibleItems.length }"
          class="mb-0 overflow-auto"
          responsive="lg"
          table-class="align-middle table-row-dashed fs-6 gy-5 h-100">
          <BThead class="sticky-top z-index-1 align-middle">
            <BTr class="text-start text-gray-500 fw-bold fs-7 text-uppercase gs-0">
              <BTh v-if="hasDetailsSlot" class="w-25px" style="padding: unset !important;" />

              <BTh v-if="!props.hideSelect" class="w-40px px-0">
                <BFormCheckbox
                  :disabled="$datagrid.loading"
                  :indeterminate="selectionState.checkboxAllAttrs.indeterminate"
                  :model-value="selectionState.allChecked"
                  class="form-check-sm form-check-custom cell-checkbox"
                  @update:model-value="toggleCheckAll()" />
              </BTh>

              <template v-for="[key, column] in visibleColumns" :key="key">
                <BTh :class="['text-muted text-nowrap', column.class, column.thClass]">
                  <slot :name="`head[${key}]`" v-bind="{ column, key }">
                    <span v-text="column.title ?? sentenceCase(key)" />
                  </slot>
                </BTh>
              </template>

              <BTh v-if="hasActionsSlot" class="text-end px-3" />
            </BTr>
          </BThead>

          <BTbody v-if="!visibleItems.length">
            <BTd :colspan="tableColspan">
              <ReusePlaceholder />
            </BTd>
          </BTbody>

          <BTbody
            v-else
            :class="{ 'opacity-50': $datagrid.loading }"
            :inert="$datagrid.loading"
            class="fw-semibold text-gray-600 text-nowrap">
            <template v-for="(item, idx) in visibleItems" :key="getRowKey(item, idx)">
              <BTr v-bind="getRowAttrs(item, idx)">
                <BTd v-if="hasDetailsSlot" class="w-25px" style="padding: unset !important;">
                  <BButton
                    class="w-25px h-100 rounded-0 p-0 border-end border-dashed"
                    size="sm"
                    variant="none"
                    @click="toggleDetails(item)">
                    <FormatIcon :name="item._showDetails ? 'chevron-down' : 'chevron-right'" class="p-0" size="sm" variant="muted" />
                  </BButton>
                </BTd>

                <BTd v-if="!props.hideSelect" class="w-40px px-0">
                  <BFormCheckbox
                    v-model="item._checked"
                    :disabled="$datagrid.loading"
                    class="form-check-sm form-check-custom cell-checkbox" />
                </BTd>

                <template v-for="[key, column] in visibleColumns" :key="key">
                  <BTd :class="[column.class, column.tdClass]">
                    <slot :name="`row[${key}]`" v-bind="{ column, idx, item, key }">
                      <span v-text="column.getter?.(item) ?? getItemValue(item, key)" />
                    </slot>
                  </BTd>
                </template>

                <BTd v-if="hasActionsSlot" class="text-end px-3">
                  <DropdownIcon :text="t('actions')" icon="caret-down" toggle-class="py-1 px-3" variant="light-dark">
                    <slot :index="idx" :item="item" name="actions" />
                  </DropdownIcon>
                </BTd>
              </BTr>

              <BTr v-if="hasDetailsSlot && item._showDetails">
                <BTd :colspan="tableColspan" class="p-0">
                  <slot
                    :index="idx"
                    :item="item"
                    :toggle-details="() => toggleDetails(item)"
                    name="details" />
                </BTd>
              </BTr>
            </template>
          </BTbody>

          <BTfoot>
            <slot name="tfoot" />
          </BTfoot>

        </BTableSimple>
      </BOverlay>
    </BCardBody>

    <BCardFooter v-if="!props.hideFooter">
      <slot name="footer" />

      <template v-if="!props.hidePagination">
        <div v-if="isList" :class="{ invisible: isFirstLoad }" class="d-flex align-items-center justify-content-between w-100">
          <BButton :disabled="$datagrid.loading || isFirstPage" class="btn-icon" @click="changePage($datagrid.page - 1)">
            <FormatIcon name="chevron-left" />
            <span class="visually-hidden" v-text="t('previous')" />
          </BButton>

          <FormatText :template="t('range')" :values="paginationText.values" class="text-muted" />

          <BButton :disabled="$datagrid.loading || isLastPage" class="btn-icon" @click="changePage($datagrid.page + 1)">
            <FormatIcon name="chevron-right" />
            <span class="visually-hidden" v-text="t('next')" />
          </BButton>
        </div>

        <BRow v-else align-h="between" align-v="center" class="w-100">
          <BCol cols="auto">
            <BFormSelect
              :disabled="$datagrid.loading || !canChangeLimit"
              :model-value="$datagrid.limit"
              :options="$datagrid.limits"
              class="form-select-solid"
              size="sm"
              @update:model-value="changeLimit(Number($event))" />
          </BCol>

          <BCol v-show="!isFirstLoad" cols="auto">
            <BPagination
              :disabled="$datagrid.loading"
              :model-value="$datagrid.page"
              :per-page="$datagrid.limit"
              :total-rows="$datagrid.total"
              class="mb-0"
              no-goto-end-buttons
              @update:model-value="changePage(Number($event))" />
          </BCol>

          <BCol class="text-muted" cols="auto">
            <FormatText v-if="!isFirstLoad" :template="paginationText.template" :values="paginationText.values" />
          </BCol>
        </BRow>
      </template>
    </BCardFooter>
  </BCard>
</template>

<style lang="scss" scoped>
.cell-checkbox {
  justify-content: center;
  margin-left: auto;
  margin-right: auto;
  width: 2em;

  input {
    cursor: pointer;
  }
}

</style>

<i18n lang="json">
{
  "en": {
    "empty": "No items found",
    "error": "The items could not be loaded",
    "actions": "Actions",
    "filters": "Filters:",
    "loading": "Loading...",
    "next": "Next page",
    "pagination": "Showing :current: to :final: of :total: items",
    "previous": "Previous page",
    "range": ":current: to :final: of :total:"
  },
  "es": {
    "empty": "No se encontraron elementos",
    "error": "No se pudieron cargar los elementos",
    "actions": "Acciones",
    "filters": "Filtros:",
    "loading": "Cargando...",
    "next": "Página siguiente",
    "pagination": "Mostrando :current: a :final: de :total: elementos",
    "previous": "Página anterior",
    "range": ":current: a :final: de :total:"
  },
  "pt": {
    "empty": "Nenhum item encontrado",
    "error": "Não foi possível carregar os itens",
    "actions": "Ações",
    "filters": "Filtros:",
    "loading": "Carregando...",
    "next": "Próxima página",
    "pagination": "Mostrando :current: a :final: de :total: itens",
    "previous": "Página anterior",
    "range": ":current: a :final: de :total:"
  }
}
</i18n>
