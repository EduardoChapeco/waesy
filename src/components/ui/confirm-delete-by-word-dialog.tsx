import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const CONFIRMATION_WORDS = [
  "EXCLUIR",
  "APAGAR",
  "REMOVER",
  "CONFIRMAR",
  "DELETAR",
  "LIMPAR",
];

function pickRandomWord(): string {
  return CONFIRMATION_WORDS[Math.floor(Math.random() * CONFIRMATION_WORDS.length)];
}

export interface ConfirmDeleteByWordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  isLoading?: boolean;
  word?: string;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDeleteByWordDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Excluir Permanentemente",
  isLoading = false,
  word,
  onConfirm,
}: ConfirmDeleteByWordDialogProps) {
  const [challengeWord, setChallengeWord] = useState<string>(() => word || pickRandomWord());
  const [typedValue, setTypedValue] = useState("");

  useEffect(() => {
    if (open) {
      setChallengeWord((word || pickRandomWord()).toUpperCase());
      setTypedValue("");
    }
  }, [open, word]);

  const matches = typedValue.trim().toUpperCase() === challengeWord.toUpperCase();

  return (
    <Dialog open={open} onOpenChange={(next) => !isLoading && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md pt-safe-modal rounded-lg">
        <DialogHeader>
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-5 shrink-0" />
            <DialogTitle>{title}</DialogTitle>
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <p className="text-xs text-muted-foreground">
            Para confirmar esta ação irreversível, digite a palavra abaixo:
          </p>
          <div className="px-3 py-2 rounded-lg bg-muted border border-border/70 text-center font-mono text-sm font-bold tracking-widest text-foreground select-all">
            {challengeWord}
          </div>
          <div className="space-y-1">
            <Label htmlFor="confirm-delete-word-input" className="text-xs font-semibold">
              Palavra de confirmação
            </Label>
            <Input
              id="confirm-delete-word-input"
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              placeholder={`Digite ${challengeWord}`}
              autoComplete="off"
              className="h-11 rounded-lg font-mono text-sm uppercase"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isLoading}
            onClick={() => onOpenChange(false)}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!matches || isLoading}
            onClick={() => void onConfirm()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold gap-2"
          >
            <Trash2 className="size-3.5" />
            <span>{isLoading ? "Excluindo..." : confirmLabel}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
