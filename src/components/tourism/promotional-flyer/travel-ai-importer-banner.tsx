/**
 * travel-ai-importer-banner.tsx — Zona de Importação Rápida por Print, Flyer ou PDF
 * Extração com IA (executeUnifiedAiCall) e Preenchimento Automático do CMS com Ctrl+V.
 */

import React, { useState, useEffect } from "react";
import { Star, UploadCloud, Loader2, Check, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { parseTravelMediaAI, type ExtractedTravelAdDTO } from "@/services/travel-ai-extractor.functions";
import { extractMediaFromClipboard } from "@/lib/clipboard-media";
import { formatMoney } from "@/lib/money";

interface TravelAiImporterBannerProps {
  onExtracted: (data: ExtractedTravelAdDTO) => void;
  className?: string;
}

export function TravelAiImporterBanner({ onExtracted, className = "" }: TravelAiImporterBannerProps) {
  const [inputMode, setInputMode] = useState<"file" | "text">("file");
  const [rawText, setRawText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [pendingExtracted, setPendingExtracted] = useState<ExtractedTravelAdDTO | null>(null);
  const [lastExtractedTitle, setLastExtractedTitle] = useState<string | null>(null);

  const processFiles = async (incomingFiles: File[]) => {
    const validFiles = incomingFiles.slice(0, 12).filter((file) => {
      if (file.size > 9 * 1024 * 1024) {
        toast.error(`O arquivo "${file.name}" excede o limite de 9MB.`);
        return false;
      }
      return true;
    });
    if (validFiles.length === 0) return;

    setIsAnalyzing(true);
    try {
      toast.loading(
        validFiles.length > 1
          ? `Analisando ${validFiles.length} arquivos com IA...`
          : "Analisando folder/print com IA...",
        { id: "ai-parse" },
      );

      const batchFiles = await Promise.all(
        validFiles.map(
          (file) =>
            new Promise<{ fileBase64: string; fileMime: string; fileName: string }>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = String(reader.result || "");
                const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
                const mime =
                  file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
                resolve({ fileBase64: base64, fileMime: mime, fileName: file.name });
              };
              reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}.`));
              reader.readAsDataURL(file);
            }),
        ),
      );

      const res = await parseTravelMediaAI({
        data:
          batchFiles.length === 1
            ? {
                fileBase64: batchFiles[0].fileBase64,
                fileMime: batchFiles[0].fileMime,
                fileName: batchFiles[0].fileName,
              }
            : { files: batchFiles },
      });

      if (res.success && res.data) {
        toast.success(`Dados extraídos: ${res.data.destination_city || res.data.title}! Revise e aplique.`, { id: "ai-parse" });
        setPendingExtracted(res.data);
      } else {
        toast.error("Não foi possível identificar informações no material.", { id: "ai-parse" });
      }
    } catch (err: any) {
      console.error("[TravelAiImporterBanner] Erro ao processar:", err);
      toast.error(err?.message || "Erro na leitura inteligente do documento.", { id: "ai-parse" });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const processRawText = async () => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      toast.error("Cole o texto do roteiro, cotação ou mensagem da operadora.");
      return;
    }
    setIsAnalyzing(true);
    try {
      toast.loading("Extraindo roteiro e tarifas do texto...", { id: "ai-parse" });
      const res = await parseTravelMediaAI({ data: { rawText: trimmed } });
      if (res.success && res.data) {
        toast.success(`Dados extraídos: ${res.data.destination_city || res.data.title}! Revise e aplique.`, { id: "ai-parse" });
        setPendingExtracted(res.data);
      } else {
        toast.error("Não foi possível identificar informações no texto.", { id: "ai-parse" });
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao extrair texto.", { id: "ai-parse" });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplyExtracted = () => {
    if (!pendingExtracted) return;
    setLastExtractedTitle(pendingExtracted.title);
    onExtracted(pendingExtracted);
    setPendingExtracted(null);
    toast.success("Dados do OCR aplicados ao pacote.");
  };

  // Suporte a Ctrl+V na janela
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      if (inputMode === "text") return;
      const media = await extractMediaFromClipboard(e);
      if (media && media.length > 0) {
        const pastedFiles = media.map((m) => m.file).filter((f): f is File => Boolean(f));
        if (pastedFiles.length > 0) {
          toast.info("Print colado da área de transferência! Processando...");
          processFiles(pastedFiles);
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [inputMode]);

  return (
    <div
      className={`rounded-lg border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-3 transition-colors duration-200 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-2xs">
              <Star className="size-4" />
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-foreground">
              Criação Automática por Imagem, PDF ou Texto
            </h3>
            <Badge variant="outline" className="text-2xs font-mono text-primary bg-primary/10 border-primary/20">
              Ctrl+V Ativo
            </Badge>
          </div>
          <p className="text-2xs text-muted-foreground">
            Cole um print (Ctrl+V), suba um folder PDF ou cole o texto de roteiro da operadora para preencher circuito, hotéis e tarifas.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="flex items-center bg-card border border-border rounded-lg p-1 gap-1">
            <button
              type="button"
              onClick={() => setInputMode("file")}
              className={`h-11 min-h-11 px-3 rounded-md text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${inputMode === "file" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              Print / PDF
            </button>
            <button
              type="button"
              onClick={() => setInputMode("text")}
              className={`h-11 min-h-11 px-3 rounded-md text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${inputMode === "text" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              Colar Texto
            </button>
          </div>

          {inputMode === "file" && (
            <label className="cursor-pointer">
              <input
                type="file"
                multiple
                accept="image/*,application/pdf"
                disabled={isAnalyzing}
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.currentTarget.value = "";
                  if (files.length > 0) processFiles(files);
                }}
                className="hidden"
              />
              <div className="inline-flex items-center gap-2 h-11 min-h-11 px-4 rounded-lg border border-primary/30 bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer shadow-2xs">
                {isAnalyzing ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary" />
                ) : (
                  <UploadCloud className="size-4 text-primary" />
                )}
                <span>{isAnalyzing ? "Lendo material..." : "Subir Print / Folder"}</span>
              </div>
            </label>
          )}
        </div>
      </div>

      {inputMode === "text" && (
        <div className="space-y-2">
          <Textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Cole aqui o texto completo do pacote, circuito, hotéis, voos, datas e condições enviado pela operadora..."
            className="min-h-24 text-xs bg-card rounded-lg"
            disabled={isAnalyzing}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={processRawText}
              disabled={isAnalyzing || !rawText.trim()}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isAnalyzing ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <FileText className="size-4" />
              )}
              <span>{isAnalyzing ? "Analisando texto..." : "Extrair Roteiro do Texto"}</span>
            </Button>
          </div>
        </div>
      )}

      {pendingExtracted && (
        <div className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-2xs font-bold uppercase tracking-wider text-primary block">
                Revisão Pré-Aplicação (OCR)
              </span>
              <h4 className="text-sm font-bold text-foreground">
                {pendingExtracted.title || pendingExtracted.destination_city}
              </h4>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setPendingExtracted(null)}
              aria-label="Descartar extração"
              className="size-11 shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" />
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 text-2xs">
            <Badge variant="outline">Destino: {pendingExtracted.destination_city}</Badge>
            <Badge variant="outline">Modal: {pendingExtracted.transport_type}</Badge>
            <Badge variant="outline">Hotéis: {pendingExtracted.hotels?.length || (pendingExtracted.hotel_name ? 1 : 0)}</Badge>
            <Badge variant="outline">Dias de Roteiro: {pendingExtracted.itinerary_days?.length || 0}</Badge>
            <Badge variant="outline">Transfers: {pendingExtracted.transfers?.length || 0}</Badge>
            {pendingExtracted.price_cents ? (
              <Badge variant="secondary">Valor: {formatMoney(pendingExtracted.price_cents)}</Badge>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingExtracted(null)}
              className="h-11 min-h-11 px-4 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              Descartar
            </Button>
            <Button
              type="button"
              onClick={handleApplyExtracted}
              className="h-11 min-h-11 px-4 text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Check className="size-4" />
              <span>Aplicar no Pacote</span>
            </Button>
          </div>
        </div>
      )}

      {lastExtractedTitle && !pendingExtracted && (
        <div className="pt-2 border-t border-border/40 flex items-center justify-between text-2xs text-muted-foreground">
          <span className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
            <Check className="size-3.5" /> Último anúncio aplicado: <strong>{lastExtractedTitle}</strong>
          </span>
          <span className="text-2xs font-mono text-muted-foreground">
            Campos aplicados no formulário
          </span>
        </div>
      )}
    </div>
  );
}
