import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Plane,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPortalDateBr, toSafePortalHref } from "@/lib/tourism/traveler-portal-normalization";

interface TravelerVisasAndBoardingTabProps {
  boardingStage: string | null | undefined;
  boardingChecklist: any[];
  visas: any[];
  procedures: any[];
  uploadingProcId: string | null;
  onToggleChecklistItem: (item: any) => Promise<void>;
  onUploadProcedureFile: (procedureId: string, file: File) => Promise<void>;
}

const BOARDING_STAGES = [
  { key: "confirmed", label: "Reserva Confirmada" },
  { key: "vouchers_ready", label: "Vouchers Emitidos" },
  { key: "checkin_48h", label: "Check-in 48h" },
  { key: "traveling", label: "Em Viagem" },
  { key: "post_trip", label: "Concluída" },
];

export function TravelerVisasAndBoardingTab({
  boardingStage,
  boardingChecklist,
  visas,
  procedures,
  uploadingProcId,
  onToggleChecklistItem,
  onUploadProcedureFile,
}: TravelerVisasAndBoardingTabProps) {
  const activeStageIndex = Math.max(
    0,
    BOARDING_STAGES.findIndex((s) => s.key === boardingStage),
  );
  const activeStageLabel = BOARDING_STAGES[activeStageIndex]?.label || "Reserva Confirmada";

  const completedCount = boardingChecklist.filter((c) => Boolean(c.is_completed)).length;
  const enabledProcedures = procedures.filter((p) => p.enabled !== false);

  return (
    <div className="space-y-6">
      {/* 1. STEPPER VISUAL DE EMBARQUE + CHECKLIST INTERATIVO */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Plane className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Status de Embarque em Tempo Real
              </h2>
              <p className="text-xs text-muted-foreground">
                Acompanhe cada etapa sincronizada diretamente com a operação da agência.
              </p>
            </div>
          </div>

          <Badge variant="secondary" className="px-3 py-1 text-xs font-bold">
            {activeStageLabel}
          </Badge>
        </div>

        {/* Stepper Visual de 5 Etapas */}
        <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {BOARDING_STAGES.map((stage, idx) => {
            const isCompleted = idx < activeStageIndex;
            const isCurrent = idx === activeStageIndex;
            return (
              <li
                key={stage.key}
                className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  isCurrent
                    ? "bg-primary text-primary-foreground"
                    : isCompleted
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "bg-muted/40 text-muted-foreground"
                }`}
              >
                <span className="size-5 rounded-full bg-background/20 flex items-center justify-center text-2xs font-mono font-bold shrink-0">
                  {idx + 1}
                </span>
                <span className="break-words leading-tight">{stage.label}</span>
              </li>
            );
          })}
        </ol>

        {/* Checklist de Embarque Interativo */}
        {boardingChecklist.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground">Checklist de Preparação</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {completedCount} de {boardingChecklist.length} concluído(s)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {boardingChecklist.map((chk: any) => (
                <button
                  key={chk.id}
                  type="button"
                  onClick={() => void onToggleChecklistItem(chk)}
                  className="p-4 rounded-xl bg-muted/40 hover:bg-muted/70 flex items-center justify-between gap-3 text-left min-h-11 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2
                      className={`size-4 shrink-0 ${
                        chk.is_completed ? "text-emerald-500" : "text-muted-foreground/50"
                      }`}
                    />
                    <span
                      className={`text-xs font-semibold break-words ${
                        chk.is_completed ? "line-through text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {chk.label}
                    </span>
                  </div>
                  <Badge variant={chk.is_completed ? "secondary" : "outline"} className="text-2xs shrink-0">
                    {chk.is_completed ? "Concluído" : "Pendente"}
                  </Badge>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. PROCESSOS DE VISTO CONSULAR */}
      {Array.isArray(visas) && visas.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-border/60">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <FileCheck2 className="size-4" />
            </div>
            <h2 className="text-base font-bold text-foreground">
              Processos de Visto Consular ({visas.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visas.map((visa: any) => {
              const isIssued = visa.status === "aprovado" || visa.status === "entregue";
              return (
                <div key={visa.id} className="p-4 rounded-xl bg-muted/40 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">
                      {visa.country} · {visa.visa_category}
                    </span>
                    <Badge variant={isIssued ? "secondary" : "outline"}>
                      {isIssued
                        ? "Visto Emitido"
                        : visa.status?.replace(/_/g, " ") || "Em andamento"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">Titular: {visa.client_name}</p>
                  {visa.expected_date && (
                    <p className="text-muted-foreground font-mono">
                      Previsão: {formatPortalDateBr(visa.expected_date)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. DOCUMENTOS EXIGIDOS & LEITURA INTELIGENTE (OCR) — OMITIDO SE VAZIO (B.33) */}
      {enabledProcedures.length > 0 && (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-border/60">
          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="size-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">
              Documentos Exigidos & Leitura OCR
            </h2>
            <p className="text-xs text-muted-foreground">
              Envie passaporte, visto ou vacina para validação automática pela equipe.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {enabledProcedures.map((proc: any) => {
              const isDone = proc.status === "concluido" || proc.status === "visto_emitido";
              const safeProof = toSafePortalHref(proc.proof_url);
              return (
                <div key={proc.id} className="p-4 rounded-xl bg-muted/40 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm text-foreground">{proc.title}</span>
                    <Badge variant={isDone ? "secondary" : "outline"}>
                      {proc.status === "visto_emitido"
                        ? "Visto Emitido"
                        : proc.status === "concluido"
                          ? "Concluído"
                          : proc.status === "em_analise"
                            ? "Em Análise"
                            : "Pendente"}
                    </Badge>
                  </div>

                  {proc.instructions && (
                    <p className="text-muted-foreground leading-relaxed">{proc.instructions}</p>
                  )}

                  {proc.ocr_data && (
                    <div className="p-3 rounded-lg bg-background space-y-1 text-2xs text-foreground">
                      <div className="font-mono">
                        OCR: {proc.ocr_data.full_name || ""}{" "}
                        {proc.ocr_data.document_number ? `· Doc ${proc.ocr_data.document_number}` : ""}{" "}
                        {proc.ocr_data.document_expiry || proc.ocr_data.expiry_date
                          ? `· Validade ${proc.ocr_data.document_expiry || proc.ocr_data.expiry_date}`
                          : ""}
                      </div>
                      {proc.ocr_data.ocr_validation?.message && (
                        <div
                          className={`font-semibold ${
                            proc.ocr_data.ocr_validation.status === "expired"
                              ? "text-destructive"
                              : proc.ocr_data.ocr_validation.status === "warning_6m"
                                ? "text-warning-strong"
                                : "text-emerald-600"
                          }`}
                        >
                          {proc.ocr_data.ocr_validation.message}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center gap-2 text-xs font-bold cursor-pointer focus-within:ring-2 focus-within:ring-primary">
                      <ScanLine className="size-4" />
                      <span>
                        {uploadingProcId === proc.id ? "Processando OCR..." : "Enviar Anexo + OCR"}
                      </span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="sr-only"
                        disabled={uploadingProcId === proc.id}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void onUploadProcedureFile(proc.id, file);
                        }}
                      />
                    </label>

                    {safeProof && (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                      >
                        <a href={safeProof} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="size-3.5" />
                          <span>Ver Anexo</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </section>
      )}
    </div>
  );
}
