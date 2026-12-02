import React, { useState } from "react";
import {
  FileText,
  Table,
  Presentation,
  Layout,
  FileCheck,
  Image,
  ExternalLink,
  Download,
  History,
  Layers,
  Compass,
  CheckCircle,
  AlertCircle,
  XCircle,
  Printer,
  Calendar,
  BarChart3,
  Building2,
  Code2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { CopilotMessageRenderer } from "./copilot-message-renderer";
import { cn } from "@/lib/utils";
import type { ChatArtifactType, ChatArtifactData } from "@/types/chat";
export type { ChatArtifactType, ChatArtifactData };

export interface ChatArtifactCardProps {
  artifact: ChatArtifactData;
  onOpenBuilder?: (artifact: ChatArtifactData) => void;
  onExport?: (artifact: ChatArtifactData, format: "pdf" | "csv" | "json" | "png") => void;
  onViewVersions?: (artifact: ChatArtifactData) => void;
  className?: string;
}

const ARTIFACT_TYPE_CONFIG: Record<
  ChatArtifactType,
  { label: string; icon: React.ElementType; defaultExport: "pdf" | "csv" | "json" | "png" }
> = {
  document: {
    label: "Documento",
    icon: FileText,
    defaultExport: "pdf",
  },
  spreadsheet: {
    label: "Planilha",
    icon: Table,
    defaultExport: "csv",
  },
  presentation: {
    label: "Apresentação",
    icon: Presentation,
    defaultExport: "pdf",
  },
  landing_page: {
    label: "Página de Apresentação",
    icon: Layout,
    defaultExport: "json",
  },
  proposal: {
    label: "Proposta Comercial",
    icon: FileCheck,
    defaultExport: "pdf",
  },
  image: {
    label: "Imagem Criada",
    icon: Image,
    defaultExport: "png",
  },
  itinerary: {
    label: "Roteiro",
    icon: Compass,
    defaultExport: "pdf",
  },
  travel_itinerary: {
    label: "Roteiro de Viagem",
    icon: Compass,
    defaultExport: "pdf",
  },
  chart: {
    label: "Gráfico Interativo",
    icon: BarChart3,
    defaultExport: "json",
  },
  interactive_table: {
    label: "Tabela Interativa",
    icon: Table,
    defaultExport: "csv",
  },
  biolink_cluster: {
    label: "Central de Contatos e Locais",
    icon: Building2,
    defaultExport: "json",
  },
  builder_bridge: {
    label: "Estrutura do Documento",
    icon: Layers,
    defaultExport: "json",
  },
  travel_dossier: {
    label: "Dossiê de Viagem",
    icon: Compass,
    defaultExport: "pdf",
  },
  document_preview: {
    label: "Prévia de Documento",
    icon: FileText,
    defaultExport: "pdf",
  },
  website: {
    label: "Página de Apresentação",
    icon: Layout,
    defaultExport: "json",
  },
  social_post: {
    label: "Publicação para Redes",
    icon: Layout,
    defaultExport: "json",
  },
  dashboard: {
    label: "Painel Executivo",
    icon: BarChart3,
    defaultExport: "json",
  },
  map_view: {
    label: "Mapa Interativo",
    icon: Compass,
    defaultExport: "json",
  },
  creative_post: {
    label: "Criativo para Redes",
    icon: Image,
    defaultExport: "png",
  },
  code: {
    label: "Código & Script",
    icon: Code2,
    defaultExport: "json",
  },
  video: {
    label: "Vídeo Gerado",
    icon: Video,
    defaultExport: "json",
  },
  omnibuilder: {
    label: "Projeto OmniBuilder",
    icon: Layout,
    defaultExport: "json",
  },
  carousel: {
    label: "Carrossel Social",
    icon: Layers,
    defaultExport: "json",
  },
  motion_video: {
    label: "Vídeo em Movimento",
    icon: Video,
    defaultExport: "json",
  },
  simlab_report: {
    label: "Relatório SimLab",
    icon: BarChart3,
    defaultExport: "json",
  },
  business_plan: {
    label: "Plano de Negócios",
    icon: FileText,
    defaultExport: "pdf",
  },
  web_app: {
    label: "Aplicação Web",
    icon: Layout,
    defaultExport: "json",
  },
  schedule_plan: {
    label: "Agenda & Tarefas",
    icon: Calendar,
    defaultExport: "json",
  },
};

// ── Barra de pontuação inline (sem cores literais — usa classes semânticas de token) ──
function ScoreBar({ value, max = 20 }: { value: number; max?: number }) {
  const pct = Math.round((value / max) * 100);
  const colorClass =
    pct >= 80
      ? "bg-success"
      : pct >= 60
      ? "bg-warning"
      : "bg-destructive";
  return (
    <div className="h-1 w-full rounded-full bg-border overflow-hidden">
      <div
        className={cn("h-full rounded-full transition-colors", colorClass)}
        style={{ width: `${pct}%` }}
        aria-valuenow={value}
        aria-valuemax={max}
        role="progressbar"
      />
    </div>
  );
}

// ── Painel colapsável de rubrica de qualidade de 5 dimensões ──
function QualityScorePanel({ rubric, totalScore }: { rubric: Record<string, number>; totalScore: number }) {
  const [open, setOpen] = React.useState(false);

  const statusIcon =
    totalScore >= 80 ? (
      <CheckCircle className="size-3.5 text-success shrink-0" aria-hidden="true" />
    ) : totalScore >= 60 ? (
      <AlertCircle className="size-3.5 text-warning-strong shrink-0" aria-hidden="true" />
    ) : (
      <XCircle className="size-3.5 text-destructive shrink-0" aria-hidden="true" />
    );

  const scoreLabel =
    totalScore >= 80 ? "Aprovado" : totalScore >= 60 ? "Revisao" : "Reprovado";

  const dimensionLabels: Record<string, string> = {
    nicheVocabulary: "Vocabulario",
    structuralCompleteness: "Estrutura",
    registryCompliance: "Conformidade",
    copyConciseness: "Concisao",
    exportHierarchy: "Hierarquia",
  };

  return (
    <div className="border border-border rounded-xl overflow-hidden bg-surface-card">
      <button
        type="button"
        onClick={() => setOpen(open === false)}
        className="w-full min-h-11 flex items-center justify-between px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        aria-expanded={open}
        aria-controls="rubric-panel"
      >
        <span className="flex items-center gap-2">
          {statusIcon}
          <span>Qualidade do Artefato</span>
        </span>
        <span className="flex items-center gap-2">
          <span
            className={cn(
              "font-mono tabular-nums",
              totalScore >= 80
                ? "text-success"
                : totalScore >= 60
                ? "text-warning-strong"
                : "text-destructive"
            )}
          >
            {totalScore}/100
          </span>
          <Badge
            variant="outline"
            className={cn(
              "text-2xs h-4 px-2",
              totalScore >= 80
                ? "border-green-500/40 text-green-600"
                : totalScore >= 60
                ? "border-warning/40 text-warning-strong"
                : "border-destructive/40 text-destructive"
            )}
          >
            {scoreLabel}
          </Badge>
        </span>
      </button>

      {open && (
        <div id="rubric-panel" className="px-3 pb-3 pt-1 space-y-2 bg-muted/10">
          {Object.entries(dimensionLabels).map(([key, label]) => {
            const val = (rubric as Record<string, number>)[key] ?? 0;
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-2xs text-muted-foreground">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums">{val}/20</span>
                </div>
                <ScoreBar value={val} max={20} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ChatArtifactCard({
  artifact,
  onOpenBuilder,
  onExport,
  onViewVersions,
  className,
}: ChatArtifactCardProps) {
  const config = ARTIFACT_TYPE_CONFIG[artifact.type] || {
    label: "Artefato",
    icon: Layers,
    defaultExport: "json",
  };
  const Icon = config.icon;

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const rubricData = (artifact.data as any)?.rubric as Record<string, number> | undefined;
  const qualityScore =
    typeof (artifact.data as any)?.rubric?.totalScore === "number"
      ? ((artifact.data as any).rubric.totalScore as number)
      : undefined;

  const handleOpenBuilder = () => {
    if (onOpenBuilder) {
      onOpenBuilder(artifact);
    } else {
      const docId = (artifact.data as any)?.experience_document_id || (artifact.data as any)?.documentId;
      if (docId) {
        window.location.href = `/workspace/builder/${docId}/editor`;
      } else {
        setIsPreviewOpen(true);
      }
    }
  };

  const handleExport = () => {
    if (onExport) {
      onExport(artifact, config.defaultExport);
    }
  };

  const travelDestination = (artifact.data as any)?.destination || (artifact.data as any)?.cidade || "";
  const travelDays = Array.isArray((artifact.data as any)?.days) ? (artifact.data as any).days : [];

  return (
    <>
      <article
      role="article"
      aria-label={`Artefato: ${artifact.title}`}
      className={cn(
        "rounded-2xl border border-border bg-surface-subtle hover:bg-surface-hover p-4 space-y-3 text-card-foreground transition-colors",
        className
      )}
    >
      {/* ── Topo do Card: Icone Semantico, Tipo e Versao ── */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-xl bg-surface-raised text-foreground flex items-center justify-center shrink-0 border border-border">
            <Icon className="size-5" aria-hidden="true" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-2xs font-semibold text-muted-foreground uppercase tracking-wider">
                {config.label}
              </span>
              <Badge variant="outline" className="text-2xs font-mono h-5 px-2 border-border">
                v{artifact.version}
              </Badge>
              {artifact.totalVersions != null && artifact.totalVersions > 1 && (
                <span className="text-2xs text-muted-foreground font-mono">
                  de {artifact.totalVersions}
                </span>
              )}
            </div>

            <h3 className="text-sm font-semibold text-foreground line-clamp-2 text-anti-truncate mt-1">
              {artifact.title}
            </h3>
          </div>
        </div>

        {artifact.authorName && (
          <div className="text-right shrink-0">
            <span className="text-2xs text-muted-foreground block line-clamp-1">
              {artifact.authorName}
            </span>
            {artifact.authorRole && (
              <span className="text-2xs text-muted-foreground font-medium block line-clamp-1">
                {artifact.authorRole}
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Sumario de Conteudo ── */}
      {artifact.previewSummary && (
        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
          {artifact.previewSummary}
        </p>
      )}

      {/* ── Painel de Qualidade (visivel apenas em artefatos de composicao) ── */}
      {rubricData != null && qualityScore != null && (
        <QualityScorePanel rubric={rubricData} totalScore={qualityScore} />
      )}

      {/* ── Acoes Nativas ── */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
        <div className="flex items-center gap-2">
          {onViewVersions && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onViewVersions(artifact)}
              className="h-11 min-h-11 px-3 text-xs text-muted-foreground hover:text-foreground rounded-xl gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Ver historico de versoes"
            >
              <History className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Versões</span>
            </Button>
          )}

          {onExport && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleExport}
              className="h-11 min-h-11 px-3 text-xs text-muted-foreground hover:text-foreground rounded-xl gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={`Exportar como ${config.defaultExport.toUpperCase()}`}
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Exportar</span>
            </Button>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          onClick={handleOpenBuilder}
          className="h-11 min-h-11 px-4 text-xs font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span>
            {artifact.type === "landing_page" || artifact.type === "website"
              ? "Abrir no Editor"
              : artifact.type === "spreadsheet"
              ? "Visualizar Dados"
              : artifact.type === "proposal"
              ? "Ver Proposta"
              : "Visualizar"}
          </span>
        </Button>
      </div>
    </article>

    {/* ── Modal de Pré-Visualização In-Place (Garante Zero 404) ── */}
    <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
      <DialogContent className="max-w-2xl max-h-dvh flex flex-col p-0 gap-0 overflow-hidden bg-card border-border">
        <DialogHeader className="p-4 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-2xs font-mono h-4 px-2 border-border/40">
              v{artifact.version}
            </Badge>
            <DialogTitle className="text-sm font-bold text-foreground">
              {artifact.title}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground line-clamp-1">
            {artifact.previewSummary || (artifact as any).summary || "Documento organizado pelo Assessor Waesy"}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {travelDestination || travelDays.length > 0 ? (
            <div className="space-y-4">
              <div className="p-3 rounded-lg border border-primary/20 bg-primary/5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Compass className="size-4 text-primary" />
                  <span className="text-xs font-bold text-foreground">
                    {travelDestination || "Roteiro Turístico"}
                  </span>
                </div>
                {travelDays.length > 0 && (
                  <Badge variant="secondary" className="text-2xs">
                    {travelDays.length} {travelDays.length === 1 ? "dia" : "dias"} planejados
                  </Badge>
                )}
              </div>

              {travelDays.map((d: any, idx: number) => (
                <div key={idx} className="p-3 rounded-lg border border-border bg-muted/10 space-y-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="size-3.5 text-primary" />
                    <span className="text-xs font-semibold text-foreground">
                      {d.day || `Dia ${idx + 1}`}: {d.title || d.theme || "Programação"}
                    </span>
                  </div>
                  {Array.isArray(d.activities || d.stops) && (
                    <ul className="text-xs text-muted-foreground space-y-2 list-disc pl-5">
                      {(d.activities || d.stops).map((act: any, aIdx: number) => (
                        <li key={aIdx}>
                          <strong className="text-foreground">{typeof act === "string" ? act : act.time || act.title}:</strong>{" "}
                          {typeof act === "object" ? (act.description || act.name || "") : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          ) : artifact.type === "spreadsheet" && Array.isArray((artifact.data as any)?.headers) && Array.isArray((artifact.data as any)?.rows) ? (
            <div className="table-wrapper overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b border-border font-semibold text-foreground">
                  <tr>
                    {((artifact.data as any).headers as string[]).map((h, i) => (
                      <th key={i} className="px-3 py-2 text-2xs font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {((artifact.data as any).rows as any[][]).slice(0, 50).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-muted/20">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-1 font-mono text-2xs truncate max-w-xs">{String(cell ?? "")}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : typeof (artifact.data as any)?.content === "string" ? (
            <CopilotMessageRenderer content={(artifact.data as any).content} openInternalLinksInNewTab />
          ) : (
            <div className="rounded-lg border border-border/60 bg-muted/20 p-4">
              <pre className="font-mono text-2xs text-muted-foreground whitespace-pre-wrap">{JSON.stringify(artifact.data, null, 2)}</pre>
            </div>
          )}
        </div>

        <div className="p-3 border-t border-border bg-muted/10 flex items-center justify-between shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-11 px-3 text-xs gap-2 focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <Printer className="size-3.5" />
            <span>Imprimir</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsPreviewOpen(false)}
            className="h-11 px-4 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </>
  );
}
