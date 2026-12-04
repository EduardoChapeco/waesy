import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Server,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState } from "@/components/state/states";
import {
  createCorporateEmailMailbox,
  deleteCorporateEmailMailbox,
  getCorporateEmailHostingOverview,
  saveCorporateEmailHostingConfig,
} from "@/services/chat.functions";
import {
  saveEmailAiAndSignatureConfig,
  verifyCorporateEmailDns,
  listCorporateEmailAliases,
  createCorporateEmailAlias,
  toggleCorporateEmailAlias,
} from "@/services/corporate-email.functions";

interface CorporateEmailSettingsPaneProps {
  storeId?: string;
}

export function CorporateEmailSettingsPane({ storeId }: CorporateEmailSettingsPaneProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<any>(null);

  // Nova caixa
  const [localPart, setLocalPart] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [departmentSlug, setDepartmentSlug] = useState("geral");
  const [creatingMailbox, setCreatingMailbox] = useState(false);

  // Servidor / SMTP / Domínio
  const [primaryDomain, setPrimaryDomain] = useState("");
  const [provider, setProvider] = useState<"cloudwebly_cpanel" | "custom_cpanel" | "custom_imap_smtp">("cloudwebly_cpanel");
  const [imapHost, setImapHost] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [savingServer, setSavingServer] = useState(false);

  // IA & Assinatura
  const [signatureText, setSignatureText] = useState("");
  const [autoClassifyOnInbound, setAutoClassifyOnInbound] = useState(true);
  const [notifyUrgentDemands, setNotifyUrgentDemands] = useState(true);
  const [autoLinkByHash, setAutoLinkByHash] = useState(true);
  const [savingAi, setSavingAi] = useState(false);

  // DNS Verifier & Aliases Anônimos
  const [dnsReport, setDnsReport] = useState<any>(null);
  const [checkingDns, setCheckingDns] = useState(false);
  const [aliases, setAliases] = useState<any[]>([]);
  const [aliasPrefix, setAliasPrefix] = useState("");
  const [aliasLabel, setAliasLabel] = useState("");
  const [creatingAlias, setCreatingAlias] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCorporateEmailHostingOverview({
        data: storeId ? { storeId } : undefined,
      });
      setOverview(res);
      const hc = res?.hostingConfig || {};
      setPrimaryDomain(hc.primaryDomain || "");
      setProvider((hc.provider as any) || "cloudwebly_cpanel");
      setImapHost(hc.imapHost || "");
      setSmtpHost(hc.smtpHost || "");
      setAutoLinkByHash(hc.autoLinkByPnrAndTicket !== false);
      setSignatureText(String(hc.signatureText || ""));
      setAutoClassifyOnInbound(hc.autoClassifyOnInbound !== false);
      setNotifyUrgentDemands(hc.notifyUrgentDemands !== false);
      const aliasRes = await listCorporateEmailAliases({ data: { storeId } }).catch(() => ({ aliases: [] }));
      setAliases(aliasRes?.aliases || []);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar configurações de e-mail.");
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localPart.trim() || !displayName.trim()) {
      toast.error("Informe o prefixo da caixa e o nome de exibição.");
      return;
    }
    setCreatingMailbox(true);
    try {
      await createCorporateEmailMailbox({
        data: {
          storeId,
          localPart: localPart.trim().toLowerCase(),
          displayName: displayName.trim(),
          departmentSlug: departmentSlug.trim() || "geral",
          quotaMb: 2048,
        },
      });
      setLocalPart("");
      setDisplayName("");
      toast.success("Caixa corporativa criada com sucesso!");
      await loadSettings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar caixa.");
    } finally {
      setCreatingMailbox(false);
    }
  };

  const handleDeleteMailbox = async (mailboxId: string) => {
    try {
      await deleteCorporateEmailMailbox({ data: { storeId, mailboxId } });
      toast.success("Caixa removida.");
      await loadSettings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover caixa.");
    }
  };

  const handleSaveServerConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryDomain.trim()) {
      toast.error("Informe o domínio principal.");
      return;
    }
    setSavingServer(true);
    try {
      await saveCorporateEmailHostingConfig({
        data: {
          storeId,
          provider,
          primaryDomain: primaryDomain.trim(),
          imapHost: imapHost.trim() || undefined,
          smtpHost: smtpHost.trim() || undefined,
          planActive: true,
          autoLinkByPnrAndTicket: autoLinkByHash,
        },
      });
      toast.success("Configurações de domínio e SMTP salvas.");
      await loadSettings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar configurações.");
    } finally {
      setSavingServer(false);
    }
  };

  const handleSaveAiAndSignature = async () => {
    setSavingAi(true);
    try {
      await saveEmailAiAndSignatureConfig({
        data: {
          storeId,
          signatureText,
          autoClassifyOnInbound,
          notifyUrgentDemands,
          autoLinkByPnrAndTicket: autoLinkByHash,
        },
      });
      toast.success("Regras de IA e assinatura atualizadas.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar regras.");
    } finally {
      setSavingAi(false);
    }
  };

  const handleCheckDns = async () => {
    if (!primaryDomain.trim()) {
      toast.error("Informe o domínio principal para verificar DNS.");
      return;
    }
    setCheckingDns(true);
    try {
      const report = await verifyCorporateEmailDns({ data: { storeId, domain: primaryDomain.trim() } });
      setDnsReport(report);
      toast.success("Diagnóstico DNS (MX/SPF/DKIM/DMARC) concluído.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao verificar DNS.");
    } finally {
      setCheckingDns(false);
    }
  };

  const handleCreateAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMailbox = mailboxes[0]?.address;
    if (!targetMailbox) {
      toast.error("Crie uma caixa corporativa primeiro para vincular o alias.");
      return;
    }
    setCreatingAlias(true);
    try {
      await createCorporateEmailAlias({
        data: {
          storeId,
          prefix: aliasPrefix.trim() || undefined,
          label: aliasLabel.trim() || "Alias Anônimo",
          forwardToMailbox: targetMailbox,
        },
      });
      setAliasPrefix("");
      setAliasLabel("");
      toast.success("Alias anônimo criado.");
      await loadSettings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar alias.");
    } finally {
      setCreatingAlias(false);
    }
  };

  const mailboxes: any[] = Array.isArray(overview?.mailboxes) ? overview.mailboxes : [];
  const inboundWebhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/email-inbound`
      : "/api/webhooks/email-inbound";

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-background">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Configurações de E-mail & Canais
            </h2>
            <p className="text-xs text-muted-foreground">
              Gerencie caixas corporativas, domínio SMTP/IMAP, webhook de entrada e triagem por IA.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={loadSettings}
              disabled={loading}
              className="h-11 min-h-11 gap-2 text-xs"
            >
              <RefreshCw className={loading ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} />
              <span>Atualizar</span>
            </Button>
            <Button asChild variant="outline" className="h-11 min-h-11 gap-2 text-xs">
              <a href="/workspace/configuracoes/integracoes" target="_blank" rel="noopener noreferrer">
                <span>Integrações Avançadas</span>
                <ExternalLink className="size-3.5" />
              </a>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="size-5 animate-spin motion-reduce:animate-none text-primary" />
            <span className="text-xs">Carregando configurações...</span>
          </div>
        ) : error ? (
          <ErrorState title="Erro ao carregar configurações" description={error} onRetry={loadSettings} />
        ) : (
          <div className="space-y-6">
            {/* BLOCO 1: CANAIS & CAIXAS CORPORATIVAS */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateMailbox}
                className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-4 h-fit"
              >
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Nova Caixa Corporativa</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Domínio ativo: @{primaryDomain || "seudominio.com.br"}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Endereço (antes do @)</Label>
                  <Input
                    value={localPart}
                    onChange={(e) => setLocalPart(e.target.value)}
                    placeholder="ex: reservas, suporte, financeiro"
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Nome de Exibição</Label>
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ex: Suporte & Operadoras"
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Setor / Fila</Label>
                  <Input
                    value={departmentSlug}
                    onChange={(e) => setDepartmentSlug(e.target.value)}
                    placeholder="geral, vendas, suporte"
                    className="h-11"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={creatingMailbox}
                  className="w-full h-11 min-h-11 gap-2 text-xs font-semibold"
                >
                  {creatingMailbox ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                  <span>Criar Caixa de E-mail</span>
                </Button>
              </form>

              <div className="lg:col-span-7 rounded-xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground">
                    Caixas Configuradas ({mailboxes.length})
                  </h3>
                  <Badge variant="secondary" className="text-xs">
                    {provider}
                  </Badge>
                </div>

                {mailboxes.length === 0 ? (
                  <div className="py-10 text-center space-y-2 rounded-lg border border-dashed border-border">
                    <Mail className="size-6 mx-auto text-muted-foreground" />
                    <p className="text-xs font-medium text-foreground">Nenhuma caixa cadastrada</p>
                    <p className="text-xs text-muted-foreground">
                      Crie sua primeira caixa ao lado para enviar e receber e-mails.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mailboxes.map((mb) => (
                      <div
                        key={mb.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">
                            {mb.address || mb.email || `${mb.localPart}@${mb.domain || primaryDomain}`}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {mb.displayName || "Sem rótulo"} · Setor: {mb.departmentSlug || "geral"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteMailbox(mb.id)}
                          aria-label="Remover caixa de e-mail"
                          className="size-11 text-destructive hover:bg-destructive/10 shrink-0"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* BLOCO 2: SERVIDOR, DNS & INBOUND WEBHOOK */}
            <form
              onSubmit={handleSaveServerConfig}
              className="rounded-xl border border-border bg-card p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Server className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Domínio, SMTP / IMAP & Webhook de Entrada
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label className="text-xs">Provedor</Label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as any)}
                    className="w-full h-11 rounded-md border border-border bg-background px-3 text-xs"
                  >
                    <option value="cloudwebly_cpanel">Cloudwebly (cPanel)</option>
                    <option value="custom_cpanel">cPanel / WHM Dedicado</option>
                    <option value="custom_imap_smtp">IMAP / SMTP Externo</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Domínio Principal</Label>
                  <Input
                    value={primaryDomain}
                    onChange={(e) => setPrimaryDomain(e.target.value)}
                    placeholder="suaagencia.com.br"
                    className="h-11 text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Host SMTP / IMAP</Label>
                  <Input
                    value={smtpHost}
                    onChange={(e) => {
                      setSmtpHost(e.target.value);
                      setImapHost(e.target.value);
                    }}
                    placeholder="mail.suaagencia.com.br"
                    className="h-11 text-xs"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground flex items-center gap-2">
                    <Globe className="size-3.5 text-primary" />
                    <span>URL do Webhook Inbound (Resend / Cloudflare Email Worker)</span>
                  </p>
                  <p className="text-xs text-muted-foreground font-mono truncate mt-1">
                    {inboundWebhookUrl}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(inboundWebhookUrl);
                    toast.success("URL do webhook copiada!");
                  }}
                  className="h-11 min-h-11 gap-1 text-xs shrink-0"
                >
                  <Copy className="size-3.5" />
                  <span>Copiar URL</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCheckDns}
                  disabled={checkingDns}
                  className="h-11 min-h-11 gap-2 text-xs"
                >
                  {checkingDns ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Globe className="size-4" />}
                  <span>Verificar DNS (MX / SPF / DKIM / DMARC)</span>
                </Button>
                <Button
                  type="submit"
                  disabled={savingServer}
                  className="h-11 min-h-11 gap-2 text-xs font-semibold"
                >
                  {savingServer ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  <span>Salvar Servidor</span>
                </Button>
              </div>

              {dnsReport && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
                  {(dnsReport.checks || []).map((chk: any) => (
                    <div key={chk.type} className="rounded-lg border border-border bg-muted/20 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{chk.type}</span>
                        <Badge
                          variant={chk.status === "pass" ? "secondary" : chk.status === "warn" ? "outline" : "destructive"}
                          className="text-xs uppercase"
                        >
                          {chk.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{chk.recommendation}</p>
                    </div>
                  ))}
                </div>
              )}
            </form>

            {/* BLOCO 2.5: ALIASES ANÔNIMOS / MASCARAMENTO */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Aliases Anônimos & Mascaramento</h3>
                <p className="text-xs text-muted-foreground">
                  Crie endereços descartáveis ou privados que encaminham para sua caixa sem expor seu e-mail real.
                </p>
              </div>
              <form onSubmit={handleCreateAlias} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input value={aliasPrefix} onChange={(e) => setAliasPrefix(e.target.value)} placeholder="prefixo (opcional)" className="h-11 text-xs" />
                <Input value={aliasLabel} onChange={(e) => setAliasLabel(e.target.value)} placeholder="Rótulo (ex: Cotação VIP)" className="h-11 text-xs" />
                <Button type="submit" disabled={creatingAlias} className="h-11 min-h-11 gap-2 text-xs font-semibold">
                  <Plus className="size-4" />
                  <span>Gerar Alias</span>
                </Button>
              </form>
              {aliases.length > 0 && (
                <div className="space-y-2">
                  {aliases.map((al) => (
                    <div key={al.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold text-foreground truncate">{al.alias_address}</p>
                        <p className="text-xs text-muted-foreground truncate">{al.label} → {al.forward_to_mailbox}</p>
                      </div>
                      <Switch
                        checked={Boolean(al.is_active)}
                        onCheckedChange={async (checked) => {
                          await toggleCorporateEmailAlias({ data: { storeId, aliasId: al.id, isActive: checked } });
                          await loadSettings();
                        }}
                        aria-label={`Alternar alias ${al.alias_address}`}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BLOCO 3: REGRAS DE IA & ASSINATURA */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Bot className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Triagem Inteligente IA & Assinatura Padrão
                </h3>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-foreground">Classificação automática ao receber e-mails</p>
                    <p className="text-xs text-muted-foreground">
                      Separa automaticamente Urgentes, Suporte, Comercial, Financeiro, Anúncios e Spam.
                    </p>
                  </div>
                  <Switch
                    checked={autoClassifyOnInbound}
                    onCheckedChange={setAutoClassifyOnInbound}
                    aria-label="Classificação automática IA"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-foreground">Notificar equipe em demandas urgentes</p>
                    <p className="text-xs text-muted-foreground">
                      Dispara alerta interno quando a IA detectar urgência alta ou crítica.
                    </p>
                  </div>
                  <Switch
                    checked={notifyUrgentDemands}
                    onCheckedChange={setNotifyUrgentDemands}
                    aria-label="Notificar demandas urgentes"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-foreground">Correlação automática por Hash (#EML / #TK / PNR)</p>
                    <p className="text-xs text-muted-foreground">
                      Vincula respostas de operadoras e clientes diretamente ao ticket e conversa WhatsApp.
                    </p>
                  </div>
                  <Switch
                    checked={autoLinkByHash}
                    onCheckedChange={setAutoLinkByHash}
                    aria-label="Correlação automática por hash"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <Label className="text-xs">Assinatura Padrão dos E-mails</Label>
                <Textarea
                  value={signatureText}
                  onChange={(e) => setSignatureText(e.target.value)}
                  rows={3}
                  placeholder="Equipe de Atendimento · WhatsApp e Suporte Integrado"
                  className="text-xs"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveAiAndSignature}
                  disabled={savingAi}
                  className="h-11 min-h-11 gap-2 text-xs font-semibold"
                >
                  {savingAi ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  <span>Salvar Regras de IA</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
