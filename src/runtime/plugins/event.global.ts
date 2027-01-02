import type { ObjectDirective, VNode } from 'vue';
import type { NuxtApp } from '#app';
import { defineNuxtPlugin } from '#app'; // from #imports the plugin type cannot be emitted in the .d.ts
import type { EventProperties } from '../composables/useEvent';
import { useEvent } from '../composables/useEvent';
import { useLogger } from '../composables/useLogger';

export type EventDirective = ObjectDirective<HTMLElement, EventProperties | undefined, string, string>;

const logger = useLogger('event');

const ATTRIBUTE = 'data-event';
const CONTROLS = 'a, button, input, select, textarea';
const DISABLED = '.disabled, :disabled, [aria-disabled="true"]'; // a disabled BLink still receives the click

function writeAttributes(el: HTMLElement, events: Map<string, EventProperties>) { // data-event="name", data-event-placement="...": selectors for the E2E
  el.getAttributeNames()
    .filter(name => name.startsWith(ATTRIBUTE))
    .forEach(name => el.removeAttribute(name));

  if (!events.size) {
    return;
  }

  el.setAttribute(ATTRIBUTE, [...events.keys()].join(' ')); // several events: [data-event~="name"]

  Object.entries(Object.assign({}, ...events.values()) as EventProperties)
    .filter(([, value]) => ['boolean', 'number', 'string'].includes(typeof value))
    .forEach(([key, value]) => el.setAttribute(`${ATTRIBUTE}-${key.replace(/[^a-z0-9]+/gi, '-')}`, String(value))); // any key makes a valid attribute
}

function isRepeatedByLabel(el: HTMLElement, target: Element) { // the browser clicks the control of a label again: only that second click counts
  const label = target.closest('label');
  const control = label?.control;

  if (!control || !el.contains(control)) {
    return false; // the second click never reaches this element
  }

  return !label.contains(target.closest(CONTROLS)); // a click on a control inside the label is not repeated
}

function createEventDirective(nuxtApp: NuxtApp): EventDirective {
  const { sendEvent } = useEvent(nuxtApp);
  const elements = new WeakMap<HTMLElement, Map<string, EventProperties>>(); // events of each element, read on click

  function listen(el: HTMLElement) { // one listener per element, however many v-event it has
    el.addEventListener('click', ({ target }) => {
      if (el.matches(DISABLED) || isRepeatedByLabel(el, target as Element)) {
        return;
      }

      elements.get(el)?.forEach((properties, name) => sendEvent(name, properties));
    });
  }

  function setEvents(el: HTMLElement, { dirs }: VNode) { // every v-event of the element at once, never empty in between
    const events = new Map<string, EventProperties>();

    dirs?.filter(({ dir }) => dir === directive).forEach(({ arg, value }) => {
      if (!arg) {
        return logger.warn('v-event needs a name: v-event:[EVENT.name]', { tag: el.localName, text: el.textContent?.trim().slice(0, 100) }); // loud, not fatal
      }

      events.set(arg, value ?? {});
    });

    if (!elements.has(el)) {
      listen(el);
    }

    elements.set(el, events);
    writeAttributes(el, events);
  }

  const directive: EventDirective = { // nothing on the server: data-event on the page means the click is already listened to
    created: (el, _binding, vnode) => setEvents(el, vnode),
    beforeUpdate: (el, _binding, vnode) => setEvents(el, vnode), // not updated: Vue delays it while a page is loading
  };

  return directive;
}

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('event', createEventDirective(nuxtApp as NuxtApp)); // also on the server, SSR resolves the directive
});
