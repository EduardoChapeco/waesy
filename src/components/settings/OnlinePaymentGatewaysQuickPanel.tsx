import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, CreditCard, ExternalLink, KeyRound, Loader2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  saveIntegrationCredential,
  testPaymentGatewayConnection,
} from "@/services/integrations.functions";

type GatewayProviderId = "asaas" | "mercadopago" | "pagar_me" | "stripe" | "paypal";

interface GatewayField {
  key: string;
  label: string;
  placeholder: string;
  type?: "text" | "password";
  required?: boolean;
}

interface GatewayDefinition {
  provider: GatewayProviderId;
  title: string;
  summary: string;
  fields: GatewayField[];
  hasEnvironment?: boolean;
}

const ONLINE_GATEWAYS: GatewayDefinition[] = [
  {
    provider: "asaas",
    title: "Asaas",
    summary: "PIX dinâmico D+0, boleto e carnês automáticos.",
    hasEnvironment: true,
    fields: [
      { key: "api_key", label: "Access Token ($aact_...)", placeholder: "Cole seu token Asaas", type: "password", required: true },
      { key: "webhook_token", label: "Webhook Token (opcional)", placeholder: "Token de validação", type: "password" },
    ],
  },
  {
    provider: "mercadopago",
    title: "Mercado Pago",
    summary: "Checkout transparente, PIX QR Code e cartão em até 12x.",
    fields: [
      { key: "access_token", label: "Access Token (APP_USR-...)", placeholder: "Cole seu Access Token", type: "password", required: true },
      { key: "public_key", label: "Public Key (APP_USR-...)", placeholder: "Cole sua Public Key" },
    ],
  },
  {
    provider: "pagar_me",
    title: "Pagar.me (Stone)",
    summary: "Cartão, PIX e split de pagamento com antifraude.",
    fields: [
      { key: "api_key", label: "Secret Key v5 (sk_...)", placeholder: "Cole sua Secret Key", type: "password", required: true },
      { key: "encryption_key", label: "Encryption Key (ek_...)", placeholder: "Opcional" },
    ],
  },
  {
    provider: "stripe",
    title: "Stripe",
    summary: "Cartões internacionais, Apple Pay e Google Pay.",
    fields: [
      { key: "secret_key", label: "Secret Key (sk_live_...)", placeholder: "sk_live_...", type: "password", required: true },
      { key: "publishable_key", label: "Publishable Key (pk_live_...)", placeholder: "pk_live_..." },
    ],
  },
  {
    provider: "paypal",
    title: "PayPal",
    summary: "Pagamentos internacionais em múltiplas moedas.",
    hasEnvironment: true,
    fields: [
      { key: "client_id", label: "Client ID", placeholder: "Client ID PayPal", required: true },
      { key: "client_secret", label: "Client Secret", placeholder: "Client Secret PayPal", type: "password", required: true },
    ],
  },
];

export interface IntegrationSettingSummary {
  id?: string;
  provider: string;
  is_active?: boolean;
  public_metadata?: Record<string, any> | null;
}

interface OnlinePaymentGatewaysQuickPanelProps {
  initialIntegrations: IntegrationSettingSummary[];
}

