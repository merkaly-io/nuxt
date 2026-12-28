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
  extendRouteRules,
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
  consent?: { // LGPD cookie consent, mounted by MKApp
    enabled?: boolean; // false: no banner (personalized ads stay off)
    policyUrl?: string; // cookie policy linked by the banner, no default; NUXT_PUBLIC_MERKALY_CONSENT_POLICY_URL overrides it
  };
  i18n?: {
    defaultLocale: string;
    locales: MerkalyI18nLocale[];
    strategy?: Strategies; // defaults to 'no_prefix'; a prefix variant adds the locale segment (/es/about)
  };
  money?: { // defaults of MKFormatMoney, MKInputMoney and useMoneyFormat(); setMoneyDefaults() overrides them at runtime
    currency?: string; // ISO 4217 (BRL), defaults to USD
    locale?: string; // BCP 47 (pt-BR); money defaults to en-US, dates to the browser language; without i18n also the date and number language
  };
  plausible?: {
    domain: string;
    localhost: string;
  };
  posthog?: {
    key?: string; // PostHog project key (`phc_...`, US region); empty installs nothing
  };
  sentry: {
    dsn: string;
    project: string;
    token: string;
  };
  seo?: {
    disallow?: string[]; // robots.txt paths to block, e.g. the Auth0 callback
    indexable?: boolean; // false (admin, dashboard): robots.txt Disallow, noindex meta and X-Robots-Tag
    sitemap?: boolean | { exclude?: string[] }; // /sitemap.xml from the pages, hreflang from the i18n locales
    url?: string; // public site URL for robots.txt and the sitemap
  };
}

