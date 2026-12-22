import React, { useEffect, useState } from "react";
import { Building2, CheckCircle2, DollarSign, Link2, Loader2, Megaphone, Radio, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ImageUpload } from "@/components/ui/image-upload";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createSponsorFullFn,
  updateSponsorFullFn,
  type SponsorFullDTO,
} from "@/services/sponsors.functions";
import {
  SPONSOR_BILLING_CYCLES,
  SPONSOR_BILLING_MODELS,
  SPONSOR_CONTRACT_STATUSES,
  SPONSOR_PLACEMENT_ZONES,
  SPONSOR_TIERS,
  type SponsorBillingCycle,
  type SponsorBillingModel,
  type SponsorContractStatus,
  type SponsorTier,
} from "@/lib/sponsors/sponsor-constants";
import { toast } from "sonner";

export interface SponsorFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sponsor?: SponsorFullDTO | null;
  onSaved: (saved: SponsorFullDTO) => void;
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

export function SponsorFormDialog({ open, onOpenChange, sponsor, onSaved }: SponsorFormDialogProps) {
  const isEditing = Boolean(sponsor?.id);
  const [activeTab, setActiveTab] = useState("empresa");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Empresa & Contato
  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [industryCategory, setIndustryCategory] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [ctaLabel, setCtaLabel] = useState("Saiba Mais");
  const [description, setDescription] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");

  // Comercial & ROI
  const [tier, setTier] = useState<SponsorTier>("standard");
  const [contractStatus, setContractStatus] = useState<SponsorContractStatus>("active");
  const [billingModel, setBillingModel] = useState<SponsorBillingModel>("fixed_monthly");
  const [billingCycle, setBillingCycle] = useState<SponsorBillingCycle>("monthly");
  const [investmentBRL, setInvestmentBRL] = useState("");
  const [contractReference, setContractReference] = useState("");
  const [maxImpressionsQuota, setMaxImpressionsQuota] = useState("");
  const [maxClicksQuota, setMaxClicksQuota] = useState("");
  const [targetLeadsGoal, setTargetLeadsGoal] = useState("");
  const [showInvestmentOnReport, setShowInvestmentOnReport] = useState(false);

  // Canais & Regras
  const [placementMode, setPlacementMode] = useState<"all" | "specific">("all");
  const [allowedPlacements, setAllowedPlacements] = useState<string[]>([]);
  const [priorityWeight, setPriorityWeight] = useState("10");
  const [targetCitiesText, setTargetCitiesText] = useState("");
  const [targetCategoriesText, setTargetCategoriesText] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  // Vínculos
  const [sponsorStoreId, setSponsorStoreId] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!open) return;
    setActiveTab("empresa");
    if (sponsor) {
      setName(sponsor.name || "");
      setLegalName(sponsor.legal_name || "");
      setDocumentId(sponsor.document_id || "");
      setIndustryCategory(sponsor.industry_category || "");
      setContactName(sponsor.contact_name || "");
      setContactEmail(sponsor.contact_email || "");
      setContactPhone(sponsor.contact_phone || "");
      setWhatsappNumber(sponsor.whatsapp_number || "");
      setWebsiteUrl(sponsor.website_url || "");
      setCtaLabel(sponsor.cta_label || "Saiba Mais");
      setDescription(sponsor.description || "");
      setLogoUrl(sponsor.logo_url || "");
      setBannerUrl(sponsor.banner_url || "");
      setVideoUrl(sponsor.video_url || "");
      setTier(sponsor.tier || "standard");
      setContractStatus(sponsor.contract_status || "active");
      setBillingModel(sponsor.billing_model || "fixed_monthly");
      setBillingCycle(sponsor.billing_cycle || "monthly");
      setInvestmentBRL(
        sponsor.investment_cents ? (sponsor.investment_cents / 100).toFixed(2) : "",
      );
      setContractReference(sponsor.contract_reference || "");
      setMaxImpressionsQuota(
        sponsor.max_impressions_quota != null ? String(sponsor.max_impressions_quota) : "",
      );
      setMaxClicksQuota(sponsor.max_clicks_quota != null ? String(sponsor.max_clicks_quota) : "");
      setTargetLeadsGoal(sponsor.target_leads_goal != null ? String(sponsor.target_leads_goal) : "");
      setShowInvestmentOnReport(Boolean(sponsor.show_investment_on_report));
      setPlacementMode(sponsor.placement_mode || "all");
      setAllowedPlacements(Array.isArray(sponsor.allowed_placements) ? sponsor.allowed_placements : []);
      setPriorityWeight(String(sponsor.priority_weight || 10));
      setTargetCitiesText((sponsor.target_cities || []).join(", "));
      setTargetCategoriesText((sponsor.target_categories || []).join(", "));
      setStartsAt(toDateInputValue(sponsor.starts_at));
      setEndsAt(toDateInputValue(sponsor.ends_at));
      setSponsorStoreId(sponsor.sponsor_store_id || "");
      setInternalNotes(sponsor.internal_notes || "");
      setActive(sponsor.active !== false);
    } else {
      setName("");
      setLegalName("");
      setDocumentId("");
      setIndustryCategory("");
      setContactName("");
      setContactEmail("");
      setContactPhone("");
      setWhatsappNumber("");
      setWebsiteUrl("");
      setCtaLabel("Saiba Mais");
      setDescription("");
      setLogoUrl("");
      setBannerUrl("");
      setVideoUrl("");
      setTier("standard");
      setContractStatus("active");
      setBillingModel("fixed_monthly");
      setBillingCycle("monthly");
      setInvestmentBRL("");
      setContractReference("");
      setMaxImpressionsQuota("");
      setMaxClicksQuota("");
      setTargetLeadsGoal("");
      setShowInvestmentOnReport(false);
      setPlacementMode("all");
      setAllowedPlacements([]);
      setPriorityWeight("10");
      setTargetCitiesText("");
      setTargetCategoriesText("");
      setStartsAt("");
      setEndsAt("");
      setSponsorStoreId("");
      setInternalNotes("");
      setActive(true);
    }
  }, [open, sponsor]);

  const togglePlacement = (zoneId: string) => {
    setAllowedPlacements((prev) =>
      prev.includes(zoneId) ? prev.filter((id) => id !== zoneId) : [...prev, zoneId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Informe o nome da marca ou empresa.");
      setActiveTab("empresa");
      return;
    }

    const parsedInvestment = Number(investmentBRL.replace(",", "."));
    const investmentCents =
      Number.isFinite(parsedInvestment) && parsedInvestment > 0
        ? Math.round(parsedInvestment * 100)
        : 0;

    const parseOptionalInt = (raw: string): number | null => {
      const cleaned = raw.trim();
      if (!cleaned) return null;
      const n = Number.parseInt(cleaned, 10);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    const parseList = (raw: string): string[] =>
      raw
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    const payload = {
      name: name.trim(),
      legal_name: legalName.trim() || null,
      document_id: documentId.trim() || null,
      industry_category: industryCategory.trim() || null,
      contact_name: contactName.trim() || null,
      contact_email: contactEmail.trim() || null,
      contact_phone: contactPhone.trim() || null,
      whatsapp_number: whatsappNumber.trim() || null,
      website_url: websiteUrl.trim() || null,
      cta_label: ctaLabel.trim() || "Saiba Mais",
      description: description.trim() || null,
      logo_url: logoUrl.trim() || null,
      banner_url: bannerUrl.trim() || null,
      video_url: videoUrl.trim() || null,
      tier,
      contract_status: contractStatus,
      billing_model: billingModel,
      billing_cycle: billingCycle,
      investment_cents: investmentCents,
      contract_reference: contractReference.trim() || null,
      max_impressions_quota: parseOptionalInt(maxImpressionsQuota),
      max_clicks_quota: parseOptionalInt(maxClicksQuota),
      target_leads_goal: parseOptionalInt(targetLeadsGoal),
      show_investment_on_report: showInvestmentOnReport,
      placement_mode: placementMode,
      allowed_placements: allowedPlacements,
      priority_weight: Math.max(1, Math.min(100, Number.parseInt(priorityWeight, 10) || 10)),
      target_cities: parseList(targetCitiesText),
      target_categories: parseList(targetCategoriesText),
      starts_at: startsAt ? new Date(`${startsAt}T00:00:00.000Z`).toISOString() : null,
      ends_at: endsAt ? new Date(`${endsAt}T23:59:59.999Z`).toISOString() : null,
      sponsor_store_id: sponsorStoreId.trim() || null,
      internal_notes: internalNotes.trim() || null,
      active,
    };

    setIsSubmitting(true);
    try {
      const saved =
        isEditing && sponsor
          ? await updateSponsorFullFn({ data: { id: sponsor.id, ...payload } })
          : await createSponsorFullFn({ data: payload });

      toast.success(
        isEditing ? "Patrocinador atualizado com sucesso." : "Patrocinador cadastrado na Rede Display.",
      );
      onSaved(saved);
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar patrocinador.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl p-0 overflow-hidden sm:rounded-xl bg-background">
        <DialogHeader className="px-6 pt-6 pb-4 bg-muted/30 border-b border-border/60">
          <DialogTitle className="flex items-center gap-2 text-lg font-black tracking-tight">
            <Megaphone className="size-5 text-primary" />
            <span>{isEditing ? "Editar Patrocinador" : "Novo Patrocinador"}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Cadastro completo com contrato, retorno de investimento e regras de veiculação.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="px-6 pt-3 border-b border-border/60 overflow-x-auto no-scrollbar"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
              <TabsList variant="line" className="gap-4">
                <TabsTrigger value="empresa" className="gap-2 text-xs font-bold">
                  <Building2 className="size-3.5" />
                  <span>Empresa</span>
                </TabsTrigger>
                <TabsTrigger value="comercial" className="gap-2 text-xs font-bold">
                  <DollarSign className="size-3.5" />
                  <span>Contrato e ROI</span>
                </TabsTrigger>
                <TabsTrigger value="canais" className="gap-2 text-xs font-bold">
                  <Radio className="size-3.5" />
                  <span>Canais e Regras</span>
                </TabsTrigger>
                <TabsTrigger value="vinculos" className="gap-2 text-xs font-bold">
                  <Link2 className="size-3.5" />
                  <span>Vínculos</span>
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="p-6 max-h-vh-65 overflow-y-auto no-scrollbar space-y-5">
              <TabsContent value="empresa" className="mt-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-name" className="text-xs font-bold">
                      Nome da Marca / Fantasia *
                    </Label>
                    <Input
                      id="sp-name"
                      placeholder="Ex: Sicredi Alto Uruguai"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="rounded-lg h-11 text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-legal" className="text-xs font-bold">
                      Razão Social
                    </Label>
                    <Input
                      id="sp-legal"
                      placeholder="Ex: Cooperativa de Crédito Ltda"
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      className="rounded-lg h-11 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-doc" className="text-xs font-bold">
                      CNPJ / CPF
                    </Label>
                    <Input
                      id="sp-doc"
                      placeholder="00.000.000/0001-00"
                      value={documentId}
                      onChange={(e) => setDocumentId(e.target.value)}
                      className="rounded-lg h-11 text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-cat" className="text-xs font-bold">
                      Segmento / Categoria
                    </Label>
                    <Input
                      id="sp-cat"
                      placeholder="Ex: Cooperativa, Saúde, Automotivo"
                      value={industryCategory}
                      onChange={(e) => setIndustryCategory(e.target.value)}
                      className="rounded-lg h-11 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-contact-name" className="text-xs font-bold">
                      Responsável / Contato
                    </Label>
                    <Input
                      id="sp-contact-name"
                      placeholder="Nome do gestor de marketing"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="rounded-lg h-11 text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-contact-email" className="text-xs font-bold">
                      E-mail Comercial
                    </Label>
                    <Input
                      id="sp-contact-email"
                      type="email"
                      placeholder="marketing@empresa.com.br"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="rounded-lg h-11 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-phone" className="text-xs font-bold">
                      Telefone Fixo / Comercial
                    </Label>
                    <Input
                      id="sp-phone"
                      placeholder="(49) 3000-0000"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="rounded-lg h-11 text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-wa" className="text-xs font-bold">
                      WhatsApp do Patrocinador
                    </Label>
                    <Input
                      id="sp-wa"
                      placeholder="5549999999999"
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      className="rounded-lg h-11 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-site" className="text-xs font-bold">
                      Link de Destino Padrão (Site / WhatsApp)
                    </Label>
                    <Input
                      id="sp-site"
                      placeholder="https://seusite.com.br"
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      className="rounded-lg h-11 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-cta" className="text-xs font-bold">
                      Texto do Botão (CTA Padrão)
                    </Label>
                    <Input
                      id="sp-cta"
                      placeholder="Saiba Mais"
                      value={ctaLabel}
                      onChange={(e) => setCtaLabel(e.target.value)}
                      className="rounded-lg h-11 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/50">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold">Logotipo (1:1)</Label>
                    <ImageUpload
                      value={logoUrl}
                      onChange={setLogoUrl}
                      aspectPreset="square"
                      bucket="cms-media"
                      helperText="Formato quadrado"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold">Banner Principal (16:9)</Label>
                    <ImageUpload
                      value={bannerUrl}
                      onChange={setBannerUrl}
                      aspectPreset="widescreen"
                      bucket="cms-media"
                      helperText="Criativo padrão de fallback"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sp-video" className="text-xs font-bold flex items-center gap-2">
                    <Video className="size-3.5 text-primary" />
                    <span>Vídeo Principal (MP4 / WebM Opcional)</span>
                  </Label>
                  <Input
                    id="sp-video"
                    placeholder="https://exemplo.com/comercial.mp4"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    className="rounded-lg h-11 font-mono text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sp-desc" className="text-xs font-bold">
                    Descrição Curta
                  </Label>
                  <textarea
                    id="sp-desc"
                    placeholder="Resumo do serviço ou produto divulgado..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    className="w-full p-3 rounded-lg bg-background text-xs resize-none border border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </TabsContent>

              <TabsContent value="comercial" className="mt-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-tier" className="text-xs font-bold">
                      Nível / Cota
                    </Label>
                    <select
                      id="sp-tier"
                      value={tier}
                      onChange={(e) => setTier(e.target.value as SponsorTier)}
                      className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {SPONSOR_TIERS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-contract-status" className="text-xs font-bold">
                      Status do Contrato
                    </Label>
                    <select
                      id="sp-contract-status"
                      value={contractStatus}
                      onChange={(e) => setContractStatus(e.target.value as SponsorContractStatus)}
                      className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {SPONSOR_CONTRACT_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-billing-model" className="text-xs font-bold">
                      Modelo Comercial
                    </Label>
                    <select
                      id="sp-billing-model"
                      value={billingModel}
                      onChange={(e) => setBillingModel(e.target.value as SponsorBillingModel)}
                      className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {SPONSOR_BILLING_MODELS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-billing-cycle" className="text-xs font-bold">
                      Ciclo
                    </Label>
                    <select
                      id="sp-billing-cycle"
                      value={billingCycle}
                      onChange={(e) => setBillingCycle(e.target.value as SponsorBillingCycle)}
                      className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {SPONSOR_BILLING_CYCLES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-investment" className="text-xs font-bold">
                      Valor Investido (R$)
                    </Label>
                    <Input
                      id="sp-investment"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="2500.00"
                      value={investmentBRL}
                      onChange={(e) => setInvestmentBRL(e.target.value)}
                      className="rounded-lg h-11 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-q-imp" className="text-xs font-bold">
                      Cota de Impressões
                    </Label>
                    <Input
                      id="sp-q-imp"
                      type="number"
                      min="0"
                      placeholder="Ilimitada"
                      value={maxImpressionsQuota}
                      onChange={(e) => setMaxImpressionsQuota(e.target.value)}
                      className="rounded-lg h-11 font-mono text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-q-clicks" className="text-xs font-bold">
                      Cota de Cliques
                    </Label>
                    <Input
                      id="sp-q-clicks"
                      type="number"
                      min="0"
                      placeholder="Ilimitada"
                      value={maxClicksQuota}
                      onChange={(e) => setMaxClicksQuota(e.target.value)}
                      className="rounded-lg h-11 font-mono text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-leads-goal" className="text-xs font-bold">
                      Meta de Contatos / Leads
                    </Label>
                    <Input
                      id="sp-leads-goal"
                      type="number"
                      min="0"
                      placeholder="Ex: 50"
                      value={targetLeadsGoal}
                      onChange={(e) => setTargetLeadsGoal(e.target.value)}
                      className="rounded-lg h-11 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sp-contract-ref" className="text-xs font-bold">
                    Número / Referência do Contrato
                  </Label>
                  <Input
                    id="sp-contract-ref"
                    placeholder="Ex: CTR-2026-014"
                    value={contractReference}
                    onChange={(e) => setContractReference(e.target.value)}
                    className="rounded-lg h-11 font-mono text-xs"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-lg bg-muted/40">
                  <div className="space-y-1">
                    <Label htmlFor="sp-show-inv" className="text-xs font-bold cursor-pointer">
                      Exibir investimento e CPM/CPC no Link Mágico
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Quando ativado, o patrocinador visualiza o retorno financeiro no relatório público.
                    </p>
                  </div>
                  <Switch
                    id="sp-show-inv"
                    checked={showInvestmentOnReport}
                    onCheckedChange={setShowInvestmentOnReport}
                  />
                </div>
              </TabsContent>

              <TabsContent value="canais" className="mt-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sp-starts" className="text-xs font-bold">
                      Início da Vigência
                    </Label>
                    <Input
                      id="sp-starts"
                      type="date"
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                      className="rounded-lg h-11 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-ends" className="text-xs font-bold">
                      Fim da Vigência
                    </Label>
                    <Input
                      id="sp-ends"
                      type="date"
                      value={endsAt}
                      onChange={(e) => setEndsAt(e.target.value)}
                      className="rounded-lg h-11 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-weight" className="text-xs font-bold">
                      Peso na Rotação (1–100)
                    </Label>
                    <Input
                      id="sp-weight"
                      type="number"
                      min="1"
                      max="100"
                      value={priorityWeight}
                      onChange={(e) => setPriorityWeight(e.target.value)}
                      className="rounded-lg h-11 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <Label className="text-xs font-bold">Onde a mídia aparece</Label>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={placementMode === "all" ? "default" : "outline"}
                        onClick={() => setPlacementMode("all")}
                        className="h-11 rounded-lg text-xs font-bold"
                      >
                        Todas as Zonas
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={placementMode === "specific" ? "default" : "outline"}
                        onClick={() => setPlacementMode("specific")}
                        className="h-11 rounded-lg text-xs font-bold"
                      >
                        Selecionar Zonas
                      </Button>
                    </div>
                  </div>

                  {placementMode === "specific" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SPONSOR_PLACEMENT_ZONES.map((zone) => {
                        const checked = allowedPlacements.includes(zone.id);
                        return (
                          <button
                            key={zone.id}
                            type="button"
                            onClick={() => togglePlacement(zone.id)}
                            className={`text-left p-3 rounded-lg border transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              checked
                                ? "bg-primary/10 border-primary text-foreground"
                                : "bg-background border-border text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold">{zone.label}</span>
                              <span className="text-xs font-mono opacity-80">
                                {zone.recommendedAspect}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">{zone.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/50">
                  <div className="space-y-2">
                    <Label htmlFor="sp-cities" className="text-xs font-bold">
                      Cidades-alvo (separadas por vírgula)
                    </Label>
                    <Input
                      id="sp-cities"
                      placeholder="Ex: São Miguel do Oeste, Maravilha"
                      value={targetCitiesText}
                      onChange={(e) => setTargetCitiesText(e.target.value)}
                      className="rounded-lg h-11 text-xs"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sp-categories" className="text-xs font-bold">
                      Editorias-alvo (separadas por vírgula)
                    </Label>
                    <Input
                      id="sp-categories"
                      placeholder="Ex: economia, agro, esportes"
                      value={targetCategoriesText}
                      onChange={(e) => setTargetCategoriesText(e.target.value)}
                      className="rounded-lg h-11 text-xs"
                    />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="vinculos" className="mt-0 space-y-4">
                <div className="flex items-center justify-between gap-4 p-4 rounded-lg bg-muted/40">
                  <div className="space-y-1">
                    <Label htmlFor="sp-active" className="text-xs font-bold cursor-pointer">
                      Veiculação ativa na Rede Display
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Pausar interrompe imediatamente a exibição em todos os canais.
                    </p>
                  </div>
                  <Switch id="sp-active" checked={active} onCheckedChange={setActive} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sp-store-id" className="text-xs font-bold">
                    ID da Empresa Parceira no App (Opcional)
                  </Label>
                  <Input
                    id="sp-store-id"
                    placeholder="UUID da loja parceira"
                    value={sponsorStoreId}
                    onChange={(e) => setSponsorStoreId(e.target.value)}
                    className="rounded-lg h-11 font-mono text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sp-notes" className="text-xs font-bold">
                    Observações Internas
                  </Label>
                  <textarea
                    id="sp-notes"
                    placeholder="Acordos de permuta, aprovações de arte, datas de renovação..."
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    rows={4}
                    className="w-full p-3 rounded-lg bg-background text-xs resize-none border border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </TabsContent>
            </div>
          </Tabs>

          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border/60 bg-muted/20">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-lg font-bold h-11 min-h-11"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg font-bold h-11 min-h-11 gap-2"
            >
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              <span>{isEditing ? "Salvar Alterações" : "Cadastrar Patrocinador"}</span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
