import { computed, isRef, reactive, toRef, toValue } from '#imports';
import type { Pagination } from './usePagination';
import { usePagination } from './usePagination';
import type { MaybeRefOrGetter } from '#imports';

export interface ColumnDefinition<C = unknown> {
  class?: string;
  getter?: (row: C) => unknown;
  tdClass?: string;
  thClass?: string;
  title?: string;
  type?: unknown;
  visible?: boolean;
}

export type DataGridItem<C> = C;
export type DataGridAddItemMode = 'append' | 'prepend';

export interface DataGridAddItemOptions {
  mode?: DataGridAddItemMode;
}

export type DataGridRowAttrs = Record<string, unknown>;
export type DataGridRowKey = string | number;

export interface DataGridRowDefinition {
  attrs?: DataGridRowAttrs;
  class?: string | Record<string, unknown>;
  key?: DataGridRowKey;
}

export interface DataGrid<C = unknown> {
  columns: Record<string, ColumnDefinition<C>>;
  error: unknown;
  fn: {
    addItem: (item: C, options?: DataGridAddItemOptions) => DataGridItem<C>[];
    removeItem: (predicate: (item: DataGridItem<C>, index: number) => boolean) => number;
  };
  items: DataGridItem<C>[];
  limit: number;
  limits: number[]; // page sizes to choose from: the initial limit is the smallest
  loading: boolean;
  page: number;
  pagination: Pagination; // page, limit and total live here; the fields above are aliases
  row?: (item: C, index: number) => DataGridRowDefinition;
  search: string;
  total: number;
}

interface OptionArgs<D> {
  columns: Record<string, ColumnDefinition<D>>;
  error?: unknown;
  items?: D[];
  limit?: number;
  loading?: boolean;
  row?: (item: D, index: number) => DataGridRowDefinition;
  search?: string;
  total?: number;
}

const PAGE_SIZES = [25, 50, 100]; // the api takes 100 at most

export function useDatagrid<D = unknown>(options: MaybeRefOrGetter<OptionArgs<D>>): DataGrid<D> {
  const params = toValue(options); // initial values for items/page/etc.
  const isDynamic = typeof options === 'function' || isRef(options);
  const columns = isDynamic ? computed(() => toValue(options).columns) : params.columns; // getter: columns follow i18n/refs

  const initialLimit = params.limit ?? 10;
  const pagination = usePagination({ limit: initialLimit });

  if (params.total !== undefined) {
    pagination.total = params.total;
  }

  const state = reactive({
    columns,
    error: params.error ?? null,
    fn: {
      addItem(item: D, options: DataGridAddItemOptions = {}) {
        const mode = options.mode ?? 'append';

        if (mode === 'prepend') {
          state.items.unshift(item as never);
        } else {
          state.items.push(item as never);
        }

        state.total += 1;

        return state.items as D[];
      },

      removeItem(predicate: (item: D, index: number) => boolean) {
        const index = (state.items as D[]).findIndex(predicate);

        if (index !== -1) {
          state.items.splice(index, 1);
          state.total = Math.max(0, state.total - 1);
        }

        return index;
      },
    },
    items: params.items ?? [],
    limit: toRef(pagination, 'limit'),
    limits: [initialLimit, ...PAGE_SIZES.filter(size => size > initialLimit)],
    loading: params.loading ?? false,
    page: toRef(pagination, 'page'),
    pagination,
    row: params.row,
    search: params.search ?? '',
    total: toRef(pagination, 'total'),
  });

  return state as DataGrid<D>;
}
