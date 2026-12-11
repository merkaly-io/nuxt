import {
  addComponentsDir,
  addImportsDir,
  addPlugin,
  addRouteMiddleware,
  addServerHandler,
  addServerPlugin,
  addTypeTemplate,
  createResolver,
  defineNuxtModule,
  useLogger,
  addTemplate,
} from '@nuxt/kit';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ClientAuthorizationParams } from '@auth0/auth0-spa-js';
import type { Nuxt } from '@nuxt/schema';
import { defu } from 'defu';
import { createJiti } from 'jiti';
import svgLoader from 'vite-svg-loader';
import 'reflect-metadata';

// @ts-expect-error Types aren't exposed but they exist
import type { BvnComponentProps } from 'bootstrap-vue-next';
import type { NotivueConfig } from 'notivue';
import type { Strategies } from '@nuxtjs/i18n';

// Re-export types for consumers
export type { AdapterOptions, AdapterArgs } from './runtime/utils/withAdapter';
export type { HooksOptions, ApiOptions, ApiStreamOptions, ApiStreamResponse, RefOptions, ParamsOptions } from './runtime/plugins/api.global';
export type { BootstrapError, BootstrapLoader, BootstrapLoaders, BootstrapStatus, MerkalyOrganization, MerkalyOrganizationMeta, MerkalyUser, MerkalyUserMeta } from './runtime/internal/state';

type ModuleDependencies = Record<string, Record<string, unknown>>;
type Resolver = ReturnType<typeof createResolver>;
type Logger = ReturnType<typeof useLogger>;

export interface MerkalyI18nLocale {
  code: string;
  file: string;
  language: string;
  name: string;
}

export interface MerkalyModuleOptions {
  api: {
    url: string;
    prefix?: string;
  };
  auth0: {
    audience: string;
    callbackUrl: string;
    client: string;
    domain: string;
    linkingClient?: string; // account linking client; defaults to `client`, apps with a required organization pass one without organizations
    logoutUrl?: string;
    params?: Omit<ClientAuthorizationParams, 'redirect_uri'>;
    requiresAuth: boolean;
    requiresTenant: boolean;
  };
  i18n?: {
    defaultLocale: string;
    locales: MerkalyI18nLocale[];
    /**
     * URL routing strategy. Defaults to `'no_prefix'` so existing projects keep
     * their current behavior (no locale segment in the URL). Set to a prefix
     * variant to expose a locale segment (e.g. `/es/about`) without translating
     * the route paths.
     */
    strategy?: Strategies;
  };
  /**
   * Default currency/locale for `MKFormatMoney`, `MKInputMoney` and
   * `useMoneyFormat()`. Apps can override it at runtime with
   * `setMoneyDefaults()` (e.g. after loading the organization) and per
   * component with the `currency` / `locale` props. Without @nuxtjs/i18n,
   * `locale` is also the language of `MKFormatDate`, `MKFormatNumber` and
   * `formatRecentDate`.
   */
  money?: {
    /** ISO 4217 code, e.g. `BRL`. Defaults to `USD`. */
    currency?: string;
    /** BCP 47 locale, e.g. `pt-BR`. Money defaults to `en-US`, dates to the browser language. */
    locale?: string;
  };
  plausible?: {
    domain: string;
    localhost: string;
  };
  posthog?: {
    key?: string; // PostHog project key (`phc_...`, US region); empty installs nothing
    maskPersonalData?: boolean; // true: identify by the Auth0 id only and mask page text (buyer apps, LGPD); defaults to false
  };
  sentry: {
    dsn: string;
    project: string;
    token: string;
  };
  seo?: {
    /** robots.txt paths to block, e.g. the Auth0 callback. */
    disallow?: string[];
    /** Private apps (admin, dashboard) stay false: robots.txt Disallow, noindex meta and X-Robots-Tag. */
    indexable?: boolean;
    /** Generate /sitemap.xml from the pages, with hreflang from the i18n locales. */
    sitemap?: boolean | { exclude?: string[] };
    /** Public site URL, used in robots.txt and the sitemap. */
    url?: string;
  };
}

