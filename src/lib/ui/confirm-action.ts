import { toast } from "sonner";

/**
 * Substitui `window.confirm()` nativo bloqueante (proibido por B.8) por confirmação
 * não-bloqueante via toast canônico (Sonner) com ação explícita e cancelamento.
 */
export function confirmActionToast(
  message: string,
  onConfirm: () => void | Promise<void>,
  options?: { confirmLabel?: string; cancelLabel?: string; duration?: number },
): void {
  toast(message, {
    duration: options?.duration ?? 8000,
    action: {
      label: options?.confirmLabel ?? "Confirmar",
      onClick: () => {
        void onConfirm();
      },
    },
    cancel: {
      label: options?.cancelLabel ?? "Cancelar",
      onClick: () => {},
    },
  });
}
