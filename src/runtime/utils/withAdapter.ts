import type { ComposableOptions, UseApiReturn } from '../composables/useApi';
import { useApi } from '../composables/useApi';
import type { HooksOptions } from '../plugins/api.global';
import { defu } from 'defu';

export interface AdapterOptions {
  data: unknown;
  meta: Record<string, unknown>;
  params: object;
}

export interface AdapterArgs<TData, TMeta, TParams> extends HooksOptions<TData, TMeta, TParams> {
  immediate?: boolean;
  params?: Partial<TParams>;
}

type AdapterCallback<T extends AdapterOptions> = (args: T['params']) => AdapterArgs<T['data'], T['meta'], T['params']>;

export const withAdapter = <T extends AdapterOptions>(
  callback: (params: T['params']) => ComposableOptions<T['data'], T['meta']>,
) => (
  args?: AdapterCallback<T>,
): UseApiReturn<T['data'], T['meta'], T['params']> => {
  return useApi<T['data'], T['meta'], T['params']>((executionParams) => {
    const config = args?.(executionParams) || {};
    const { params: initialParams = {}, ...hooks } = config;

    const mergedParams = { ...initialParams, ...executionParams } as T['params']; // shallow: an execute key replaces the initial one whole (arrays and objects too), an explicit undefined clears it

    const adapterResult = callback(mergedParams);

    if (adapterResult.body && typeof adapterResult.body === 'object' && !(adapterResult.body instanceof FormData)) { // a plain object for ofetch
      adapterResult.body = { ...adapterResult.body };
    }

    return defu(hooks, adapterResult) as ComposableOptions<T['data'], T['meta']>; // the caller hooks win
  });
};
