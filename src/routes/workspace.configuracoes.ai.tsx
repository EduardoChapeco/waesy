import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Key, ShieldCheck, Plus, Lock, Loader2, Bot, Sliders, Trash2, Zap, BookOpen, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

import {
  saveSecretKey,
  listConfiguredSecrets,
  getAICapabilityBindings,
  saveAICapabilityBinding,
  deleteSecretKey,
  testSecretKeyConnection,
  type AiCapabilityBindingItem,
} from "@/services/secret-vault.functions";
import {
  listTenantAiProviders,
  deleteTenantAiProvider,
  testAiProviderConnection,
} from "@/services/ai-providers.functions";
import { getStoreSettings } from "@/services/store.functions";
import { getStoreAIQuotaStatus } from "@/services/ai-quotas-and-byok.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { formatDate } from "@/lib/datetime";

export const Route = createFileRoute("/workspace/configuracoes/ai")({
  head: () => ({ meta: [{ title: "Chaves de API e Modelos | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [store, secrets, quota, bindings] = await Promise.all([
        getStoreSettings().catch(() => null),
        listConfiguredSecrets().catch(() => null),
        getStoreAIQuotaStatus().catch(() => null),
        getAICapabilityBindings().catch(() => null),
      ]);
      return { store, secrets, quota, bindings };
    } catch (err) {
      console.error("[loader:workspace.configuracoes.ai] Unhandled loader error:", err);
      return { store: null, secrets: null, quota: null, bindings: null };
    }
  },
  component: AIConfigurationPage,
});

const PROVIDER_ICONS: Record<string, { label: string; description: string; defaultModel?: string }> = {
  gemini: {
    label: "Google Gemini",
    description: "Modelos Flash & Pro para raciocínio, visão e contratos",
    defaultModel: "gemini-2.5-flash",
  },
  openrouter: {
    label: "OpenRouter",
    description: "Roteador multi-modelo unificado (Claude, Llama, DeepSeek)",
    defaultModel: "meta-llama/llama-3.3-70b-instruct",
  },
  groq: {
    label: "Groq LPU",
    description: "Velocidade de inferência ultra-rápida (Llama 3.3)",
    defaultModel: "llama-3.3-70b-versatile",
  },
  openai: { label: "OpenAI", description: "Modelos GPT-4o e embeddings", defaultModel: "gpt-4o" },
  anthropic: { label: "Anthropic Claude", description: "Modelos Claude Sonnet & Opus", defaultModel: "claude-3-5-sonnet-latest" },
  deepseek: { label: "DeepSeek", description: "Modelos DeepSeek V3 e R1", defaultModel: "deepseek-chat" },
  firecrawl: { label: "Firecrawl", description: "Web scraping e extração inteligente de dados" },
  steel: { label: "Steel Browser", description: "Automação de sessões headless em nuvem" },
  resend: { label: "Resend", description: "Disparo transacional de e-mails" },
  google_maps: { label: "Google Maps", description: "Geocodificação e cálculo de distâncias" },
};

const LLM_PROVIDER_CHOICES = ["gemini", "openai", "groq", "openrouter", "anthropic", "deepseek"] as const;

