import React from "react";
import {
  Clock,
  ExternalLink,
  MessageSquare,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CorporateEmailWorkspace } from "@/components/email/CorporateEmailWorkspace";
import type { WhatsAppChannelInstanceDTO } from "@/services/whatsapp-channel-instances.functions";
import type { QuickReplyItem } from "@/components/chat/QuickRepliesMenu";

interface ChatEmbeddedEmailPanelProps {
  storeId?: string;
}

export function ChatEmbeddedEmailPanel({ storeId }: ChatEmbeddedEmailPanelProps) {
  return <CorporateEmailWorkspace storeId={storeId} />;
}

interface ChatEmbeddedSettingsPanelProps {
  whatsappInstances: WhatsAppChannelInstanceDTO[];
  quickReplies: QuickReplyItem[];
  chatDepartments?: Array<{ id?: string; slug: string; name: string; sla_minutes?: number | null }>;
  focusSection?: "all" | "channels" | "queues";
  onOpenQuickAnswersModal: () => void;
}

export function ChatEmbeddedSettingsPanel({
  whatsappInstances,
  quickReplies,
  chatDepartments = [],
  focusSection = "all",
  onOpenQuickAnswersModal,
}: ChatEmbeddedSettingsPanelProps) {
  const showChannels = focusSection === "all" || focusSection === "channels";
  const showQueues = focusSection === "all" || focusSection === "queues";

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-background">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Settings className="size-5" />
            </div>
            <h2 className="text-base font-semibold text-foreground">
              {focusSection === "channels"
                ? "Canais"
                : focusSection === "queues"
                  ? "Filas de Atendimento"
                  : "Configurações do Chat"}
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {showChannels && (
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="size-4 text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Canais ({whatsappInstances.length})
                  </h3>
                </div>
                <Button asChild variant="outline" size="sm" className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs gap-1">
                  <a href="/workspace/atendimento/whatsapp" target="_blank" rel="noopener noreferrer">
                    <span>Gerenciar</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
              </div>
              {whatsappInstances.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Nenhuma instância WhatsApp conectada.
                </p>
              ) : (
                <div className="divide-y divide-border/50">
                  {whatsappInstances.map((inst) => (
                    <div
                      key={inst.id}
                      className="flex items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">
                          {inst.display_name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {inst.display_phone_number ||
                            (inst.provider === "meta_cloud_api" ? "Meta Cloud Oficial" : "WhatsApp Web")}
                        </p>
                      </div>
                      <Badge variant={inst.status === "connected" ? "default" : "secondary"} className="text-xs shrink-0">
                        {inst.status === "connected"
                          ? "Conectado"
                          : inst.status === "pending"
                            ? "Aguardando QR"
                            : inst.status === "revoked"
                              ? "Sessão Revogada"
                              : inst.status === "degraded"
                                ? "Oscilação"
                                : inst.status === "error"
                                  ? "Requer Atenção"
                                  : "Desconectado"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {showQueues && (
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="size-4 text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Filas ({chatDepartments.length})
                  </h3>
                </div>
                <Button asChild variant="outline" size="sm" className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs gap-1">
                  <a href="/workspace/atendimento/filas" target="_blank" rel="noopener noreferrer">
                    <span>Gerenciar</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
              </div>
              {chatDepartments.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Nenhuma fila personalizada cadastrada.
                </p>
              ) : (
                <div className="divide-y divide-border/50">
                  {chatDepartments.map((dept) => (
                    <div
                      key={dept.id || dept.slug}
                      className="flex items-center justify-between gap-2 py-3"
                    >
                      <span className="text-xs font-semibold text-foreground truncate">
                        {dept.name}
                      </span>
                      <Badge variant="outline" className="text-xs font-mono shrink-0">
                        SLA {dept.sla_minutes || 15} min
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {focusSection === "all" && (
            <div className="md:col-span-2 rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="size-4 text-primary" />
                  <h3 className="text-sm font-semibold text-foreground">
                    Respostas Rápidas ({quickReplies.length})
                  </h3>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onOpenQuickAnswersModal}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
                >
                  Editar Atalhos
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-border/60">
                <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg justify-between text-xs">
                  <a href="/workspace/atendimento/horarios" target="_blank" rel="noopener noreferrer">
                    <span className="flex items-center gap-2"><Clock className="size-4" />Horários</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
                <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg justify-between text-xs">
                  <a href="/workspace/atendimento/filas" target="_blank" rel="noopener noreferrer">
                    <span className="flex items-center gap-2"><Users className="size-4" />Filas</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
                <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg justify-between text-xs">
                  <a href="/workspace/atendimento/atendentes" target="_blank" rel="noopener noreferrer">
                    <span className="flex items-center gap-2"><ShieldCheck className="size-4" />Atendentes</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
                <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg justify-between text-xs">
                  <a href="/workspace/whatsapp/automacoes" target="_blank" rel="noopener noreferrer">
                    <span className="flex items-center gap-2"><MessageSquare className="size-4" />Automações</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