const MODULE_NAME = '@merkaly/nuxt';
const MERKALY_ORG = 'merkaly';
const PLAUSIBLE_API_HOST = 'https://analytics.merkaly.io';
const FONT_AWESOME_KIT_URL = 'https://kit.fontawesome.com/55a4b2f4e1.js';

const defaultOptions: MerkalyModuleOptions = {
  api: {
    url: '/',
    prefix: '/',
  },
  auth0: {
    audience: '',
    callbackUrl: '/auth',
    client: '',
    domain: '',
    logoutUrl: '/',
    params: {},
    requiresAuth: false,
    requiresTenant: false,
  },
  i18n: {
    defaultLocale: 'en-US',
    locales: [],
    strategy: 'no_prefix',
  },
  money: {
    currency: 'USD', // no default locale: unset, money falls back to en-US and dates to the browser language
  },
  plausible: {
    domain: '',
    localhost: '',
  },
  posthog: {
    key: '',
    maskPersonalData: false,
  },
  sentry: {
    dsn: '',
    project: '',
    token: '',
  },
  seo: {
    disallow: [],
    indexable: false, // private unless the app opts in
    sitemap: false,
    url: '',
  },
};

function hasI18nConfig(options: MerkalyModuleOptions) {
  return Boolean(
    options.i18n?.defaultLocale &&
    options.i18n.locales.length > 0,
  );
}

function hasPlausibleConfig(options: MerkalyModuleOptions) {
  return Boolean(options.plausible?.domain);
}

function hasPosthogConfig(options: MerkalyModuleOptions) {
  return Boolean(options.posthog?.key);
}

function hasSentryBuildConfig(options: MerkalyModuleOptions) {
  return Boolean(options.sentry.project && options.sentry.token);
}

function resolveModuleOptions(nuxt: Nuxt): MerkalyModuleOptions {
  return defu(nuxt.options.merkaly || {}, defaultOptions) as MerkalyModuleOptions;
}

function buildModuleDependencies(nuxt: Nuxt, options: MerkalyModuleOptions): ModuleDependencies {
  const dependencies: ModuleDependencies = {
    '@bootstrap-vue-next/nuxt': {},
    '@nuxt/eslint': {},
    '@nuxt/fonts': {},
    '@nuxt/image': {},
    '@sentry/nuxt/module': {},
    '@vueuse/nuxt': {},
    'notivue/nuxt': {},
  };

  if (hasI18nConfig(options)) {
    dependencies['@nuxtjs/i18n'] = {
      overrides: configureI18n(nuxt, options),
    };
  }

  if (hasPlausibleConfig(options)) {
    dependencies['@nuxtjs/plausible'] = {};
  }

  configureSite(nuxt, options);

  dependencies['@nuxtjs/robots'] = {
    overrides: { disallow: options.seo?.disallow ?? [] },
  };

  if (options.seo?.indexable && options.seo.sitemap) {
    dependencies['@nuxtjs/sitemap'] = { // listed after i18n so it installs later and reads its options
      overrides: configureSitemap(options),
    };
  }

  const logger = useLogger(MODULE_NAME);

  Object.keys(dependencies).forEach(dependency => {
    logger.info(`Loaded ${dependency} module`);
  });

  return dependencies;
}

