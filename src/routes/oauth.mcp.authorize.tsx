import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Loader2, ShieldAlert, ShieldCheck, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/state/states";
import {
  approveMcpOAuthConsentFn,
  getMcpOAuthConsentContextFn,
} from "@/services/mcp-governance.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/oauth/mcp/authorize")({
  head: () => ({ meta: [{ title: "Autorizar Conexão MCP | Waesy" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    client_id: String(search.client_id || ""),
    redirect_uri: String(search.redirect_uri || ""),
    state: String(search.state || ""),
    code_challenge: String(search.code_challenge || ""),
    code_challenge_method: String(search.code_challenge_method || "S256"),
    scope: String(search.scope || ""),
    audience: search.audience === "waesy-mcp-admin" ? "waesy-mcp-admin" : "waesy-mcp-tenant",
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    try {
      if (!deps.client_id || !deps.redirect_uri || !deps.code_challenge) {
        return {
          context: null,
          error: "Parâmetros OAuth 2.1 obrigatórios ausentes (client_id, redirect_uri, code_challenge).",
        };
      }
      const requestedScopes = deps.scope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const context = await getMcpOAuthConsentContextFn({
        data: {
          clientId: deps.client_id,
          redirectUri: deps.redirect_uri,
          audience: deps.audience as "waesy-mcp-tenant" | "waesy-mcp-admin",
          requestedScopes,
        },
      });
      return { context, error: null as string | null };
    } catch (err: any) {
      return {
        context: null,
        error: err?.message || "Não foi possível carregar os dados de autorização MCP.",
      };
    }
  },
  component: McpOAuthAuthorizePage,
});

function McpOAuthAuthorizePage() {
  const search = Route.useSearch();
  const { context, error } = Route.useLoaderData();
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    context?.stores?.[0]?.id || "",
  );
  const [selectedScopes, setSelectedScopes] = useState<string[]>(() => {
    if (!context) return [];
    const availableSet = new Set(context.availableScopes.map((s: { scope: string }) => s.scope));
    const requested = context.requestedScopes.filter((s: string) => availableSet.has(s));
    if (requested.length > 0) return requested;
    return context.availableScopes
      .filter((s: { scope: string; write?: boolean }) => !s.write)
      .slice(0, 4)
      .map((s: { scope: string }) => s.scope);
  });
  const [isApproving, setIsApproving] = useState(false);

  if (error || !context) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6 bg-background">
        <div className="max-w-md w-full">
          <ErrorState
            title="Autorização MCP bloqueada"
            description={error || "Requisição OAuth inválida."}
          />
        </div>
      </div>
    );
  }

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleApprove = async () => {
    if (selectedScopes.length === 0) {
      toast.error("Selecione ao menos um escopo.");
      return;
    }
    if (context.audience === "waesy-mcp-tenant" && !selectedStoreId) {
      toast.error("Selecione a loja que será conectada.");
      return;
    }
    setIsApproving(true);
    try {
      const res = await approveMcpOAuthConsentFn({
        data: {
          clientId: search.client_id,
          redirectUri: search.redirect_uri,
          audience: context.audience,
          storeId: context.audience === "waesy-mcp-tenant" ? selectedStoreId : null,
          scopes: selectedScopes,
          codeChallenge: search.code_challenge,
        },
      });
      const target = new URL(search.redirect_uri);
      target.searchParams.set("code", res.code);
      if (search.state) target.searchParams.set("state", search.state);
      window.location.assign(target.toString());
    } catch (err: any) {
      toast.error(err?.message || "Falha ao autorizar conexão MCP.");
      setIsApproving(false);
    }
  };

  const handleDeny = () => {
    try {
      const target = new URL(search.redirect_uri);
      target.searchParams.set("error", "access_denied");
      if (search.state) target.searchParams.set("state", search.state);
      window.location.assign(target.toString());
    } catch {
      window.history.back();
    }
  };

  const isAdminAudience = context.audience === "waesy-mcp-admin";

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-muted/20">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "size-11 rounded-xl flex items-center justify-center shrink-0",
                isAdminAudience
                  ? "bg-destructive/10 text-destructive"
                  : "bg-primary/10 text-primary",
              )}
            >
              {isAdminAudience ? (
                <ShieldAlert className="size-5" />
              ) : (
                <ShieldCheck className="size-5" />
              )}
            </div>
            <div>
              <h1 className="text-base font-bold text-foreground">
                {isAdminAudience ? "Autorizar MCP Admin Master" : "Autorizar Conexão MCP"}
              </h1>
              <p className="text-xs text-muted-foreground">
                Cliente: <span className="font-semibold text-foreground">{context.clientName}</span>
              </p>
            </div>
          </div>
          <Badge variant={isAdminAudience ? "destructive" : "secondary"} className="text-2xs">
            {isAdminAudience ? "Admin Global" : "Isolado por Loja"}
          </Badge>
        </div>

        {/* Seleção estrita de 1 único tenant (apenas para audiência tenant) */}
        {!isAdminAudience && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">
              Selecione a loja autorizada (acesso exclusivo a este dashboard)
            </p>
            {context.stores.length === 0 ? (
              <p className="text-xs text-destructive">
                Nenhuma loja ativa vinculada à sua conta.
              </p>
            ) : (
              <div className="space-y-2">
                {context.stores.map((st: { id: string; name: string; role: string; planTier: string }) => {
                  const active = selectedStoreId === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStoreId(st.id)}
                      className={cn(
                        "w-full min-h-11 rounded-xl border p-3 flex items-center justify-between gap-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "border-primary bg-primary/5" : "border-border bg-background hover:bg-muted/40",
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Store className="size-4 text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{st.name}</p>
                          <p className="text-2xs text-muted-foreground">
                            Papel: {st.role} · Plano: {st.planTier}
                          </p>
                        </div>
                      </div>
                      {active && <Check className="size-4 text-primary shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Escopos granulares (privilégio mínimo) */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">
            Permissões concedidas ({selectedScopes.length})
          </p>
          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
            {context.availableScopes.map((item: { scope: string; label: string; write?: boolean }) => {
              const checked = selectedScopes.includes(item.scope);
              return (
                <button
                  key={item.scope}
                  type="button"
                  onClick={() => toggleScope(item.scope)}
                  className={cn(
                    "w-full min-h-11 rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    checked ? "border-primary bg-primary/5" : "border-border/70 bg-background",
                  )}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground truncate">{item.label}</p>
                    <p className="text-2xs font-mono text-muted-foreground">{item.scope}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.write && (
                      <Badge variant="outline" className="text-2xs">
                        Escrita
                      </Badge>
                    )}
                    {checked && <Check className="size-4 text-primary" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            onClick={handleDeny}
            className="h-11 px-4 rounded-lg text-xs font-semibold"
          >
            Recusar
          </Button>
          <Button
            type="button"
            disabled={isApproving || selectedScopes.length === 0}
            onClick={handleApprove}
            className="h-11 px-5 rounded-lg text-xs font-semibold gap-2"
          >
            {isApproving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
            <span>Autorizar Acesso</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
