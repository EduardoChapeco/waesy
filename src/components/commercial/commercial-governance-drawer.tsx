import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SlidersHorizontal, ShieldCheck, RefreshCw, Percent } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_STORE_COMMERCIAL_POLICY,
  type ConflictResolutionMode,
  type DataSourceMode,
  type StoreCommercialPolicy,
  type SyncPolicyKey,
} from "@/lib/commercial/commercial-policies";
import {
  getCommercialGovernanceConfigFn,
  saveCommercialPoliciesFn,
} from "@/services/commercial-policies.functions";

export type CommercialPolicySection = "comissoes" | "sincronizacao" | "metas";

export interface CommercialPoliciesPanelProps {
  initialPolicy?: StoreCommercialPolicy | null;
  sections?: CommercialPolicySection[];
  defaultTab?: CommercialPolicySection;
  onSaved?: (policy: StoreCommercialPolicy) => void;
  onCancel?: () => void;
  title?: string;
  description?: string;
  compact?: boolean;
}

const SYNC_ITEMS: Array<{
  key: SyncPolicyKey;
  label: string;
  description: string;
}> = [
  {
    key: "meta_ads",
    label: "Meta Ads",
    description: "Verba de mídia e leads sincronizados de campanhas Meta.",
  },
  {
    key: "google_ads",
    label: "Google Ads",
    description: "Verba de mídia e conversões de pesquisa Google.",
  },
  {
    key: "crm_leads",
    label: "CRM e WhatsApp",
    description: "Volume de leads e origem atribuída pelo funil comercial.",
  },
  {
    key: "operator_sync_sheets",
    label: "Operadoras em Vendas",
    description: "Importação de reservas de operadoras para fichas financeiras.",
  },
  {
    key: "operator_sync_commissions",
    label: "Operadoras em Comissões",
    description: "Preenchimento automático de comissão vinda da operadora.",
  },
  {
    key: "marketplace_orders",
    label: "Marketplaces Externos",
    description: "Pedidos importados de Mercado Livre, Amazon, iFood e similares.",
  },
];