function AIConfigurationPage() {
  const loaderData = (Route.useLoaderData as any)?.() || {};
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"all" | "provedores" | "roteador" | "dashboard">("all");
  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState<string>("gemini");
  const [label, setLabel] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [dailyBudgetCents, setDailyBudgetCents] = useState("");
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [editingBinding, setEditingBinding] = useState<Record<string, { provider: string; model_name: string }>>({});
  const [savingCapKey, setSavingCapKey] = useState<string | null>(null);

  const { data: store } = useQuery({
    queryKey: ["store-settings-for-ai"],
    queryFn: () => getStoreSettings(),
    initialData: loaderData.store ?? undefined,
  });

  const { data: secrets, isLoading: loadingSecrets, error: secretsError, refetch: refetchSecrets } = useQuery({
    queryKey: ["secret-vault-keys"],
    queryFn: () => listConfiguredSecrets(),
    initialData: loaderData.secrets ?? undefined,
  });

  const { data: legacyProviders } = useQuery({
    queryKey: ["tenant-ai-providers-legacy", store?.id],
    enabled: Boolean(store?.id),
    queryFn: () => listTenantAiProviders({ data: { store_id: String(store!.id) } }),
  });

  const { data: quota, isLoading: loadingQuota } = useQuery({
    queryKey: ["store-ai-quota-status"],
    queryFn: () => getStoreAIQuotaStatus(),
    initialData: loaderData.quota ?? undefined,
  });

  const { data: bindings, isLoading: loadingBindings, error: bindingsError, refetch: refetchBindings } = useQuery({
    queryKey: ["ai-capability-bindings"],
    queryFn: () => getAICapabilityBindings(),
    initialData: loaderData.bindings ?? undefined,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSecretKey({ data: { id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secret-vault-keys"] });
      queryClient.invalidateQueries({ queryKey: ["store-ai-quota-status"] });
      toast.success("Chave removida do cofre.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao remover chave.");
    },
  });

  const deleteLegacyMutation = useMutation({
    mutationFn: ({ storeId, prov }: { storeId: string; prov: string }) =>
      deleteTenantAiProvider({ data: { store_id: storeId, provider: prov } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant-ai-providers-legacy"] });
      queryClient.invalidateQueries({ queryKey: ["store-ai-quota-status"] });
      toast.success("Chave legada removida.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao remover chave legada.");
    },
  });

  const saveMutation = useMutation({
    mutationFn: saveSecretKey,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["secret-vault-keys"] });
      queryClient.invalidateQueries({ queryKey: ["store-ai-quota-status"] });
      toast.success("Chave de API salva com sucesso no cofre seguro!");
      setDialogOpen(false);
      setLabel("");
      setSecretKey("");
      setDailyBudgetCents("");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar credencial.");
    },
  });

  const handleSaveKey = () => {
    const sanitizedKey = secretKey.trim().replace(/^[\(\[\{"'`\s]+|[\)\]\}"'`\s,;]+$/g, "").replace(/^bearer\s+/i, "");
    if (!sanitizedKey || sanitizedKey.length < 4) {
      toast.error("Informe uma chave de API válida.");
      return;
    }
    const finalLabel = label.trim() || `${PROVIDER_ICONS[provider]?.label || provider} Key`;
    const budgetCents = dailyBudgetCents ? parseInt(dailyBudgetCents.replace(/\D/g, ""), 10) : 0;

    saveMutation.mutate({
      data: {
        provider: provider as any,
        label: finalLabel,
        secretKey: sanitizedKey,
        dailyBudgetCents: Number.isFinite(budgetCents) ? budgetCents : 0,
        scope: "organization",
      },
    });
  };

  const handleTestVaultKey = async (sec: any) => {
    setTestingKeyId(sec.id);
    try {
      const res = await testSecretKeyConnection({ data: { provider: sec.provider } });
      if (res.success) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar conexão.");
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleTestLegacyKey = async (prov: any) => {
    if (!store?.id) return;
    setTestingKeyId(`legacy-${prov.id}`);
    try {
      const res = await testAiProviderConnection({
        data: { store_id: String(store.id), provider: prov.provider },
      });
      toast.success(`Conexão bem-sucedida! Latência: ${res.latencyMs}ms`);
      queryClient.invalidateQueries({ queryKey: ["tenant-ai-providers-legacy"] });
    } catch (err: any) {
      toast.error(err?.message || "Falha ao testar chave legada.");
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleSaveBinding = async (binding: AiCapabilityBindingItem) => {
    const draft = editingBinding[binding.capability_key] || {
      provider: binding.provider,
      model_name: binding.model_name,
    };
    setSavingCapKey(binding.capability_key);
    try {
      await saveAICapabilityBinding({
        data: {
          capability_key: binding.capability_key,
          provider: draft.provider,
          model_name: draft.model_name,
          is_enabled: binding.is_enabled,
        },
      });
      toast.success(`Roteamento "${binding.label}" atualizado.`);
      await refetchBindings();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar roteamento de modelo.");
    } finally {
      setSavingCapKey(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredSecrets = (secrets || []).filter((sec: any) => {
    if (!q) return true;
    const info = PROVIDER_ICONS[sec.provider];
    return (
      (sec.label || "").toLowerCase().includes(q) ||
      (sec.provider || "").toLowerCase().includes(q) ||
      (info?.label || "").toLowerCase().includes(q)
    );
  });
  const filteredLegacyProviders = (legacyProviders || []).filter((prov: any) => {
    if (!q) return true;
    const info = PROVIDER_ICONS[prov.provider];
    return (
      (prov.provider || "").toLowerCase().includes(q) ||
      (prov.model_name || "").toLowerCase().includes(q) ||
      (info?.label || "").toLowerCase().includes(q)
    );
  });
  const filteredBindings = (bindings || []).filter((binding: any) => {
    if (!q) return true;
    return (
      (binding.label || "").toLowerCase().includes(q) ||
      (binding.description || "").toLowerCase().includes(q) ||
      (binding.provider || "").toLowerCase().includes(q) ||
      (binding.model_name || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20">
      <WorkspaceCanonicalToolbar
        title="Chaves de API & Modelos"
        tabs={[
          { id: "all", label: "Visão Geral" },
          {
            id: "provedores",
            label: "Provedores",
            icon: Key,
            count: (secrets?.length || 0) + (legacyProviders?.length || 0),
          },
          {
            id: "roteador",
            label: "Roteador",
            icon: Sliders,
            count: (bindings || []).length,
          },
          { id: "dashboard", label: "Visão Geral", icon: Zap },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as "all" | "provedores" | "roteador" | "dashboard")}
        searchPlaceholder="Buscar provedores ou capacidades..."
        searchValue={search}
        onSearchChange={setSearch}
        primaryAction={{
          label: "Conectar Provedor",
          icon: Plus,
          onClick: () => setDialogOpen(true),
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg text-xs font-medium gap-2">
          <Link to="/workspace/configuracoes" search={{ tab: "conhecimento" }}>
            <BookOpen className="size-4 text-primary" />
            <span>Base de Conhecimento</span>
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg text-xs font-medium gap-2">
          <Link to="/workspace/configuracoes/inteligencia-artificial">
            <Bot className="size-4 text-primary" />
            <span>Agentes de IA</span>
          </Link>
        </Button>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md sm:rounded-lg pt-safe-modal">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">
                  Adicionar Credencial ao Cofre
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Criptografia AES-256-GCM vinculada exclusivamente à sua empresa.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Provedor</Label>
                  <Select value={provider} onValueChange={setProvider}>
                    <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PROVIDER_ICONS).map(([key, info]) => (
                        <SelectItem key={key} value={key}>
                          {info.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Rótulo / Identificador</Label>
                  <Input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Ex: Gemini Produção Empresa"
                    className="h-11 min-h-11 rounded-lg text-xs bg-background"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Chave de API (Secret Key) *</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                    <Input
                      type="password"
                      value={secretKey}
                      onChange={(e) => setSecretKey(e.target.value)}
                      placeholder="Cole aqui sua API Key..."
                      className="pl-9 h-11 min-h-11 rounded-lg text-xs bg-background font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Orçamento Diário Máximo (centavos)</Label>
                  <Input
                    value={dailyBudgetCents}
                    onChange={(e) => setDailyBudgetCents(e.target.value)}
                    placeholder="0 (Sem limite de rate-limit)"
                    className="h-11 min-h-11 rounded-lg text-xs bg-background font-mono"
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleSaveKey}
                  disabled={saveMutation.isPending}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 mt-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {saveMutation.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="size-4" />
                      <span>Salvar Chave</span>
                    </>
                  )}
                </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Card de Quotas de IA & Arquitetura Dual */}
      {(activeTab === "all" || activeTab === "dashboard") && (
      <div className="p-5 rounded-xl border border-border/60 bg-card shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-foreground">Cotas Mensais de IA</span>
              {quota?.planTier === "WAESY_MAX" ? (
                <Badge variant="default" className="text-xs font-mono gap-1">
                  <Zap className="size-3" />
                  Waesy Max
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-xs font-mono">
                  Plano Essencial
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {quota?.planTier === "WAESY_MAX"
                ? "Franquia expandida de 200 chamadas mensais para geração de conteúdo."
                : "Franquia essencial para catálogo, anúncios e atendimento."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {quota?.hasByokConfigured ? (
              <Badge variant="outline" className="text-emerald-600 border-emerald-500/30 text-xs font-mono gap-1">
                <Zap className="size-3" />
                Chave Própria Ativa ({quota.byokProvider})
              </Badge>
            ) : (
              <Badge variant="outline" className="text-xs font-mono text-muted-foreground">
                Chave Própria Inativa
              </Badge>
            )}
          </div>
        </div>

        {loadingQuota ? (
          <Skeleton className="h-10 w-full rounded-lg" />
        ) : quota ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-muted-foreground">
                Consumo no Ciclo: <strong className="text-foreground">{quota.monthlyUsed}</strong> / {quota.monthlyLimit} requisições
              </span>
              <span className="text-muted-foreground">
                Restantes: <strong className="text-foreground">{quota.remainingQuota}</strong>
              </span>
            </div>
            <div className="w-full bg-muted/60 h-2 rounded-full overflow-hidden">
              <div
                className="bg-primary h-full transition-colors duration-300 rounded-full"
                style={{
                  width: `${Math.min(100, Math.round((quota.monthlyUsed / Math.max(1, quota.monthlyLimit)) * 100))}%`,
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {quota.hasByokConfigured
                ? "Sua empresa possui credencial própria vinculada no cofre seguro. Ao esgotar a franquia do plano, o tráfego comuta automaticamente para sua chave."
                : "Conecte sua própria chave de API acima para uso contínuo sem bloqueio ao atingir o limite mensal."}
            </p>
          </div>
        ) : null}
      </div>
      )}

      {/* Provedores Conectados */}
      {(activeTab === "all" || activeTab === "provedores") && (
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <Key className="size-3.5 text-primary" />
          Provedores Ativos no Cofre
        </h2>

        {loadingSecrets ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </div>
        ) : secretsError ? (
          <ErrorState
            title="Falha ao carregar credenciais"
            description="Não foi possível ler as chaves do cofre."
            onRetry={() => void refetchSecrets()}
          />
        ) : filteredSecrets.length > 0 || filteredLegacyProviders.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredSecrets.map((sec: any) => {
              const info = PROVIDER_ICONS[sec.provider] || {
                label: sec.provider,
                description: "Serviço externo",
              };
              const isTesting = testingKeyId === sec.id;

              return (
                <div
                  key={sec.id}
                  className="bg-card border border-border/70 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Bot className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-foreground truncate">{sec.label}</h3>
                        <p className="text-xs text-muted-foreground truncate">
                          {info.label} · {sec.scope === "organization" ? "Empresa" : "Pessoal"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Badge variant="outline" className="text-xs font-mono">
                        {sec.masked_suffix}
                      </Badge>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isTesting}
                        onClick={() => handleTestVaultKey(sec)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs gap-1 cursor-pointer"
                      >
                        <Zap className={`size-3.5 ${isTesting ? "animate-spin motion-reduce:animate-none" : ""}`} />
                        <span>{isTesting ? "Testando..." : "Testar"}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remover chave do cofre"
                        onClick={() => deleteMutation.mutate(sec.id)}
                        disabled={deleteMutation.isPending}
                        className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-9 sm:min-w-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Lock className="size-3 text-emerald-600" />
                      Criptografia AES-256
                    </span>
                    <span>Atualizado {formatDate(sec.created_at)}</span>
                  </div>
                </div>
              );
            })}

            {filteredLegacyProviders.map((prov: any) => {
              const info = PROVIDER_ICONS[prov.provider] || { label: prov.provider };
              const isTesting = testingKeyId === `legacy-${prov.id}`;
              return (
                <div
                  key={`legacy-${prov.id}`}
                  className="bg-card border border-border/70 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Bot className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-foreground truncate">
                          {info.label} ({prov.model_name})
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Provedor do Tenant · {prov.status === "active" ? "Conectado" : prov.status}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge variant="outline" className="text-xs font-mono">
                        {prov.api_key_masked}
                      </Badge>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isTesting}
                        onClick={() => handleTestLegacyKey(prov)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs gap-1 cursor-pointer"
                      >
                        <Zap className={`size-3.5 ${isTesting ? "animate-spin motion-reduce:animate-none" : ""}`} />
                        <span>{isTesting ? "Testando..." : "Testar"}</span>
                      </Button>
                      {store?.id && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remover chave ${prov.provider}`}
                          onClick={() =>
                            deleteLegacyMutation.mutate({
                              storeId: String(store.id),
                              prov: prov.provider,
                            })
                          }
                          disabled={deleteLegacyMutation.isPending}
                          className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-9 sm:min-w-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="Nenhuma API Key conectada"
            description="Conecte sua própria chave de API (Gemini, OpenRouter, Groq, OpenAI) para usar seus próprios créditos."
          />
        )}
      </div>
      )}

      {/* Roteador Real de Modelos por Capacidade */}
      {(activeTab === "all" || activeTab === "roteador") && (
      <div className="bg-card rounded-xl p-6 border border-border/60 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">Roteador de Modelos por Capacidade</h2>
          </div>
          <Badge variant="outline" className="text-xs font-mono">
            {(bindings || []).length} capacidades
          </Badge>
        </div>

        {loadingBindings ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : bindingsError ? (
          <ErrorState
            title="Erro ao carregar roteador"
            description="Não foi possível carregar os vínculos de modelo."
            onRetry={() => void refetchBindings()}
          />
        ) : filteredBindings.length === 0 ? (
          <EmptyState
            title="Nenhuma capacidade configurada"
            description="Os vínculos de roteamento aparecerão aqui."
          />
        ) : (
          <div className="space-y-3">
            {filteredBindings.map((binding: any) => {
              const draft = editingBinding[binding.capability_key] || {
                provider: binding.provider,
                model_name: binding.model_name,
              };
              const isSavingThis = savingCapKey === binding.capability_key;

              return (
                <div
                  key={binding.capability_key}
                  className="p-4 rounded-lg border border-border/60 bg-background/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-foreground">{binding.label}</p>
                      {binding.is_tenant_override && (
                        <Badge variant="secondary" className="text-xs">
                          Personalizado
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{binding.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Select
                      value={draft.provider}
                      onValueChange={(nextProv) =>
                        setEditingBinding((prev) => ({
                          ...prev,
                          [binding.capability_key]: {
                            provider: nextProv,
                            model_name:
                              PROVIDER_ICONS[nextProv]?.defaultModel || draft.model_name,
                          },
                        }))
                      }
                    >
                      <SelectTrigger className="h-11 min-h-11 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LLM_PROVIDER_CHOICES.map((p) => (
                          <SelectItem key={p} value={p}>
                            {PROVIDER_ICONS[p]?.label || p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Input
                      value={draft.model_name}
                      onChange={(e) =>
                        setEditingBinding((prev) => ({
                          ...prev,
                          [binding.capability_key]: {
                            ...draft,
                            model_name: e.target.value,
                          },
                        }))
                      }
                      aria-label={`Modelo para ${binding.label}`}
                      className="h-11 min-h-11 w-48 text-xs font-mono"
                    />

                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSavingThis}
                      onClick={() => handleSaveBinding(binding)}
                      className="h-11 min-h-11 px-4 text-xs font-semibold gap-1 cursor-pointer"
                    >
                      {isSavingThis ? (
                        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <CheckCircle2 className="size-3.5 text-primary" />
                      )}
                      <span>{isSavingThis ? "Salvando..." : "Aplicar"}</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
