import React, { useEffect, useState } from "react";
import {
  Clock,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createCorporateEmailMailbox,
  deleteCorporateEmailMailbox,
  getCorporateEmailHostingOverview,
} from "@/services/chat.functions";
import type { WhatsAppChannelInstanceDTO } from "@/services/whatsapp-channel-instances.functions";
import type { QuickReplyItem } from "@/components/chat/QuickRepliesMenu";

interface ChatEmbeddedEmailPanelProps {
  storeId?: string;
}

export function ChatEmbeddedEmailPanel({ storeId }: ChatEmbeddedEmailPanelProps) {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [localPart, setLocalPart] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [departmentSlug, setDepartmentSlug] = useState("geral");
  const [saving, setSaving] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCorporateEmailHostingOverview({
        data: storeId ? { storeId } : undefined,
      });
      setOverview(res);
    } catch (err: any) {
      setError(err?.message || "Não foi possível carregar as caixas de e-mail.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [storeId]);

  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localPart.trim() || !displayName.trim()) {
      toast.error("Informe o prefixo da caixa e o nome de exibição.");
      return;
    }
    setSaving(true);
    try {
      await createCorporateEmailMailbox({
        data: {
          storeId,
          localPart: localPart.trim().toLowerCase(),
          displayName: displayName.trim(),
          departmentSlug: departmentSlug.trim() || "geral",
          quotaMb: 2048,
        },
      });
      setLocalPart("");
      setDisplayName("");
      toast.success("Caixa de e-mail corporativa criada!");
      await loadOverview();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar caixa de e-mail.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMailbox = async (mailboxId: string) => {
    try {
      await deleteCorporateEmailMailbox({ data: { storeId, mailboxId } });
      toast.success("Caixa removida com sucesso.");
      await loadOverview();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover caixa.");
    }
  };

  const mailboxes: any[] = Array.isArray(overview?.mailboxes) ? overview.mailboxes : [];
  const primaryDomain = overview?.config?.primary_domain || overview?.primaryDomain || "";

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-background">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Mail className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">E-mail Corporativo</h2>
              <p className="text-xs text-muted-foreground">
                Gerencie caixas de entrada da operação diretamente no ambiente do Chat.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={loadOverview}
              disabled={loading}
              className="h-11 min-h-11 gap-2 text-xs"
            >
              <RefreshCw className={`size-4 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} />
              <span>Atualizar</span>
            </Button>
            <Button asChild variant="outline" className="h-11 min-h-11 gap-2 text-xs">
              <a href="/workspace/configuracoes/integracoes" target="_blank" rel="noopener noreferrer">
                <span>DNS & SMTP</span>
                <ExternalLink className="size-3.5" />
              </a>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-primary" />
            <p className="text-xs">Carregando caixas de e-mail...</p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 space-y-3">
            <p className="text-sm font-semibold text-destructive">{error}</p>
            <Button type="button" variant="outline" onClick={loadOverview} className="h-11 min-h-11 text-xs">
              Tentar novamente
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateMailbox}
              className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-4 h-fit"
            >
              <div>
                <h3 className="text-sm font-semibold text-foreground">Nova Caixa Corporativa</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Domínio ativo: {primaryDomain || "Configuração padrão da unidade"}
                </p>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Endereço (usuário antes do @)</Label>
                <Input
                  value={localPart}
                  onChange={(e) => setLocalPart(e.target.value)}
                  placeholder="ex: reservas, atendimento, financeiro"
                  className="h-11"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Nome de Exibição</Label>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ex: Reservas & Atendimento"
                  className="h-11"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Setor / Fila</Label>
                <Input
                  value={departmentSlug}
                  onChange={(e) => setDepartmentSlug(e.target.value)}
                  placeholder="geral, vendas, suporte"
                  className="h-11"
                />
              </div>
              <Button type="submit" disabled={saving} className="w-full h-11 min-h-11 gap-2 text-xs font-semibold">
                {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
                <span>Criar Caixa de E-mail</span>
              </Button>
            </form>

            <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  Caixas Configuradas ({mailboxes.length})
                </h3>
                <Badge variant="secondary" className="text-xs">
                  {overview?.config?.provider || "SMTP / IMAP"}
                </Badge>
              </div>

              {mailboxes.length === 0 ? (
                <div className="py-10 text-center space-y-2 rounded-lg border border-dashed border-border">
                  <Mail className="size-6 mx-auto text-muted-foreground" />
                  <p className="text-xs font-medium text-foreground">Nenhuma caixa cadastrada</p>
                  <p className="text-xs text-muted-foreground">
                    Crie sua primeira caixa corporativa ao lado para receber e responder mensagens.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {mailboxes.map((mb) => (
                    <div
                      key={mb.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/70 p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {mb.email || `${mb.local_part}@${mb.domain || primaryDomain}`}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {mb.display_name || "Sem rótulo"} · Setor: {mb.department_slug || "geral"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteMailbox(mb.id)}
                        aria-label="Remover caixa de e-mail"
                        className="size-11 text-destructive hover:bg-destructive/10 shrink-0"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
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
                ? "Canais WhatsApp"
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
                    Canais WhatsApp ({whatsappInstances.length})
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
