import { useState, type ChangeEvent } from "react";
import { Download, FileJson, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  formatCampaignsToCsv,
  parseCampaignsCsvPreview,
  triggerTextDownload,
  type ParsedCampaignCsvPreview,
} from "@/lib/ad-tech/ads-csv";
import { importAdCampaignsBatchFn, type AdCampaign } from "@/services/ads.functions";

export interface AdsImportExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaigns: AdCampaign[];
  onImported: () => Promise<void> | void;
}

export function AdsImportExportDialog({
  open,
  onOpenChange,
  campaigns,
  onImported,
}: AdsImportExportDialogProps) {
  const [preview, setPreview] = useState<ParsedCampaignCsvPreview | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [isImporting, setIsImporting] = useState(false);

  const handleExportCsv = () => {
    const csv = formatCampaignsToCsv(campaigns);
    triggerTextDownload(`waesy-campanhas-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
    toast.success(`${campaigns.length} campanha(s) exportada(s) em CSV.`);
  };

  const handleExportJson = () => {
    const json = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        total: campaigns.length,
        campaigns,
      },
      null,
      2,
    );
    triggerTextDownload(
      `waesy-campanhas-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      "application/json;charset=utf-8",
    );
    toast.success(`${campaigns.length} campanha(s) exportada(s) em JSON.`);
  };

  const handleDownloadTemplate = () => {
    const template =
      "external_campaign_id,title,headline,format,status,target_location,target_radius_km,daily_budget_reais,total_budget_reais,spent_reais,impressions_count,clicks_count,destination_url\n" +
      "ext_demo_001,Promocao Local Fim de Semana,Desconto especial na loja,post_patrocinado,paused,Sao Miguel do Oeste,15,50.00,350.00,0.00,0,0,https://waesy.com.br";
    triggerTextDownload("modelo-importacao-campanhas.csv", template, "text/csv;charset=utf-8");
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const parsed = parseCampaignsCsvPreview(text);
    setPreview(parsed);
  };

  const handleConfirmImport = async () => {
    if (!preview || preview.valid.length === 0) return;
    setIsImporting(true);
    try {
      const res = await importAdCampaignsBatchFn({
        data: {
          rows: preview.valid.map((item) => item.data),
        },
      });
      toast.success(
        `Importação concluída: ${res.createdCount} criada(s), ${res.updatedCount} atualizada(s).`,
      );
      setPreview(null);
      setFileName("");
      await onImported();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao importar campanhas.");
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">Exportar e Importar Campanhas</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Exporte relatórios em CSV/JSON ou importe campanhas em lote com validação e deduplicação automática.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Export Section */}
          <div className="rounded-lg border border-border/60 bg-muted/20 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-foreground">Exportação</span>
              <Badge variant="outline" className="text-xs">
                {campaigns.length} campanha(s)
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={campaigns.length === 0}
                onClick={handleExportCsv}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <FileSpreadsheet className="size-4" />
                <span>Baixar CSV</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={campaigns.length === 0}
                onClick={handleExportJson}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <FileJson className="size-4" />
                <span>Baixar JSON</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleDownloadTemplate}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Download className="size-4" />
                <span>Modelo CSV</span>
              </Button>
            </div>
          </div>

          {/* Import Section */}
          <div className="rounded-lg border border-border/60 bg-card p-4 space-y-3">
            <div className="space-y-1">
              <span className="text-xs font-bold text-foreground block">Importação em Lote (CSV)</span>
              <p className="text-xs text-muted-foreground">
                Campanhas são deduplicadas por ID externo ou título + formato. Novos itens entram como pausados.
              </p>
            </div>

            <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border p-4 cursor-pointer hover:bg-muted/20 transition-colors min-h-11">
              <Upload className="size-4 text-muted-foreground" />
              <span className="text-xs font-medium text-foreground">
                {fileName || "Selecionar arquivo .csv"}
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {preview && (
              <div className="space-y-2 rounded-lg bg-muted/30 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-xs">
                    Válidas: {preview.valid.length}
                  </Badge>
                  <Badge variant="secondary" className="text-xs">
                    Duplicadas no arquivo: {preview.duplicateInFileCount}
                  </Badge>
                  {preview.errors.length > 0 && (
                    <Badge variant="destructive" className="text-xs">
                      Erros: {preview.errors.length}
                    </Badge>
                  )}
                </div>

                {preview.errors.length > 0 && (
                  <div className="max-h-28 overflow-y-auto space-y-1 pt-1 text-destructive">
                    {preview.errors.slice(0, 10).map((err) => (
                      <p key={err.rowNumber}>
                        Linha {err.rowNumber}: {err.message}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="h-11 min-h-11 rounded-lg text-xs"
          >
            Fechar
          </Button>
          <Button
            type="button"
            disabled={!preview || preview.valid.length === 0 || isImporting}
            onClick={handleConfirmImport}
            className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
          >
            {isImporting && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
            <span>
              {isImporting
                ? "Importando..."
                : `Importar ${preview?.valid.length || 0} campanha(s)`}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
