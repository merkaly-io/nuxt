import { defineNuxtPlugin } from '#app';
import { setUser } from '@sentry/nuxt';

export default defineNuxtPlugin(({ hook }) => {
  hook('merkaly:auth', (user) => setUser(user ? { id: user.sub } : null)); // no email or name: store buyers are here too
});
