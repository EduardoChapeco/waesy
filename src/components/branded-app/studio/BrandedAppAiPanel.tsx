/**
 * BrandedAppAiPanel.tsx — Arquiteto IA Real do App Studio.
 * Conecta-se a `generateBrandedAppBlueprintWithAiFn` para criar estrutura completa,
 * copy sob medida, tema e chrome (cabeçalho + barra inferior) com prévia antes de aplicar.
 */

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bot, Check, Layers, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  generateBrandedAppBlueprintWithAiFn,
  type GeneratedBrandedAppBlueprintDTO,
} from "@/services/branded-app/app-ai-architect.functions";
import { getBrandedAppSectionMeta } from "@/lib/branded-app-sections-registry";
import { validateAndDiffAiBlueprint } from "@/features/branded-app/editor/ai/blueprint-diff";
import type { AppDocument } from "@/features/branded-app/model/app-document.schema";
import { cn } from "@/lib/utils";

export interface BrandedAppAiApplyScopes {
  theme: boolean;
  chrome: boolean;
  sections: boolean;
}

export interface BrandedAppAiPanelProps {
  storeId: string;
  storeName: string;
  currentDocument?: AppDocument | null;
  onApplyBlueprint: (
    blueprint: GeneratedBrandedAppBlueprintDTO,
    scopes?: BrandedAppAiApplyScopes,
  ) => void;
  onOpenSectionPicker: () => void;
  onOpenTemplates: () => void;
}

type ToneId = "minimal" | "luxury" | "vibrant" | "corporate";

const TONE_OPTIONS: Array<{ id: ToneId; label: string }> = [
  { id: "minimal", label: "Minimalista" },
  { id: "luxury", label: "Editorial Luxo" },
  { id: "vibrant", label: "Comercial Forte" },
  { id: "corporate", label: "Corporativo" },
];

const QUICK_PROMPTS = [
  "App completo de alta conversão destacando catálogo, diferenciais e atendimento direto",
  "Visual editorial sofisticado focado em experiência da marca, depoimentos e agendamento",
  "SuperApp de descoberta com busca no topo, atalhos rápidos, ofertas e fidelidade",
  "Portal premium de turismo e roteiros com cotação rápida, serviços e carteira do cliente",
];

