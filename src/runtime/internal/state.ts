import type { NuxtApp } from '#app';
import type { Ref } from '#imports';
import { computed, useState } from '#imports';
import { until } from '@vueuse/core';

export interface MerkalyOrganization {} // eslint-disable-line @typescript-eslint/no-empty-object-type -- apps augment it

export interface MerkalyUser {} // eslint-disable-line @typescript-eslint/no-empty-object-type -- apps augment it

export interface MerkalyOrganizationMeta {} // eslint-disable-line @typescript-eslint/no-empty-object-type -- apps augment it

export interface MerkalyUserMeta {} // eslint-disable-line @typescript-eslint/no-empty-object-type -- apps augment it

export type BootstrapStage = 'organization' | 'user';

export type BootstrapStatus = 'idle' | 'pending' | 'success' | 'error';

export interface BootstrapError {
  message: string;
  status?: number;
}

interface AdapterLike<T> { // what withAdapter() returns; readonly so `Ref<T | undefined>` adapters fit
  readonly data: { readonly value: T | null | undefined };
  readonly error: { readonly value: unknown };
  readonly meta?: { readonly value: unknown }; // response meta, kept beside the data
  execute: () => Promise<void>;
  readonly loading: Ref<boolean>;
}

export type BootstrapLoader<T = unknown> = () => T | Promise<T> | AdapterLike<T>;

export interface BootstrapLoaders {
  organization?: BootstrapLoader<MerkalyOrganization>;
  user?: BootstrapLoader<MerkalyUser>;
}

interface StageData {
  organization: MerkalyOrganization;
  user: MerkalyUser;
}

interface StageMeta {
  organization: Partial<MerkalyOrganizationMeta>;
  user: Partial<MerkalyUserMeta>;
}

export const inApp = async <T>(nuxtApp: NuxtApp, fn: () => T): Promise<T> => await nuxtApp.runWithContext(fn); // server returns a Promise (callAsync), client the value

const registry = new WeakMap<NuxtApp, BootstrapLoaders>(); // per app instance, safe across SSR requests

export const registerBootstrapLoaders = (nuxtApp: NuxtApp, loaders: BootstrapLoaders) => {
  registry.set(nuxtApp, { ...registry.get(nuxtApp), ...loaders });
};

export const useBootstrapState = <S extends BootstrapStage>(stage: S) => ({
  data: useState<StageData[S] | undefined>(`merkaly:${stage}:data`, () => undefined),
  error: useState<BootstrapError | undefined>(`merkaly:${stage}:error`, () => undefined),
  meta: useState<StageMeta[S]>(`merkaly:${stage}:meta`, () => ({})), // empty until loaded and for plain loaders
  status: useState<BootstrapStatus>(`merkaly:${stage}:status`, () => 'idle'),
});

const isAdapter = <T>(value: unknown): value is AdapterLike<T> => Boolean(value && typeof value === 'object' && 'execute' in value && 'loading' in value);

const toError = (reason: unknown): BootstrapError => {
  const value = reason as { message?: unknown, status?: unknown, statusCode?: unknown } | undefined;

  return {
    message: String(value?.message || reason || 'Request failed'),
    status: Number(value?.statusCode ?? value?.status) || undefined,
  };
};

const resolveLoader = async <T>(nuxtApp: NuxtApp, loader: BootstrapLoader<T>): Promise<{ data: T, meta: object }> => {
  const result = await nuxtApp.runWithContext(loader);

  if (!isAdapter<T>(result)) {
    return { data: result, meta: {} };
  }

  if (result.loading.value) {
    await until(result.loading).toBe(false); // immediate adapter, already running
  } else {
    await nuxtApp.runWithContext(() => result.execute()); // server: the context is lost after an await
  }

  if (result.error.value) {
    throw result.error.value; // adapters resolve on api errors
  }

  if (result.data.value == null) {
    throw new Error('Empty response'); // loud: a stage never resolves to nothing
  }

  return { data: result.data.value, meta: (result.meta?.value as object | undefined) ?? {} };
};

export const runBootstrapStage = async (nuxtApp: NuxtApp, stage: BootstrapStage, { force = false } = {}) => { // force: reload a resolved stage
  const loader = registry.get(nuxtApp)?.[stage] as BootstrapLoader<StageData[typeof stage]> | undefined;
  const { data, error, meta, status } = await inApp(nuxtApp, () => useBootstrapState(stage));

  if (!loader) {
    return true;
  }
  if (status.value === 'success' && !force) {
    return true; // SSR payload or an earlier run
  }

  status.value = 'pending';
  error.value = undefined;

  return resolveLoader(nuxtApp, loader)
    .then((value) => {
      data.value = value.data;
      meta.value = value.meta;
      status.value = 'success';

      return true;
    })
    .catch((reason) => {
      error.value = toError(reason);
      status.value = 'error';

      return false;
    });
};

export const useBootstrapStage = <S extends BootstrapStage>(nuxtApp: NuxtApp, stage: S) => { // public shape of a stage
  const { data, error, meta, status } = useBootstrapState(stage);

  const isReady = computed(() => status.value === 'success');

  const refresh = () => runBootstrapStage(nuxtApp, stage, { force: true }); // a failure only sets error

  return { data, error, isReady, meta, refresh, status };
};
