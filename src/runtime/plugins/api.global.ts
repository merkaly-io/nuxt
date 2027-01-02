import { defineNuxtPlugin, useNuxtApp, useRequestURL, useRuntimeConfig } from '#app';
import type { Ref } from '#imports';
import { useAuth, useOrganization } from '#imports';
import type { FetchOptions, FetchResponse } from 'ofetch';
import { useLogger } from '../composables/useLogger';
import { allowLocalCertificates, CLIENT_HEADER, GLOBAL_API_HEADER, TENANT_HOST_HEADER } from '../internal/headers';

const logger = useLogger('api');

type OnBeforeSendArgs = { query: FetchOptions['query'], body: FetchOptions['body'], headers: FetchOptions['headers'] }
type OnResponseArgs = { response: FetchResponse<unknown>, request: RequestInfo }
type OnSuccessArgs<TData = unknown, TMeta = Record<string, unknown>, TParams = object> = {
  data: TData,
  meta: TMeta,
  headers: FetchOptions['headers'],
  params: TParams
}
type OnCompleteArgs = { response?: FetchResponse<unknown>, request: RequestInfo }

export interface RefOptions {
  data?: Ref<unknown>;

  error?: Ref<unknown>;

  loading?: Ref<boolean>;

  meta?: Ref<Record<string, unknown>>;
}

export interface HooksOptions<TData = unknown, TMeta = Record<string, unknown>, TParams = object> {
  onBeforeSend?(args: OnBeforeSendArgs): Promise<unknown> | unknown;

  onComplete?(args: OnCompleteArgs): Promise<unknown> | unknown;

  onError?(reason: Error, args: OnResponseArgs): Promise<unknown> | unknown;

  onFatal?(reason: Error): Promise<unknown> | unknown;

  onResponse?(args: OnResponseArgs): Promise<unknown> | unknown;

  onSuccess?(args: OnSuccessArgs<TData, TMeta, TParams>): Promise<unknown> | unknown;
}

export interface ParamsOptions {
  body?: FetchOptions['body'];

  controller?: AbortController;

  default?: () => unknown;

  global?: boolean;

  headers?: FetchOptions['headers'];

  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';

  query?: FetchOptions['query'];

  requiresTenant?: boolean;

  timeout?: FetchOptions['timeout'];
}

export type ApiOptions<TData = unknown, TMeta = Record<string, unknown>, TParams = object> =
  ParamsOptions
  & HooksOptions<TData, TMeta, TParams>
  & RefOptions
  & { params?: TParams }

export type ApiStreamOptions =
  Pick<ParamsOptions, 'body' | 'controller' | 'global' | 'headers' | 'method' | 'query' | 'requiresTenant'>
  & Pick<HooksOptions, 'onError' | 'onFatal'>

export type ApiStreamResponse = FetchResponse<ReadableStream<Uint8Array>>

function serverBaseURL(api: { url: string, prefix?: string }, global?: boolean) { // SSR skips the Nuxt proxy (it would carry the server host)
  const prefix = global ? '' : (api.prefix ?? '').replace(/^\/+|\/+$/g, '');

  return prefix ? `${api.url.replace(/\/+$/, '')}/${prefix}` : api.url;
}

const nameOf = (url: string, method = 'GET') => `${method} ${url.split('?')[0]}`; // for the logs: the query string can carry personal data

