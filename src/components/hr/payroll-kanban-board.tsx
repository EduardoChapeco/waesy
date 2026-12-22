import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import {
  Clock,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  FileText,
  Receipt,
} from "lucide-react";
import type { PayrollCalculationResult } from "@/lib/payroll-calculator";
import {
  FullViewportKanban,
  type KanbanColumnDefinition,
} from "@/components/workspace/kanban/full-viewport-kanban";

export type KanbanPayrollStage =
  | "apuracao"
  | "conferencia"
  | "aprovado_rh"
  | "enviado_financeiro"
  | "quitado";

export interface KanbanPayrollItem {
  employeeId: string;
  name: string;
  role: string;
  department?: string;
  employmentType: string;
  baseSalaryCents: number;
  netSalaryCents: number;
  stage: KanbanPayrollStage;
  hasPayslip: boolean;
}

interface PayrollKanbanBoardProps {
  items: KanbanPayrollItem[];
  calculations: Record<string, PayrollCalculationResult>;
  onAdvanceStage: (employeeId: string, nextStage: KanbanPayrollStage) => void;
  onOpenPayslip: (employeeId: string) => void;
}

const STAGES: Array<{
  id: KanbanPayrollStage;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}> = [
  {
    id: "apuracao",
    label: "1. Apuração & Ponto",
    description: "Espelho de ponto, horas extras, faltas e atestados",
    icon: Clock,
    color: "var(--warning)",
  },
  {
    id: "conferencia",
    label: "2. Conferência",
    description: "Cálculo de encargos INSS, IRRF, FGTS e vales",
    icon: ShieldCheck,
    color: "var(--primary)",
  },
  {
    id: "aprovado_rh",
    label: "3. Aprovado pelo RH",
    description: "Holerites emitidos e liberados para colaboradores",
    icon: FileText,
    color: "var(--accent-foreground)",
  },
  {
    id: "enviado_financeiro",
    label: "4. Na Tesouraria",
    description: "Obrigação em Contas a Pagar para liquidação",
    icon: Receipt,
    color: "var(--warning-strong)",
  },
  {
    id: "quitado",
    label: "5. Pago & Quitado",
    description: "Transferência bancária realizada com comprovante",
    icon: CheckCircle2,
    color: "var(--success)",
  },
];

export function PayrollKanbanBoard({
  items,
  calculations,
  onAdvanceStage,
  onOpenPayslip,
}: PayrollKanbanBoardProps) {
  const getNextStage = (current: KanbanPayrollStage): KanbanPayrollStage | null => {
    switch (current) {
      case "apuracao":
        return "conferencia";
      case "conferencia":
        return "aprovado_rh";
      case "aprovado_rh":
        return "enviado_financeiro";
      case "enviado_financeiro":
        return "quitado";
      default:
        return null;
    }
  };

  const columns: KanbanColumnDefinition<KanbanPayrollItem>[] = STAGES.map((stage) => {
    const stageItems = items.filter((item) => item.stage === stage.id);
    const stageTotalNetCents = stageItems.reduce((acc, cur) => acc + cur.netSalaryCents, 0);

    return {
      id: stage.id,
      title: stage.label,
      color: stage.color,
      items: stageItems,
      headerMeta: (
        <div className="space-y-1">
          <p className="text-2xs text-muted-foreground line-clamp-1">{stage.description}</p>
          <div className="text-xs font-mono font-bold text-foreground tabular-nums">
            {formatMoney(stageTotalNetCents)}
          </div>
        </div>
      ),
      emptyState: <span>Nenhum colaborador nesta etapa</span>,
      renderItem: (item) => {
        const calc = calculations[item.employeeId];
        const next = getNextStage(item.stage);

        return (
          <div
            key={item.employeeId}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/waesy-kanban-id", item.employeeId);
              e.dataTransfer.setData("text/plain", item.employeeId);
            }}
            className="p-3 rounded-xl border border-border/60 bg-card space-y-2 transition-colors hover:border-primary/40 cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring overflow-hidden min-w-0"
            tabIndex={0}
          >
            {/* Topo do Card */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-foreground line-clamp-1">{item.name}</p>
                <p className="text-xs text-muted-foreground line-clamp-1">{item.role}</p>
              </div>
              <Badge variant="outline" className="text-2xs uppercase font-bold shrink-0">
                {item.employmentType}
              </Badge>
            </div>

            {/* Dados Financeiros */}
            <div className="pt-1 border-t border-border/50 grid grid-cols-2 gap-1 text-xs">
              <div>
                <span className="text-muted-foreground block text-2xs">Bruto</span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {formatMoney(calc?.grossSalaryCents ?? item.baseSalaryCents)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-muted-foreground block text-2xs">Líquido</span>
                <span className="font-mono font-bold text-success tabular-nums">
                  {formatMoney(calc?.netSalaryCents ?? item.netSalaryCents)}
                </span>
              </div>
            </div>

            {/* Ações do Card */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-1 min-w-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenPayslip(item.employeeId)}
                className="h-11 min-h-11 sm:h-9 text-xs px-2 font-bold text-primary hover:text-primary gap-1"
              >
                <FileText className="size-3" />
                <span>Holerite</span>
              </Button>

              {next && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onAdvanceStage(item.employeeId, next)}
                  className="h-11 min-h-11 sm:h-9 text-xs px-2 font-bold gap-1 ml-auto"
                  title="Avançar para a próxima etapa"
                >
                  <span>Avançar</span>
                  <ArrowRight className="size-3" />
                </Button>
              )}
            </div>
          </div>
        );
      },
    };
  });

  return (
    <FullViewportKanban
      columns={columns}
      columnWidthClass="w-72 sm:w-80"
      onDropItem={(employeeId, targetStage) => {
        const found = items.find((i) => i.employeeId === employeeId);
        if (!found || found.stage === targetStage) return;
        onAdvanceStage(employeeId, targetStage as KanbanPayrollStage);
      }}
    />
  );
}
