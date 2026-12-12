import { Plus, RefreshCw, Scale, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { TourismClausePreset } from "@/lib/contracts/travel-contract-autofill";

interface ContractClausesAndAddendumsPanelProps {
  isTourism: boolean;
  isLocked: boolean;
  clausePreset: TourismClausePreset;
  extraClauses: string[];
  onChangePreset: (preset: TourismClausePreset) => void;
  onChangeExtraClauses: (next: string[]) => void;
  onRecompileClauses: () => void;
}

export function ContractClausesAndAddendumsPanel({
  isTourism,
  isLocked,
  clausePreset,
  extraClauses,
  onChangePreset,
  onChangeExtraClauses,
  onRecompileClauses,
}: ContractClausesAndAddendumsPanelProps) {
  return (
    <div className="space-y-3 pt-2 border-t border-border/60">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <Scale className="size-3.5 text-primary" />
          Cláusulas & Adendos
        </span>
        {!isLocked && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChangeExtraClauses([...extraClauses, ""])}
            className="h-11 sm:h-8 px-2 text-xs gap-1"
          >
            <Plus className="size-3.5" />
            Adendo
          </Button>
        )}
      </div>

      {isTourism && (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Conjunto de Cláusulas</Label>
          <Select
            disabled={isLocked}
            value={clausePreset}
            onValueChange={(val: TourismClausePreset) => onChangePreset(val)}
          >
            <SelectTrigger className="h-11 sm:h-9 text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="full_49">Turismo Completo (49 Cláusulas Auditadas)</SelectItem>
              <SelectItem value="agency">Cláusulas da Agência + Política</SelectItem>
              <SelectItem value="summary_5">Turismo Resumido (5 Cláusulas)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {extraClauses.map((clause, idx) => (
        <div key={idx} className="flex items-start gap-2">
          <Textarea
            disabled={isLocked}
            placeholder={`Disposição adicional ${idx + 1}...`}
            value={clause}
            onChange={(e) =>
              onChangeExtraClauses(
                extraClauses.map((c, i) => (i === idx ? e.target.value : c)),
              )
            }
            className="min-h-20 text-xs bg-background"
          />
          {!isLocked && (
            <button
              type="button"
              aria-label="Remover adendo"
              onClick={() =>
                onChangeExtraClauses(extraClauses.filter((_, i) => i !== idx))
              }
              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      ))}

      {!isLocked && (
        <Button
          type="button"
          variant="outline"
          onClick={onRecompileClauses}
          className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-2"
        >
          <RefreshCw className="size-3.5" />
          Aplicar Cláusulas na Minuta
        </Button>
      )}
    </div>
  );
}
