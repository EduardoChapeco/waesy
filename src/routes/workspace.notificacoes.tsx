import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, BellRing, CheckCheck, ShoppingBag, MessageCircle, AlertTriangle, Info, CheckCircle2, ExternalLink, ShieldCheck, Sliders, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AtendimentoSubmoduleHeader } from "@/components/atendimento/AtendimentoSubmoduleHeader";
import { ErrorState } from "@/components/state/states";
import { SegmentedControl } from "@/design-system/components/segmented-control";
import { listUserNotifications, markNotificationAsRead, markAllNotificationsAsRead, type NotificationItemDTO } from "@/services/notifications.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { playMessageChime, isSoundMuted, setSoundMuted } from "@/lib/audio-chimes";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/workspace/notificacoes")({
  head: () => ({
    meta: [{ title: "Notificações | Workspace Waesy" }],
  }),
  loader: async ({ context }) => {
    try {
      const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
      const storeId = store?.id || null;
      const data = await listUserNotifications({
        data: { limit: 50, scope: "workspace", storeId },
      });
      return { initialNotifications: data, storeId };
    } catch (err: any) {
      console.error("[loader:workspace.notificacoes] error:", err);
      return { initialNotifications: [], storeId: null as string | null };
    }
  },
  component: WorkspaceNotificationsPage,
});