export function CommercialPoliciesPanel({
  initialPolicy,
  sections = ["comissoes", "sincronizacao", "metas"],
  defaultTab,
  onSaved,
  onCancel,
  title,
  description,
  compact = false,
}: CommercialPoliciesPanelProps) {
  const safeSections: CommercialPolicySection[] =
    sections.length > 0 ? sections : ["comissoes", "sincronizacao", "metas"];
  const initialActive =
    defaultTab && safeSections.includes(defaultTab) ? defaultTab : safeSections[0];
  const [tab, setTab] = useState<CommercialPolicySection>(initialActive);
  const [policy, setPolicy] = useState<StoreCommercialPolicy>(
    initialPolicy || DEFAULT_STORE_COMMERCIAL_POLICY,
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (defaultTab && safeSections.includes(defaultTab)) {
      setTab(defaultTab);
    }
  }, [defaultTab, safeSections.join(",")]);

  useEffect(() => {
    if (initialPolicy) {
      setPolicy(initialPolicy);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getCommercialGovernanceConfigFn({ data: {} })
      .then((res) => {
        if (!cancelled && res?.policy) {
          setPolicy(res.policy);
        }
      })
      .catch(() => {
        // Mantem defaults seguros
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialPolicy]);

  const updateSyncEntry = (
    key: SyncPolicyKey,
    patch: { enabled?: boolean; mode?: DataSourceMode },
  ) => {
    setPolicy((prev) => ({
      ...prev,
      sync_policies: {
        ...prev.sync_policies,
        [key]: {
          ...prev.sync_policies[key],
          ...patch,
        },
      },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveCommercialPoliciesFn({ data: policy });
      toast.success("Políticas comerciais atualizadas.");
      onSaved?.(res.policy);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar políticas.");
    } finally {
      setSaving(false);
    }
  };

  const renderCommissionsBlock = () => (
    <div className="space-y-4">
      <div className="divide-y divide-border/60 border-y border-border/60">
        <div className="py-3 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="pol-comm-master" className="text-sm font-semibold">
              Comissões Ativas
            </Label>
            <p className="text-xs text-muted-foreground">
              Chave geral para calcular comissões na empresa.
            </p>
          </div>
          <Switch
            id="pol-comm-master"
            checked={policy.commissions_enabled}
            onCheckedChange={(checked) =>
              setPolicy((prev) => ({ ...prev, commissions_enabled: checked }))
            }
          />
        </div>

        <div className={`py-3 flex items-center justify-between gap-4 ${!policy.commissions_enabled ? "opacity-60" : ""}`}>
          <div className="space-y-1">
            <Label htmlFor="pol-comm-agency" className="text-xs font-semibold">
              Comissão da Agência / Operadoras
            </Label>
            <p className="text-xs text-muted-foreground">
              Calcula comissão base sobre vendas e fornecedores.
            </p>
          </div>
          <Switch
            id="pol-comm-agency"
            disabled={!policy.commissions_enabled}
            checked={policy.commissions_enabled && policy.agency_commission_enabled}
            onCheckedChange={(checked) =>
              setPolicy((prev) => ({ ...prev, agency_commission_enabled: checked }))
            }
          />
        </div>

        <div className={`py-3 flex items-center justify-between gap-4 ${!policy.commissions_enabled ? "opacity-60" : ""}`}>
          <div className="space-y-1">
            <Label htmlFor="pol-comm-seller" className="text-xs font-semibold">
              Comissão / Premiação da Equipe
            </Label>
            <p className="text-xs text-muted-foreground">
              Gera comissão ou premiação variável por vendedor.
            </p>
          </div>
          <Switch
            id="pol-comm-seller"
            disabled={!policy.commissions_enabled}
            checked={policy.commissions_enabled && policy.seller_commission_enabled}
            onCheckedChange={(checked) =>
              setPolicy((prev) => ({ ...prev, seller_commission_enabled: checked }))
            }
          />
        </div>

        <div className={`py-3 flex items-center justify-between gap-4 ${!policy.commissions_enabled ? "opacity-60" : ""}`}>
          <div className="space-y-1">
            <Label htmlFor="pol-comm-over" className="text-xs font-semibold">
              Comissão de Over
            </Label>
            <p className="text-xs text-muted-foreground">
              Habilita cálculo de margem adicional (Over) e repasse.
            </p>
          </div>
          <Switch
            id="pol-comm-over"
            disabled={!policy.commissions_enabled}
            checked={policy.commissions_enabled && policy.over_commission_enabled}
            onCheckedChange={(checked) =>
              setPolicy((prev) => ({ ...prev, over_commission_enabled: checked }))
            }
          />
        </div>

        <div className={`py-3 flex items-center justify-between gap-4 ${!policy.commissions_enabled ? "opacity-60" : ""}`}>
          <div className="space-y-1">
            <Label htmlFor="pol-comm-tiers" className="text-xs font-semibold">
              Faixas Progressivas por Meta
            </Label>
            <p className="text-xs text-muted-foreground">
              Altera percentual automaticamente conforme o volume mensal.
            </p>
          </div>
          <Switch
            id="pol-comm-tiers"
            disabled={!policy.commissions_enabled}
            checked={policy.commissions_enabled && policy.tiered_goals_enabled}
            onCheckedChange={(checked) =>
              setPolicy((prev) => ({ ...prev, tiered_goals_enabled: checked }))
            }
          />
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 ${!policy.commissions_enabled ? "opacity-60" : ""}`}>
        <div className="space-y-1">
          <Label htmlFor="pol-def-agency" className="text-xs font-medium">
            Padrão Agência (%)
          </Label>
          <Input
            id="pol-def-agency"
            type="number"
            min={0}
            max={100}
            step="0.5"
            disabled={!policy.commissions_enabled || !policy.agency_commission_enabled}
            value={policy.default_agency_commission_pct}
            onChange={(e) =>
              setPolicy((prev) => ({
                ...prev,
                default_agency_commission_pct: Math.max(
                  0,
                  Math.min(100, Number(e.target.value) || 0),
                ),
              }))
            }
            className="h-11 font-mono text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pol-def-seller" className="text-xs font-medium">
            Padrão Equipe (%)
          </Label>
          <Input
            id="pol-def-seller"
            type="number"
            min={0}
            max={100}
            step="0.5"
            disabled={!policy.commissions_enabled || !policy.seller_commission_enabled}
            value={policy.default_seller_commission_pct}
            onChange={(e) =>
              setPolicy((prev) => ({
                ...prev,
                default_seller_commission_pct: Math.max(
                  0,
                  Math.min(100, Number(e.target.value) || 0),
                ),
              }))
            }
            className="h-11 font-mono text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pol-def-over" className="text-xs font-medium">
            Padrão Over (%)
          </Label>
          <Input
            id="pol-def-over"
            type="number"
            min={0}
            max={100}
            step="0.5"
            disabled={!policy.commissions_enabled || !policy.over_commission_enabled}
            value={policy.default_over_commission_pct}
            onChange={(e) =>
              setPolicy((prev) => ({
                ...prev,
                default_over_commission_pct: Math.max(
                  0,
                  Math.min(100, Number(e.target.value) || 0),
                ),
              }))
            }
            className="h-11 font-mono text-xs"
          />
        </div>
      </div>
    </div>
  );

  const renderSyncBlock = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="pol-conflict-mode" className="text-xs font-semibold">
          Regra de Conflito (API vs Edição Manual)
        </Label>
        <select
          id="pol-conflict-mode"
          value={policy.conflict_resolution_mode}
          onChange={(e) =>
            setPolicy((prev) => ({
              ...prev,
              conflict_resolution_mode: e.target.value as ConflictResolutionMode,
            }))
          }
          className="w-full h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="preserve_manual">
            Preservar edição manual (API não sobrescreve alterações)
          </option>
          <option value="manual_only">
            Somente manual (desliga todas as sobrescritas de API)
          </option>
          <option value="api_wins">
            API tem prioridade (sobrescreve a cada sincronização)
          </option>
        </select>
      </div>

      <div className="divide-y divide-border/60 border-y border-border/60">
        {SYNC_ITEMS.map((item) => {
          const entry = policy.sync_policies[item.key];
          return (
            <div key={item.key} className="py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">{item.label}</span>
                    <Badge
                      variant={entry.enabled ? "secondary" : "outline"}
                      className="text-2xs"
                    >
                      {entry.enabled ? "Sync Ativo" : "Sync Desativado"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                </div>
                <Switch
                  aria-label={`Ativar sincronização ${item.label}`}
                  checked={entry.enabled}
                  onCheckedChange={(checked) => updateSyncEntry(item.key, { enabled: checked })}
                />
              </div>
              <div className={`flex items-center gap-2 ${!entry.enabled ? "opacity-60" : ""}`}>
                <span className="text-xs text-muted-foreground">Modo:</span>
                <select
                  aria-label={`Modo de sincronização ${item.label}`}
                  disabled={!entry.enabled}
                  value={entry.mode}
                  onChange={(e) =>
                    updateSyncEntry(item.key, {
                      mode: e.target.value as DataSourceMode,
                    })
                  }
                  className="h-11 sm:h-9 rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="hybrid">Híbrido (API + Edição Manual)</option>
                  <option value="api_auto">Automático (API)</option>
                  <option value="manual">Manual</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderGoalsBlock = () => (
    <div className="divide-y divide-border/60 border-y border-border/60">
      <div className="py-3 flex items-center justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="pol-goals-master" className="text-sm font-semibold">
            Metas Comerciais Ativas
          </Label>
          <p className="text-xs text-muted-foreground">
            Habilita acompanhamento de metas mensais e projeção.
          </p>
        </div>
        <Switch
          id="pol-goals-master"
          checked={policy.goals_enabled}
          onCheckedChange={(checked) =>
            setPolicy((prev) => ({ ...prev, goals_enabled: checked }))
          }
        />
      </div>

      <div className={`py-3 flex items-center justify-between gap-4 ${!policy.goals_enabled ? "opacity-60" : ""}`}>
        <div className="space-y-1">
          <Label htmlFor="pol-goals-channels" className="text-xs font-semibold">
            Segmentação por Canais
          </Label>
          <p className="text-xs text-muted-foreground">
            Exibe e apura metas separadas por canal comercial.
          </p>
        </div>
        <Switch
          id="pol-goals-channels"
          disabled={!policy.goals_enabled}
          checked={policy.goals_enabled && policy.goals_channels_enabled}
          onCheckedChange={(checked) =>
            setPolicy((prev) => ({ ...prev, goals_channels_enabled: checked }))
          }
        />
      </div>

      <div className={`py-3 flex items-center justify-between gap-4 ${!policy.goals_enabled ? "opacity-60" : ""}`}>
        <div className="space-y-1">
          <Label htmlFor="pol-goals-team" className="text-xs font-semibold">
            Metas Individuais por Consultor
          </Label>
          <p className="text-xs text-muted-foreground">
            Exibe metas e atingimento individual da equipe.
          </p>
        </div>
        <Switch
          id="pol-goals-team"
          disabled={!policy.goals_enabled}
          checked={policy.goals_enabled && policy.goals_team_enabled}
          onCheckedChange={(checked) =>
            setPolicy((prev) => ({ ...prev, goals_team_enabled: checked }))
          }
        />
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="py-6 space-y-3">
        <div className="h-12 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-12 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-12 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-4" : "space-y-4 rounded-lg border border-border/70 bg-card p-4 sm:p-5"}>
      {(title || description) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            {title && (
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-primary" />
                {title}
              </h3>
            )}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          <Button
            type="button"
            disabled={saving || loading}
            onClick={handleSave}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 text-xs font-semibold focus-visible:ring-2"
          >
            {saving ? "Salvando..." : "Salvar Políticas"}
          </Button>
        </div>
      )}

      {safeSections.length === 1 ? (
        <>
          {safeSections[0] === "comissoes" && renderCommissionsBlock()}
          {safeSections[0] === "sincronizacao" && renderSyncBlock()}
          {safeSections[0] === "metas" && renderGoalsBlock()}
        </>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as CommercialPolicySection)}
          className="space-y-4"
        >
          <TabsList className="flex w-full h-11">
            {safeSections.includes("comissoes") && (
              <TabsTrigger value="comissoes" className="flex-1 h-9 text-xs gap-1">
                <Percent className="size-3.5" />
                Comissões
              </TabsTrigger>
            )}
            {safeSections.includes("sincronizacao") && (
              <TabsTrigger value="sincronizacao" className="flex-1 h-9 text-xs gap-1">
                <RefreshCw className="size-3.5" />
                Sincronização
              </TabsTrigger>
            )}
            {safeSections.includes("metas") && (
              <TabsTrigger value="metas" className="flex-1 h-9 text-xs gap-1">
                <ShieldCheck className="size-3.5" />
                Metas
              </TabsTrigger>
            )}
          </TabsList>

          {safeSections.includes("comissoes") && (
            <TabsContent value="comissoes" className="mt-0">
              {renderCommissionsBlock()}
            </TabsContent>
          )}
          {safeSections.includes("sincronizacao") && (
            <TabsContent value="sincronizacao" className="mt-0">
              {renderSyncBlock()}
            </TabsContent>
          )}
          {safeSections.includes("metas") && (
            <TabsContent value="metas" className="mt-0">
              {renderGoalsBlock()}
            </TabsContent>
          )}
        </Tabs>
      )}

      {!title && (
        <div className="pt-3 border-t border-border/60 flex items-center gap-2">
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              className="h-11 min-h-11 flex-1 focus-visible:ring-2"
              onClick={onCancel}
            >
              Cancelar
            </Button>
          )}
          <Button
            type="button"
            disabled={saving || loading}
            className="h-11 min-h-11 flex-1 font-semibold focus-visible:ring-2"
            onClick={handleSave}
          >
            {saving ? "Salvando..." : "Salvar Políticas"}
          </Button>
        </div>
      )}
    </div>
  );
}
