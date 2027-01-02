# @merkaly-io/nuxt

[![npm version][npm-version-src]][npm-version-href]
[![npm downloads][npm-downloads-src]][npm-downloads-href]
[![License][license-src]][license-href]
[![Nuxt][nuxt-src]][nuxt-href]

A Nuxt module that provides Auth0 authentication integration and API utilities for Merkaly applications.

- [✨ &nbsp;Release Notes](/CHANGELOG.md)

## Features

- 🔐 &nbsp;**Auth0 Integration** - Built-in Auth0 authentication with client-side support
- 🌐 &nbsp;**API Plugin** - Global API client with lifecycle hooks (onBeforeSend, onSuccess, onError, etc.)
- 🎯 &nbsp;**Auto-imports** - Composables automatically available throughout your app
- 🔧 &nbsp;**TypeScript Support** - Full TypeScript definitions included
- 📦 &nbsp;**Bootstrap Vue Next** - Integrated Bootstrap Vue Next components
- 🎨 &nbsp;**VueUse Integration** - Includes @vueuse/core, @vueuse/components, and more
- 🍪 &nbsp;**Cookie consent (LGPD)** - `useConsent()`, `<MKConsentBanner>` and `<MKConsentModal>`, personalized ads only with consent

## Quick Setup

Install the module to your Nuxt application:

## Required configuration

The server checks the resolved runtime config when it starts and refuses to boot with one error listing every missing or invalid value, instead of serving an app that only breaks later (e.g. the API proxy failing on `new URL("undefined")`). Values come from `merkaly` in `nuxt.config` at build time and can be overridden at runtime with the `NUXT_PUBLIC_MERKALY_*` variables.

| Option | Runtime variable | Rule |
|---|---|---|
| `api.url` | `NUXT_PUBLIC_MERKALY_API_URL` | Required, absolute `http(s)` URL. The apps set it from `BASE_URL`, so a deploy without `BASE_URL` fails here. |
| `auth0.audience` | `NUXT_PUBLIC_MERKALY_AUTH0_AUDIENCE` | Optional here; the app that logs users in requires it. |
| `auth0.client` | `NUXT_PUBLIC_MERKALY_AUTH0_CLIENT` | Optional here; the app that logs users in requires it. |
| `auth0.domain` | `NUXT_PUBLIC_MERKALY_AUTH0_DOMAIN` | Optional here; the app that logs users in requires it. |
| `auth0.callbackUrl` | `NUXT_PUBLIC_MERKALY_AUTH0_CALLBACK_URL` | Required, path or absolute URL (default `/auth`). |
| `auth0.logoutUrl` | `NUXT_PUBLIC_MERKALY_AUTH0_LOGOUT_URL` | Required, path or absolute URL (default `/`). |
| `posthog.key` | `NUXT_PUBLIC_MERKALY_POSTHOG_KEY` | Optional: empty disables PostHog, otherwise a `phc_` key. |

