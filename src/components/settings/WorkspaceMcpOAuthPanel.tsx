import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  getWorkspaceMcpOverviewFn,
  revokeWorkspaceMcpCredentialFn,
} from "@/services/mcp-governance.functions";
import { createStoreMcpApiKeyFn } from "@/services/mcp-server.functions";
import { cn } from "@/lib/utils";

export function WorkspaceMcpOAuthPanel() {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof getWorkspaceMcpOverviewFn>> | null>(null);
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["catalog:read", "orders:read"]);
  const [creatingKey, setCreatingKey] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await getWorkspaceMcpOverviewFn();
      setOverview(data);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar painel MCP.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) {
      toast.error("Informe um nome para a credencial MCP.");
      return;
    }
    if (selectedScopes.length === 0) {
      toast.error("Selecione ao menos um escopo.");
      return;
    }
    setCreatingKey(true);
    try {
      const res = await createStoreMcpApiKeyFn({
        data: {
          name: keyName.trim(),
          scopes: selectedScopes,
          expiresInDays: 90,
        },
      });
      setNewlyCreatedKey(res.plainTextKey);
      setKeyName("");
      toast.success("Chave MCP criada com isolamento estrito para esta loja.");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível gerar a chave MCP.");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevoke = async (kind: "api_key" | "oauth_token", id: string) => {
    try {
      await revokeWorkspaceMcpCredentialFn({ data: { kind, id } });
      toast.success("Credencial revogada.");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao revogar credencial.");
    }
  };

  if (loading || !overview) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        <span>Carregando servidor MCP da loja...</span>
      </div>
    );
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="space-y-5">
      {/* Status do Plano e Isolamento */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">Servidor MCP & OAuth 2.1 (Isolado por Loja)</h3>
              <p className="text-xs text-muted-foreground">
                Acesso restrito exclusivamente ao dashboard desta loja, com limites governados pelo seu plano.
              </p>
            </div>
          </div>
          <Badge variant="secondary" className="text-xs font-mono">
            Plano: {overview.planTier}
          </Badge>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-border/70 p-3">
            <span className="text-2xs text-muted-foreground block">Uso Hoje</span>
            <span className="text-base font-bold font-mono tabular-nums text-foreground">
              {overview.todayCallsUsed} / {overview.dailyCallsLimit}
            </span>
          </div>
          <div className="rounded-lg border border-border/70 p-3">
            <span className="text-2xs text-muted-foreground block">OAuth Externo</span>
            <span className="text-sm font-semibold text-foreground">
              {overview.allowExternalOauth ? "Liberado" : "Bloqueado no plano"}
            </span>
          </div>
          <div className="rounded-lg border border-border/70 p-3">
            <span className="text-2xs text-muted-foreground block">Escrita via MCP</span>
            <span className="text-sm font-semibold text-foreground">
              {overview.allowWriteTools ? "Ativa (com HITL)" : "Somente Leitura"}
            </span>
          </div>
          <div className="rounded-lg border border-border/70 p-3">
            <span className="text-2xs text-muted-foreground block">Limite Burst</span>
            <span className="text-base font-bold font-mono tabular-nums text-foreground">
              {overview.rpmLimit} req/min
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-muted/40 p-3 space-y-1 text-xs font-mono">
          <p className="text-muted-foreground">
            Endpoint MCP: <span className="text-foreground">{origin}/api/mcp/v1/tools/call</span>
          </p>
          <p className="text-muted-foreground">
            OAuth Metadata: <span className="text-foreground">{origin}/api/oauth/mcp/metadata</span>
          </p>
        </div>
      </div>

      {/* Gerador de Chave com Privilégio Mínimo */}
      {overview.allowExternalOauth && (
        <form onSubmit={handleCreateKey} className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" />
            <h4 className="text-sm font-bold text-foreground">Nova Chave MCP com Escopos Mínimos</h4>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mcp-key-name" className="text-xs">Nome da integração</Label>
            <Input
              id="mcp-key-name"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="Ex: Claude Desktop — Comercial"
              className="h-11 rounded-lg text-xs"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Escopos permitidos ({selectedScopes.length})</Label>
            <div className="flex flex-wrap gap-1.5">
              {overview.scopeCatalog.map((item) => {
                const active = selectedScopes.includes(item.scope);
                const disabledWrite = Boolean(item.write && !overview.allowWriteTools);
                return (
                  <Button
                    key={item.scope}
                    type="button"
                    size="sm"
                    disabled={disabledWrite}
                    variant={active ? "secondary" : "outline"}
                    onClick={() => toggleScope(item.scope)}
                    className={cn(
                      "h-11 sm:h-9 px-3 rounded-lg text-2xs font-mono",
                      active && "border-primary text-primary",
                    )}
                  >
                    {item.scope}
                  </Button>
                );
              })}
            </div>
          </div>

          {newlyCreatedKey && (
            <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 flex items-center justify-between gap-2">
              <code className="text-xs font-mono break-all text-foreground">{newlyCreatedKey}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(newlyCreatedKey);
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 2000);
                }}
                className="h-11 px-3 rounded-lg text-xs gap-1.5 shrink-0"
              >
                {copiedKey ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                <span>Copiar</span>
              </Button>
            </div>
          )}

          <Button
            type="submit"
            disabled={creatingKey}
            className="h-11 px-4 rounded-lg text-xs font-semibold gap-2"
          >
            <Plus className="size-4" />
            <span>{creatingKey ? "Gerando..." : "Gerar Chave Restrita à Loja"}</span>
          </Button>
        </form>
      )}

      {/* Chaves & Sessões OAuth Ativas */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h4 className="text-sm font-bold text-foreground">
          Conexões Ativas ({overview.oauthSessions.length + overview.apiKeys.filter((k: any) => k.is_active).length})
        </h4>
        {overview.oauthSessions.length === 0 && overview.apiKeys.filter((k: any) => k.is_active).length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma conexão MCP ativa para esta loja.</p>
        ) : (
          <div className="divide-y divide-border/50">
            {overview.oauthSessions.map((s: any) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-foreground truncate">{s.client_id}</p>
                  <p className="text-2xs text-muted-foreground truncate">
                    OAuth · {(s.scopes || []).join(", ")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleRevoke("oauth_token", s.id)}
                  className="h-11 px-3 rounded-lg text-xs text-destructive gap-1.5 shrink-0"
                >
                  <Trash2 className="size-3.5" />
                  <span>Revogar</span>
                </Button>
              </div>
            ))}
            {overview.apiKeys
              .filter((k: any) => k.is_active)
              .map((k: any) => (
                <div key={k.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">
                      {k.name} <span className="font-mono text-muted-foreground">({k.key_prefix}...)</span>
                    </p>
                    <p className="text-2xs text-muted-foreground font-mono truncate">
                      API Key · {(k.scopes || []).join(", ")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleRevoke("api_key", k.id)}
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
