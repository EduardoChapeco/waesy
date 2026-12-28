import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  MessageSquare,
  UserCheck,
  Search,
  Clock,
  ExternalLink,
  RefreshCw,
  Phone,
  CheckCircle2,
  Kanban,
  Bell,
  Pencil,
  GitMerge,
  AlertTriangle,
  Mail,
  AtSign,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  listWhatsAppLeads,
  claimWhatsAppLead,
  updateLeadStatus,
  updateAndDeduplicateLeadContact,
  mergeOmnichannelLeads,
  cleanupTeamAndDuplicateLeadsInStore,
  archiveLead,
} from "@/services/crm.functions";
import { formatDateTime } from "@/lib/datetime";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { toast } from "sonner";

type StatusFilter = "all" | "new" | "claimed" | "unlinked";
type ChannelFilter = "all" | "whatsapp" | "instagram" | "messenger" | "ads" | "email" | "site";

const CHANNEL_OPTIONS: Array<{ id: ChannelFilter; label: string }> = [
  { id: "all", label: "Todos canais" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "instagram", label: "Instagram" },
  { id: "messenger", label: "Messenger" },
  { id: "ads", label: "Anúncios" },
  { id: "email", label: "E-mail" },
  { id: "site", label: "Site" },
];

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  ads: "Anúncios",
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
  email: "E-mail",
  site: "Site",
};

function LeadAvatar({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = String(name || "C").trim().charAt(0).toUpperCase() || "C";

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        className="size-11 rounded-full object-cover shrink-0 border border-border/60 bg-muted"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="size-11 rounded-full shrink-0 border border-border/60 bg-muted flex items-center justify-center text-sm font-semibold text-foreground"
    >
      {initial}
    </div>
  );
}