function configureI18n(nuxt: Nuxt, options: MerkalyModuleOptions) {
  if (!hasI18nConfig(options)) {
    return {};
  }

  const writeTemplate = (filename: string, contents: string) => {
    const template = addTemplate({
      filename,
      getContents: () => contents,
      write: true, // rewrites it after `nuxi prepare`/build clear .nuxt
    });

    mkdirSync(dirname(template.dst), { recursive: true });
    writeFileSync(template.dst, contents); // @nuxtjs/i18n needs it on disk during setup

    return template.dst;
  };

  nuxt.options.alias.i18n = resolve(nuxt.options.buildDir, 'i18n');

  const vueI18n = writeTemplate(
    'i18n/config.mjs',
    `export default defineI18nConfig(() => (${JSON.stringify({
      fallbackLocale: options.i18n!.defaultLocale,
      flatJson: true,
      legacy: false,
      locale: options.i18n!.defaultLocale,
    }, null, 2)}))\n`,
  );

  nuxt.hook('i18n:registerModule', register => {
    register({
      langDir: nuxt.options.rootDir,
      locales: options.i18n!.locales.map(locale => ({
        code: locale.code,
        file: locale.file,
        language: locale.language,
        name: locale.name,
      })),
    });
  });

  return {
    baseUrl: options.seo?.url || undefined, // absolute hreflang and canonical links
    defaultLocale: options.i18n!.defaultLocale,
    detectBrowserLanguage: { useCookie: true },
    locales: options.i18n!.locales.map(locale => ({ code: locale.code, language: locale.language })), // for modules reading i18n options (sitemap); i18n loads them from the hook
    restructureDir: '.',
    strategy: options.i18n!.strategy ?? 'no_prefix',
    vueI18n,
  };
}

// nuxt-site-config (used by robots and sitemap) reads it before those modules set up
function configureSite(nuxt: Nuxt, options: MerkalyModuleOptions) {
  // @ts-expect-error Site config isn't typed in Nuxt options until the module loads
  nuxt.options.site = defu({
    indexable: Boolean(options.seo?.indexable),
    url: options.seo?.url || undefined,
  }, nuxt.options.site || {});
}

function configureSitemap(options: MerkalyModuleOptions) {
  const exclude = typeof options.seo?.sitemap === 'object' ? options.seo.sitemap.exclude ?? [] : [];
  const prefixed = hasI18nConfig(options) && options.i18n!.strategy && options.i18n!.strategy !== 'no_prefix';

  if (!prefixed) {
    return { exclude };
  }

  return {
    autoI18n: { // locales are registered through a hook, so the sitemap module can't read them on its own
      defaultLocale: options.i18n!.defaultLocale,
      locales: options.i18n!.locales.map(locale => ({
        _hreflang: locale.language,
        _sitemap: locale.language,
        code: locale.code,
        language: locale.language,
      })),
      strategy: options.i18n!.strategy,
    },
    exclude,
    sitemaps: false, // a single /sitemap.xml with hreflang, not one sitemap per locale
  };
}

function configureRuntimeConfig(nuxt: Nuxt, options: MerkalyModuleOptions) {
  nuxt.options.runtimeConfig.merkaly = defu({
    sentry: {
      token: options.sentry.token,
    },
  }, nuxt.options.runtimeConfig.merkaly || {});

  nuxt.options.runtimeConfig.public.merkaly = defu({
      api: options.api,
      auth0: options.auth0,
      i18n: options.i18n,
      money: options.money,
      plausible: options.plausible,
      posthog: {
        key: options.posthog?.key, // NUXT_PUBLIC_MERKALY_POSTHOG_KEY overrides it at runtime
        maskPersonalData: options.posthog?.maskPersonalData,
      },
      sentry: {
        dsn: options.sentry.dsn,
        project: options.sentry.project,
      },
    }, nuxt.options.runtimeConfig.public.merkaly || {},
  );
}

function configurePlausible(nuxt: Nuxt, options: MerkalyModuleOptions) {
  // @ts-expect-error Plausible module options aren't typed in Nuxt options
  nuxt.options.plausible = defu({
    apiHost: PLAUSIBLE_API_HOST,
    domain: options.plausible?.domain,
    enableAutoOutboundTracking: true,
    enableAutoPageviews: true,
    enabled: process.env.NODE_ENV === 'production' && hasPlausibleConfig(options),
    ignoredHostnames: ['localhost', options.plausible?.localhost].filter(Boolean),
    // @ts-expect-error Plausible module options aren't typed in Nuxt options
  }, nuxt.options.plausible || {});
}