export function OnlinePaymentGatewaysQuickPanel({
  initialIntegrations,
}: OnlinePaymentGatewaysQuickPanelProps) {
  const [integrations, setIntegrations] = useState<IntegrationSettingSummary[]>(initialIntegrations || []);
  const [expandedProvider, setExpandedProvider] = useState<GatewayProviderId | null>(null);
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [environments, setEnvironments] = useState<Record<string, "production" | "sandbox">>({});
  const [savingProvider, setSavingProvider] = useState<string | null>(null);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [testMessages, setTestMessages] = useState<Record<string, { ok: boolean; text: string }>>({});

  const activeCount = integrations.filter(
    (item) => item.is_active && ONLINE_GATEWAYS.some((gw) => gw.provider === item.provider),
  ).length;

  const getFieldValue = (provider: string, key: string, existingMeta?: Record<string, any> | null) => {
    const local = formValues[provider]?.[key];
    if (local !== undefined) return local;
    const metaVal = existingMeta?.[key];
    return metaVal !== undefined && metaVal !== null ? String(metaVal) : "";
  };

  const setFieldValue = (provider: string, key: string, value: string) => {
    setFormValues((prev) => ({
      ...prev,
      [provider]: {
        ...(prev[provider] || {}),
        [key]: value,
      },
    }));
  };

  const handleTest = async (gw: GatewayDefinition, existing?: IntegrationSettingSummary) => {
    setTestingProvider(gw.provider);
    try {
      const primaryKey = gw.fields[0]?.key || "api_key";
      const apiKey = getFieldValue(gw.provider, primaryKey, existing?.public_metadata).trim();
      const secretKey =
        gw.provider === "paypal"
          ? getFieldValue(gw.provider, "client_secret", existing?.public_metadata).trim()
          : undefined;

      if (!apiKey && !existing) {
        toast.error(`Preencha a chave principal do ${gw.title} para testar.`);
        return;
      }

      const env =
        environments[gw.provider] ||
        (existing?.public_metadata?.environment === "sandbox" ? "sandbox" : "production");

      const res = await testPaymentGatewayConnection({
        data: {
          provider: gw.provider,
          apiKey,
          secretKey,
          environment: env,
        },
      });

      setTestMessages((prev) => ({
        ...prev,
        [gw.provider]: { ok: Boolean(res?.success), text: res?.message || "Teste concluído." },
      }));

      if (res?.success) toast.success(res.message);
      else toast.error(res?.message || "Falha ao validar conexão.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar gateway.");
    } finally {
      setTestingProvider(null);
    }
  };

  const handleSaveAndActivate = async (gw: GatewayDefinition, existing?: IntegrationSettingSummary, activate = true) => {
    setSavingProvider(gw.provider);
    try {
      const payload: Record<string, string> = {};
      for (const f of gw.fields) {
        const val = getFieldValue(gw.provider, f.key, existing?.public_metadata).trim();
        if (val) payload[f.key] = val;
      }
      if (gw.hasEnvironment) {
        payload.environment =
          environments[gw.provider] ||
          (existing?.public_metadata?.environment === "sandbox" ? "sandbox" : "production");
      }

      if (activate && Object.keys(payload).length === 0 && !existing) {
        toast.error(`Informe as credenciais do ${gw.title} antes de ativar.`);
        return;
      }

      await saveIntegrationCredential({
        data: {
          provider: gw.provider,
          tokenPayload: payload,
          isActive: activate,
        },
      });

      setIntegrations((prev) => {
        const idx = prev.findIndex((item) => item.provider === gw.provider);
        const updated: IntegrationSettingSummary = {
          ...(idx >= 0 ? prev[idx] : {}),
          provider: gw.provider,
          is_active: activate,
          public_metadata: {
            ...(idx >= 0 ? prev[idx].public_metadata : {}),
            ...(gw.hasEnvironment ? { environment: payload.environment } : {}),
          },
        };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = updated;
          return copy;
        }
        return [...prev, updated];
      });

      toast.success(activate ? `${gw.title} ativado para pagamentos online.` : `${gw.title} desativado.`);
      if (activate) setExpandedProvider(null);
    } catch (err: any) {
      toast.error(err?.message || `Erro ao salvar credenciais do ${gw.title}.`);
    } finally {
      setSavingProvider(null);
    }
  };

  return (
    <div className="pt-4 border-t border-border/40 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-xs font-bold text-foreground flex items-center gap-2">
            <Zap className="size-4 text-primary" />
            <span>APIs de Pagamento Online (Ativação Rápida)</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Conecte seu gateway para liberar PIX automático, cartão de crédito online e boleto sem sair desta tela.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={activeCount > 0 ? "default" : "secondary"} className="text-xs">
            {activeCount > 0 ? `${activeCount} gateway ativo` : "Nenhum gateway ativo"}
          </Badge>
          <Button
            asChild
            type="button"
            variant="ghost"
            size="sm"
            className="h-11 min-h-11 px-3 text-xs gap-2"
          >
            <Link to="/workspace/configuracoes/integracoes" search={{ tab: "payments_gateways" } as any}>
              <span>Hub Completo</span>
              <ExternalLink className="size-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {ONLINE_GATEWAYS.map((gw) => {
          const existing = integrations.find((s) => s.provider === gw.provider);
          const isActive = Boolean(existing?.is_active);
          const isConfigured = Boolean(existing);
          const isExpanded = expandedProvider === gw.provider;
          const currentEnv =
            environments[gw.provider] ||
            (existing?.public_metadata?.environment === "sandbox" ? "sandbox" : "production");
          const testMsg = testMessages[gw.provider];

          return (
            <div
              key={gw.provider}
              className={cn(
                "rounded-xl border p-4 space-y-3 transition-colors",
                isActive ? "border-primary/50 bg-primary/5" : "border-border/70 bg-muted/20",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CreditCard className="size-4 text-primary shrink-0" />
                    <span className="text-xs font-bold text-foreground">{gw.title}</span>
                    <Badge variant={isActive ? "default" : "secondary"} className="text-2xs">
                      {isActive ? "Ativo" : isConfigured ? "Pausado" : "Não configurado"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-snug">{gw.summary}</p>
                </div>

                <Button
                  type="button"
                  variant={isExpanded ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setExpandedProvider(isExpanded ? null : gw.provider)}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <KeyRound className="size-3.5" />
                  <span>{isExpanded ? "Fechar" : isConfigured ? "Gerenciar API" : "Ativar API"}</span>
                </Button>
              </div>

              {isExpanded && (
                <div className="pt-3 border-t border-border/50 space-y-3">
                  {gw.fields.map((field) => (
                    <div key={field.key} className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">{field.label}</Label>
                      <Input
                        type={field.type || "text"}
                        value={getFieldValue(gw.provider, field.key, existing?.public_metadata)}
                        onChange={(e) => setFieldValue(gw.provider, field.key, e.target.value)}
                        placeholder={existing ? "•••••••• (salvo — cole para substituir)" : field.placeholder}
                        className="h-11 min-h-11 text-xs rounded-lg font-mono"
                      />
                    </div>
                  ))}

                  {gw.hasEnvironment && (
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">Ambiente</Label>
                      <div className="flex gap-2">
                        {(["production", "sandbox"] as const).map((envOpt) => (
                          <Button
                            key={envOpt}
                            type="button"
                            variant={currentEnv === envOpt ? "default" : "outline"}
                            size="sm"
                            onClick={() => setEnvironments((prev) => ({ ...prev, [gw.provider]: envOpt }))}
                            className="h-11 min-h-11 px-3 text-xs rounded-lg flex-1 cursor-pointer focus-visible:ring-2"
                          >
                            {envOpt === "production" ? "Produção" : "Sandbox"}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  {testMsg && (
                    <div
                      className={cn(
                        "text-xs px-3 py-2 rounded-lg border flex items-center gap-2",
                        testMsg.ok
                          ? "border-primary/40 bg-primary/5 text-foreground"
                          : "border-destructive/40 bg-destructive/5 text-destructive",
                      )}
                    >
                      <CheckCircle2 className="size-4 shrink-0" />
                      <span>{testMsg.text}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {isActive && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={savingProvider === gw.provider}
                        onClick={() => handleSaveAndActivate(gw, existing, false)}
                        className="h-11 min-h-11 px-3 text-xs text-muted-foreground cursor-pointer focus-visible:ring-2"
                      >
                        Desativar
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={testingProvider === gw.provider}
                      onClick={() => handleTest(gw, existing)}
                      className="h-11 min-h-11 px-3 text-xs rounded-lg cursor-pointer focus-visible:ring-2"
                    >
                      {testingProvider === gw.provider && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none mr-2" />}
                      Testar Conexão
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingProvider === gw.provider}
                      onClick={() => handleSaveAndActivate(gw, existing, true)}
                      className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg cursor-pointer focus-visible:ring-2"
                    >
                      {savingProvider === gw.provider && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none mr-2" />}
                      Salvar e Ativar
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
