import React, { useCallback, useEffect, useState } from "react";
import { Calendar, LayoutTemplate, Loader2, Play, Plus, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState } from "@/components/state/states";
import { EmailHtmlFrame } from "./EmailHtmlFrame";
import { compileEmailBlocksToTableHtml, type EmailBuilderBlock } from "@/lib/email/email-template-compiler";
import {
  createAndScheduleEmailCampaign,
  listCorporateEmailTemplates,
  saveCorporateEmailTemplate,
} from "@/services/corporate-email-templates.functions";

interface EmailTemplatesAndCampaignsPaneProps {
  storeId?: string;
}

const DEFAULT_BLOCKS: EmailBuilderBlock[] = [
  { id: "b1", type: "header", title: "Atualização da sua viagem" },
  { id: "b2", type: "text", content: "Olá {{nome}},\n\nConfira os detalhes atualizados do seu atendimento." },
  { id: "b3", type: "cta", buttonLabel: "Acessar Portal", buttonUrl: "https://waesy.com.br" },
  { id: "b4", type: "footer", content: "Atendimento Corporativo Waesy" },
];

export function EmailTemplatesAndCampaignsPane({ storeId }: EmailTemplatesAndCampaignsPaneProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<"general" | "transactional" | "commercial" | "support" | "campaign">("commercial");
  const [subject, setSubject] = useState("Novidades para você, {{nome}}");
  const [headerTitle, setHeaderTitle] = useState(DEFAULT_BLOCKS[0].title || "");
  const [bodyContent, setBodyContent] = useState(DEFAULT_BLOCKS[1].content || "");
  const [ctaLabel, setCtaLabel] = useState(DEFAULT_BLOCKS[2].buttonLabel || "");
  const [ctaUrl, setCtaUrl] = useState(DEFAULT_BLOCKS[2].buttonUrl || "");
  const [saving, setSaving] = useState(false);

  const [campaignMailbox, setCampaignMailbox] = useState("");
  const [campaignSchedule, setCampaignSchedule] = useState("");
  const [schedulingCampaign, setSchedulingCampaign] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listCorporateEmailTemplates({ data: { storeId } });
      setTemplates(res?.templates || []);
      setCampaigns(res?.campaigns || []);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar templates e campanhas.");
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentBlocks: EmailBuilderBlock[] = [
    { id: "h1", type: "header", title: headerTitle },
    { id: "t1", type: "text", content: bodyContent },
    ...(ctaLabel.trim() && ctaUrl.trim()
      ? [{ id: "c1", type: "cta" as const, buttonLabel: ctaLabel.trim(), buttonUrl: ctaUrl.trim() }]
      : []),
    { id: "f1", type: "footer", content: "Enviado via Waesy Mail Studio" },
  ];

  const previewCompiled = compileEmailBlocksToTableHtml({
    blocks: currentBlocks,
    unsubscribeUrl: "https://waesy.com.br/unsubscribe",
  });

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !subject.trim()) {
      toast.error("Informe nome e assunto do template.");
      return;
    }
    setSaving(true);
    try {
      await saveCorporateEmailTemplate({
        data: {
          storeId,
          name: name.trim(),
          category,
          subjectTemplate: subject.trim(),
          blocks: currentBlocks,
          variables: ["nome", "email"],
        },
      });
      setName("");
      toast.success("Template salvo e compilado para HTML table-safe.");
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar template.");
    } finally {
      setSaving(false);
    }
  };

  const handleDispatchCampaign = async (tpl?: any) => {
    if (!campaignMailbox.trim() || !campaignMailbox.includes("@")) {
      toast.error("Informe o e-mail remetente da campanha.");
      return;
    }
    setSchedulingCampaign(true);
    try {
      const res = await createAndScheduleEmailCampaign({
        data: {
          storeId,
          templateId: tpl?.id || null,
          name: tpl?.name || name.trim() || "Campanha CRM",
          mailboxAddress: campaignMailbox.trim(),
          subject: tpl?.subject_template || subject,
          bodyHtml: tpl?.body_html || previewCompiled.html,
          scheduledAt: campaignSchedule ? new Date(campaignSchedule).toISOString() : null,
        },
      });
      toast.success(`Campanha agendada para ${res.queuedRecipients} contato(s) do CRM.`);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao agendar campanha.");
    } finally {
      setSchedulingCampaign(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-background">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-foreground">Templates & Campanhas</h2>
            <p className="text-xs text-muted-foreground">
              Blocos compatíveis com Gmail/Outlook e disparos agendados com descadastro 1-clique.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={loadData}
            disabled={loading}
            className="h-11 min-h-11 gap-2 text-xs"
          >
            <RefreshCw className={loading ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} />
            <span>Atualizar</span>
          </Button>
        </div>

        {error ? (
          <ErrorState title="Erro ao carregar templates" description={error} onRetry={loadData} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleSaveTemplate} className="lg:col-span-6 rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <LayoutTemplate className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Builder de Template</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Nome do Template</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Boas-vindas CRM" className="h-11 text-xs" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Categoria</Label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as any)}
                    className="w-full h-11 rounded-md border border-border bg-background px-3 text-xs"
                  >
                    <option value="commercial">Comercial</option>
                    <option value="transactional">Transacional</option>
                    <option value="support">Suporte</option>
                    <option value="campaign">Campanha</option>
                    <option value="general">Geral</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Assunto (suporta {"{{nome}}"})</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="h-11 text-xs" />
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Título do Cabeçalho</Label>
                <Input value={headerTitle} onChange={(e) => setHeaderTitle(e.target.value)} className="h-11 text-xs" />
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Corpo da Mensagem</Label>
                <Textarea value={bodyContent} onChange={(e) => setBodyContent(e.target.value)} rows={4} className="text-xs" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">Botão CTA (opcional)</Label>
                  <Input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} className="h-11 text-xs" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">URL do CTA</Label>
                  <Input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} className="h-11 text-xs" />
                </div>
              </div>

              <Button type="submit" disabled={saving} className="w-full h-11 min-h-11 gap-2 text-xs font-semibold">
                {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
                <span>Salvar Template Table-Safe</span>
              </Button>
            </form>

            <div className="lg:col-span-6 space-y-6">
              <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                <h3 className="text-sm font-semibold text-foreground">Preview HTML Isolado</h3>
                <EmailHtmlFrame html={previewCompiled.html} fallbackText={previewCompiled.text} />
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                <h3 className="text-sm font-semibold text-foreground">Disparar Campanha CRM</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    value={campaignMailbox}
                    onChange={(e) => setCampaignMailbox(e.target.value)}
                    placeholder="remetente@seudominio.com.br"
                    className="h-11 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <Calendar className="size-4 text-muted-foreground shrink-0" />
                    <Input
                      type="datetime-local"
                      value={campaignSchedule}
                      onChange={(e) => setCampaignSchedule(e.target.value)}
                      className="h-11 text-xs"
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => void handleDispatchCampaign()}
                  disabled={schedulingCampaign}
                  className="w-full h-11 min-h-11 gap-2 text-xs font-semibold"
                >
                  {schedulingCampaign ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Send className="size-4" />}
                  <span>Agendar Disparo para Leads CRM</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Templates Salvos ({templates.length})</h3>
            {templates.length === 0 ? (
              <EmptyState title="Nenhum template salvo" description="Crie seu primeiro template ao lado." />
            ) : (
              <div className="space-y-2">
                {templates.map((tpl) => (
                  <div key={tpl.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{tpl.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{tpl.subject_template}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDispatchCampaign(tpl)}
                      className="h-11 min-h-11 gap-1 text-xs shrink-0"
                    >
                      <Play className="size-3.5" />
                      <span>Usar</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Campanhas ({campaigns.length})</h3>
            {campaigns.length === 0 ? (
              <EmptyState title="Nenhuma campanha" description="Agende disparos segmentados acima." />
            ) : (
              <div className="space-y-2">
                {campaigns.map((cmp) => (
                  <div key={cmp.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{cmp.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {cmp.total_recipients} destinatário(s) · {new Date(cmp.scheduled_at || cmp.created_at).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <Badge variant="secondary" className="text-xs shrink-0">{cmp.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