export function WhatsAppLeadsInbox() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");

  const [editingLead, setEditingLead] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editIgUsername, setEditIgUsername] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [collisionCandidate, setCollisionCandidate] = useState<any | null>(null);

  const [mergeSourceLead, setMergeSourceLead] = useState<any | null>(null);
  const [mergeTargetLead, setMergeTargetLead] = useState<any | null>(null);
  const [mergeSearch, setMergeSearch] = useState("");
  const [pendingLeadId, setPendingLeadId] = useState<string | null>(null);

  const {
    data: leads = [],
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["workspace-whatsapp-leads", statusFilter, channelFilter, search],
    queryFn: () =>
      listWhatsAppLeads({
        data: {
          status: statusFilter,
          channel: channelFilter,
          search: search.trim() || undefined,
        },
      }),
  });

  const duplicateCount = useMemo(
    () => leads.filter((l: any) => Number(l.duplicate_candidates_count || 0) > 0).length,
    [leads],
  );

  const invalidateLeadQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace-whatsapp-leads"] });
    queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
    queryClient.invalidateQueries({ queryKey: ["leads"] });
    queryClient.invalidateQueries({ queryKey: ["workspace-crm-lead-stats"] });
  };

  const claimMutation = useMutation({
    mutationFn: (leadId: string) => {
      setPendingLeadId(leadId);
      return claimWhatsAppLead({ data: { leadId } });
    },
    onSuccess: () => {
      toast.success("Lead assumido com sucesso.");
      invalidateLeadQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao assumir lead.");
    },
    onSettled: () => setPendingLeadId(null),
  });

  const qualifyMutation = useMutation({
    mutationFn: (leadId: string) => {
      setPendingLeadId(leadId);
      return updateLeadStatus({ data: { leadId, status: "qualified" } });
    },
    onSuccess: () => {
      toast.success("Lead qualificado com sucesso.");
      invalidateLeadQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao qualificar lead.");
    },
    onSettled: () => setPendingLeadId(null),
  });

  const cleanupDuplicatesMutation = useMutation({
    mutationFn: () => cleanupTeamAndDuplicateLeadsInStore(),
    onSuccess: (res: any) => {
      toast.success(
        `Higienização concluída: ${res?.mergedDuplicatesCount || 0} duplicados mesclados e ${res?.suppressedTeamCount || 0} contatos internos arquivados.`,
      );
      invalidateLeadQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao higienizar leads duplicados.");
    },
  });

  const ignoreMutation = useMutation({
    mutationFn: (leadId: string) => {
      setPendingLeadId(leadId);
      return archiveLead({
        data: {
          leadId,
          scope: "internal_team",
          reason: "Ignorado na Entrada Omnichannel",
          suppressContactCapture: true,
        },
      });
    },
    onSuccess: () => {
      toast.success("Contato ignorado e suprimido de novas capturas.");
      invalidateLeadQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao ignorar contato.");
    },
    onSettled: () => setPendingLeadId(null),
  });

  const saveContactMutation = useMutation({
    mutationFn: (confirmMergeOnCollision: boolean) =>
      updateAndDeduplicateLeadContact({
        data: {
          leadId: editingLead.id,
          fullName: editName.trim(),
          phone: editPhone.trim() || null,
          email: editEmail.trim() || null,
          instagramUsername: editIgUsername.trim() || null,
          notes: editNotes.trim() || null,
          confirmMergeOnCollision,
        },
      }),
    onSuccess: (res: any) => {
      if (res?.status === "collision_detected" && res.conflictingLead) {
        setCollisionCandidate(res.conflictingLead);
        return;
      }
      toast.success(res?.status === "merged" ? "Leads mesclados sem duplicidade." : "Contato atualizado com sucesso.");
      setEditingLead(null);
      setCollisionCandidate(null);
      invalidateLeadQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível salvar o contato.");
    },
  });

  const mergeMutation = useMutation({
    mutationFn: ({ sourceLeadId, targetLeadId }: { sourceLeadId: string; targetLeadId: string }) =>
      mergeOmnichannelLeads({ data: { sourceLeadId, targetLeadId } }),
    onSuccess: () => {
      toast.success("Leads vinculados e histórico consolidado.");
      setMergeSourceLead(null);
      setMergeTargetLead(null);
      setMergeSearch("");
      invalidateLeadQueries();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível mesclar os leads.");
    },
  });

  const openEditDialog = (lead: any) => {
    setEditingLead(lead);
    setEditName(lead.name || "");
    setEditPhone(lead.phone || "");
    setEditEmail(lead.email || "");
    setEditIgUsername(lead.instagram_username || "");
    setEditNotes(lead.notes || "");
    setCollisionCandidate(null);
  };

  const handleOpenWhatsApp = (phone: string, name: string) => {
    const cleanPhone = String(phone || "").replace(/\D/g, "");
    if (!cleanPhone) {
      toast.error("Telefone inválido ou ausente. Use Corrigir para informar o número.");
      return;
    }
    const waPhone = cleanPhone.startsWith("55") && cleanPhone.length >= 12 ? cleanPhone : `55${cleanPhone}`;
    const message = encodeURIComponent(`Olá, ${name}! Sou da equipe de atendimento. Como posso te ajudar hoje?`);
    window.open(`https://wa.me/${waPhone}?text=${message}`, "_blank", "noopener,noreferrer");
  };

  const mergeCandidates = useMemo(() => {
    if (!mergeSourceLead) return [];
    const q = mergeSearch.trim().toLowerCase();
    const priorityIds = new Set<string>(mergeSourceLead.duplicate_candidate_ids || []);
    return leads
      .filter((l: any) => l.id !== mergeSourceLead.id)
      .filter((l: any) => {
        if (!q) return true;
        return [l.name, l.phone, l.email, l.instagram_username]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a: any, b: any) => {
        const aPrio = priorityIds.has(a.id) ? 1 : 0;
        const bPrio = priorityIds.has(b.id) ? 1 : 0;
        return bPrio - aPrio;
      })
      .slice(0, 12);
  }, [leads, mergeSourceLead, mergeSearch]);

  return (
    <div className="space-y-4">
      {/* ── Barra de Filtros, Canais e Busca ── */}
      <div className="flex flex-col gap-3 bg-card p-4 rounded-2xl border border-border/60">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, telefone, @instagram, e-mail ou mensagem..."
              className="pl-9 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "new", label: "Novos" },
                  { id: "claimed", label: "Em Atendimento" },
                  { id: "unlinked", label: "Sem Telefone" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-11 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden ${
                    statusFilter === tab.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isLoading || isRefetching}
              className="min-h-11 px-3 rounded-xl gap-2 cursor-pointer text-xs focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
            >
              <RefreshCw className={`size-3.5 ${isRefetching ? "animate-spin motion-reduce:animate-none" : ""}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </Button>
          </div>
        </div>

        {/* Filtros por Canal Omnichannel */}
        <div className="waesy-tab-strip flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {CHANNEL_OPTIONS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              aria-pressed={channelFilter === ch.id}
              onClick={() => setChannelFilter(ch.id)}
              className={`min-h-11 px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden ${
                channelFilter === ch.id
                  ? "bg-muted text-foreground border-border font-semibold"
                  : "bg-transparent text-muted-foreground border-border/60 hover:text-foreground"
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Radar de Duplicados ── */}
      {duplicateCount > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-warning/10 border border-warning/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="size-5 text-warning-strong shrink-0 mt-1" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {duplicateCount} {duplicateCount === 1 ? "lead com possível duplicidade" : "leads com possível duplicidade"} detectado(s)
              </p>
              <p className="text-xs text-muted-foreground">
                Consolide contatos repetidos por telefone, e-mail ou canais sociais para manter o histórico unificado.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={cleanupDuplicatesMutation.isPending}
            onClick={() => cleanupDuplicatesMutation.mutate()}
            className="min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
          >
            <GitMerge className="size-4" />
            <span>{cleanupDuplicatesMutation.isPending ? "Higienizando..." : "Higienizar Duplicados"}</span>
          </Button>
        </div>
      )}

      {/* ── Lista de Leads Omnichannel ── */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-card rounded-2xl border border-border/60 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          title="Erro ao carregar entrada omnichannel"
          description="Não foi possível consultar os leads ativos. Tente atualizar."
          onRetry={() => refetch()}
        />
      ) : leads.length === 0 ? (
        <EmptyState
          title="Nenhum lead encontrado"
          description="Novas conversas de WhatsApp, Instagram, Messenger, Anúncios e Formulários aparecem aqui automaticamente."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {leads.map((lead: any) => {
            const hasPhone = Boolean(lead.canonical_phone_key || String(lead.phone || "").replace(/\D/g, "").length >= 8);
            const hasDuplicates = Number(lead.duplicate_candidates_count || 0) > 0;

            return (
              <Card
                key={lead.id}
                className="p-4 rounded-2xl bg-card border border-border/60 hover:border-border transition-colors flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1 w-full">
                  <LeadAvatar name={lead.name} avatarUrl={lead.avatar_url} />

                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-foreground text-sm break-words whitespace-normal leading-tight">
                        {lead.name}
                      </span>
                      <Badge
                        variant={lead.status === "new" ? "default" : "secondary"}
                        className="text-xs font-mono py-0 px-2 rounded-md"
                      >
                        {lead.status === "new" ? "Novo" : "Em atendimento"}
                      </Badge>
                      {(Array.isArray(lead.channels_linked) ? lead.channels_linked : [lead.primary_channel]).map(
                        (ch: string) => (
                          <Badge key={ch} variant="outline" className="text-xs py-0 px-2 rounded-md">
                            {CHANNEL_LABELS[ch] || ch}
                          </Badge>
                        ),
                      )}
                      {hasDuplicates && (
                        <Badge variant="outline" className="text-xs py-0 px-2 rounded-md border-warning/40 text-warning-strong">
                          Possível duplicado ({lead.duplicate_candidates_count})
                        </Badge>
                      )}
                      {lead.buying_stage_label && (
                        <Badge variant="outline" className="text-xs font-mono py-0 px-2 rounded-md border-primary/30 text-primary">
                          {lead.buying_stage_label}
                          {typeof lead.propensity_score === "number" ? ` · ${lead.propensity_score}` : ""}
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
                      {lead.phone ? (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="size-3 shrink-0" />
                          {lead.phone}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-warning-strong font-medium">
                          <Phone className="size-3 shrink-0" />
                          Sem telefone vinculado
                        </span>
                      )}
                      {lead.instagram_username && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <AtSign className="size-3 shrink-0" />
                          {lead.instagram_username}
                        </span>
                      )}
                      {lead.email && (
                        <span className="inline-flex items-center gap-1 break-all">
                          <Mail className="size-3 shrink-0" />
                          {lead.email}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="size-3 shrink-0" />
                        {formatDateTime(lead.last_message_at || lead.created_at)}
                      </span>
                    </div>

                    {lead.lead_source_detail && (
                      <p className="text-xs text-muted-foreground break-words whitespace-normal">
                        Origem: {lead.lead_source_detail}
                      </p>
                    )}

                    {Array.isArray(lead.tags) && lead.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        {lead.tags.slice(0, 4).map((t: string) => (
                          <span
                            key={t}
                            className="text-3xs font-semibold px-2 py-1 rounded-md bg-muted/60 border border-border/70 text-muted-foreground"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    {lead.follow_up_at && (
                      <div className="pt-1">
                        <span className="text-3xs font-mono font-bold px-2 py-1 rounded-md bg-warning/10 text-warning-strong border border-warning/30 inline-flex items-center gap-1">
                          <Bell className="size-3 shrink-0" />
                          <span>Agendado: {formatIsoDatePtBr(lead.follow_up_at)}</span>
                        </span>
                      </div>
                    )}

                    {(lead.last_message_text || lead.notes) && (
                      <p className="text-xs text-muted-foreground line-clamp-2 bg-muted/40 p-2 rounded-xl mt-1">
                        {lead.last_message_text || lead.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full lg:w-auto shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-border/40 flex-wrap">
                  {lead.status === "new" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => claimMutation.mutate(lead.id)}
                      disabled={pendingLeadId === lead.id}
                      className="min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                    >
                      <UserCheck className="size-3.5 text-primary" />
                      <span>{pendingLeadId === lead.id && claimMutation.isPending ? "Assumindo..." : "Assumir"}</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => qualifyMutation.mutate(lead.id)}
                    disabled={pendingLeadId === lead.id}
                    className="min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                  >
                    <CheckCircle2 className="size-3.5 text-primary" />
                    <span>{pendingLeadId === lead.id && qualifyMutation.isPending ? "Qualificando..." : "Qualificar"}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditDialog(lead)}
                    className="min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                  >
                    <Pencil className="size-3.5 text-muted-foreground" />
                    <span>Corrigir</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMergeSourceLead(lead);
                      setMergeTargetLead(null);
                      setMergeSearch("");
                    }}
                    className="min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                  >
                    <GitMerge className="size-3.5 text-muted-foreground" />
                    <span>Vincular</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => ignoreMutation.mutate(lead.id)}
                    disabled={pendingLeadId === lead.id}
                    aria-label="Ignorar e suprimir contato interno"
                    title="Ignorar e suprimir contato interno"
                    className="min-h-11 px-3 rounded-xl text-xs font-medium gap-2 text-muted-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                  >
                    <EyeOff className="size-3.5" />
                    <span className="hidden xl:inline">Ignorar</span>
                  </Button>

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="min-h-11 px-3 rounded-xl text-xs font-medium gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                  >
                    <Link to="/workspace/clientes" search={{ search: lead.phone || lead.name || undefined } as any}>
                      <Kanban className="size-3.5 text-muted-foreground" />
                      <span>Carteira</span>
                    </Link>
                  </Button>

                  <Button
                    asChild
                    variant="secondary"
                    size="sm"
                    className="min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                  >
                    <Link
                      to="/workspace/atendimento/chat"
                      search={{
                        threadId: lead.thread_id || undefined,
                        leadId: lead.id,
                        search: lead.phone || lead.name || undefined,
                      }}
                    >
                      <MessageSquare className="size-3.5" />
                      <span>SAC</span>
                    </Link>
                  </Button>

                  {hasPhone && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenWhatsApp(lead.phone, lead.name)}
                      className="min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                      title="Abrir no WhatsApp Web externo"
                    >
                      <ExternalLink className="size-3.5" />
                      <span className="hidden xl:inline">WhatsApp</span>
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Modal Corrigir Contato com Detecção de Colisão ── */}
      <Dialog
        open={Boolean(editingLead)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingLead(null);
            setCollisionCandidate(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle>Corrigir Contato do Lead</DialogTitle>
            <DialogDescription>
              Ajuste nome, telefone E.164, e-mail ou @instagram. Se o dado já existir em outro lead aberto, você poderá mesclar na hora.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="lead-edit-name">Nome completo</Label>
              <Input
                id="lead-edit-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="lead-edit-phone">Telefone / WhatsApp</Label>
                <Input
                  id="lead-edit-phone"
                  value={editPhone}
                  onChange={(e) => {
                    setEditPhone(e.target.value);
                    setCollisionCandidate(null);
                  }}
                  placeholder="+55 49 99999-9999"
                  className="min-h-11 rounded-xl font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lead-edit-ig">Instagram (@handle)</Label>
                <Input
                  id="lead-edit-ig"
                  value={editIgUsername}
                  onChange={(e) => {
                    setEditIgUsername(e.target.value);
                    setCollisionCandidate(null);
                  }}
                  placeholder="usuario"
                  className="min-h-11 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="lead-edit-email">E-mail</Label>
              <Input
                id="lead-edit-email"
                type="email"
                value={editEmail}
                onChange={(e) => {
                  setEditEmail(e.target.value);
                  setCollisionCandidate(null);
                }}
                placeholder="cliente@exemplo.com"
                className="min-h-11 rounded-xl"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="lead-edit-notes">Observações</Label>
              <Input
                id="lead-edit-notes"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>

            {collisionCandidate && (
              <div className="p-3 rounded-xl bg-warning/10 border border-warning/30 space-y-3">
                <p className="text-xs font-semibold text-foreground">
                  Colisão detectada: já existe um lead aberto com este contato. Compare antes de mesclar:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-background border border-border/60 space-y-1">
                    <span className="font-semibold text-muted-foreground block">Lead em Edição</span>
                    <span className="font-bold text-foreground block break-words">{editName}</span>
                    <span className="font-mono text-muted-foreground block">{editPhone || editEmail || "Sem telefone"}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-background border border-primary/40 space-y-1">
                    <span className="font-semibold text-primary block">Contato Principal</span>
                    <span className="font-bold text-foreground block break-words">{collisionCandidate.full_name}</span>
                    <span className="font-mono text-muted-foreground block">{collisionCandidate.phone || collisionCandidate.email || collisionCandidate.source}</span>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={saveContactMutation.isPending}
                  onClick={() => saveContactMutation.mutate(true)}
                  className="min-h-11 w-full rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                >
                  <GitMerge className="size-4" />
                  <span>Confirmar e Mesclar Leads</span>
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingLead(null);
                setCollisionCandidate(null);
              }}
              className="min-h-11 rounded-xl cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saveContactMutation.isPending || editName.trim().length < 2}
              onClick={() => saveContactMutation.mutate(false)}
              className="min-h-11 rounded-xl cursor-pointer"
            >
              {saveContactMutation.isPending ? "Salvando..." : "Salvar Alterações"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal Vincular / Mesclar Cross-Channel com Preview Comparativo ── */}
      <Dialog
        open={Boolean(mergeSourceLead)}
        onOpenChange={(open) => {
          if (!open) {
            setMergeSourceLead(null);
            setMergeTargetLead(null);
            setMergeSearch("");
          }
        }}
      >
        <DialogContent className="sm:max-w-xl rounded-2xl">
          <DialogHeader>
            <DialogTitle>Vincular e Mesclar Lead</DialogTitle>
            <DialogDescription>
              Selecione o lead principal para absorver conversas, histórico e canais de{" "}
              <span className="font-semibold text-foreground">{mergeSourceLead?.name}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {mergeTargetLead ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-muted/40 border border-border/60 space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground">Lead Atual (será arquivado)</p>
                    <p className="text-sm font-semibold text-foreground break-words whitespace-normal">
                      {mergeSourceLead?.name}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {mergeSourceLead?.phone || "Sem telefone"}
                    </p>
                    <p className="text-xs text-muted-foreground break-all">
                      {mergeSourceLead?.email || (mergeSourceLead?.instagram_username ? `@${mergeSourceLead.instagram_username}` : mergeSourceLead?.source)}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {(Array.isArray(mergeSourceLead?.channels_linked) ? mergeSourceLead.channels_linked : [mergeSourceLead?.primary_channel]).filter(Boolean).map((ch: string) => (
                        <Badge key={ch} variant="outline" className="text-xs py-0 px-2">
                          {CHANNEL_LABELS[ch] || ch}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-primary/5 border border-primary/40 space-y-1">
                    <p className="text-xs font-semibold text-primary">Contato Principal</p>
                    <p className="text-sm font-semibold text-foreground break-words whitespace-normal">
                      {mergeTargetLead.name}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {mergeTargetLead.phone || "Sem telefone"}
                    </p>
                    <p className="text-xs text-muted-foreground break-all">
                      {mergeTargetLead.email || (mergeTargetLead.instagram_username ? `@${mergeTargetLead.instagram_username}` : mergeTargetLead.source)}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {(Array.isArray(mergeTargetLead.channels_linked) ? mergeTargetLead.channels_linked : [mergeTargetLead.primary_channel]).filter(Boolean).map((ch: string) => (
                        <Badge key={ch} variant="outline" className="text-xs py-0 px-2">
                          {CHANNEL_LABELS[ch] || ch}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setMergeTargetLead(null)}
                    className="min-h-11 rounded-xl cursor-pointer"
                  >
                    Trocar Destino
                  </Button>
                  <Button
                    type="button"
                    disabled={mergeMutation.isPending}
                    onClick={() =>
                      mergeMutation.mutate({
                        sourceLeadId: mergeSourceLead.id,
                        targetLeadId: mergeTargetLead.id,
                      })
                    }
                    className="min-h-11 rounded-xl gap-2 cursor-pointer"
                  >
                    <GitMerge className="size-4" />
                    <span>{mergeMutation.isPending ? "Mesclando..." : "Confirmar Mesclagem"}</span>
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Input
                  value={mergeSearch}
                  onChange={(e) => setMergeSearch(e.target.value)}
                  placeholder="Buscar lead de destino por nome, telefone ou @instagram..."
                  className="min-h-11 rounded-xl"
                />

                <div className="max-h-72 overflow-y-auto space-y-2">
                  {mergeCandidates.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      Nenhum outro lead aberto compatível encontrado.
                    </p>
                  ) : (
                    mergeCandidates.map((cand: any) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => setMergeTargetLead(cand)}
                        className="w-full text-left p-3 rounded-xl border border-border/60 hover:border-primary/60 hover:bg-muted/40 transition-colors flex items-center justify-between gap-3 cursor-pointer min-h-11 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground break-words whitespace-normal">
                            {cand.name}
                          </p>
                          <p className="text-xs text-muted-foreground font-mono">
                            {cand.phone || cand.email || (cand.instagram_username ? `@${cand.instagram_username}` : cand.source)}
                          </p>
                        </div>
                        <Badge variant="secondary" className="shrink-0 text-xs">
                          Comparar
                        </Badge>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setMergeSourceLead(null);
                setMergeTargetLead(null);
                setMergeSearch("");
              }}
              className="min-h-11 rounded-xl cursor-pointer"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
