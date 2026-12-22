/**
 * lead-forms-list-tab.tsx — Lista de Formulários com busca, filtro por status e ações rápidas
 */

import { useMemo, useState } from "react";
import { Copy, ExternalLink, FileText, Loader2, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { SegmentedControl } from "@/design-system/components";
import type { LeadFormDTO } from "@/services/lead-forms.functions";

interface LeadFormsListTabProps {
  forms: LeadFormDTO[];
  loadingEditId: string | null;
  onCreateNew: () => void;
  onEdit: (formId: string) => void;
  onDelete: (formId: string) => void;
  onCopyLink: (slug: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  active: "Ativo",
  paused: "Pausado",
  archived: "Arquivado",
};

const STATUS_BADGE_CLASSES: Record<string, string> = {
  active: "bg-emerald-500/10 text-emerald-700",
  paused: "bg-warning/10 text-warning-strong",
  archived: "bg-muted text-muted-foreground",
};

export function LeadFormsListTab({
  forms,
  loadingEditId,
  onCreateNew,
  onEdit,
  onDelete,
  onCopyLink,
}: LeadFormsListTabProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return forms.filter((f) => {
      const matchStatus = statusFilter === "all" || f.status === statusFilter;
      const matchSearch =
        !q ||
        f.title.toLowerCase().includes(q) ||
        f.slug.toLowerCase().includes(q) ||
        f.niche_id.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [forms, search, statusFilter]);

  if (forms.length === 0) {
    return (
      <div className="py-16 text-center bg-card rounded-xl border border-border p-6 flex flex-col items-center">
        <FileText className="w-12 h-12 text-muted-foreground mb-3" />
        <h3 className="text-base font-semibold text-foreground mb-1">
          Nenhum formulário criado
        </h3>
        <p className="text-xs text-muted-foreground max-w-sm mb-5 leading-relaxed">
          Crie seu primeiro formulário para capturar leads por link público, anúncios pagos ou páginas do catálogo.
        </p>
        <Button
          onClick={onCreateNew}
          className="rounded-lg h-11 min-h-11 gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Plus className="w-4 h-4" />
          <span>Criar Primeiro Formulário</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar formulário..."
            className="pl-9 h-11 sm:h-9 rounded-lg text-xs bg-card"
          />
        </div>
        <div className="overflow-x-auto pb-1 sm:pb-0"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          <SegmentedControl
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: "all", label: "Todos" },
              { id: "active", label: "Ativos" },
              { id: "paused", label: "Pausados" },
              { id: "archived", label: "Arquivados" },
            ]}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center bg-card rounded-xl border border-border p-6">
          <p className="text-sm font-medium text-foreground">
            Nenhum formulário encontrado
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Ajuste a busca ou o filtro de status.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((form) => {
            const conversion =
              form.views_count > 0
                ? ((form.submissions_count / form.views_count) * 100).toFixed(0)
                : "0";
            const isLoadingEdit = loadingEditId === form.id;

            return (
              <div
                key={form.id}
                className="bg-card rounded-xl border border-border/60 p-5 flex flex-col justify-between gap-4 hover:border-primary/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <Badge variant="outline" className="text-xs uppercase tracking-wider font-semibold">
                          {form.niche_id}
                        </Badge>
                        <span
                          className={`text-xs font-medium px-2 py-1 rounded-full ${
                            STATUS_BADGE_CLASSES[form.status] || STATUS_BADGE_CLASSES.archived
                          }`}
                        >
                          {STATUS_LABELS[form.status] || form.status}
                        </span>
                      </div>
                      <h4 className="font-semibold text-sm text-foreground break-words">
                        {form.title}
                      </h4>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground break-words">
                    {form.headline || form.description || "Sem subtítulo público configurado."}
                  </p>

                  {/* Métricas em faixa tonal sem borda aninhada (DL-31) */}
                  <div className="flex items-center justify-between gap-4 py-2 px-3 rounded-lg bg-muted/40 text-center">
                    <div className="flex-1">
                      <div className="text-xs text-muted-foreground">Views</div>
                      <div className="text-sm font-semibold tabular-nums text-foreground">
                        {form.views_count}
                      </div>
                    </div>
                    <div className="flex-1 border-x border-border/40">
                      <div className="text-xs text-muted-foreground">Leads</div>
                      <div className="text-sm font-semibold tabular-nums text-primary">
                        {form.submissions_count}
                      </div>
                    </div>
                    <div className="flex-1">
                      <div className="text-xs text-muted-foreground">Taxa</div>
                      <div className="text-sm font-semibold tabular-nums text-emerald-700">
                        {conversion}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-mono text-xs truncate">/f/{form.slug}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onCopyLink(form.slug)}
                      className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 text-xs gap-1 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </Button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-border/40">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onEdit(form.id)}
                    disabled={isLoadingEdit}
                    className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {isLoadingEdit && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                    )}
                    <span>{isLoadingEdit ? "Carregando..." : "Editar"}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    asChild
                    className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs gap-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <a href={`/f/${form.slug}`} target="_blank" rel="noreferrer">
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir</span>
                    </a>
                  </Button>
                  <CrudActionsMenu
                    entityName="Formulário"
                    onEdit={() => onEdit(form.id)}
                    viewUrl={`/f/${form.slug}`}
                    onDelete={() => onDelete(form.id)}
                    deleteConfirmTitle={`Excluir formulário "${form.title}"?`}
                    deleteConfirmDescription="Todas as respostas enviadas e a landing page pública associada serão permanentemente removidas."
                    customActions={[
                      {
                        id: "copy-url",
                        label: "Copiar Link Público",
                        icon: Copy,
                        onClick: () => onCopyLink(form.slug),
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
