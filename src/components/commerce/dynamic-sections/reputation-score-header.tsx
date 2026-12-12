import * as React from "react";
import { useState } from "react";
import { ShieldCheck, Star, MessageSquare, AlertCircle, ThumbsUp, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ReputationComplaintModal } from "./reputation-complaint-modal";
import { cn } from "@/lib/utils";

interface ReputationScoreHeaderProps {
 content?: {
 store_id?: string;
 company_name?: string;
	 reputation_score?: number;
	 reputation_badge?: string;
	 provenance_status?: "observed_verified" | "user_reported" | "legacy_unverified";
 total_complaints?: number;
 resolved_percentage?: number;
 would_buy_again_percentage?: number;
 average_response_hours?: number;
 };
 design_tokens?: any;
}

export function ReputationScoreHeader({ content, design_tokens }: ReputationScoreHeaderProps) {
  const [isComplaintModalOpen, setIsComplaintModalOpen] = useState(false);

  const verified = content?.provenance_status === "observed_verified";
  const hasManualValues =
    content?.provenance_status === "user_reported" ||
    typeof content?.reputation_score === "number" ||
    typeof content?.resolved_percentage === "number" ||
    typeof content?.would_buy_again_percentage === "number" ||
    typeof content?.average_response_hours === "number" ||
    typeof content?.total_complaints === "number";

  const canDisplayValues = verified || hasManualValues;
  const score =
    canDisplayValues && typeof content?.reputation_score === "number"
      ? content.reputation_score
      : null;
  const badge =
    content?.reputation_badge ||
    (verified ? "Atendimento Auditado" : hasManualValues ? "Auto-declarado" : "Aguardando registros");
  const total =
    canDisplayValues && typeof content?.total_complaints === "number"
      ? content.total_complaints
      : null;
  const resolved =
    canDisplayValues && typeof content?.resolved_percentage === "number"
      ? content.resolved_percentage
      : null;
  const wouldBuyAgain =
    canDisplayValues && typeof content?.would_buy_again_percentage === "number"
      ? content.would_buy_again_percentage
      : null;
  const responseTime =
    canDisplayValues && typeof content?.average_response_hours === "number"
      ? content.average_response_hours
      : null;

  const provenanceCaption = verified ? "Fonte auditada" : "Informado pela empresa";
  const metricCards = [
    resolved !== null
      ? {
          id: "resolved",
          label: "Índice de Solução",
          value: `${resolved}%`,
          caption: provenanceCaption,
          icon: <ThumbsUp className="size-4 text-success-strong" />,
        }
      : null,
    wouldBuyAgain !== null
      ? {
          id: "rebuy",
          label: "Voltariam a Fazer Negócio",
          value: `${wouldBuyAgain}%`,
          caption: provenanceCaption,
          icon: <Star className="size-4 text-warning-strong" />,
        }
      : null,
    responseTime !== null
      ? {
          id: "response",
          label: "Tempo de Resposta",
          value: `${responseTime}h`,
          caption: provenanceCaption,
          icon: <Clock className="size-4 text-primary" />,
        }
      : null,
    total !== null
      ? {
          id: "total",
          label: "Manifestações Registradas",
          value: String(total),
          caption: provenanceCaption,
          icon: <MessageSquare className="size-4 text-primary" />,
        }
      : null,
  ].filter(Boolean) as Array<{
    id: string;
    label: string;
    value: string;
    caption: string;
    icon: React.ReactNode;
  }>;

  return (
    <div
      className={cn("w-full py-10 px-4 bg-muted/20 border-b border-border/40", design_tokens?.className)}
    >
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-card p-6 sm:p-8 rounded-lg border border-border/70">
          <div className="flex items-center gap-4">
            <div className="size-20 sm:size-24 rounded-lg bg-primary/10 border border-primary/25 flex flex-col items-center justify-center p-2 text-center shrink-0">
              <span className="text-2xl sm:text-3xl font-extrabold text-primary">
                {score === null ? "—" : score.toFixed(1)}
              </span>
              <span className="text-2xs uppercase font-bold text-muted-foreground tracking-wider">
                de 10.0
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-foreground">
                  {content?.company_name || "Reputação da Empresa"}
                </h1>
                <Badge variant="outline" className="text-muted-foreground border-border text-xs gap-1">
                  <ShieldCheck className="size-3.5" />
                  {verified
                    ? "Fonte observada"
                    : hasManualValues
                      ? "Auto-declarado"
                      : "Aguardando avaliações"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Classificação: <strong className="text-foreground">{badge}</strong>
              </p>
            </div>
          </div>

          <Button
            size="lg"
            variant="destructive"
            className="min-h-11 h-11 gap-2 font-semibold w-full md:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setIsComplaintModalOpen(true)}
          >
            <AlertCircle className="size-4" />
            Reclamar Desta Empresa
          </Button>
        </div>

        {metricCards.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {metricCards.map((card) => (
              <div
                key={card.id}
                className="p-4 rounded-lg border border-border/60 bg-card space-y-1"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {card.icon}
                  <span>{card.label}</span>
                </div>
                <div className="text-xl sm:text-2xl font-bold text-foreground">{card.value}</div>
                <div className="text-2xs text-muted-foreground">{card.caption}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground">
            Configure os indicadores no painel Conteúdo ou conecte a fonte de avaliações na aba Dados.
          </div>
        )}
      </div>

      <ReputationComplaintModal
        isOpen={isComplaintModalOpen}
        onClose={() => setIsComplaintModalOpen(false)}
        companyName={content?.company_name || "a Empresa"}
        entityId={content?.store_id || content?.company_name || "empresa"}
      />
    </div>
  );
}
