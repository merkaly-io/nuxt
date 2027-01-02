import { removeResponseHeader } from 'h3';
import type { NitroApp } from 'nitropack/types';

const POWERED_BY_HEADER = 'x-powered-by';

export default function removePoweredBy(nitroApp: NitroApp) { // Nitro plugin, defineNitroPlugin is an identity helper
  nitroApp.hooks.hook('render:response', (response, { event }) => { // the Nuxt renderer always sets it
    if (response.headers) {
      Reflect.deleteProperty(response.headers, POWERED_BY_HEADER); // nitro sets these again after the hook
    }
    removeResponseHeader(event, POWERED_BY_HEADER);
  });
}
