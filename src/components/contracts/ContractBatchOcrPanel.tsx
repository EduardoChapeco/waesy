import { useRef, useState } from "react";
import { FileText, Loader2, ScanLine, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readFileAsDataUrl } from "@/lib/media-utils";
import { cn } from "@/lib/utils";
import {
  extractContractPackageFromOcrBatch,
  type OcrBatchContractPackageResult,
} from "@/services/contracts.functions";

interface ContractBatchOcrPanelProps {
  isLocked: boolean;
  onExtracted: (result: OcrBatchContractPackageResult) => void;
}

export function ContractBatchOcrPanel({
  isLocked,
  onExtracted,
}: ContractBatchOcrPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const handleSelectFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const valid = incoming.filter((f) => f.size <= 11 * 1024 * 1024);
    if (valid.length < incoming.length) {
      toast.warning("Arquivos acima de 11 MB foram ignorados.");
    }
    setFiles((prev) => [...prev, ...valid].slice(0, 10));
  };

  const handleAnalyzeBatch = async () => {
    if (files.length === 0 || isLocked) return;
    setIsAnalyzing(true);
    try {
      const payloadFiles = await Promise.all(
        files.map(async (file) => {
          const dataUrl = await readFileAsDataUrl(file);
          const base64 = dataUrl.split(",")[1] || "";
          const mimeType =
            file.type ||
            (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
          return { base64, mimeType, fileName: file.name };
        }),
      );

      const result = await extractContractPackageFromOcrBatch({
        data: { files: payloadFiles },
      });
      onExtracted(result);
      setFiles([]);
      if (inputRef.current) inputRef.current.value = "";
      toast.success(
        `OCR concluído: ${result.payers.length} pagador(es) e ${result.passengers.length} viajante(s) extraído(s).`,
      );
    } catch (err: any) {
      toast.error(err?.message || "Falha ao extrair documentos via OCR.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-3 bg-muted/30 rounded-lg p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground flex items-center gap-2">
          <ScanLine className="size-3.5 text-primary" />
          Extrator OCR em Lote
        </span>
        {files.length > 0 && (
          <span className="text-xs text-muted-foreground">{files.length}/10 arquivo(s)</span>
        )}
      </div>

      <label
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-4 text-center transition-colors",
          isLocked || isAnalyzing
            ? "opacity-60 cursor-not-allowed"
            : "hover:border-primary/60 hover:bg-muted/40 cursor-pointer",
        )}
      >
        <Upload className="size-5 text-primary" />
        <span className="text-xs font-medium text-foreground">
          Anexar RG, CNH, Passaporte, CNPJ, Voucher ou Comprovante
        </span>
        <span className="text-xs text-muted-foreground">
          Múltiplos arquivos PDF ou imagem (até 11 MB cada)
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          disabled={isLocked || isAnalyzing}
          accept="image/*,application/pdf,.pdf"
          className="sr-only"
          onChange={(e) => {
            handleSelectFiles(e.target.files);
            e.currentTarget.value = "";
          }}
        />
      </label>

      {files.length > 0 && (
        <div className="space-y-2">
          {files.map((file, idx) => (
            <div
              key={`${file.name}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-md bg-background px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="size-3.5 text-primary shrink-0" />
                <span className="truncate font-medium text-foreground">{file.name}</span>
              </div>
              <button
                type="button"
                aria-label="Remover arquivo"
                disabled={isAnalyzing}
                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Button
        type="button"
        variant="secondary"
        disabled={isLocked || isAnalyzing || files.length === 0}
        onClick={handleAnalyzeBatch}
        className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-2"
      >
        {isAnalyzing ? (
          <>
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            Extraindo dados do lote...
          </>
        ) : (
          <>
            <ScanLine className="size-3.5" />
            Extrair e Preencher Contrato
          </>
        )}
      </Button>
    </div>
  );
}
