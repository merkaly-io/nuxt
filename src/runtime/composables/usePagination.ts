import { useOffsetPagination } from '@vueuse/core';
import { computed, reactive, ref, toValue, watch } from '#imports';
import type { MaybeRefOrGetter } from '#imports';

export interface PaginationMeta {
  pagination?: { nextPage?: number | null; totalItems?: number };
}

export interface PaginationQuery {
  limit: number;
  page: number;
}

export interface Pagination {
  limit: number;
  page: number;
  total: number;
  readonly isFirstPage: boolean;
  readonly isLastPage: boolean;
  readonly pages: number;
  readonly query: PaginationQuery;
  next: () => void;
  onChange: (callback: () => unknown) => void;
  prev: () => void;
  resetPage: () => void;
  setTotal: (meta?: PaginationMeta) => void;
}

interface PaginationOptions {
  limit?: number;
  page?: number;
  total?: MaybeRefOrGetter<number | undefined>; // followed instead of setTotal; undefined until it is known
}

export function usePagination(options: PaginationOptions = {}): Pagination { // useOffsetPagination + what the api lists need
  const answered = ref<number>(); // what setTotal or `total = n` left
  const known = computed(() => toValue(options.total) ?? answered.value ?? null); // null until the api answers: no clamping (a ?page=3 from the url survives)
  const total = computed({ get: () => known.value ?? 0, set: value => void (answered.value = value) });

  const offset = useOffsetPagination({ page: options.page ?? 1, pageSize: options.limit ?? 10, total: () => known.value ?? Number.POSITIVE_INFINITY }); // clamps the page once the total is known

  const callbacks: Array<() => unknown> = []; // registered with onChange
  const runCallbacks = () => callbacks.forEach(callback => callback());

  const query = computed<PaginationQuery>(() => ({ limit: offset.currentPageSize.value, page: offset.currentPage.value })); // the `pagination` param of the api

  watch(query, runCallbacks); // one watcher, created with the component: one call per change, page and limit together

  return reactive({
    isFirstPage: offset.isFirstPage,
    isLastPage: offset.isLastPage,
    limit: offset.currentPageSize,
    next: offset.next,
    onChange: (callback: () => unknown) => void callbacks.push(callback),
    page: offset.currentPage,
    pages: computed(() => known.value === null ? 1 : offset.pageCount.value), // 1 until the total is known
    prev: offset.prev,
    query,
    resetPage: () => offset.currentPage.value === 1 ? runCallbacks() : void (offset.currentPage.value = 1), // filter changes: one fetch, on page 1
    setTotal: (meta?: PaginationMeta) => void (total.value = meta?.pagination?.totalItems ?? 0),
    total,
  }) as Pagination;
}
