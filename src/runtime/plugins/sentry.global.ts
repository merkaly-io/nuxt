import { watch } from '#imports';
import { defineNuxtPlugin } from '#app';
import { setTag, setUser } from '@sentry/nuxt';
import { useOrganization } from '../composables/useOrganization';

export default defineNuxtPlugin(({ hook }) => {
  const { id: organization } = useOrganization();

  hook('merkaly:auth', (user) => setUser(user ? {
    id: user.sub,
    email: user.email,
    username: user.name,
  } : null));

  watch(organization, id => setTag('organization_id', id || undefined), { flush: 'sync', immediate: true }); // sync: in SSR the queue of Vue is shared by every request
});