export default function WorkspaceNotificationsPage() {
  const { initialNotifications, storeId } = Route.useLoaderData();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notificationsQueryKey = ["workspace-notifications-list", storeId || "none"];

  const [activeFilter, setActiveFilter] = useState<"all" | "order" | "interaction" | "system">("all");
  const [pushPermission, setPushPermission] = useState<NotificationPermission>("default");
  const [soundMuted, setSoundMutedState] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSoundMutedState(isSoundMuted());
      if ("Notification" in window) {
        setPushPermission(Notification.permission);
      }
    }
  }, []);

  const { data: notifications = initialNotifications, isError: isNotificationsError, error: notificationsError, refetch: refetchNotifications } = useQuery({
    queryKey: notificationsQueryKey,
    queryFn: () => listUserNotifications({ data: { limit: 50, scope: "workspace", storeId } }),
    initialData: initialNotifications,
  });

  const markAsReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      markNotificationAsRead({ data: { notificationId, scope: "workspace", storeId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
      queryClient.invalidateQueries({ queryKey: ["workspace-notifications-bell"] });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: () => markAllNotificationsAsRead({ data: { scope: "workspace", storeId } }),
    onSuccess: () => {
      toast.success("Todas as notificações desta loja foram marcadas como lidas!");
      queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
      queryClient.invalidateQueries({ queryKey: ["workspace-notifications-bell"] });
    },
    onError: () => {
      toast.error("Erro ao marcar notificações como lidas.");
    },
  });

  const handleRequestPush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.error("Notificações no navegador não são suportadas neste dispositivo.");
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm === "granted") {
        toast.success("Notificações no navegador ativadas!");
        new Notification("Waesy Workspace", {
          body: "As notificações em tempo real estão ativas no seu dispositivo!",
          icon: "/favicon.ico",
        });
        playMessageChime();
      } else {
        toast.error("Permissão de notificação negada pelo navegador.");
      }
    } catch (e: any) {
      toast.error("Erro ao solicitar permissão de notificações.");
    }
  };

  const handleTestNotification = () => {
    if (pushPermission === "granted") {
      new Notification("Waesy Workspace", {
        body: "Verificação de alerta local concluída neste navegador.",
        icon: "/favicon.ico",
      });
      playMessageChime();
      toast.success("Verificação de alerta enviada!");
    } else {
      handleRequestPush();
    }
  };

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setSoundMutedState(next);
    if (!next) {
      playMessageChime();
      toast.success("Alertas sonoros ativados.");
    } else {
      toast.info("Alertas sonoros silenciados.");
    }
  };

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n: NotificationItemDTO) => {
      if (activeFilter === "all") return true;
      if (activeFilter === "order") return n.type === "order";
      if (activeFilter === "interaction") return n.type === "interaction" || n.type === "new_lead";
      if (activeFilter === "system") return n.type === "system" || n.type === "opportunity";
      return true;
    });
  }, [notifications, activeFilter]);

  const unreadCount = notifications.filter((n: NotificationItemDTO) => !n.isRead).length;

  return (
    <div className="w-full px-0 sm:px-4 space-y-6">
      <AtendimentoSubmoduleHeader
        activeKey="notificacoes"
        title={unreadCount > 0 ? `Notificações (${unreadCount})` : "Notificações"}
        showPrimaryChatCta={false}
        rightSlot={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleSound}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs gap-2"
              title={soundMuted ? "Ativar som de alertas" : "Silenciar som de alertas"}
            >
              {soundMuted ? (
                <VolumeX className="size-4 text-muted-foreground" />
              ) : (
                <Volume2 className="size-4 text-emerald-500" />
              )}
              <span className="hidden sm:inline">{soundMuted ? "Mudo" : "Sons Ativos"}</span>
            </Button>

            {unreadCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => markAllAsReadMutation.mutate()}
                disabled={markAllAsReadMutation.isPending}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs gap-2"
              >
                <CheckCheck className="size-4" />
                <span>Marcar Lidas</span>
              </Button>
            )}
          </>
        }
      />

      {isNotificationsError && (
        <ErrorState
          title="Falha ao carregar notificações"
          description={notificationsError instanceof Error ? notificationsError.message : "Não foi possível atualizar a caixa de notificações."}
          onRetry={() => void refetchNotifications()}
        />
      )}

      {/* Banner de Status Web Push */}
      <div className="bg-card border border-border/60 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-muted text-foreground">
            <BellRing className="size-5 text-primary" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Alertas no Navegador
            </h2>
            {pushPermission === "granted" ? (
              <Badge variant="outline" className="text-xs border-emerald-500/40 text-emerald-600 bg-emerald-500/10">
                Ativas
              </Badge>
            ) : pushPermission === "denied" ? (
              <Badge variant="outline" className="text-xs border-rose-500/40 text-rose-600 bg-rose-500/10">
                Bloqueadas
              </Badge>
            ) : (
              <Badge variant="secondary" className="text-xs">
                Desativadas
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {pushPermission === "granted" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestNotification}
              className="rounded-lg h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs px-4 gap-2"
            >
              <span>Testar Alerta</span>
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={handleRequestPush}
              className="rounded-lg h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs px-4 gap-2"
            >
              <span>Ativar Alertas</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filtros por Categoria */}
      <div className="waesy-tab-strip">
        <SegmentedControl
          size="sm"
          value={activeFilter}
          onChange={(next) => setActiveFilter(next as "all" | "order" | "interaction" | "system")}
          options={[
            { id: "all", label: `Todas (${notifications.length})` },
            { id: "order", label: `Pedidos (${notifications.filter((n: any) => n.type === "order").length})` },
            { id: "interaction", label: `Atendimento (${notifications.filter((n: any) => n.type === "interaction" || n.type === "new_lead").length})` },
            {
              id: "system",
              label: `Sistema (${notifications.filter((n: any) => n.type === "system" || n.type === "opportunity").length})`,
            },
          ]}
        />
      </div>

      {/* Lista de Notificações */}
      <div className="space-y-3">
        {filteredNotifications.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-12 text-center bg-card">
            <Bell className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-30" />
            <h3 className="text-sm font-semibold text-foreground">Nenhuma notificação por aqui</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              Quando novos pedidos, mensagens ou avisos forem gerados para a sua loja, eles aparecerão nesta lista.
            </p>
          </div>
        ) : (
          filteredNotifications.map((notif: NotificationItemDTO) => (
            <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
              key={notif.id}
              onClick={() => {
                if (!notif.isRead) markAsReadMutation.mutate(notif.id);
                if (notif.linkUrl) navigate({ to: notif.linkUrl as any });
              }}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "group relative bg-card border rounded-lg p-4.5 transition-colors duration-200 cursor-pointer flex items-start gap-4",
                !notif.isRead
                  ? "border-primary/40 bg-primary/2 hover:border-primary/60 shadow-2xs"
                  : "border-border/60 hover:border-border hover:bg-muted/20"
              )}
            >
              {/* Ícone por Tipo */}
              <div
                className={cn(
                  "p-3 rounded-lg shrink-0 mt-1",
                  notif.type === "order"
                    ? "bg-emerald-500/10 text-emerald-600"
                    : notif.type === "interaction"
                    ? "bg-blue-500/10 text-blue-600"
                    : notif.type === "opportunity"
                    ? "bg-purple-500/10 text-purple-600"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {notif.type === "order" ? (
                  <ShoppingBag className="w-4 h-4" />
                ) : notif.type === "interaction" ? (
                  <MessageCircle className="w-4 h-4" />
                ) : notif.type === "opportunity" ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Info className="w-4 h-4" />
                )}
              </div>

              {/* Conteúdo */}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className={cn("text-sm tracking-tight truncate", !notif.isRead ? "font-semibold text-foreground" : "font-medium text-foreground/80")}>
                    {notif.title}
                  </h4>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {new Date(notif.createdAt).toLocaleDateString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                  {notif.message}
                </p>

                {notif.linkUrl && (
                  <div className="pt-1 flex items-center gap-1 text-xs text-primary font-medium">
                    <span>Ver detalhes</span>
                    <ExternalLink className="w-3 h-3" />
                  </div>
                )}
              </div>

              {/* Ponto indicador de não lida */}
              {!notif.isRead && (
                <div className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 self-center" />
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
