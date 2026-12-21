/**
 * entity-form-bindings-slot.tsx — Renderizador Público Polimórfico de Formulários por Entidade
 *
 * Exibe formulários reais vinculados a produtos, serviços, experiências, eventos,
 * classificados ou itens CMS (inline, drawer ou sticky_cta), reutilizando
 * o LeadFormRenderer canônico e sincronizando o gate obrigatório antes de compra/ação.
 */

import React, { useEffect, useState } from "react";
import { FileText, CheckCircle2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import { LeadFormRenderer } from "./lead-form-renderer";
import {
  getPublicEntityFormBindingsFn,
  type PublicEntityFormBindingDTO,
} from "@/services/entity-form-bindings.functions";
import type { EntityKindForApp } from "@/features/branded-app/model/app-data-bindings.schema";

export interface EntityFormGateStatus {
  hasRequiredGate: boolean;
  isGateSatisfied: boolean;
  requiredBindings: PublicEntityFormBindingDTO[];
  submissionIds: string[];
  openFirstMissingGate: () => void;
}

interface EntityFormBindingsSlotProps {
  storeId?: string | null;
  entityKind: EntityKindForApp;
  entityId?: string | null;
  entityTitle?: string | null;
  excludeFormIds?: string[];
  onGateStatusChange?: (status: EntityFormGateStatus) => void;
}

export function EntityFormBindingsSlot({
  storeId,
  entityKind,
  entityId,
  entityTitle,
  excludeFormIds,
  onGateStatusChange,
}: EntityFormBindingsSlotProps) {
  const isValidUuid = Boolean(
    entityId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId),
  );

  const { data: rawBindings = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["public-entity-form-bindings", storeId || "auto", entityKind, entityId],
    queryFn: () =>
      getPublicEntityFormBindingsFn({
        data: {
          storeId: storeId && /^[0-9a-f-]{36}$/i.test(storeId) ? storeId : undefined,
          entityKind,
          entityId: entityId!,
        },
      }),
    enabled: isValidUuid,
    staleTime: 60_000,
  });

  const bindings = excludeFormIds && excludeFormIds.length > 0
    ? rawBindings.filter((b) => !excludeFormIds.includes(b.form_id))
    : rawBindings;

  const [satisfiedBindingIds, setSatisfiedBindingIds] = useState<string[]>([]);
  const [submissionIds, setSubmissionIds] = useState<string[]>([]);
  const [activeDrawerBinding, setActiveDrawerBinding] = useState<PublicEntityFormBindingDTO | null>(null);

  const requiredBindings = bindings.filter((b) => b.is_required_before_action);
  const missingRequired = requiredBindings.filter((b) => !satisfiedBindingIds.includes(b.id));
  const isGateSatisfied = missingRequired.length === 0;

  useEffect(() => {
    if (!onGateStatusChange) return;
    onGateStatusChange({
      hasRequiredGate: requiredBindings.length > 0,
      isGateSatisfied,
      requiredBindings,
      submissionIds,
      openFirstMissingGate: () => {
        const firstMissing = missingRequired[0];
        if (firstMissing) {
          setActiveDrawerBinding(firstMissing);
        }
      },
    });
  }, [bindings, satisfiedBindingIds, submissionIds, isGateSatisfied]);

  if (!isValidUuid) {
    return null;
  }
  if (isLoading) {
    return <Skeleton className="h-11 w-full rounded-xl my-2" />;
  }
  if (isError) {
    return (
      <ErrorState
        title="Erro ao carregar formulários"
        description="Não foi possível carregar os formulários vinculados."
        onRetry={() => void refetch()}
      />
    );
  }
  if (bindings.length === 0) {
    return null;
  }

  const inlineBindings = bindings.filter((b) => b.placement === "inline");
  const triggerBindings = bindings.filter(
    (b) => b.placement === "drawer" || b.placement === "sticky_cta" || b.placement === "scroll_trigger" || b.placement === "exit_intent",
  );

  const handleSubmitted = (bindingId: string, res: any) => {
    setSatisfiedBindingIds((prev) => (prev.includes(bindingId) ? prev : [...prev, bindingId]));
    if (res?.submissionId) {
      setSubmissionIds((prev) => (prev.includes(res.submissionId) ? prev : [...prev, res.submissionId]));
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-0 sm:px-4 py-6 space-y-6" aria-label="Formulários vinculados">
      {triggerBindings.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 px-4 sm:px-0">
          {triggerBindings.map((b) => {
            const done = satisfiedBindingIds.includes(b.id);
            return (
              <Button
                key={b.id}
                type="button"
                variant={done ? "secondary" : "outline"}
                onClick={() => setActiveDrawerBinding(b)}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {done ? <CheckCircle2 className="size-4 text-primary" /> : <FileText className="size-4 text-primary" />}
                <span>{b.button_label || b.form.title || "Preencher Formulário"}</span>
                {b.is_required_before_action && !done && (
                  <Badge variant="outline" className="text-2xs">
                    Obrigatório
                  </Badge>
                )}
              </Button>
            );
          })}
        </div>
      )}

      {inlineBindings.map((b) => (
        <div key={b.id} className="px-4 sm:px-0 space-y-3">
          {b.is_required_before_action && !satisfiedBindingIds.includes(b.id) && (
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="text-2xs">
                Preenchimento necessário antes de prosseguir
              </Badge>
            </div>
          )}
          <LeadFormRenderer
            form={b.form}
            fields={b.fields}
            classifiedId={entityKind === "classified" ? entityId : null}
            entityFormBindingId={b.id}
            prefillContext={{ title: entityTitle || b.form.title }}
            onSuccess={(res) => handleSubmitted(b.id, res)}
          />
        </div>
      ))}

      <Sheet
        open={Boolean(activeDrawerBinding)}
        onOpenChange={(open) => {
          if (!open) setActiveDrawerBinding(null);
        }}
      >
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto pt-safe-modal pb-safe">
          {activeDrawerBinding && (
            <>
              <SheetHeader className="pb-4">
                <SheetTitle>{activeDrawerBinding.form.headline || activeDrawerBinding.form.title}</SheetTitle>
                {activeDrawerBinding.form.subheadline && (
                  <SheetDescription>{activeDrawerBinding.form.subheadline}</SheetDescription>
                )}
              </SheetHeader>
              <LeadFormRenderer
                form={activeDrawerBinding.form}
                fields={activeDrawerBinding.fields}
                classifiedId={entityKind === "classified" ? entityId : null}
                entityFormBindingId={activeDrawerBinding.id}
                prefillContext={{ title: entityTitle || activeDrawerBinding.form.title }}
                onSuccess={(res) => {
                  handleSubmitted(activeDrawerBinding.id, res);
                  setActiveDrawerBinding(null);
                }}
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