const MODULE_NAME = '@merkaly-io/nuxt';
const MERKALY_ORG = 'merkaly';
const PLAUSIBLE_API_HOST = 'https://analytics.merkaly.io';
const FONT_AWESOME_KIT_URL = 'https://kit.fontawesome.com/55a4b2f4e1.js';
const CONTENT_SECURITY_POLICY = "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"; // no script-src yet: Font Awesome, Stripe, PostHog and Plausible load scripts
const SENTRY_PLUGIN_ORDER = -50; // the first ones of Nuxt
const STRICT_TRANSPORT_SECURITY = 'max-age=31536000'; // no includeSubDomains: a store's own domain may serve other sites over http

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
    linkingClient: '', // empty: the linking popup uses `client`
    logoutUrl: '/',
    params: {},
    requiresAuth: false,
    requiresTenant: false,
  },
  consent: {
    enabled: true,
    policyUrl: '', // no default: a made-up path would 404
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
    '@sentry/nuxt/module': {
      defaults: configureSentryModule(options),
    },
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

function configureSite(nuxt: Nuxt, options: MerkalyModuleOptions) { // nuxt-site-config (robots, sitemap) reads it before those modules set up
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
    proxy: {
      key: '', // server only, NUXT_MERKALY_PROXY_KEY: same value as MERKALY_PROXY_KEY of the api
    },
    sentry: {
      token: options.sentry.token,
    },
  }, nuxt.options.runtimeConfig.merkaly || {});

  nuxt.options.runtimeConfig.public.merkaly = defu({
      api: options.api,
      auth0: options.auth0,
      consent: options.consent,
      i18n: options.i18n,
      money: options.money,
      plausible: options.plausible,
      posthog: {
        key: options.posthog?.key, // NUXT_PUBLIC_MERKALY_POSTHOG_KEY overrides it at runtime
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

function configureSentryModule(options: MerkalyModuleOptions) {
  return {
    buildTimeInstrumentation: false, // only used by tracing
    configDir: createResolver(import.meta.url).resolve('./runtime/sentry'), // init of every app; sentry.*.config.ts files in the app root replace it
    sourcemaps: { disable: !hasSentryBuildConfig(options) }, // nothing to upload them with
  };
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

function configureSentryStart(nuxt: Nuxt) { // Sentry starts before the plugins of the module and the app
  nuxt.hook('modules:done', () => { // @sentry/nuxt adds its plugin after this setup
    const plugin = nuxt.options.plugins.find(item => typeof item === 'object' && item.src.endsWith('sentry-client-config.mjs'));
    const template = nuxt.options.build.templates.find(({ filename }) => filename === 'sentry-client-config.mjs');

    if (!plugin || typeof plugin === 'string' || !template?.getContents) return;

    const { getContents } = template;

    plugin.order = SENTRY_PLUGIN_ORDER;
    template.getContents = async data => (await getContents(data)).replace(/await import\(.*\)/, '$&.catch(console.error)'); // its chunk may fail to download: the app starts without Sentry
  });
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
  nuxt.options.css.push('@fortawesome/fontawesome-free/css/brands.css'); // the kit has no Brands style; same version as the kit, which brings the base rules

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
    resolve: {
      dedupe: ['notivue', ...(hasPosthogConfig(options) ? ['posthog-js'] : [])], // one notivue instance (useNotivueInstance error when linked); app imports share the initialized posthog
    },
    optimizeDeps: {
      include: [ // deps found at runtime reload Vite and break lazy routes; globs expand against the package exports
        '@brazilian-utils/brazilian-utils', // MKInputCpf, MKInputCep; also imported by the apps
        '@merkaly-io/api/**',
        '@vueuse/integrations/useChangeCase', // shipped with change-case, used by the apps
        'class-transformer',
        'class-validator',
        'libphonenumber-js', // MKInputPhone
        'libphonenumber-js/mobile/examples', // MKInputPhone placeholder
        'posthog-js', // module dep; apps import it even without a key in dev (www)
        'reflect-metadata',
      ],
      exclude: ['bootstrap-vue-next'], // pre-bundled, it took the app's @vueuse/core 15 (@vueuse/nuxt excludes it) instead of its own 14 and BAlert hid itself; the build was fine
    },
  });
}

function configureTypeCheck(nuxt: Nuxt) { // type errors in dev only; the production build skips type checking
  const appTypescript = nuxt.options._layers[0]?.config.typescript; // raw app config, options.typescript is already resolved (false)

  nuxt.options.typescript.typeCheck = defu(appTypescript, { typeCheck: 'dev' as const }).typeCheck;
}

function configureViteEnvironmentApi(nuxt: Nuxt) { // client and server build in parallel (parallelBuild stays true)
  const appExperimental = nuxt.options._layers[0]?.config.experimental; // raw app config, options.experimental is already resolved (false)

  nuxt.options.experimental.viteEnvironmentApi = defu(appExperimental, { viteEnvironmentApi: true }).viteEnvironmentApi;
}

function configureSecurityHeaders(nuxt: Nuxt) { // every app; its own routeRules headers win
  extendRouteRules('/**', {
    headers: {
      'content-security-policy': CONTENT_SECURITY_POLICY,
      ...(nuxt.options.dev ? {} : { 'strict-transport-security': STRICT_TRANSPORT_SECURITY }), // never pins the local *.test hosts
    },
  });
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
  configureSecurityHeaders(nuxt);
  configureVite(nuxt, options);
}

function registerRuntimeFeatures(options: MerkalyModuleOptions, resolver: Resolver) {
  addPlugin({ src: resolver.resolve('./runtime/plugins/api.global') });
  addPlugin({ src: resolver.resolve('./runtime/plugins/auth0.client') });
  addPlugin({ src: resolver.resolve('./runtime/plugins/bootstrap.server') });
  addPlugin({ src: resolver.resolve('./runtime/plugins/event.global') }); // v-event
  addPlugin({ src: resolver.resolve('./runtime/plugins/sentry.global') });

  if (hasPosthogConfig(options)) {
    addPlugin({ src: resolver.resolve('./runtime/plugins/posthog.client') });
  }

  if (hasI18nConfig(options)) {
    addPlugin({ src: resolver.resolve('./runtime/plugins/i18n.global') }); // missing translations in production
  }

  addServerPlugin(resolver.resolve('./runtime/server/plugins/runtime-config')); // fails the boot when required env vars are missing
  addServerPlugin(resolver.resolve('./runtime/server/plugins/powered-by')); // drops x-powered-by: Nuxt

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

  addRouteMiddleware({
    global: options.auth0.requiresAuth,
    name: 'auth',
    path: resolver.resolve('./runtime/middleware/auth'),
  });

  addImportsDir(resolver.resolve('./runtime/adapters'));
  addImportsDir(resolver.resolve('./runtime/composables'));
  addImportsDir(resolver.resolve('./runtime/utils'));

  addComponentsDir({
    path: resolver.resolve('./runtime/components'),
    prefix: 'MK',
  });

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
  const imported = await jiti.import(bootstrapConfigPath); // a broken config stops the build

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
    configureSentryStart(nuxt);
    await configureExternalIntegrations(nuxt, logger);

    registerRuntimeFeatures(options, resolver);

    if (hasPosthogConfig(options)) {
      logger.info('Loaded PostHog (proxy /phog)'); // build log: key present, plugin and proxy registered
    }

    if (options.consent?.enabled !== false && !options.consent?.policyUrl) {
      logger.warn('merkaly.consent.policyUrl is not set: the cookie banner shows no policy link'); // loud, never a made-up route
    }
  },
});
