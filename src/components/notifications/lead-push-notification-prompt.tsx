import React, { useState, useEffect } from "react";
import { Bell, BellRing, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { savePushSubscription } from "@/services/notifications-push.functions";
import { toast } from "sonner";

interface LeadPushNotificationPromptProps {
  storeId?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function bufferToBase64(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function activateRealWebPushSubscription(options: {
  storeId?: string;
  vapidPublicKey?: string;
  onPermissionChange?: (perm: NotificationPermission) => void;
}): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    toast.error("Notificações não são suportadas por este navegador.");
    return { ok: false, reason: "notification_unsupported" };
  }

  const perm = await Notification.requestPermission();
  options.onPermissionChange?.(perm);

  if (perm !== "granted") {
    toast.info("Permissão de notificações não foi concedida.");
    return { ok: false, reason: "permission_not_granted" };
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    toast.error("Push Web nativo indisponível neste navegador (sem Service Worker / PushManager).");
    return { ok: false, reason: "push_manager_unsupported" };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const key = String(options.vapidPublicKey ?? (import.meta as any)?.env?.VITE_VAPID_PUBLIC_KEY ?? "").trim();
    if (!key) {
      toast.error("Push Web real indisponível: configure a chave VAPID pública para ativar alertas nativos.");
      return { ok: false, reason: "missing_vapid_key" };
    }
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
    });
  }

  const pushEndpoint = sub?.endpoint || "";
  const p256dh = bufferToBase64(sub?.getKey("p256dh") || null);
  const auth = bufferToBase64(sub?.getKey("auth") || null);

  if (!pushEndpoint || !p256dh || !auth) {
    toast.error("Não foi possível obter chaves criptográficas reais de inscrição Web Push.");
    return { ok: false, reason: "invalid_subscription_keys" };
  }

  await savePushSubscription({
    data: {
      storeId: options.storeId,
      endpoint: pushEndpoint,
      p256dh,
      auth,
      deviceLabel: navigator.userAgent.includes("Mobile") ? "Celular / Mobile" : "Computador / Desktop",
    },
  });

  toast.success("Notificações instantâneas ativadas com sucesso!");
  return { ok: true };
}

export function LeadPushNotificationPrompt({ storeId }: LeadPushNotificationPromptProps) {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isRegistering, setIsRegistering] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
    }
  }, []);

  const handleEnablePush = async () => {
    setIsRegistering(true);
    try {
      await activateRealWebPushSubscription({
        storeId,
        onPermissionChange: setPermission,
      });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao ativar notificações.");
    } finally {
      setIsRegistering(false);
    }
  };

  if (dismissed || permission === "denied") return null;

  if (permission === "granted") {
    return (
      <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs">
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <BellRing className="size-4" />
          </div>
          <div>
            <p className="font-bold text-foreground">Alertas Instantâneos Ativos</p>
            <p className="text-2xs text-muted-foreground">
              Você será avisado no celular/desktop a cada novo cliente ou pedido.
            </p>
          </div>
        </div>
        <Badge variant="outline" className="text-2xs font-bold border-emerald-500/40 text-emerald-600 bg-emerald-500/5">
          Conectado
        </Badge>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-lg bg-card border border-border/60 shadow-xs gap-3">
      <div className="flex items-start gap-3">
        <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-1">
          <Bell className="size-4.5" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="font-bold text-xs sm:text-sm text-foreground">
              Receber Notificações de Novos Leads
            </h4>
            <Badge variant="outline" className="text-3xs font-bold border-primary/30 text-primary bg-primary/5">
              Recomendado
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Seja avisado com som na tela no exato momento em que um comprador clicar em "Reservar" ou enviar proposta.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setDismissed(true)}
          className="h-9 px-3 text-xs text-muted-foreground rounded-lg min-h-11 sm:min-h-0"
        >
          Agora Não
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleEnablePush}
          disabled={isRegistering}
          className="h-9 px-4 text-xs font-bold rounded-lg bg-foreground text-background hover:bg-foreground/90  min-h-11 sm:min-h-0"
        >
          {isRegistering ? "Ativando..." : "Ativar Alertas"}
        </Button>
      </div>
    </div>
  );
}