export function BrandedAppAiPanel({
  storeId,
  storeName,
  currentDocument,
  onApplyBlueprint,
  onOpenSectionPicker,
  onOpenTemplates,
}: BrandedAppAiPanelProps) {
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState<ToneId>("minimal");
  const [blueprint, setBlueprint] = useState<GeneratedBrandedAppBlueprintDTO | null>(null);
  const [applyScopes, setApplyScopes] = useState<BrandedAppAiApplyScopes>({
    theme: true,
    chrome: true,
    sections: true,
  });

  const validatedDiff = blueprint && currentDocument
    ? validateAndDiffAiBlueprint({
        expectedAppId: storeId,
        currentDocument,
        candidateRaw: {
          ...currentDocument,
          theme: {
            ...currentDocument.theme,
            primaryColor: blueprint.theme.primaryColor,
            backgroundColor: blueprint.theme.backgroundColor,
            textColor: blueprint.theme.textColor,
            headingFont: blueprint.theme.headingFont || currentDocument.theme.headingFont,
            bodyFont: blueprint.theme.bodyFont || currentDocument.theme.bodyFont,
            surfaceStyle: blueprint.theme.surfaceStyle,
          },
          chrome: {
            ...currentDocument.chrome,
            headerVariant: blueprint.headerStyle as any,
          },
          navigation: {
            ...currentDocument.navigation,
            bottomNavStyle: blueprint.bottomNavStyle as any,
          },
          screens: currentDocument.screens.map((scr, idx) =>
            idx === 0
              ? {
                  ...scr,
                  blocks: blueprint.sections.map((sec, sIdx) => ({
                    id: `ai-preview-${sIdx}`,
                    sectionType: sec.section_type,
                    title: sec.title,
                    enabled: true,
                    layoutMode: "grid",
                    sourceType: "products",
                    itemsLimit: 8,
                    config: {
                      ...(sec.subtitle ? { subtitle: sec.subtitle } : {}),
                      ...(sec.badge ? { badge: sec.badge } : {}),
                      ...(sec.ctaLabel ? { ctaLabel: sec.ctaLabel } : {}),
                    },
                  })),
                }
              : scr,
          ),
        },
      })
    : null;

  const { mutate: generate, isPending } = useMutation({
    mutationFn: () =>
      generateBrandedAppBlueprintWithAiFn({
        data: {
          storeId,
          prompt:
            prompt.trim() ||
            `Monte um aplicativo moderno e completo para ${storeName}`,
          tone,
        },
      }),
    onSuccess: (res) => {
      setBlueprint(res);
      if (res.generationMode === "ai") {
        toast.success("Arquitetura do App gerada com IA!");
      } else {
        toast.info(
          res.providerErrorReason
            ? `Blueprint determinístico preparado (motivo IA: ${res.providerErrorReason}).`
            : "Blueprint determinístico do nicho preparado.",
        );
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar arquitetura do App.");
    },
  });

  return (
    <div data-testid="branded-app-ai-architect" className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-primary shrink-0" />
          <h3 className="text-sm font-bold text-foreground">Arquiteto IA do App</h3>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Descreva o estilo e os objetivos do app de {storeName}. O arquiteto cria estrutura, copy,
          tema e navegação para você revisar antes de aplicar.
        </p>
      </div>

      <div className="space-y-2">
        <Label className="text-xs font-semibold">Direção Estética</Label>
        <div className="grid grid-cols-2 gap-2">
          {TONE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTone(opt.id)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                tone === opt.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="app-ai-prompt" className="text-xs font-semibold">
          Objetivo do Aplicativo
        </Label>
        <Textarea
          id="app-ai-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder={`Ex: Quero um app elegante para ${storeName} com foco em conversão, destaque de pacotes/serviços e atendimento rápido...`}
          className="rounded-xl text-xs bg-background resize-none"
        />
        <div className="flex flex-wrap gap-2 pt-1">
          {QUICK_PROMPTS.map((qp, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setPrompt(qp)}
              className="min-h-11 px-3 py-2 rounded-lg border border-border bg-background hover:border-primary/50 text-left text-2xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {qp}
            </button>
          ))}
        </div>
      </div>

      <Button
        type="button"
        variant="default"
        disabled={isPending}
        onClick={() => generate()}
        className="w-full h-11 min-h-11 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {isPending ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <Bot className="size-4" />
        )}
        <span>{isPending ? "Projetando App..." : "Gerar Arquitetura do App"}</span>
      </Button>

      {blueprint && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <Badge variant="secondary" className="text-2xs font-bold">
                {blueprint.generationMode === "ai"
                  ? "Gerado via IA"
                  : "Blueprint Estruturado por Nicho"}
              </Badge>
              <p className="text-xs font-semibold text-foreground leading-relaxed">
                {blueprint.summary}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
              <span
                style={{ "--dyn-bg": blueprint.theme.primaryColor } as React.CSSProperties}
                className="size-4 rounded border border-border waesy-dyn-bg"
              />
              <span
                style={{ "--dyn-bg": blueprint.theme.backgroundColor } as React.CSSProperties}
                className="size-4 rounded border border-border waesy-dyn-bg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Layers className="size-4 text-primary" />
              <span>{blueprint.sections.length} seções planejadas</span>
            </div>
            <ol className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {blueprint.sections.map((sec, idx) => (
                <li
                  key={`${sec.section_type}-${idx}`}
                  className="rounded-xl border border-border bg-background px-3 py-2 space-y-1"
                >
                  <p className="text-xs font-bold text-foreground truncate">
                    {idx + 1}. {sec.title}
                  </p>
                  <p className="text-2xs text-muted-foreground truncate">
                    {getBrandedAppSectionMeta(sec.section_type).label}
                    {sec.subtitle ? ` · ${sec.subtitle}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          {/* Diff & Aplicação Parcial/Total com Undo */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <p className="text-xs font-bold text-foreground">
              Escopo da aplicação ({validatedDiff?.diff.length ?? 3} mudança(s))
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: "theme", label: "Tema & Cores" },
                  { key: "chrome", label: "Cabeçalho & Barra" },
                  { key: "sections", label: "Seções" },
                ] as const
              ).map((item) => {
                const active = applyScopes[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setApplyScopes((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground",
                    )}
                  >
                    {active && <Check className="size-3.5 shrink-0" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => generate()}
              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className="size-4" />
              <span>Refazer</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!applyScopes.theme && !applyScopes.chrome && !applyScopes.sections}
              onClick={() => onApplyBlueprint(blueprint, applyScopes)}
              className="flex-1 h-11 min-h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Check className="size-4" />
              <span>Aplicar no Rascunho</span>
            </Button>
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-border/60 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onOpenTemplates}
          className="h-11 min-h-11 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ver Modelos
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onOpenSectionPicker}
          className="h-11 min-h-11 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Catálogo Seções
        </Button>
      </div>
    </div>
  );
}