function configureSentry(nuxt: Nuxt, options: MerkalyModuleOptions) {
  nuxt.options.sentry = defu({
    authToken: options.sentry.token,
    org: MERKALY_ORG,
    project: options.sentry.project,
  }, nuxt.options.sentry || {});

  nuxt.options.sourcemap = {
    client: 'hidden',
    server: true,
  };
}

function configureBootstrapVueNext(nuxt: Nuxt, components: BvnComponentProps) {
  nuxt.options.bootstrapVueNext = defu(nuxt.options.bootstrapVueNext || {},
    { plugin: { components } },
  );
}

function configureFormStyles(nuxt: Nuxt, resolver: Resolver) {
  nuxt.options.css.push(resolver.resolve('./runtime/assets/form-group.css')); // label and legend of BFormGroup at the same height
}

function configureNotivue(nuxt: Nuxt) {
  nuxt.options.css.push('notivue/notification.css');
  nuxt.options.css.push('notivue/animations.css');
  nuxt.options.css.push('notivue/notification-progress.css');

  // @ts-expect-error Notivue module options aren't typed in Nuxt options
  nuxt.options.notivue = {
    centerOnMobile: true,
    clearOnSwipe: true,
    enqueue: true,
    fullWidth: false,
    limit: 3,
    pauseOnHover: true,
    position: 'top-right',
  } as NotivueConfig;
}

function configureFontAwesome(nuxt: Nuxt) {
  nuxt.options.app.head ||= {};
  nuxt.options.app.head.script ||= [];

  nuxt.options.app.head.script.push({
    crossorigin: 'anonymous',
    src: FONT_AWESOME_KIT_URL,
  });
}

function configureVite(nuxt: Nuxt, options: MerkalyModuleOptions) {
  nuxt.options.vite = defu(nuxt.options.vite || {}, {
    plugins: [svgLoader()],
    // Force a single shared notivue instance so consumers don't have to declare
    // `vite.resolve.dedupe: ['notivue']` themselves (avoids the duplicate-instance
    // `useNotivueInstance()` error, especially when @merkaly/nuxt is linked locally).
    resolve: {
      dedupe: ['notivue', ...(hasPosthogConfig(options) ? ['posthog-js'] : [])], // app imports share the initialized posthog
    },
    optimizeDeps: {
      include: [ // deps found at runtime reload Vite and break lazy routes; globs expand against the package exports
        '@brazilian-utils/brazilian-utils', // MKInputCpf, MKInputPhone, MKInputCep; also imported by the apps
        '@merkaly/api/**',
        '@vueuse/integrations/useChangeCase', // shipped with change-case, used by the apps
        'bootstrap-vue-next/components/**',
        'bootstrap-vue-next/composables/**',
        'class-transformer',
        'class-validator',
        'posthog-js', // module dep; apps import it even without a key in dev (www)
        'reflect-metadata',
      ],
      exclude: ['bootstrap-vue-next'], // pre-bundled, it took the app's @vueuse/core 15 (@vueuse/nuxt excludes it) instead of its own 14 and BAlert hid itself; the build was fine
    },
  });
}

// type errors in dev only; the production build skips type checking
function configureTypeCheck(nuxt: Nuxt) {
  const appTypescript = nuxt.options._layers[0]?.config.typescript; // raw app config, options.typescript is already resolved (false)

  nuxt.options.typescript.typeCheck = defu(appTypescript, { typeCheck: 'dev' as const }).typeCheck;
}

// client and server build in parallel; parallelBuild stays on its default (true)
function configureViteEnvironmentApi(nuxt: Nuxt) {
  const appExperimental = nuxt.options._layers[0]?.config.experimental; // raw app config, options.experimental is already resolved (false)

  nuxt.options.experimental.viteEnvironmentApi = defu(appExperimental, { viteEnvironmentApi: true }).viteEnvironmentApi;
}

function configureNuxtOptions(nuxt: Nuxt, options: MerkalyModuleOptions) {
  configureNotivue(nuxt);
  configureTypeCheck(nuxt);
  configureViteEnvironmentApi(nuxt);
  configureRuntimeConfig(nuxt, options);
  configurePlausible(nuxt, options);

  if (hasSentryBuildConfig(options)) {
    configureSentry(nuxt, options);
  }

  configureFontAwesome(nuxt);
  configureVite(nuxt, options);
}

