/**
 * lead-submissions-inbox-tab.tsx — Caixa de Entrada CRM com filtro por formulário,
 * status, notas do operador, metadados UTM/anúncio e WhatsApp normalizado.
 */

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Mail,
  MessageSquare,
  Phone,
  Save,
  Search,
  Star,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/design-system/components";
import type {
  LeadFormDTO,
  LeadFormSubmissionDTO,
} from "@/services/lead-forms.functions";
import { buildWhatsAppUrl } from "../types";

interface LeadSubmissionsInboxTabProps {
  forms: LeadFormDTO[];
  submissions: LeadFormSubmissionDTO[];
  onStatusChange: (
    submissionId: string,
    newStatus: LeadFormSubmissionDTO["crm_status"],
    operatorNotes?: string | null,
  ) => Promise<void>;
}

const STATUS_SELECT_CLASSES: Record<string, string> = {
  new: "bg-warning/10 text-warning-strong border-warning/20",
  won: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20",
  lost: "bg-destructive/10 text-destructive border-destructive/20",
};

export function LeadSubmissionsInboxTab({
  forms,
  submissions,
  onStatusChange,
}: LeadSubmissionsInboxTabProps) {
  const [viewMode, setViewMode] = useState<"cards" | "sheet" | "summary">("cards");
  const [statusFilter, setStatusFilter] = useState("all");
  const [formFilter, setFormFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingNotesId, setSavingNotesId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return submissions.filter((s) => {
      const matchStatus = statusFilter === "all" || s.crm_status === statusFilter;
      const matchForm = formFilter === "all" || s.form_id === formFilter;
      const matchSearch =
        !q ||
        s.contact_name.toLowerCase().includes(q) ||
        s.contact_phone.includes(q) ||
        (s.contact_email && s.contact_email.toLowerCase().includes(q));
      return matchStatus && matchForm && matchSearch;
    });
  }, [submissions, statusFilter, formFilter, search]);

  const dynamicColumns = useMemo(() => {
    const keys = new Set<string>();
    filtered.forEach((s) => {
      Object.keys(s.raw_answers || {}).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [filtered]);

  const summaryStats = useMemo(() => {
    const byStatus: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    filtered.forEach((s) => {
      byStatus[s.crm_status] = (byStatus[s.crm_status] || 0) + 1;
      const src = s.utm_source || "direto";
      bySource[src] = (bySource[src] || 0) + 1;
    });
    return {
      total: filtered.length,
      byStatus: Object.entries(byStatus),
      bySource: Object.entries(bySource).sort((a, b) => b[1] - a[1]),
    };
  }, [filtered]);

  const handleSaveNotes = async (sub: LeadFormSubmissionDTO) => {
    const draft = notesDraft[sub.id] ?? sub.operator_notes ?? "";
    setSavingNotesId(sub.id);
    try {
      await onStatusChange(sub.id, sub.crm_status, draft);
    } finally {
      setSavingNotesId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 bg-card rounded-xl border border-border/60">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, telefone ou e-mail..."
              className="pl-9 h-11 sm:h-9 rounded-lg text-xs"
            />
          </div>
          {forms.length > 0 && (
            <select
              value={formFilter}
              onChange={(e) => setFormFilter(e.target.value)}
              aria-label="Filtrar por formulário"
              className="h-11 sm:h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <option value="all">Todos os formulários</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          <SegmentedControl
            size="sm"
            value={viewMode}
            onChange={(val) => setViewMode(val as "cards" | "sheet" | "summary")}
            options={[
              { id: "cards", label: "Cartões" },
              { id: "sheet", label: "Planilha" },
              { id: "summary", label: "Resumo" },
            ]}
          />
          <SegmentedControl
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: "all", label: "Todos" },
              { id: "new", label: "Novos" },
              { id: "contacted", label: "Contatados" },
              { id: "qualified", label: "Qualificados" },
              { id: "won", label: "Ganhos" },
              { id: "lost", label: "Perdidos" },
            ]}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-xl border border-border/60 p-6 flex flex-col items-center">
          <Users className="w-12 h-12 text-muted-foreground/40 mb-3" />
          <h3 className="text-base font-semibold text-foreground mb-1">
            Nenhum lead encontrado
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm">
            Quando novos clientes enviarem respostas pelas Landing Pages ou anúncios, eles aparecerão aqui.
          </p>
        </div>
      ) : viewMode === "sheet" ? (
        <div className="overflow-x-auto rounded-xl bg-card border border-border/60"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40 text-muted-foreground">
                <th className="p-3 font-semibold whitespace-nowrap">Data</th>
                <th className="p-3 font-semibold whitespace-nowrap">Nome</th>
                <th className="p-3 font-semibold whitespace-nowrap">WhatsApp</th>
                <th className="p-3 font-semibold whitespace-nowrap">Formulário</th>
                <th className="p-3 font-semibold whitespace-nowrap">Status</th>
                <th className="p-3 font-semibold whitespace-nowrap">Origem</th>
                {dynamicColumns.map((col) => (
                  <th key={col} className="p-3 font-semibold whitespace-nowrap">
                    {col.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filtered.map((sub) => (
                <tr key={sub.id} className="hover:bg-muted/20">
                  <td className="p-3 whitespace-nowrap text-muted-foreground tabular-nums">
                    {new Date(sub.created_at).toLocaleDateString("pt-BR")}
                  </td>
                  <td className="p-3 font-medium text-foreground whitespace-nowrap">
                    {sub.contact_name}
                  </td>
                  <td className="p-3 font-mono whitespace-nowrap">
                    {sub.contact_phone}
                  </td>
                  <td className="p-3 whitespace-nowrap text-primary">
                    {sub.form?.title || "-"}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <Badge variant="outline">{sub.crm_status}</Badge>
                  </td>
                  <td className="p-3 whitespace-nowrap text-muted-foreground">
                    {sub.utm_source || "direto"}
                  </td>
                  {dynamicColumns.map((col) => {
                    const val = (sub.raw_answers || {})[col];
                    return (
                      <td key={col} className="p-3 max-w-xs break-words">
                        {val === undefined || val === null || val === ""
                          ? "-"
                          : typeof val === "object"
                            ? JSON.stringify(val)
                            : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : viewMode === "summary" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-5 rounded-xl bg-card border border-border/60 space-y-3">
            <h4 className="text-sm font-semibold text-foreground">Distribuição por Status</h4>
            <div className="space-y-2">
              {summaryStats.byStatus.map(([status, count]) => {
                const pct = summaryStats.total > 0 ? Math.round((count / summaryStats.total) * 100) : 0;
                return (
                  <div key={status} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-foreground uppercase">{status}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-card border border-border/60 space-y-3">
            <h4 className="text-sm font-semibold text-foreground">Origens (UTM Source)</h4>
            <div className="space-y-2">
              {summaryStats.bySource.map(([source, count]) => {
                const pct = summaryStats.total > 0 ? Math.round((count / summaryStats.total) * 100) : 0;
                return (
                  <div key={source} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-foreground">{source}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-border/50 rounded-xl bg-card border border-border/60">
          {filtered.map((sub) => {
            const isExpanded = expandedId === sub.id;
            const waUrl = buildWhatsAppUrl(
              sub.contact_phone,
              `Olá ${sub.contact_name}! Estou entrando em contato referente à sua solicitação no Waesy.`,
            );
            const currentNote = notesDraft[sub.id] ?? sub.operator_notes ?? "";

            return (
              <div key={sub.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-sm shrink-0">
                      {sub.contact_name[0]?.toUpperCase() || "L"}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-semibold text-sm text-foreground break-words">
                          {sub.contact_name}
                        </h4>
                        {sub.is_new_registered_user && (
                          <span className="text-xs bg-primary/10 text-primary font-medium px-2 py-1 rounded-full flex items-center gap-1">
                            <Star className="w-3 h-3" />
                            Registro Rápido
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground">
                          •{" "}
                          {new Date(sub.created_at).toLocaleString("pt-BR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
                        <span className="flex items-center gap-1 font-mono">
                          <Phone className="w-3 h-3" />
                          {sub.contact_phone}
                        </span>
                        {sub.contact_email && (
                          <span className="flex items-center gap-1">
                            <Mail className="w-3 h-3" />
                            {sub.contact_email}
                          </span>
                        )}
                        {sub.form?.title && (
                          <span className="text-primary font-medium">
                            {sub.form.title}
                          </span>
                        )}
                        {sub.utm_source && (
                          <Badge variant="outline" className="text-xs">
                            {sub.utm_source}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <select
                      value={sub.crm_status}
                      onChange={(e) =>
                        onStatusChange(
                          sub.id,
                          e.target.value as LeadFormSubmissionDTO["crm_status"],
                        )
                      }
                      aria-label="Status do lead"
                      className={`h-11 sm:h-9 px-3 text-xs font-medium rounded-lg border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                        STATUS_SELECT_CLASSES[sub.crm_status] ||
                        "bg-muted/40 text-foreground border-border/50"
                      }`}
                    >
                      <option value="new">Novo</option>
                      <option value="contacted">Contatado</option>
                      <option value="qualified">Qualificado</option>
                      <option value="won">Ganho / Fechado</option>
                      <option value="lost">Perdido</option>
                    </select>

                    <Button
                      asChild
                      size="sm"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg bg-primary text-primary-foreground gap-2 text-xs px-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <a href={waUrl} target="_blank" rel="noreferrer">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setExpandedId(isExpanded ? null : sub.id)}
                      aria-label={isExpanded ? "Recolher detalhes" : "Expandir detalhes"}
                      className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-border/40 space-y-4 text-xs">
                    {/* Metadados de origem */}
                    {(sub.utm_campaign || sub.utm_medium || sub.device_type || sub.classified?.title) && (
                      <div className="flex flex-wrap gap-2">
                        {sub.classified?.title && (
                          <Badge variant="secondary">Anúncio: {sub.classified.title}</Badge>
                        )}
                        {sub.utm_medium && <Badge variant="outline">Mídia: {sub.utm_medium}</Badge>}
                        {sub.utm_campaign && (
                          <Badge variant="outline">Campanha: {sub.utm_campaign}</Badge>
                        )}
                        {sub.device_type && (
                          <Badge variant="outline">Dispositivo: {sub.device_type}</Badge>
                        )}
                      </div>
                    )}

                    {/* Respostas */}
                    <div className="space-y-2">
                      <div className="font-semibold text-foreground">Respostas</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-muted/30 rounded-lg">
                        {Object.entries(sub.raw_answers || {}).map(([k, v]) => (
                          <div key={k} className="space-y-1">
                            <span className="text-xs text-muted-foreground font-medium block">
                              {k.replace(/_/g, " ")}
                            </span>
                            <div className="font-medium text-foreground break-words">
                              {typeof v === "object" ? JSON.stringify(v) : String(v)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Notas do Operador */}
                    <div className="space-y-2">
                      <div className="font-semibold text-foreground">Notas internas</div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Textarea
                          value={currentNote}
                          onChange={(e) =>
                            setNotesDraft((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Registre observações de atendimento..."
                          className="rounded-lg text-xs min-h-16 resize-none flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          disabled={savingNotesId === sub.id}
                          onClick={() => handleSaveNotes(sub)}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg gap-2 self-end focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingNotesId === sub.id ? "Salvando..." : "Salvar Nota"}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
