import { push } from 'notivue';
import { ref } from '#imports';
import type { BvTriggerableEvent } from 'bootstrap-vue-next';
import { useModal } from 'bootstrap-vue-next';

export interface NotifyOptions {
  title?: string;
  message?: string;
  variant: 'success' | 'danger' | 'warning' | 'info';
}

export interface NotifyConfirmOptions extends NotifyOptions {
  cancelText?: string;
  confirmText?: string;
  onConfirm?: () => Promise<unknown> | unknown; // a promise keeps the modal open and busy; resolving false keeps it open after
}

export interface NotifyAlertOptions extends NotifyOptions {
  okText?: string;
}

export interface NotifyApi {
  alert(options: NotifyAlertOptions): void;
  confirm(options: NotifyConfirmOptions): void;
  toast(options: NotifyOptions): unknown;
}

export function useNotify(): NotifyApi {
  const $modal = useModal();

  function toast(options: NotifyOptions): unknown {
    const toastByVariant = {
      success: push.success,
      danger: push.error,
      warning: push.warning,
      info: push.info,
    } satisfies Record<NotifyOptions['variant'], typeof push.success>;

    return toastByVariant[options.variant]({
      title: options.title,
      message: options.message,
    });
  }

  function alert(options: NotifyAlertOptions): void {
    const instance = $modal.create({
      body: options.message,
      okOnly: true,
      okTitle: options.okText || 'OK',
      onHidden: () => void instance.destroy(), // one modal per call: never pile up hidden ones
      title: options.title || 'Alert',
    });

    instance.show();
  }

  function confirm(options: NotifyConfirmOptions): void {
    const setBusy = (busy: boolean) => (props.value = { ...props.value, busy, noCloseOnEsc: busy }); // disables both buttons

    // Writable ref, never a computed: create() keeps this same ref and show() writes modelValue into it
    const props = ref({
      body: options.message,
      busy: false,
      cancelTitle: options.cancelText || 'Cancel',
      cancelVariant: 'secondary' as const,
      noCloseOnEsc: false,
      okTitle: options.confirmText || 'OK',
      okVariant: options.variant || 'primary',
      onHidden: () => void instance.destroy(), // one modal per call: never pile up hidden ones
      onOk: (event: BvTriggerableEvent) => {
        const result = options.onConfirm?.();

        if (!(result instanceof Promise)) {
          return; // sync: closes right away
        }

        event.preventDefault();
        setBusy(true);

        result
          .then(value => value !== false && instance.hide('ok'))
          .finally(() => setBusy(false));
      },
      title: options.title || 'Confirm',
    });

    const instance = $modal.create(props);

    instance.show();
  }

  return { toast, alert, confirm };
}