function registerRuntimeFeatures(options: MerkalyModuleOptions, resolver: Resolver) {
  // Register Plugins
  addPlugin({ src: resolver.resolve('./runtime/plugins/api.global') });
  addPlugin({ src: resolver.resolve('./runtime/plugins/auth0.client') });
  addPlugin({ src: resolver.resolve('./runtime/plugins/bootstrap.server') });
  addPlugin({ src: resolver.resolve('./runtime/plugins/sentry.global') });

  if (hasPosthogConfig(options)) {
    addPlugin({ src: resolver.resolve('./runtime/plugins/posthog.client') });
  }

  // Register Server Plugins
  addServerPlugin(resolver.resolve('./runtime/server/plugins/runtime-config')); // fails the boot when required env vars are missing

  // Register Server Handlers
  addServerHandler({
    handler: resolver.resolve('./runtime/server/middleware/proxy'),
    middleware: true,
  });

  if (hasPosthogConfig(options)) {
    addServerHandler({
      handler: resolver.resolve('./runtime/server/routes/posthog'),
      route: '/phog/**', // neutral name, ad blockers match /posthog and /analytics
    });
  }

  // Register Middlewares
  addRouteMiddleware({
    global: options.auth0.requiresAuth,
    name: 'auth',
    path: resolver.resolve('./runtime/middleware/auth'),
  });

  // Register AutoImports
  addImportsDir(resolver.resolve('./runtime/adapters'));
  addImportsDir(resolver.resolve('./runtime/composables'));
  addImportsDir(resolver.resolve('./runtime/utils'));

  // Register components
  addComponentsDir({
    path: resolver.resolve('./runtime/components'),
    prefix: 'MK',
  });

  // Register types
  addTypeTemplate({
    filename: 'types/merkaly.d.ts',
    src: resolver.resolve('./runtime/types/nuxt.d.ts'),
  });
}

async function loadBootstrapConfig(nuxt: Nuxt): Promise<BvnComponentProps> {
  const rootDirResolver = createResolver(nuxt.options.rootDir);
  const bootstrapConfigPath = rootDirResolver.resolve('bootstrap.config.ts');

  if (!existsSync(bootstrapConfigPath)) {
    return {};
  }

  const jiti = createJiti(import.meta.url);
  const imported = await jiti.import(bootstrapConfigPath).catch(() => ({}));

  return (imported as { default?: BvnComponentProps }).default || {};
}

async function configureExternalIntegrations(
  nuxt: Nuxt,
  logger: Logger,
): Promise<void> {
  const bootstrapComponentsConfig = await loadBootstrapConfig(nuxt);

  if (Object.keys(bootstrapComponentsConfig).length > 0) {
    logger.success('Loading bootstrap.config.ts');
  }

  configureBootstrapVueNext(nuxt, bootstrapComponentsConfig);
}

export default defineNuxtModule<MerkalyModuleOptions>({
  defaults: defaultOptions,

  meta: {
    name: MODULE_NAME,
    configKey: 'merkaly',
    compatibility: {
      nuxt: '>=3.14.0',
    },
  },

  moduleDependencies(nuxt): ModuleDependencies {
    const options = resolveModuleOptions(nuxt);

    return buildModuleDependencies(nuxt, options);
  },

  async setup(options, nuxt): Promise<void> {
    const logger = useLogger(MODULE_NAME);
    const resolver = createResolver(import.meta.url);

    configureNuxtOptions(nuxt, options);
    configureFormStyles(nuxt, resolver);
    await configureExternalIntegrations(nuxt, logger);

    registerRuntimeFeatures(options, resolver);

    if (hasPosthogConfig(options)) {
      logger.info('Loaded PostHog (proxy /phog)'); // build log: key present, plugin and proxy registered
    }
  },
});