The module only requires what every app needs. A value that only some apps need (for example the Auth0 client of an app with login, or an app's own variables such as `APP_WWW_URL`) is checked by that app.

The strings `"undefined"` and `"null"` count as missing, since `String(process.env.X)` produces them when the variable is not set at build time.

Nuxt 4.7 runtime config schemas are not used for this: a schema declared by a module (`updateRuntimeConfig()`) only logs a warning and keeps its default, and refinements such as URL format are not checked, so they cannot stop the boot.

## Authentication and tenant boot

Every surface can sign in; `auth0.requiresAuth` only decides whether pages require a login (globally, or per page with `definePageMeta({ requiresAuth: true })`). `auth0.requiresTenant` decides whether API calls require a tenant (`global: true` adapters bypass it).

On boot the module restores an existing session (Auth0 claims and token) and then runs the bootstrap stages in a fixed order, each one only after the previous one finished:

1. **session**: the app hooks `merkaly:tenant` then `merkaly:auth`, with those claims (or none).
2. **organization**: the app's organization loader (see `defineBootstrap`), always, signed in or not.
3. **user**: the app's `/auth/me` loader, only when the visitor is signed in.

The app mounts (and `MKApp` renders its default slot) only after the last stage, so pages, layouts and their requests start with the session, the organization and the user already loaded. A failing stage records the failure with `useAuth().fail()` (stage `tenant`, `organization` or `user`; never a logout) and `MKApp` renders the `error` slot; `retry()` runs again only the stages that did not succeed; when the callback itself failed (stage `callback`, e.g. `invalid state`) there is nothing to re-run, so it starts a new login that lands where the failed one was going (the `appState.target` of the last login, kept in `sessionStorage`; `/` without one). The default error screen (`MKAuthError`) shows "Try again" (`retry`) and "Sign in with another account" (`logout`) in every stage, with texts in `en`, `es` and `pt` (local i18n block). When the organization stage answers 404 (e.g. a saved session of a deleted store) it shows its own text instead of the api message and, for a signed-in user, "Choose another organization" (`switchOrganization`: a new login without an organization, Auth0 asks which one) instead of "Try again". The `error` slot and the `merkaly:auth:error` hook also receive `switchOrganization`. The auth callback page renders right away so it can complete the login, and runs the stages after it.

| Surface | Login | Tenant | Boot |
|---|---|---|---|
| admin | required | required | `merkaly:tenant` creates the session and sets the tenant; then organization (`/settings/organization`) and user (`/auth/me`). Without a session the auth middleware redirects to the callback page and only `MKAuth` starts the login, with the page asked for as its target. |
| dashboard | required | not used | `merkaly:auth` loads the session; then user if it declares a loader. Without a session it redirects to login. |
| store | optional | required | `merkaly:tenant` resolves the store from the host (public); then organization (`/company`, public, also during SSR); user only for a signed-in buyer. Protected pages (account, checkout) ask for login. |
| www | optional | not used | No hooks and no loaders; anonymous or signed-in. |

### Ordered bootstrap (`defineBootstrap`, `useOrganization`, `useAuth().user`)

Each app declares its loaders once, from a plugin, with its own adapters (the module has no app endpoints):

```ts
// admin: app/plugins/bootstrap.ts
import { readAccountProfile } from '~/adapters/account/read.account.profile';
import { readSettingsOrganization } from '~/adapters/settings/organization/read.settings.organization';

export default defineNuxtPlugin(() => {
  defineBootstrap({
    organization: () => readSettingsOrganization(() => ({ immediate: false })),
    user: () => readAccountProfile(() => ({ immediate: false })),
  });
});
```

```ts
// store: app/plugins/bootstrap.ts (universal, not .client: SSR loads the organization too)
import { readAppCompany } from '~/adapters/app/read.company';

export default defineNuxtPlugin(() => {
  defineBootstrap({ organization: () => readAppCompany(() => ({ immediate: false })) });
});
```

A loader returns an adapter (`withAdapter()` result, preferably with `immediate: false`, the bootstrap runs it), a promise or a plain value. An adapter with an api error, an empty `data`, or a rejected promise, fails the stage. The adapter `data` may be typed `T | undefined` (the usual `default: () => undefined`). Every stage is optional: an app without loaders skips it.

Two composables hold the state, shared by the whole app:

- `useOrganization()`: everything about the organization (tenant). It exists without a login and also loads on the server.
- `useAuth()`: everything about the user: `user`, the loaded profile (`/auth/me`), and `claims`, the Auth0 ID token user (`sub`, `email`, `name`, `picture`, custom claims), plus `token`, `isAuthenticated` (from `claims.sub`), `fail`, `retry`, `logout`, `signup`.

Use `claims` for what the token already carries (id, email, roles) and `user.data` for the profile the api stores (own avatar, locale, saved name).

| `useOrganization()` | Description |
|---|---|
| `id` | Organization id (Auth0 org), sent as the `identity` header; `''` until set |
| `setId(id, { server? })` | Sets the id; `server: true` when resolved during SSR |
| `hasId` | `Boolean(id)` |
| `fromServer` | The id was resolved during SSR: the page renders before auth |
| `data`, `status`, `error`, `isReady`, `refresh()` | The loaded organization, see below |

| `useAuth().user` and the stage keys of `useOrganization()` | Description |
|---|---|
| `data` | Loaded value; `undefined` until it loads (and always for `user` with visitors) |
| `meta` | The response `meta` of the stage adapter (`{}` until it loads, and for loaders that are not adapters); also `useAuth().meta` for the user |
| `status` | `idle`, `pending`, `success` or `error` |
| `error` | `{ message, status? }` of the last failure |
| `isReady` | `status === 'success'` |
| `refresh()` | Loads it again (e.g. after saving the settings); a failure here only sets `error`, it does not block the app |

```ts
const { data: organization, id } = useOrganization();
const { claims, user } = useAuth();

const name = computed(() => user.data.value?.name || claims.value?.name); // typed by MerkalyUser
const { meta } = useAuth(); // /me meta, typed by MerkalyUserMeta (e.g. meta.value.memberships)
```

#### Typing (`MerkalyOrganization`, `MerkalyUser`, `MerkalyOrganizationMeta`, `MerkalyUserMeta`)

`data` and `meta` are typed with interfaces exported by the package, empty by default. Each app extends them once with its own contracts (module augmentation, no generics at call sites), e.g. in `app/types/merkaly.d.ts`:

```ts
import type { AccountAuthProfile } from '@merkaly-io/api/account/auth';
import type { SettingsOrganizationProfileResponse } from '@merkaly-io/api/settings/organization';

declare module '@merkaly-io/nuxt' {
  interface MerkalyOrganization extends SettingsOrganizationProfileResponse {}
  interface MerkalyUser extends AccountAuthProfile {}
  interface MerkalyUserMeta extends AccountAuthProfileMeta {} // useAuth().meta
}
```

The file must be a module (keep at least one `import` or an `export {}`), otherwise it replaces the package types instead of extending them. The loaders passed to `defineBootstrap` are checked against the same interfaces.

In SSR apps (store) the organization stage also runs on the server, after the server plugins (`tenant.server.ts`), so it reaches the HTML; the client reuses it from the payload and does not request it again. `user` never runs on the server (there is no session there), so avoid rendering `user` data in SSR markup to keep hydration stable.

#### Migration per app (breaking: `useTenant` is gone and `useAuth().user` changed)

- `useTenant()` is removed; its keys live in `useOrganization()`: `tenant` → `id`, `setTenant(id, options)` → `setId(id, options)`, `fromServer` → `fromServer`, `isReady` (id set) → `hasId` (`isReady` now means the organization data loaded). The `merkaly:tenant` hook is unchanged: it still runs first and is where the id gets set.
- `useAuth().user` (the Auth0 user) is now `useAuth().claims`, same object. `useAuth().user` is the loaded profile (`data`, `status`, `error`, `isReady`, `refresh`). Every current app read of `user` is a token field (name, email, picture, sub, roles claim), so the rename is `user` → `claims`, in templates too (`user.name` → `claims.name`, `v-if="user"` → `v-if="claims"`). `isAuthenticated` is unchanged.
- The `merkaly:tenant` and `merkaly:auth` hooks still receive the Auth0 claims.

- **admin**
  - `app/plugins/auth.ts:4`: `const { setTenant } = useTenant()` → `const { setId } = useOrganization()`; line 25: `setTenant(data.orgId)` → `setId(data.orgId)`.
  - `app/plugins/money.ts:8-18`: drop `useTenant()`, the `readSettingsOrganization()` call and the `watch(tenant, ...)`; use `watch(useOrganization().data, (data) => data && setMoneyDefaults({ currency: data.localization?.currency, locale: data.localization?.language }), { immediate: true })`.
  - New `app/plugins/bootstrap.ts` and `app/types/merkaly.d.ts` (above).
  - `app/composables/useAccountProfile.ts:5`: `const { user } = useAuth()` → `const { claims, user } = useAuth()`; line 7: `readAccountProfile()` → `const { data: profile, refresh } = user`; line 9: `user.value?.picture` → `claims.value?.picture`.
  - `app/components/ui/select/SelectLocale.vue:9`: `{ user }` → `{ claims }`; line 32: `user.value?.name` → `claims.value?.name`.
  - `app/components/ui/nav/NavUser.vue:2`: `{ user }` → `{ claims }`; template lines 22, 24, 25, 29, 30, 33, 50, 54, 61: `user` / `user.name` / `user.email` → `claims` / `claims.name` / `claims.email`.
  - `app/pages/settings/(overview)/.components/SettingsMembersSection.vue:16`: `{ user }` → `{ claims }`; line 28: `user.value?.[AUTH_CLAIM]` → `claims.value?.[AUTH_CLAIM]`; line 36: `user.value?.sub` → `claims.value?.sub`.
  - `app/pages/profile/(overview)/.components/ProfileOverviewSection.vue:7`: `{ user }` → `{ claims }`; lines 16, 22: `user.value?.name` → `claims.value?.name`; template lines 83 and 109: `user?.name`, `user?.email` → `claims?.name`, `claims?.email`.
  - `app/pages/profile/(overview)/.components/ProfileSignInMethodSection.vue:9`: `{ user }` → `{ claims }`; template line 74: `user?.email` → `claims?.email`.
  - `app/pages/settings/(overview)/.composables/useSettingsOrganization.ts:5` (optional): read `useOrganization()` (`data`, `status === 'pending'`, `refresh`) instead of a second `readSettingsOrganization()`.
- **store**
  - `app/plugins/tenant.server.ts:4`: `const { setTenant } = useTenant()` → `const { setId } = useOrganization()`; lines 7 and 15: `setTenant(..., { server: true })` → `setId(..., { server: true })`.
  - `app/plugins/auth.ts:4`: `const { fromServer, setTenant } = useTenant()` → `const { fromServer, setId } = useOrganization()`; lines 9 and 13: `setTenant(...)` → `setId(...)`.
  - `app/pages/checkout/.composables/usePaymentStream.ts:11`: `const { tenant } = useTenant()` → `const { id: tenant } = useOrganization()` (line 43 keeps `tenant.value`).
  - `app/components/nav/NavUser.vue:8`: `user` → `claims` in the destructuring; template line 55: `user?.name` → `claims?.name`.
  - `app/pages/checkout/index.vue:22`: `{ user }` → `{ claims }`; line 76: `watch(user, ...)` → `watch(claims, ...)`.
  - `app/pages/account/.components/AccountUser.vue:2`: `{ user }` → `{ claims }`; line 4 and template lines 9, 10, 21, 23, 24: `user` → `claims`.
  - New universal `app/plugins/bootstrap.ts` (above) and `app/types/merkaly.d.ts` with `MerkalyOrganization extends SettingsOrganizationStoreProfile`.
  - `app/layouts/default.vue:5` and `app/pages/account/orders/[order]/index.vue:85`: `readAppCompany()` → `const { data: company } = useOrganization()`.
  - `app/plugins/README.md:11` mentions `fromServer`: now from `useOrganization()`.
- **dashboard**
  - `app/components/ui/nav/NavUser.vue:2`: `{ user }` → `{ claims }`; line 7 and template lines 12, 21, 28, 33, 35: `user` → `claims`.
  - No `useTenant` usages. Add `defineBootstrap({ user })` and `MerkalyUser` only if it needs `/auth/me` before the pages.
- **www**
  - `app/components/modals/ModalBookDemo.vue:11`: `{ isAuthenticated, user }` → `{ isAuthenticated, claims }`; lines 14 and 15: `user.value?.name`, `user.value?.email` → `claims.value?.name`, `claims.value?.email`.
  - No `useTenant` usages, no loaders needed.

### Login entry points (`MKAuth`)

The callback page renders `MKAuth`, which reads its query string:

| Query | Behavior |
|---|---|
| `?code=...` (Auth0 callback) | Completes the login, navigates to the `appState.target` set when it started (or `/`) and emits `success` with that `appState`. |
| `?error=...&error_description=...` | Emits `error` with the code and shows a 400 error page with our own text for that code (`access_denied`, `unauthorized`, or a generic one; `en`, `es`, `pt`). `error_description` only goes to the console: anyone can craft the link, so its text is never shown. |
| `?invitation=<ticket>&organization=<org_id>` | Accepts an organization invitation (Auth0 Organizations). |
| `?organization=<org_id>[&redirect=/path]` | Logs in straight into that organization (a silent login when the Auth0 session exists) and lands on `redirect`, e.g. `https://admin.merkaly.io/auth?organization=org_123&redirect=/onboarding` right after creating a store in www. |
| `?redirect=/path` | Plain login, lands on `redirect` (the auth middleware sends protected pages here). |

`redirect` and the `appState.target` the callback lands on must be a path of the app (starting with `/`, not `//` nor `/\`); anything else (e.g. `?redirect=https://x.com`) lands on `/`.

Every login (`loginWithRedirect`) sends `ui_locales` with the active i18n locale of the app, its `language` then its `code` (e.g. `pt-BR pt`), so Universal Login matches the app language. Auth0 uses the first one enabled in the tenant languages; apps without i18n send nothing and get the tenant default. A caller can still pass its own `authorizationParams.ui_locales`.

To open the Auth0 signup screen instead of the login one, use `useAuth().signup({ redirectTo })`: it calls `loginWithRedirect` with `screen_hint: 'signup'` and `appState: { target: redirectTo }`, so after the callback the app lands on `redirectTo` (default `/`).

### Session lifetime

The SPA keeps the session with **refresh tokens**: the client uses `useRefreshTokens` with `localStorage` cache and logs in with `audience` and `scope: openid profile email offline_access`. Before each API call the module asks Auth0 for the current access token, which is cached and renewed with the refresh token once it expires (2 hours for `https://api.merkaly.io`). When the refresh token is gone or expired, protected surfaces (`requiresAuth: true`) go back to login instead of calling the API without a token. When the refresh fails for another reason (network, Auth0 down) on a page that does not require auth (the route's `requiresAuth` meta, or the surface's `requiresAuth`), the app logs a warning and goes on as an anonymous visitor instead of showing the error screen; the Auth0 cache is kept, so the next load tries again. On a page that requires auth it is still a `token` failure. Account linking (`linkWithConnection(connection)`) uses a separate `Auth0Client` instance with an in-memory cache, created only on the first call (no extra `checkSession` on page load), so the popup never replaces the app session. It opens a login popup for that connection and sends the popup's raw ID token to `POST /auth/identities` as `{ idToken }`; the api verifies the token (signature, issuer, audience in its `linkingClients` list, expiry) and links the identity from its `sub` into the logged-in user. Requires an api with that contract (older clients that sent `{ provider, userId }` get `400`).

The linking client is `auth0.linkingClient`, or the app's own `auth0.client` when it is not set:

- Apps whose client allows logging in without an organization (store: `organization_usage: allow`) need nothing.
- Apps whose client requires an organization (admin: `organization_usage: require` + `post_login_prompt`) set `linkingClient` to a client without organizations (the `auth.merkaly.io` application in Auth0); with their own client the popup would ask for a store and fail for accounts without a membership.

```ts
export default defineNuxtConfig({
  merkaly: {
    auth0: {
      linkingClient: '15yd1Ag668M0mQVbmjA60NaCD53UDIRQ', // auth.merkaly.io, no organizations
    },
  },
});
```

Whatever client an app uses for linking must allow the `authorization_code` grant, list the app's origins in its callbacks and web origins, and be in the api's `linkingClients`.

### Expired session (`MKAuthExpired`)

When the session ends while the app is open (refresh token revoked, rotated or expired), the module does not log the user out and does not call the API with a dead token:

- `getTokenSilently` failing with a "no session" error (`login_required`, `invalid_grant`, `missing_refresh_token`, `consent_required`, `interaction_required`) after the user had a token calls `useAuth().expire(reason)`: it logs the reason, clears `token` and sets `isExpired`.
- An API `401` for a signed-in user renews the token once (`getTokenSilently({ cacheMode: 'off' })`) and repeats the request; the hooks of the first attempt do not run. If the repeated request gets `401` again (after boot), it calls `expire()` too. Boot failures still go to the `error` slot.
- `MKApp` mounts `MKAuthExpired` once: a modal that cannot be dismissed, with a single button that calls `useAuth().relogin()` (`loginWithRedirect` with `appState.target` = current path and query), so the user lands back on the same page. Texts in `en`, `es` and `pt` (local i18n block).
- One state (`auth:expired`), so many failing calls show a single modal. Anonymous visitors (store, www) never had a token, so they never see it.

Apps need nothing beyond rendering `MKApp`.

### Another organization in another tab (`MKAuthOrganizationReplaced`)

Every tab of an app shares the Auth0 session (local storage), and the api takes the organization from the token. A login in another organization in one tab would make the others write to it.

- Each tab keeps the organization it started with. `getTokenSilently` and `getUser` never take the session of another one: they set `useAuth().isOrganizationReplaced`, and `$api` and `$api.stream` fail before sending (`onFatal`, else `onError`).
- `MKApp` mounts the modal once. It can be closed to copy unsaved work, and the next request opens it again. Nothing reloads by itself.
- Requests go on when the session is back to that organization, from any tab. `useAuth().returnToOrganization()` signs in to it from this one.
- Sessions without an organization (store, dashboard, www) never get here.

### Calling app header

Every API request carries the app's Auth0 client id (`merkaly.auth0.client`) in the `x-merkaly-client` header: the `$api` plugin adds it to server-side calls and the `/api` proxy sets it on every forwarded request (overwriting whatever the browser sent). The api checks it against its list of Auth0 applications and, on authenticated requests, against the token `azp` (api doc: [`docs/conventions/surface-clients.md`](https://github.com/merkaly-io/api.merkaly.io/blob/master/docs/conventions/surface-clients.md)). An app without `merkaly.auth0.client` sends no header.

The `/api` proxy also sends the browser IP in `x-merkaly-client-ip` (from `cf-connecting-ip`, which Cloudflare overwrites; the socket address locally) with the shared key in `x-merkaly-proxy-key`, both overwriting whatever the browser sent. The api only trusts that IP with the right key, for its rate limits and the payment account acceptance (api doc: [rate limiting](https://docs.merkaly.io/tecnico/api/conventions/rate-limiting)). Set the key with `NUXT_MERKALY_PROXY_KEY` (server only, never `NUXT_PUBLIC_*`), the same value as `MERKALY_PROXY_KEY` in the api. Without it the proxy sends neither header and the api counts the app server IP for every proxied request.

The Auth0 side (tenant, API, app settings, refresh token rotation and lifetimes, organizations, the account linking client and the checklist for a new app) is documented in [docs.merkaly.io/tecnico/auth/tenant-setup](https://docs.merkaly.io/tecnico/auth/tenant-setup).

### Request body size

The `/api` proxy reads the whole request body into memory before forwarding it, so it answers `413 Payload Too Large` when `Content-Length` goes over the limit, before reading anything: 1 MB for most bodies (the api parses JSON up to 100 KB) and 32 MB for `multipart/form-data` (uploads: up to three images of 10 MB, the api's own guard, plus the form overhead). A body without `Content-Length` gets `411 Length Required`.

## API errors (`onError`, `onFatal`)

- `onError(reason, { response, request })`: the api answered with an error status (4xx, 5xx).
- `onFatal(reason)`: no response at all (network down, api down, CORS). Declare it where a failure must be handled differently.
- Without `onFatal`, a fatal error goes to `onError`, when there is one, with a `response` of status `0` (`Response.error()`), and a logged warning asks to handle it with `onFatal`. Aborted requests never reach `onError`.

## Streaming responses (`$api.stream`)

`$api.stream(url, options)` opens a request whose body the caller reads itself (SSE, NDJSON, downloads). It sends what `$api` sends: the `/api` proxy base URL (the api URL on the server), the Auth0 token (`getTokenSilently` first), `identity`, `x-merkaly-global`, `x-merkaly-host`, `x-merkaly-client`, plus `accept: text/event-stream` unless `headers` overrides it.

```ts
const controller = new AbortController(); // controller.abort() closes the stream

const response = await $api.stream(`/account/orders/${id}/charges/stream`, { controller });

if (response?.ok && response.body) {
  const events = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()); // eventsource-parser, in the app
}
```

- Options: `body`, `controller`, `global`, `headers`, `method`, `query`, `requiresTenant`, `onError`, `onFatal`. No refs and no data hooks: the body is the caller's.
- Resolves the `Response` for any status, with the body unread; check `response.ok` / `response.status`. Resolves `undefined` when there is no response (network down, aborted).
- A `401` for a signed-in user renews the token once and repeats the request, like `$api`; a second `401` calls `expire()` and comes back as the response.
- `onError(reason, { response, request })` runs for 4xx/5xx with the json error body (when there is one); `onFatal` and its fallback work as above.

## Dev pre-bundling (`vite.optimizeDeps.include`)

The module pre-bundles the shared deps up front: `@brazilian-utils/brazilian-utils`, every `@merkaly-io/api` entry,
every `bootstrap-vue-next` component and composable (trailing globs expand
against the package `exports`), `@vueuse/integrations/useChangeCase`,
`class-transformer`, `class-validator`, `posthog-js` (with or without a PostHog
key, apps import it) and `reflect-metadata`. A dep found at
runtime makes Vite re-optimize and reload, which breaks the dynamic import of
lazy routes (e.g. the first login). Apps don't list these; app includes are
merged with the module's.

## Security headers

Every response of every app carries, through a `/**` route rule:

- `Content-Security-Policy: object-src 'none'; base-uri 'self'; frame-ancestors 'none'`: no plugins, no `<base>` to another origin and no app inside an iframe of another site. There is no `script-src` yet: Font Awesome, Stripe, PostHog and Plausible load third-party scripts.
- `Strict-Transport-Security: max-age=31536000` outside dev (never on the local `*.test` hosts). Without `includeSubDomains`: a store on its own domain may serve other sites of that domain over http.

The `x-powered-by: Nuxt` header that the Nuxt renderer adds is removed. The app's own `routeRules` headers win over these (e.g. www sets its own `X-Frame-Options`).

## SEO: robots and sitemap

Every app gets `@nuxtjs/robots`. Apps are **private by default**: in production
`robots.txt` answers `Disallow: /` and pages carry the noindex meta and the
`X-Robots-Tag` header (admin, dashboard). Outside production nothing is indexable.

Public apps (www, store) opt in, and can also get `@nuxtjs/sitemap`, with
`hreflang` built from `merkaly.i18n` when the strategy has a locale prefix:

```ts
export default defineNuxtConfig({
  merkaly: {
    seo: {
      indexable: true,
      url: 'https://www.merkaly.io',
      disallow: ['/en/auth', '/es/auth', '/pt/auth'], // robots.txt
      sitemap: { exclude: ['/en/auth', '/es/auth', '/pt/auth'] }, // or `true`
    },
  },
});
```

The sitemap is only installed for indexable apps and is served at `/sitemap.xml`
(linked from `robots.txt`), a single file for every locale. The `x-default`
alternate points to `merkaly.i18n.defaultLocale`; the sitemap is installed after
`@nuxtjs/i18n` so it reads those options.

## Events (`v-event`, `useEvent`)

Product events with a fixed name, the same in every language. Each app keeps its
names in an auto-imported `EVENT` enum (`app/utils`), so a misspelled one fails
the type check.

```ts
export enum EVENT {
  orderPlaced = 'order_placed',
  productAdded = 'product_added',
}
```

**Clicks:** the name goes between brackets, the properties are the value (optional).

```vue
<BButton v-event:[EVENT.productAdded]="{ placement: 'product_page', variant: variant.id }" />
```

An element can carry more than one `v-event`, each with its own name. The brackets
take no spaces or quotes: a conditional name goes in a `computed`. The properties
are the ones before the click: `v-event` runs before the `@click` of the element.
A disabled element sends nothing, and a label with its control inside counts once.

**Results:** `sendEvent`, once the operation succeeds.

```ts
const { sendEvent } = useEvent(); // in setup

createOrder(payload).then(order => sendEvent(EVENT.orderPlaced, { method: order.method }));
```

**Selectors for the E2E.** `v-event` writes the name and its text, number and
boolean properties on the element: `data-event="product_added"
data-event-placement="product_page"` (`[data-event~="..."]` when it has several).
They are written in the browser, never by the server: once they are there, the
click is already listened to. What the E2E needs and is not an event takes a plain
`data-test` attribute.

**Where they go.** Both call the `merkaly:event` hook, and the PostHog plugin
captures it. Events sent before PostHog starts wait for it, with their own time and
page. In `nuxt dev` they are
only printed in the console, and without a PostHog key they go nowhere. Never put
personal data in the properties.

## Logger (`useLogger`)

What the app has to say to us, instead of `console.*`: `debug`, `info`, `warn` and
`error`, with a message and an optional detail (the error, or an object with data).
The group is the area of the app and goes before the message in the console.

```ts
const logger = useLogger('checkout'); // setup, a store, utils or the top of a module

createOrder(payload).catch(reason => logger.error('order failed', reason)); // [checkout] order failed Error: ...
```

**Where it goes.** Always to the console. In a production build the browser also
calls the `merkaly:log` hook, and the PostHog plugin sends the line to PostHog
Logs, with these attributes: `kind` (the group), `organization_id`, `time` and
`url.full` (the moment and page of the log, without the query string) and the
detail: `exception.message` and `exception.stacktrace` for an `Error`, `detail` for
anything else. The service name is the host of the app.

**Only in the console:** `nuxt dev`, the server (SSR), an app without a PostHog key
or inside an iframe, and any direct `console.*`.

Lines logged before PostHog starts wait for it. It starts once the session is known,
and in apps with `auth0.requiresTenant` once the organization is known or the login
failed: if the page closes first, they stay in the console.

**What the module logs by itself:**

| Group | Level | When |
|---|---|---|
| `api` | `error` | `$api` or `$api.stream` got a `5xx`: method, path without the query string and status |
| `api` | `warn` | The request failed without a response and has no `onFatal` |
| `auth` | `error` | The session could not start: the callback, the token, the session, the organization or the user |
| `auth` | `warn` | The session expired while the app was open, with the reason; one line however many calls fail |

`4xx` answers and aborted requests are not logged.

## PostHog

Product analytics with [PostHog](https://posthog.com), **US region**, behind a
first-party proxy. Set the project key and the module does the rest:

```ts
export default defineNuxtConfig({
  merkaly: {
    posthog: {
      key: process.env.POSTHOG_KEY, // phc_...
    },
  },
});
```

Without a key nothing is installed: no plugin, no proxy route and no
`posthog-js` in the bundle. With a key it lands in
`runtimeConfig.public.merkaly.posthog.key`, so `NUXT_PUBLIC_MERKALY_POSTHOG_KEY`
overrides it at runtime.

**Client plugin.** Initializes `posthog-js` **only in production builds**
(`nuxt dev` never sends events), without session recording, with `api_host: '/phog'` and
`ui_host: 'https://us.posthog.com'`. It waits until the Auth0 session is known
(`useAuth().isLoading` false) and identifies the user from `useAuth().claims`
(`identify(sub)`) in the `loaded` callback, before the initial
pageview. With a session it also bootstraps the Auth0 id as the distinct id and,
in `before_send`, adds `email` and `name` to the `$set` of every `$pageview`, so
the pageview creates and updates the person, with no `$set` event of its own. An
anonymous visitor (store) stays anonymous; on a later login the plugin calls
`identify` and PostHog merges the earlier events into the person. It calls
`posthog.reset()` on logout. The app can keep using `import posthog from 'posthog-js'` for
`capture()`: the module dedupes `posthog-js` so the app and the plugin share
the initialized instance (keep `posthog-js` as an app dependency).

**Inside an iframe.** An app embedded in another page (the store preview of the
admin) never initializes PostHog, the same as without a key: no events, no persons,
no pageviews and no PostHog cookie. `v-event`, `useEvent()` and the rest of the app
keep working, their events go nowhere.

**Automatic events.** Only `$pageview` (first load and every client navigation
that changes the path, once the page finished loading, so it carries its title; in
a hidden tab it waits until the visitor comes back) and `$pageleave`. Clicks (`$autocapture`), rage clicks,
dead clicks, heatmaps, web vitals and exceptions are off in the plugin, whatever
the PostHog project settings say. Everything else is an explicit
`posthog.capture()` with a fixed name, so an event never depends on the language
of a label.

**Organization.** Every event (pageviews included) carries two
super properties, without passing them to `capture()`:

- `organization_id`: the Auth0 organization the event belongs to, from
  `useOrganization().id`. Every store subdomain or domain sends to the same
  project, this tells them apart. Apps without a tenant (www, dashboard) never
  carry it; the dashboard reads a client from the route, never from
  `useOrganization`.
- `internal`: `true` when the signed-in user has an `MK_*` role (Merkaly staff),
  in every app, so support sessions inside a client's admin do not count as that
  client's activity. In each PostHog project, set **Filter out internal and test
  users** to exclude `internal = true`.

The organization is also the PostHog group `organization` (`posthog.group`), so
insights can count stores instead of people (active stores, store retention).
Group analytics is a paid add-on: enable it in each project's billing, without
it PostHog ignores the group. Apps without a tenant reset the groups.

The group key is the Auth0 organization id, so a store renamed stays the same
group. Its properties come from each app, through the `merkaly:posthog:organization`
hook, once `useOrganization().data` is loaded and again every time it reloads,
but only when they changed since the last ones sent from that browser
(`localStorage`), so a rename reaches PostHog on the next visit. `name` is the label PostHog shows;
without it the group shows its id.

```ts
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook('merkaly:posthog:organization', ({ organization, properties }) => {
    properties.name = organization.store.name;
    properties.domain = organization.store.domain;
  });
});
```

Apps with `auth0.requiresTenant` (admin, store) initialize PostHog only once the
organization is known: the store has it from SSR, the admin after `/session`, so
nothing captured while the admin loads. When the login fails there may be no
organization: PostHog starts anyway, so the log of the failure arrives, and what is
captured until a retry works (the `$pageview` of that page included) carries no store.
On the callback page the `code`, `state` and `error_description` of the URL are masked. Both properties are registered in the
`loaded` callback of `posthog.init`, before the initial pageview: the PostHog
cookie is shared by every `*.merkaly.store` subdomain, so without it the first
pageview of a store would carry the id of the last store visited. They are
registered again when the organization or the session changes, and after
`posthog.reset()` on logout.

**Personal data.** Every app identifies the signed-in user with email and name,
buyers included (declared in the www privacy policy). Session recordings keep
PostHog's defaults, which mask every input, so passwords and card data never
reach a replay.

**Proxy `/phog/**`.** A Nitro server route, so apps must run as a Node server
(`node .output/server`), not as static files.

| Path | Upstream |
|---|---|
| `/phog/static/*`, `/phog/array/*` | `https://us-assets.i.posthog.com` |
| everything else (`/e/`, `/batch/`, `/s/`, `/i/v1/*`, `/flags/`, `/decide/`...) | `https://us.i.posthog.com` |

- Path and query string are kept and always resolve on the upstream above: a path like `//host` stays a PostHog path, never another host. `Host` is the upstream host (PostHog answers 401 otherwise).
- Forwarded: `PostHog-*` headers, `Content-Type`, `Content-Encoding`, `User-Agent`, `Accept`, and `Authorization` only when it is a PostHog token (`Bearer phc_`, `phs_` or `phx_`).
- `X-Forwarded-For` gets the client IP appended, so PostHog geolocates the visitor and not the server.
- **Cookies are never forwarded**, and PostHog `Set-Cookie` headers never reach the app domain.
- The request body is streamed, up to **64 MB** (session recordings); larger bodies get `413`.
- The response is streamed back with its status and cache headers, plus `Content-Security-Policy: sandbox` and `X-Content-Type-Options: nosniff`, so nothing served from `/phog` runs as a page of the app.

The path is `/phog` because ad blockers drop requests to paths such as
`/posthog`, `/analytics`, `/tracking` or `/telemetry`; a first-party, neutral
path keeps events flowing.

## Cookie consent (LGPD)

One consent state for every app, stored in the `merkaly_consent` cookie of the
current host. PostHog is audience measurement (merchants see their active
users) and runs without consent, on legitimate interest. Ads are not optional
where an app shows them (Free stores pay with them): `ads` only decides
whether they are personalized.

**Cookie.** `merkaly_consent`, path `/`, `SameSite=Lax`, 12 months, per host
(each store domain asks on its own). The value is JSON:

```json
{ "v": 1, "ads": false, "at": "2026-12-20T12:00:00.000Z" }
```

A cookie with another `v` counts as not decided, so raising `CONSENT_VERSION`
(`src/runtime/composables/useConsent.ts`) asks every visitor again.

**`useConsent()`** (auto-imported, global state, SSR-safe):

| Member | Type | Notes |
|---|---|---|
| `decided` | `ComputedRef<boolean>` | `false` without a cookie of the current version (SSR included) |
| `ads` | `ComputedRef<boolean>` | personalized ads (AdSense); `false` = non-personalized ads |
| `acceptAll()` | `() => void` | personalized ads on |
| `rejectOptional()` | `() => void` | non-personalized ads |
| `savePreferences(choice)` | `({ ads }) => void` | modal choice |
| `openPreferences()` | `() => void` | opens `MKConsentModal` with `useModal` (revocation); call `useConsent()` in setup |

Every call writes the cookie with the current date in `at` and closes the modal.

**`<MKConsentBanner>`** (`components/consent/ConsentBanner.vue`) mounts
**`<MKConsentModal>`** (`components/consent/ConsentModal.vue`) inside it, and
**MKApp mounts the banner itself**: apps add no tag, only the module option:

```ts
merkaly: {
  consent: {
    enabled: true, // default; false: no banner (ads stay non-personalized)
    policyUrl: '/legal/cookies', // required, no default (a warning in the build); an app path (localized with i18n) or an http(s) URL (opens in a new tab)
  },
}
```

`NUXT_PUBLIC_MERKALY_CONSENT_POLICY_URL` overrides the URL at runtime. Without it
the banner shows no policy link. MKApp hides the banner while it shows its loading screen,
the session error (`useAuth().error`) or `error.vue` (`useError()`). A custom error
page that does not go through `createError` can opt out with
`definePageMeta({ consent: false })`. `MKConsentModal` is an async chunk opened with
`useModal` only when `openPreferences()` runs. Rendered on the client only (no
hydration mismatch):

- a floating bar centered at the bottom, 1rem away from the edges (up to 1140px
  wide) while `decided` is `false`: short text, a link to
  `policyUrl`, and the buttons **Aceitar tudo**, **Rejeitar** (non-personalized ads)
  and **Personalizar**;
- a `BModal` with two categories: **Necessários** (always on, disabled; session,
  security, audience measurement) and **Anúncios personalizados**, with
  **Salvar** and **Aceitar tudo**. Before any choice the ads switch comes on;
  once saved, it opens with the saved choice.

Plain Bootstrap 5 classes (`position-fixed`, `bg-body`, `border`, `rounded-3`, `shadow-lg`, buttons
`primary`, `outline-secondary`, `link`), so it follows the theme of each app.
Texts in pt, es and en ship with the component (local i18n), the app adds no
keys. An app whose cookies need another explanation replaces only the texts it
passes in `consent.messages`, by locale code; the rest stay as they are:

```ts
merkaly: {
  consent: {
    messages: {
      en: { ads: { description: 'Ads chosen from your interests (Example Ads).' } },
    },
  },
}
```

The keys are the ones of the `ConsentMessages` type (`src/module.ts`), shared by
the banner and the modal.

In the footer, a link that reopens the choice:

```vue
<script lang="ts" setup>
const { openPreferences } = useConsent();
</script>

<template>
  <BLink @click="openPreferences">
    <span v-text="$t('footer.cookies')" />
  </BLink>
</template>
```

Ads always load where the app shows them; without `ads` ask AdSense for
non-personalized ads before the script loads:

```ts
const { ads } = useConsent();

(window.adsbygoogle = window.adsbygoogle || []).requestNonPersonalizedAds = ads.value ? 0 : 1;
```

**PostHog.** Not gated by the consent: it is audience measurement on
legitimate interest (LGPD art. 7, IX), declared in the privacy and cookie
policies. Session recording stays off. Discarding client IPs is a setting of
each PostHog project.

## ESLint: linked translations

The module adds the rule `merkaly/missing-i18n-keys` to the `.nuxt/eslint.config.mjs` of
every app, with nothing to configure. It fails when a value in `locales/*.ts` links to
a key that is not in the same file: `'navigation.title': '@:domain.missing.title'`.
Locale files are flat (dotted keys). It reads `@:key`,
`@:{'key'}` and `@.modifier:key`; `@:(key)` always fails, because it is vue-i18n 8
syntax and is shown as plain text.

## Missing translations

vue-i18n only warns about a missing key in dev. In production the module reports it
from the browser and from SSR: a `console.error` and a Sentry issue per key and
language (tags `i18n.key` and `i18n.locale`). Links to a missing key (`@:key`) are
reported too. It covers the locale files of the app, not the `<i18n>` blocks of a
component. Each one is sent once per page load (once per process on the server)
and the text on screen does not change. Without Sentry started, only the console
shows it.

## Notifications and modals

`useNotify()` is the standard for feedback and confirmations in every app:

| Need | Use |
|---|---|
| Short feedback | `$notify.toast({ title, variant })` |
| Confirm an action (text and two buttons) | `$notify.confirm({ title, message, confirmText, cancelText, variant, onConfirm })` |
| Modal with its own content (form, list) | a component with `<BModal>`, opened with `useModal().create({ component: markRaw(component), ...props }).show()` |

```ts
const $notify = useNotify();

$notify.confirm({
  cancelText: $t('actions.back'),
  confirmText: $t('order.cancel.submit'),
  message: $t('order.cancel.confirm'),
  onConfirm: () => cancel({ id }).then(() => !error.value), // false keeps it open (the error is shown by the app)
  title: $t('order.cancel.modalTitle', { number }),
  variant: 'danger',
});
```

- `onConfirm` returning a promise keeps the modal open with both buttons disabled until it settles; it
  closes afterwards unless the promise resolves `false`. Adapters' `execute` resolves on api errors too,
  so check `error` before returning.
- Each call creates its own modal and destroys it when hidden.
- No inline "click again to confirm" and no `<BModal v-model>` in a page: open modals through `create`.
- A component opened by `create` is mounted outside the page tree: pass data as props and answer
  through emits (`onSaved`), never `inject`. Do not use `modelValue` for data: the orchestrator shows the modal through it
  (use a named model such as `v-model:page`). Destroy it on `onHidden` when created from a click.
- Props already set in the app `bootstrap.config.ts` are defaults: do not repeat them.
- `MKApp` translates the BootstrapVueNext texts it knows to the app language (local i18n block in `en`, `es`, `pt`):
  today `BButton.loadingText` ("Carregando..." instead of "Loading..."). A value in the app `bootstrap.config.ts` wins.

## Sentry

The module starts Sentry in every app, in the browser and on the server. It sends errors
in production when `NUXT_PUBLIC_MERKALY_SENTRY_DSN` is set; dev never sends. An app with
its own `sentry.client.config.ts` or `sentry.server.config.ts` uses those files instead.

## Money formatting

Money in Merkaly is stored as **integer cents**. `MKFormatMoney`, `MKInputMoney`,
`formatMoney()` and `useMoneyFormat()` divide by 100 and format with
`Intl.NumberFormat(locale, { style: 'currency', currency })`, so `24969` with
`BRL` + `pt-BR` renders `R$ 249,69`. Zero is never signed: `-0` (or `-0.4`
cents) renders `R$ 0,00`, not `-R$ 0,00` (`signDisplay: 'negative'`, also in
`MKFormatNumber`).

Currency and locale are resolved in this order:

1. Component props: `<MKFormatMoney :value="24969" currency="BRL" locale="pt-BR" />`
2. App-level default set at runtime with `setMoneyDefaults()` (stored with `useState`)
3. Module option `merkaly.money` (runtime config)
4. Fallback `USD` / `en-US`

### Module option

```ts
export default defineNuxtConfig({
  merkaly: {
    money: {
      currency: 'BRL', // ISO 4217
      locale: 'pt-BR', // BCP 47
    },
  },
});
```

It lives in `runtimeConfig.public.merkaly.money`, so it can also be set with
`NUXT_PUBLIC_MERKALY_MONEY_CURRENCY` / `NUXT_PUBLIC_MERKALY_MONEY_LOCALE`.

### Runtime default (per organization)

```ts
const { setMoneyDefaults } = useMoneyFormat();

// after loading the organization
setMoneyDefaults({
  currency: organization.localization.currency, // e.g. 'BRL'
  locale: organization.localization.language, // e.g. 'pt' or 'pt-BR'
});
```

`useMoneyFormat()` returns:

| Key | Description |
| --- | --- |
| `currency`, `locale` | Resolved defaults (computed) |
| `setMoneyDefaults({ currency?, locale? })` | Sets the app-level default (merged) |
| `resetMoneyDefaults()` | Clears the app-level default |
| `format(cents, options?)` | Formatted string using the resolved defaults |
| `formatParts(cents, options?)` | `{ prefix, amount, digits, suffix }` parts |

`setMoneyDefaults(defaults)` is also auto-imported as a standalone shortcut.

### Components

- `MKFormatMoney`: props `value` (cents), `currency`, `locale`, `base` (default `100`),
  `mode`, `hideDecimal`, `tag`. `currency` also accepts a plain symbol (`$`) for
  backward compatibility: the number keeps the resolved currency layout and the
  symbol replaces the currency sign.
- `MKInputMoney`: `v-model` in cents; props `currency`, `locale`, `size` (`sm`, `md`, `lg`, as `BFormInput`). `prefix`, `decimal`,
  `thousands` and `placeholder` default to the resolved currency/locale and can still
  be passed explicitly.

## Brazilian document inputs

`MKInputCpf` and `MKInputCep` wrap `BFormInput` (its attrs, such as `size`, `disabled` or
`placeholder`, pass through) and mask while typing with
[`@brazilian-utils/brazilian-utils`](https://github.com/brazilian-utils/javascript). The
`v-model` is always the **raw digits**; a formatted value given to it is read as digits too.

| Component | Mask | Model | Valid when |
| --- | --- | --- | --- |
| `MKInputCpf` | `000.000.000-00` | 11 digits | `isValidCpf` (check digits) |
| `MKInputCep` | `00000-000` | 8 digits | `isValidCep` |

Once the value is complete and invalid the input shows the invalid state; pass `state` to
take over (e.g. from a form validator). Each one exposes `isValid` (template ref), and the
apps can call the same `@brazilian-utils/brazilian-utils` functions to validate the payload.

```vue
<MKInputCpf v-model="form.cpf" />
<MKInputCep v-model="form.cep" :state="errors.cep ? false : null" />
```

## Phone input (`MKInputPhone`)

A country select (flag and calling code when closed, flag, code and country name in the open list, sorted by name in the app language) next to a `BFormInput`,
inside a `BInputGroup`. Formatting and validation come from
[`libphonenumber-js`](https://gitlab.com/catamphetamine/libphonenumber-js) (default metadata).

- `v-model`: the number in **E.164** (`+5511987654321`), the format payment providers such as Stripe
  accept; empty while there are no digits. A model set from outside (E.164) selects its country.
- `v-model:valid`: `true` once the number is valid for its country; also exposed as `isValid` (template ref).
- `country`: the country selected while the model is empty, `BR` by default (ISO 3166-1 alpha-2).
- `locale`: language of the country names, defaults to the app language.
- `size` (`sm` or `lg`) and `disabled` apply to the whole group, and so do `class` and `style` (`mb-3`
  spaces the group); other attrs (`required`, `placeholder`, `id`) go to the number input. The placeholder defaults to an example mobile number of the country.
- Typing or pasting a number with `+` switches the country to the one of the number.

The input shows the invalid state once the number is long enough and still invalid; pass `state` to take
over. The api can validate the same E.164 value with `libphonenumber-js` or `class-validator`'s `IsPhoneNumber`.

```vue
<MKInputPhone v-model="form.phone" v-model:valid="phoneValid" required />
<MKInputPhone v-model="form.phone" country="PT" size="lg" :state="errors.phone ? false : null" />
```

## Dates and numbers in the app language

`MKFormatDate` (including `format="relative"`), `MKFormatNumber` and `formatRecentDate` format in the app
language, not the browser one. The locale is resolved in this order:

1. The `locale` prop/option: `<MKFormatDate :date="order.createdAt" format="relative" locale="pt-BR" />`
2. The active `@nuxtjs/i18n` locale (its `language`, e.g. `pt-BR` for code `pt`), reactive: switching language re-renders
3. The money locale: `setMoneyDefaults({ locale })`, else the `merkaly.money.locale` module option
4. The default of each one: `NuxtTime`/`Intl` use the browser language, `MKFormatNumber` uses `en-US`

Apps with `merkaly.i18n` need nothing else; apps without it set `merkaly.money.locale`.

## Time left (`useTimeLeft`, `formatTimeLeft`)

Countdowns to a date (for example the payment window of a supplier order) use the two largest units,
leaving out a zero second one: `5d 23h`, `4h 2min`, `1d`, `2min 10s`, `45s`; `0s` once passed. Units are
the same in every locale, so the app only translates the sentence around them.

```ts
const { seconds, text } = useTimeLeft(() => order.payExpiryDate); // ticks every second; undefined without a date
const label = formatTimeLeft(3 * 3600); // "3h", pure
```

## Recent dates (`formatRecentDate`)

`formatRecentDate(date, options?)` shows a date as relative text while it is recent (`há 3 horas`, `há 5 minutos`,
`agora`) and in full once it is older than the threshold (`27 de nov. de 2026, 00:33`). Future dates show in full,
and a missing or invalid date returns `undefined`, so a tooltip bound to it stays hidden. It is a plain function
(auto-imported), so it works straight in templates:

```vue
<span v-b-tooltip.hover.top="formatRecentDate(order.createdAt)">...</span>
```

- `locale`: BCP 47 locale; defaults to the app language (see [Dates and numbers in the app language](#dates-and-numbers-in-the-app-language)).
- `threshold`: milliseconds under which the date is relative; defaults to 24 hours.

## Pagination (`usePagination`)

`usePagination({ limit, page })` wraps VueUse `useOffsetPagination` (page, page size, clamping, `prev`/`next`,
`isFirstPage`/`isLastPage`) and adds what the api lists need:

- `setTotal(meta)`: reads `meta.pagination.totalItems`. Until the first total arrives the page is not clamped, so a
  `?page=3` from the url survives the first request.
- `total` option: a ref or a getter to follow instead of calling `setTotal`; `undefined` until it is known.
- `query`: the `{ limit, page }` object for the `pagination` param.
- `onChange(callback)`: one call per change of page and/or limit (a limit change that clamps the page is still one call).
- `resetPage()`: for filter changes. Goes back to page 1, or, when already there, runs the `onChange` callbacks:
  always exactly one fetch.

```ts
const $pagination = usePagination({ limit: 10 });

const { execute } = searchFinanceMovements(() => ({
  onSuccess: ({ meta }) => $pagination.setTotal(meta),
  params: { filters: { bucket: bucket.value }, pagination: $pagination.query },
}));

$pagination.onChange(execute);
watch(bucket, () => $pagination.resetPage()); // one request, on page 1
```

```vue
<BPagination v-model="$pagination.page" :per-page="$pagination.limit" :total-rows="$pagination.total" />
```

`useDatagrid` uses it internally: `$datagrid.page`, `limit` and `total` are aliases of `$datagrid.pagination`.

## Datagrid (`useDatagrid`, `MKTableDatagrid`)

`useDatagrid(options)` builds the reactive state that `MKTableDatagrid` renders.
`options` is a `MaybeRefOrGetter`: a plain object, a ref or a getter returning it.

With a getter (or ref) the `columns` are recomputed reactively, so titles from i18n
follow a locale change. The rest of the options (`items`, `limit`, `total`, `search`,
`row`, ...) are read once as initial values; the state (`items`, `page`, `loading`,
...) is never reset by a recompute.

`items`, `loading` and `total` also take a ref or a getter, and then the table follows it, with no watcher in the page:

```ts
const $datagrid = useDatagrid<OrderEntity>(() => ({
  columns: { number: { title: $t('order.number') } },
  items: () => data.value ?? [],
  loading, // a ref, such as the one of useApi
  total: () => meta.value?.pagination?.totalItems, // undefined until it is known: the page is not clamped
}));
```

The page then changes its own data: `$datagrid.items = ...`, `$datagrid.loading = ...`, `fn.addItem` and `fn.removeItem`
are only for the grids that keep their own state. `total` is read right away, so declare what it uses before the grid.

```ts
const { t: $t } = useI18n();

const $datagrid = useDatagrid<OrderEntity>(() => ({
  columns: {
    number: { title: $t('order.number') }, // follows the locale
    total: { title: $t('order.total'), class: 'text-end' },
  },
  limit: 20, // initial value only
}));
```

A plain object still works and keeps the previous behavior (static columns). Without
`title` the header falls back to the column key in sentence case.

While `$datagrid.loading` is true the table shows a small spinner: in the body when there are no
rows yet, over the dimmed rows (no clicks, no focus) when there are. The `empty` slot and
`empty-text` only show once the load is over, so the slot needs no loading state of its own. With
`$datagrid.error` set and no `empty` slot, the table says that the items could not be loaded.

The footer has a page size select: the initial `limit` is the smallest option, followed by the ones of 25, 50 and 100
above it (`$datagrid.limits`). It is enabled when `total` is greater than that initial `limit`, or a larger one is in use. Choosing one goes back to
page 1 and emits `fetch` once, with `paginate`. The list below `breakpoint` has no select.

With a `name` (`<MKTableDatagrid name="products" ... />`), unique in the app, the chosen size is kept in `localStorage`
and the table starts with it after a reload. Without `name` nothing is saved.

Below `breakpoint` (a Bootstrap one: `sm`, `md`, `lg`, `xl` or `xxl`; `lg` by default) the table becomes a list when
the page fills the `breakpoint` slot: each item is a row of a `BListGroup` with whatever the slot renders. From it up,
the table. Only one of the two is mounted. Without the slot, it is always the table;
with the prop but no slot it also warns in the console, only in development.

```vue
<MKTableDatagrid v-model="$datagrid" breakpoint="md" @fetch="execute()">
  <template #toolbar="{ list }">
    <MKFormatIcon :text="list ? undefined : $t('filters')" name="bars-filter" />
  </template>

  <template #row[number]="{ item }">
    <span v-text="item.number" />
  </template>

  <template #breakpoint="{ item, index }">
    <OrderListItem :model-value="item" />
  </template>
</MKTableDatagrid>
```

- `breakpoint` receives `{ item, index }`. The key and the attributes of `row` (`onClick`, `class`) go on the list item.
- `toolbar` receives `{ list }`, `true` while the list shows: the page can leave only the icon of its buttons there
  without repeating the breakpoint.
- The header, the selection of each item, `bulk`, `actions`, `details`, `tfoot`, `empty` and the loading states work the
  same. The list has no "select all" and pages with previous and next buttons.
