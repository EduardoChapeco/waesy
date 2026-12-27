import { useMemo } from "react";
import { Calendar, ChevronRight, Phone, Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import type { NicheKanbanCardData } from "@/components/workspace/kanban/niche-kanban-board";

interface CrmLeadsListViewProps {
  leads: NicheKanbanCardData[];
  search?: string;
  onSelectLead: (lead: NicheKanbanCardData) => void;
}

const STAGE_LABEL_MAP: Record<string, string> = {
  new: "Novo",
  lead: "Lead",
  contacted: "Em Contato",
  qualification: "Qualificação",
  qualified: "Qualificado",
  proposal: "Proposta",
  negotiation: "Negociação",
  won: "Ganho",
  closed_won: "Ganho",
  lost: "Perdido",
  closed_lost: "Perdido",
};

function formatFollowUp(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

export function CrmLeadsListView({ leads, search = "", onSelectLead }: CrmLeadsListViewProps) {
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (l) =>
        (l.title || "").toLowerCase().includes(q) ||
        (l.contactName || "").toLowerCase().includes(q) ||
        (l.contactPhone || "").toLowerCase().includes(q) ||
        (l.source || "").toLowerCase().includes(q),
    );
  }, [leads, search]);

  if (filtered.length === 0) {
    return (
      <EmptyState
        icon={Tag}
        title={search.trim() ? "Nenhum negócio encontrado" : "Nenhum negócio no funil"}
        description={
          search.trim()
            ? "Ajuste a busca para localizar leads ou oportunidades."
            : "Crie o primeiro lead para acompanhar o onboarding comercial."
        }
      />
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      {/* Mobile: lista compacta edge-to-edge */}
      <div className="sm:hidden divide-y divide-border/60">
        {filtered.map((lead) => {
          const stageKey = String(lead.pipeline_stage || lead.status || "new").toLowerCase();
          const stageLabel = STAGE_LABEL_MAP[stageKey] || stageKey;
          const followUp = formatFollowUp(lead.followUpAt);
          return (
            <button
              key={lead.id}
              type="button"
              onClick={() => onSelectLead(lead)}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-muted/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold text-foreground truncate">
                  {lead.title || lead.contactName || "Negócio"}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="text-xs font-medium capitalize">
                    {stageLabel}
                  </Badge>
                  {lead.value > 0 && (
                    <span className="font-mono font-semibold text-foreground">
                      {formatMoney(Math.round(lead.value * 100))}
                    </span>
                  )}
                  {followUp && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="size-3" aria-hidden="true" />
                      {followUp}
                    </span>
                  )}
                </div>
              </div>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {/* Desktop: tabela operacional densa */}
      <div className="hidden sm:block scroll-area">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/30 border-b border-border/60 text-xs uppercase tracking-wider text-muted-foreground font-mono">
            <tr>
              <th className="py-3 px-4 font-bold">Negócio / Lead</th>
              <th className="py-3 px-4 font-bold">Estágio</th>
              <th className="py-3 px-4 font-bold hidden md:table-cell">Contato</th>
              <th className="py-3 px-4 font-bold hidden lg:table-cell">Origem</th>
              <th className="py-3 px-4 font-bold hidden md:table-cell">Follow-up</th>
              <th className="py-3 px-4 font-bold text-right">Valor</th>
              <th className="py-3 px-4 font-bold text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {filtered.map((lead) => {
              const stageKey = String(lead.pipeline_stage || lead.status || "new").toLowerCase();
              const stageLabel = STAGE_LABEL_MAP[stageKey] || stageKey;
              const followUp = formatFollowUp(lead.followUpAt);
              return (
                <tr
                  key={lead.id}
                  tabIndex={0}
                  onClick={() => onSelectLead(lead)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectLead(lead);
                    }
                  }}
                  className="hover:bg-muted/20 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <td className="py-3 px-4">
                    <p className="font-semibold text-foreground truncate max-w-xs">
                      {lead.title || lead.contactName || "Negócio"}
                    </p>
                    {lead.contactName && lead.contactName !== lead.title && (
                      <p className="text-xs text-muted-foreground truncate max-w-xs">
                        {lead.contactName}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant="secondary" className="text-xs font-medium capitalize">
                      {stageLabel}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell font-mono text-muted-foreground">
                    {lead.contactPhone ? (
                      <span className="inline-flex items-center gap-1 text-foreground">
                        <Phone className="size-3 text-muted-foreground" aria-hidden="true" />
                        {lead.contactPhone}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 px-4 hidden lg:table-cell text-muted-foreground">
                    {lead.source || "—"}
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell text-muted-foreground">
                    {followUp || "Sem agenda"}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-foreground">
                    {lead.value > 0 ? formatMoney(Math.round(lead.value * 100)) : "—"}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLead(lead);
                      }}
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Abrir
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