export default defineNuxtPlugin(({ provide }) => {
  const requestHost = import.meta.server ? useRequestURL({ xForwardedHost: true }).host : undefined; // public host behind Railway/Cloudflare, per request

  const { public: $config } = useRuntimeConfig();

  if (import.meta.server) {
    allowLocalCertificates($config.merkaly.api.url);
  }

  const nuxtApp = useNuxtApp();
  const renewed = new WeakSet<ApiOptions>(); // repeated calls, a second 401 is not renewed again
  let renewing: Promise<unknown> | undefined; // forced refresh in flight, shared by concurrent 401s

  const renewToken = () => {
    renewing ??= nuxtApp.$auth0.getTokenSilently({ cacheMode: 'off' }).finally(() => {
      renewing = undefined; // settled either way: the next 401 starts a new refresh
    });

    return renewing;
  };

  const requireTenant = (url: string, options: ParamsOptions) => { // the tenant header, or an error when this surface needs one
    const { id: tenant } = useOrganization();
    const requiresTenant = options.requiresTenant ?? $config.merkaly.auth0.requiresTenant;

    if (!tenant.value && !options.global && requiresTenant) {
      throw new Error(
        `[api] Tenant context is required but not set for: ${url}\n` +
        `This surface has requiresTenant: true. Possible causes:\n` +
        `  1. The request fired before the auth boot sequence completed (race condition).\n` +
        `  2. useOrganization().setId() was never called in this surface's auth plugin.\n` +
        `  3. The adapter should use { global: true } to bypass tenant enforcement.`,
      );
    }

    return tenant.value;
  };

  const assertSameOrganization = () => { // nothing leaves this tab while the session is of another organization
    if (useAuth().isOrganizationReplaced.value) {
      throw new Error('[api] Not sent: another tab signed in to another organization');
    }
  };

  const requestHeaders = (options: ParamsOptions & { tenant?: string, token?: string | null }) => ({
    authorization: options.token ? `Bearer ${options.token}` : '',
    identity: options.tenant,
    [GLOBAL_API_HEADER]: options.global ? 'true' : '',
    ...(requestHost ? { [TENANT_HOST_HEADER]: requestHost } : {}), // tenant host, as the proxy sends it
    ...($config.merkaly.auth0.client ? { [CLIENT_HEADER]: $config.merkaly.auth0.client } : {}),
    ...options.headers as Record<string, string> | undefined, // plain objects, as every caller passes them
  }) as Record<string, string>;

  const api = async <T = unknown>(url: string, options: ApiOptions = {}): Promise<T | undefined> => { // resolves the response data, undefined on failure (reported through onError/onFatal and `error`)
    const { claims, expire, isExpired, isLoading, token } = useAuth();
    const canRenew = import.meta.client && Boolean(claims.value) && !isExpired.value && !renewed.has(options); // anonymous visitors never renew
    let unauthorized = false; // 401 held back to renew the token and repeat the call

    if (import.meta.client && token.value) {
      await nuxtApp.$auth0?.getTokenSilently(); // cached until it expires, then renewed with the refresh token
    }
    const tenant = requireTenant(url, options);

    let result: T | undefined;
    let told = false; // a hook already gave the outcome to the caller

    const reportHookError = (error: Error) => logger.error(`a hook of ${nameOf(url, options.method)} threw`, error); // a bug in onSuccess and the like, never silent

    const failWithoutResponse = async (error: Error, { request, response }: OnCompleteArgs) => { // no onFatal: the caller still learns about the failure
      told = true;

      if (options.controller?.signal.aborted) { // aborts are intended: no hooks, no error
        if (options.loading) {
          options.loading.value = false;
        }

        return;
      }

      if (options.onFatal) {
        await options.onFatal(error);
      } else {
        logger.warn(`${nameOf(url, options.method)} failed without a response and has no onFatal: critical errors should be handled with onFatal`, error);
        await options.onError?.(error, { request, response: response ?? (Response.error() as FetchResponse<unknown>) }); // status 0: no response
      }

      if (options.error) {
        options.error.value = error;
      }

      await options?.onComplete?.({ response, request });

      if (options.loading) {
        options.loading.value = false;
      }
    };

    await $fetch(url, {
      baseURL: import.meta.server ? serverBaseURL($config.merkaly.api, options.global) : '/api',

      body: options?.body,

      headers: requestHeaders({ ...options, tenant, token: token.value }),

      method: options?.method,

      onRequest: async () => {
        nuxtApp.runWithContext(assertSameOrganization); // first: the data on screen stays
        if (options.data) {
          options.data.value = options.default?.();
        }
        if (options.meta) {
          options.meta.value = {};
        }
        if (options.error) {
          options.error.value = undefined;
        }
        if (options.loading) {
          options.loading.value = true;
        }

        const result = await options?.onBeforeSend?.({ body: options.body, headers: options.headers, query: options.query }); // a throwing hook fails the request: onFatal and `error`

        if (result === false) {
          options.controller?.abort?.('Request aborted by onBeforeSend');
        }
      },

      onRequestError: ({ error, response, request }) => failWithoutResponse(error, { request, response }),

      onResponse: async ({ response, request }) => {
        const { status, _data, headers } = response;
        const { data, meta } = (_data || {});

        unauthorized = status === 401 && canRenew; // held back: no hooks yet, the call is repeated below
        if (unauthorized) {
          return;
        }

        told = true;
        await options?.onResponse?.({ response, request });

        if (status >= 400) {
          return; // errors go through onResponseError
        }

        result = data as T;
        await options?.onSuccess?.({ data, meta, headers, params: options.params as object });
        if (options.data) {
          options.data.value = data;
        }
        if (options.meta) {
          options.meta.value = meta;
        }

        await options?.onComplete?.({ response, request });

        if (options.loading) {
          options.loading.value = false;
        }
      },

      onResponseError: async ({ response, request }) => {
        const { _data, status } = response;

        if (unauthorized) {
          return;
        }

        if (status === 401 && renewed.has(options) && !isLoading.value) {
          expire('the api refused a fresh token'); // boot failures go to the error slot
        }

        if (status >= 500) {
          logger.error(`${nameOf(url, options.method)} answered ${status}`);
        }

        await options.onError?.(_data, { response, request });
        if (options.error) {
          options.error.value = _data;
        }

        await options?.onComplete?.({ response, request });

        if (options.loading) {
          options.loading.value = false;
        }
      },

      query: options?.query,

      retry: false,

      signal: options.controller?.signal,
    }).catch((error: Error) => {
      if (unauthorized) {
        return; // retried below
      }
      if (!told) {
        return failWithoutResponse(error, { request: url }).catch(reportHookError); // the connection was cut while the body was read
      }
      if (error?.name !== 'FetchError') {
        reportHookError(error); // a FetchError already went to onError/onFatal and `error`
      }
    });

    if (!unauthorized) {
      return result;
    }

    const retry = { ...options };

    renewed.add(retry);

    return renewToken().then(() => api<T>(url, retry)); // data of the repeated call; a dead session opens MKAuthExpired
  };

  const stream = async (url: string, options: ApiStreamOptions = {}): Promise<ApiStreamResponse | undefined> => { // the response for any status (body unread), undefined without one
    const { claims, expire, isExpired, isLoading, token } = useAuth();
    const canRenew = import.meta.client && Boolean(claims.value) && !isExpired.value && !renewed.has(options); // same renewal as `api`

    if (import.meta.client && token.value) {
      await nuxtApp.$auth0?.getTokenSilently();
    }
    const tenant = requireTenant(url, options);

    const response = await $fetch.raw(url, {
      baseURL: import.meta.server ? serverBaseURL($config.merkaly.api, options.global) : '/api',
      body: options.body,
      headers: requestHeaders({ ...options, headers: { accept: 'text/event-stream', ...options.headers }, tenant, token: token.value }),
      ignoreResponseError: true, // every status comes back to the caller
      method: options.method,
      onRequest: () => nuxtApp.runWithContext(assertSameOrganization),
      query: options.query,
      responseType: 'stream', // body left unread
      retry: false,
      signal: options.controller?.signal,
    }).then(response => response as ApiStreamResponse).catch(async (error: Error): Promise<undefined> => {
      if (error?.name === 'AbortError' || options.controller?.signal.aborted) {
        return; // aborts are intended
      }

      if (options.onFatal) {
        await options.onFatal(error);
      } else {
        logger.warn(`${nameOf(url, options.method)} stream failed without a response and has no onFatal: critical errors should be handled with onFatal`, error.cause ?? error); // the message of a FetchError carries the query string
        await options.onError?.(error, { request: url, response: Response.error() as FetchResponse<unknown> }); // status 0: no response
      }
    });

    if (!response) {
      return;
    }

    if (response.status === 401 && canRenew) { // renew once and repeat, the first attempt reports nothing
      const retry = { ...options };

      renewed.add(retry);
      void response.body?.cancel();

      return renewToken().then(() => stream(url, retry));
    }

    if (response.status === 401 && renewed.has(options) && !isLoading.value) {
      expire('the api refused a fresh token');
    }

    if (response.status >= 500) {
      logger.error(`${nameOf(url, options.method)} answered ${response.status}`);
    }

    if (response.status >= 400) {
      const reason = await response.clone().json().catch(() => undefined); // api error body, when it is json

      await options.onError?.(reason, { request: url, response });
    }

    return response;
  };

  provide('api', Object.assign(api, { stream }));
});
