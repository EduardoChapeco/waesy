/**
 * workspace-entity-form-bindings-panel.tsx — Painel de Vínculos de Formulários em Produtos e Serviços
 *
 * Permite ao lojista ativar qualquer formulário real (`lead_forms`) dentro da página
 * de um produto, serviço agendável, pacote turístico, evento, classificado ou item CMS.
 */

import React, { useEffect, useState } from "react";
import { Link2, Plus, Trash2, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import type { LeadFormDTO } from "@/services/lead-forms.functions";
import {
  listStoreEntityFormBindingsFn,
  listBindableStoreEntitiesFn,
  upsertEntityFormBindingFn,
  deleteEntityFormBindingFn,
  type EntityFormBindingDTO,
  type BindableEntityOptionDTO,
} from "@/services/entity-form-bindings.functions";
import type {
  EntityKindForApp,
  FormPlacementForApp,
} from "@/features/branded-app/model/app-data-bindings.schema";

const ENTITY_KIND_LABELS: Record<EntityKindForApp, string> = {
  product: "Produto do Catálogo",
  booking_service: "Serviço / Agenda",
  tourism_experience: "Pacote / Experiência",
  event: "Evento / Ingresso",
  classified: "Anúncio / Classificado",
  cms_item: "Item de Coleção CMS",
};

const PLACEMENT_LABELS: Record<FormPlacementForApp, string> = {
  inline: "Embutido na página",
  drawer: "Gaveta lateral (Botão)",
  sticky_cta: "Botão de destaque",
  post_checkout: "Pós-compra",
  scroll_trigger: "Ao rolar página",
  exit_intent: "Intenção de saída",
};

interface WorkspaceEntityFormBindingsPanelProps {
  forms: LeadFormDTO[];
  storeId?: string | null;
}

export function WorkspaceEntityFormBindingsPanel({
  forms,
  storeId,
}: WorkspaceEntityFormBindingsPanelProps) {
  const [bindings, setBindings] = useState<EntityFormBindingDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [selectedFormId, setSelectedFormId] = useState<string>(forms[0]?.id || "");
  const [entityKind, setEntityKind] = useState<EntityKindForApp>("product");
  const [entities, setEntities] = useState<BindableEntityOptionDTO[]>([]);
  const [isLoadingEntities, setIsLoadingEntities] = useState(false);
  const [selectedEntityId, setSelectedEntityId] = useState<string>("");
  const [placement, setPlacement] = useState<FormPlacementForApp>("inline");
  const [buttonLabel, setButtonLabel] = useState<string>("");
  const [isRequiredBeforeAction, setIsRequiredBeforeAction] = useState<boolean>(false);

  const loadBindings = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await listStoreEntityFormBindingsFn({
        data: storeId ? { storeId } : undefined,
      });
      setBindings(list);
    } catch (err: any) {
      const msg = err?.message || "Falha ao carregar vínculos de formulários.";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadBindings();
  }, [storeId]);

  useEffect(() => {
    if (!selectedFormId && forms[0]?.id) {
      setSelectedFormId(forms[0].id);
    }
  }, [forms, selectedFormId]);

  useEffect(() => {
    let active = true;
    setIsLoadingEntities(true);
    listBindableStoreEntitiesFn({
      data: {
        storeId: storeId || undefined,
        entityKind,
      },
    })
      .then((opts) => {
        if (!active) return;
        setEntities(opts);
        setSelectedEntityId(opts[0]?.id || "");
      })
      .catch(() => {
        if (!active) return;
        setEntities([]);
        setSelectedEntityId("");
      })
      .finally(() => {
        if (active) setIsLoadingEntities(false);
      });

    return () => {
      active = false;
    };
  }, [entityKind, storeId]);

  const handleSaveBinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFormId) {
      toast.error("Selecione um formulário ativo.");
      return;
    }
    if (!selectedEntityId) {
      toast.error("Selecione o item onde o formulário será exibido.");
      return;
    }
    setIsSaving(true);
    try {
      await upsertEntityFormBindingFn({
        data: {
          storeId: storeId || undefined,
          form_id: selectedFormId,
          entity_kind: entityKind,
          entity_id: selectedEntityId,
          placement,
          button_label: buttonLabel.trim() || null,
          is_required_before_action: placement === "post_checkout" ? false : isRequiredBeforeAction,
          is_active: true,
          sort_order: bindings.length,
        },
      });
      toast.success("Formulário vinculado com sucesso.");
      setButtonLabel("");
      await loadBindings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar vínculo.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteBinding = async (id: string) => {
    try {
      await deleteEntityFormBindingFn({
        data: { id, storeId: storeId || undefined },
      });
      setBindings((prev) => prev.filter((b) => b.id !== id));
      toast.success("Vínculo removido.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover vínculo.");
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSaveBinding}
        className="p-5 rounded-xl border border-border bg-card space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">
              Ativar Formulário em Página
            </h2>
          </div>
          <Badge variant="outline" className="text-2xs">
            Multi-Entidade
          </Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="bind-form-select" className="text-xs font-semibold">
              Formulário
            </Label>
            <select
              id="bind-form-select"
              value={selectedFormId}
              onChange={(e) => setSelectedFormId(e.target.value)}
              className="w-full h-11 min-h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Selecione um formulário</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title} ({f.status})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bind-kind-select" className="text-xs font-semibold">
              Tipo de Página
            </Label>
            <select
              id="bind-kind-select"
              value={entityKind}
              onChange={(e) => setEntityKind(e.target.value as EntityKindForApp)}
              className="w-full h-11 min-h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {(Object.keys(ENTITY_KIND_LABELS) as EntityKindForApp[]).map((k) => (
                <option key={k} value={k}>
                  {ENTITY_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bind-entity-select" className="text-xs font-semibold">
              Item Destino
            </Label>
            <select
              id="bind-entity-select"
              value={selectedEntityId}
              onChange={(e) => setSelectedEntityId(e.target.value)}
              disabled={isLoadingEntities || entities.length === 0}
              className="w-full h-11 min-h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              {isLoadingEntities ? (
                <option value="">Carregando itens...</option>
              ) : entities.length === 0 ? (
                <option value="">Nenhum item cadastrado neste tipo</option>
              ) : (
                entities.map((ent) => (
                  <option key={ent.id} value={ent.id}>
                    {ent.title} {ent.subtitle ? `(${ent.subtitle})` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bind-placement-select" className="text-xs font-semibold">
              Modo de Exibição
            </Label>
            <select
              id="bind-placement-select"
              value={placement}
              onChange={(e) => {
                const next = e.target.value as FormPlacementForApp;
                setPlacement(next);
                if (next === "post_checkout") setIsRequiredBeforeAction(false);
              }}
              className="w-full h-11 min-h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {(Object.keys(PLACEMENT_LABELS) as FormPlacementForApp[]).map((p) => (
                <option key={p} value={p}>
                  {PLACEMENT_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-end">
          <div className="space-y-2">
            <Label htmlFor="bind-btn-label" className="text-xs font-semibold">
              Rótulo do Botão (opcional)
            </Label>
            <Input
              id="bind-btn-label"
              value={buttonLabel}
              onChange={(e) => setButtonLabel(e.target.value)}
              maxLength={48}
              placeholder="Ex: Solicitar Orçamento"
              className="h-11 min-h-11 text-xs"
            />
          </div>

          <label className="flex items-center gap-3 h-11 px-3 rounded-lg border border-border bg-muted/30 cursor-pointer">
            <input
              type="checkbox"
              checked={placement !== "post_checkout" && isRequiredBeforeAction}
              disabled={placement === "post_checkout"}
              onChange={(e) => setIsRequiredBeforeAction(e.target.checked)}
              className="size-4 accent-primary"
            />
            <span className="text-xs font-medium text-foreground">
              Exigir preenchimento antes da compra ou reserva
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={isSaving || !selectedFormId || !selectedEntityId}
            className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isSaving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
            <span>Vincular Formulário</span>
          </Button>
        </div>
      </form>

      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Vínculos Ativos ({bindings.length})
        </h3>

        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
        ) : loadError ? (
          <ErrorState
            title="Falha ao carregar vínculos"
            description={loadError}
            onRetry={loadBindings}
          />
        ) : bindings.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-border bg-muted/20 text-xs text-muted-foreground">
            Nenhum formulário vinculado a produtos ou serviços ainda.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {bindings.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-xl border border-border bg-card flex items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="text-2xs">
                      {ENTITY_KIND_LABELS[b.entity_kind] || b.entity_kind}
                    </Badge>
                    <Badge variant="outline" className="text-2xs">
                      {PLACEMENT_LABELS[b.placement] || b.placement}
                    </Badge>
                    {b.is_required_before_action && (
                      <Badge variant="secondary" className="text-2xs gap-1">
                        <ShieldCheck className="size-3" />
                        <span>Gate Obrigatório</span>
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs font-bold text-foreground truncate">
                    {b.entity_title || b.entity_id}
                  </p>
                  <p className="text-2xs text-muted-foreground truncate">
                    Formulário: {b.form_title || b.form_id}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDeleteBinding(b.id)}
                  aria-label="Remover vínculo"
                  className="size-11 shrink-0 text-destructive hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
