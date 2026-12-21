import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Save, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  adminGetMcpGovernanceStateFn,
  adminRevokeMcpOAuthSessionFn,
  adminUpdateMcpGlobalControlsFn,
  adminUpdateMcpPlanPolicyFn,
  adminUpsertMcpStoreOverrideFn,
} from "@/services/mcp-governance.functions";
import type {
  McpGlobalControlsDTO,
  McpPlanPolicyDTO,
  McpStoreOverrideDTO,
} from "@/lib/mcp/mcp-policy-engine";

export function AdminMcpGovernancePanel() {
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<McpPlanPolicyDTO[]>([]);
  const [overrides, setOverrides] = useState<McpStoreOverrideDTO[]>([]);
  const [globalControls, setGlobalControls] = useState<McpGlobalControlsDTO>({
    externalOauthEnabled: true,
    writeToolsEnabled: true,
    adminMcpEnabled: true,
    globallyBlockedTools: [],
  });
  const [sessions, setSessions] = useState<any[]>([]);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Form rápido de override por loja
  const [ovStoreId, setOvStoreId] = useState("");
  const [ovBlocked, setOvBlocked] = useState(false);
  const [ovDailyLimit, setOvDailyLimit] = useState("");
  const [ovExtraModules, setOvExtraModules] = useState("");
  const [ovNotes, setOvNotes] = useState("");

  const loadState = async () => {
    setLoading(true);
    try {
      const res = await adminGetMcpGovernanceStateFn();
      setPlans(res.planPolicies);
      setOverrides(res.storeOverrides);
      setGlobalControls(res.globalControls);
      setSessions(res.activeOauthSessions);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar governança MCP.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const handleSaveGlobal = async () => {
    setSavingKey("global");
    try {
      await adminUpdateMcpGlobalControlsFn({ data: globalControls });
      toast.success("Controles globais MCP atualizados.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao atualizar controles globais.");
    } finally {
      setSavingKey(null);
    }
  };

  const handleSavePlan = async (plan: McpPlanPolicyDTO) => {
    setSavingKey(`plan:${plan.planTier}`);
    try {
      await adminUpdateMcpPlanPolicyFn({ data: plan });
      toast.success(`Política MCP do plano "${plan.planTier}" salva.`);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar política do plano.");
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ovStoreId.trim()) {
      toast.error("Informe o UUID da loja.");
      return;
    }
    setSavingKey("override");
    try {
      await adminUpsertMcpStoreOverrideFn({
        data: {
          storeId: ovStoreId.trim(),
          isMcpBlocked: ovBlocked,
          dailyCallsLimit: ovDailyLimit.trim() ? Number(ovDailyLimit) : null,
          extraAllowedModules: ovExtraModules
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          blockedModules: [],
          blockedTools: [],
          notes: ovNotes.trim() || null,
        },
      });
      toast.success("Override MCP salvo para a loja.");
      setOvStoreId("");
      setOvDailyLimit("");
      setOvExtraModules("");
      setOvNotes("");
      await loadState();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar override.");
    } finally {
      setSavingKey(null);
    }
  };

  const handleRevokeSession = async (tokenId: string) => {
    setSavingKey(`revoke:${tokenId}`);
    try {
      await adminRevokeMcpOAuthSessionFn({ data: { tokenId } });
      setSessions((prev) => prev.filter((s) => s.id !== tokenId));
      toast.success("Sessão OAuth revogada.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao revogar sessão.");
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        <span>Carregando governança MCP...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Kill-Switches Globais + Endpoint Exclusivo Admin */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="size-5 text-destructive shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-foreground">Governança MCP & Kill-Switches</h3>
              <p className="text-xs text-muted-foreground font-mono">
                Admin MCP exclusivo: /api/mcp/admin/v1 · Tenant MCP: /api/mcp/v1/tools/call
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadState()}
              className="h-11 px-3 rounded-lg text-xs gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              <span>Atualizar</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingKey === "global"}
              onClick={() => void handleSaveGlobal()}
              className="h-11 px-4 rounded-lg text-xs font-semibold gap-1.5"
            >
              <Save className="size-3.5" />
              <span>Salvar Controles</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-lg border border-border/70 p-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">OAuth Externo (Tenants)</p>
              <p className="text-2xs text-muted-foreground">Permite clientes OAuth em lojas</p>
            </div>
            <Switch
              checked={globalControls.externalOauthEnabled}
              onCheckedChange={(v) =>
                setGlobalControls((prev) => ({ ...prev, externalOauthEnabled: v }))
              }
            />
          </div>
          <div className="rounded-lg border border-border/70 p-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">Escrita Global via MCP</p>
              <p className="text-2xs text-muted-foreground">Desative em emergência (read-only)</p>
            </div>
            <Switch
              checked={globalControls.writeToolsEnabled}
              onCheckedChange={(v) =>
                setGlobalControls((prev) => ({ ...prev, writeToolsEnabled: v }))
              }
            />
          </div>
          <div className="rounded-lg border border-border/70 p-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">Admin MCP OAuth</p>
              <p className="text-2xs text-muted-foreground">Endpoint /api/mcp/admin/v1</p>
            </div>
            <Switch
              checked={globalControls.adminMcpEnabled}
              onCheckedChange={(v) =>
                setGlobalControls((prev) => ({ ...prev, adminMcpEnabled: v }))
              }
            />
          </div>
        </div>
      </div>

      {/* Limites por Plano */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary shrink-0" />
          <h3 className="text-sm font-bold text-foreground">Limites MCP por Plano</h3>
        </div>

        <div className="space-y-3">
          {plans.map((plan, idx) => (
            <div
              key={plan.planTier}
              className="rounded-lg border border-border/70 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <Badge variant="secondary" className="text-xs font-mono">
                  {plan.planTier}
                </Badge>
              </div>
              <div className="lg:col-span-2 flex items-center gap-2 h-11">
                <Switch
                  checked={plan.allowExternalOauth}
                  onCheckedChange={(v) =>
                    setPlans((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, allowExternalOauth: v } : p)),
                    )
                  }
                />
                <span className="text-xs text-foreground">OAuth</span>
              </div>
              <div className="lg:col-span-2 flex items-center gap-2 h-11">
                <Switch
                  checked={plan.allowWriteTools}
                  onCheckedChange={(v) =>
                    setPlans((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, allowWriteTools: v } : p)),
                    )
                  }
                />
                <span className="text-xs text-foreground">Escrita</span>
              </div>
              <div className="lg:col-span-2 space-y-1">
                <Label className="text-2xs">Chamadas / dia</Label>
                <Input
                  type="number"
                  value={plan.dailyCallsLimit}
                  onChange={(e) =>
                    setPlans((prev) =>
                      prev.map((p, i) =>
                        i === idx ? { ...p, dailyCallsLimit: Math.max(0, Number(e.target.value) || 0) } : p,
                      ),
                    )
                  }
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="lg:col-span-2 space-y-1">
                <Label className="text-2xs">RPM</Label>
                <Input
                  type="number"
                  value={plan.rpmLimit}
                  onChange={(e) =>
                    setPlans((prev) =>
                      prev.map((p, i) =>
                        i === idx ? { ...p, rpmLimit: Math.max(1, Number(e.target.value) || 1) } : p,
                      ),
                    )
                  }
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="lg:col-span-2 flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingKey === `plan:${plan.planTier}`}
                  onClick={() => void handleSavePlan(plan)}
                  className="h-11 px-4 rounded-lg text-xs font-semibold gap-1.5"
                >
                  <Save className="size-3.5" />
                  <span>Salvar</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Override por Loja */}
      <form
        onSubmit={handleSaveOverride}
        className="rounded-xl border border-border bg-card p-5 space-y-4"
      >
        <h3 className="text-sm font-bold text-foreground">Override Individual por Loja</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="space-y-1">
            <Label className="text-xs">Store ID (UUID)</Label>
            <Input
              value={ovStoreId}
              onChange={(e) => setOvStoreId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Limite diário custom</Label>
            <Input
              type="number"
              value={ovDailyLimit}
              onChange={(e) => setOvDailyLimit(e.target.value)}
              placeholder="Opcional"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Módulos extras (vírgula)</Label>
            <Input
              value={ovExtraModules}
              onChange={(e) => setOvExtraModules(e.target.value)}
              placeholder="tourism, sponsors, financial"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
          <div className="flex items-center justify-between gap-2 h-11">
            <div className="flex items-center gap-2">
              <Switch checked={ovBlocked} onCheckedChange={setOvBlocked} />
              <span className="text-xs font-medium text-destructive">Bloquear MCP</span>
            </div>
            <Button
              type="submit"
              disabled={savingKey === "override"}
              className="h-11 px-4 rounded-lg text-xs font-semibold"
            >
              Aplicar
            </Button>
          </div>
        </div>
        {overrides.length > 0 && (
          <div className="divide-y divide-border/50 pt-2">
            {overrides.slice(0, 10).map((ov) => (
              <div key={ov.storeId} className="py-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-foreground truncate">{ov.storeId}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {ov.isMcpBlocked && <Badge variant="destructive">Bloqueada</Badge>}
                  {ov.dailyCallsLimit !== null && ov.dailyCallsLimit !== undefined && (
                    <Badge variant="outline">{ov.dailyCallsLimit}/dia</Badge>
                  )}
                  {ov.extraAllowedModules.length > 0 && (
                    <Badge variant="secondary">+{ov.extraAllowedModules.join(", ")}</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </form>

      {/* Sessões OAuth Ativas */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-foreground">
          Sessões OAuth 2.1 Ativas ({sessions.length})
        </h3>
        {sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma sessão OAuth ativa no momento.</p>
        ) : (
          <div className="divide-y divide-border/50">
            {sessions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-foreground">{s.client_id}</span>
                    <Badge
                      variant={s.audience === "waesy-mcp-admin" ? "destructive" : "secondary"}
                      className="text-2xs"
                    >
                      {s.audience === "waesy-mcp-admin" ? "Admin" : "Tenant"}
                    </Badge>
                  </div>
                  <p className="text-2xs text-muted-foreground font-mono truncate">
                    Escopos: {(s.scopes || []).join(", ")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={savingKey === `revoke:${s.id}`}
                  onClick={() => void handleRevokeSession(s.id)}
                  className="h-11 px-3 rounded-lg text-xs text-destructive gap-1.5 shrink-0"
                >
                  <Trash2 className="size-3.5" />
                  <span>Revogar</span>
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
