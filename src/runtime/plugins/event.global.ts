import type { ObjectDirective } from 'vue';
import type { NuxtApp } from '#app';
import { defineNuxtPlugin } from '#app'; // from #imports the plugin type cannot be emitted in the .d.ts
import type { EventProperties } from '../composables/useEvent';
import { useEvent } from '../composables/useEvent';

export type EventDirective = ObjectDirective<HTMLElement, EventProperties | undefined, string, string>;

const ATTRIBUTE = 'data-event';

function writeAttributes(el: HTMLElement, events: Map<string, EventProperties>) { // data-event="name", data-event-placement="...": selectors for the E2E
  el.getAttributeNames()
    .filter(name => name.startsWith(ATTRIBUTE))
    .forEach(name => el.removeAttribute(name));

  el.setAttribute(ATTRIBUTE, [...events.keys()].join(' ')); // several events: [data-event~="name"]

  Object.entries(Object.assign({}, ...events.values()) as EventProperties)
    .filter(([, value]) => ['boolean', 'number', 'string'].includes(typeof value))
    .forEach(([key, value]) => el.setAttribute(`${ATTRIBUTE}-${key.replaceAll('_', '-')}`, String(value)));
}

function createEventDirective(nuxtApp: NuxtApp): EventDirective {
  const { sendEvent } = useEvent(nuxtApp);
  const elements = new WeakMap<HTMLElement, Map<string, EventProperties>>(); // events of each element, read on click

  function addEvent(el: HTMLElement, { name, properties = {} }: { name?: string; properties?: EventProperties }) {
    if (!name) return console.warn('[event] v-event needs a name: v-event:[EVENT.name]', el); // loud, not fatal

    const events = elements.get(el)!.set(name, properties);

    writeAttributes(el, events);
  }

  function listen(el: HTMLElement) { // one listener per element, however many v-event it has
    const events = new Map<string, EventProperties>();

    elements.set(el, events);
    el.addEventListener('click', () => events.forEach((properties, name) => sendEvent(name, properties)));
  }

  return { // nothing on the server: data-event on the page means the click is already listened to
    created(el, { arg, value }) {
      if (!elements.has(el)) listen(el);

      addEvent(el, { name: arg, properties: value });
    },
    beforeUpdate(el) {
      elements.get(el)?.clear(); // every v-event of the element adds itself again in updated
    },
    updated(el, { arg, value }) {
      addEvent(el, { name: arg, properties: value });
    },
  };
}

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('event', createEventDirective(nuxtApp as NuxtApp)); // also on the server, SSR resolves the directive
});
