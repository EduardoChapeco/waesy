/**
 * workspace.configuracoes.privacidade-loja.tsx â€” Painel do Lojista para Controle de Lojas Ocultas,
 * Senhas de Acesso, Marketplace Seletivo e ComissÃµes (Waesy Platform).
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { LockKey, EyeSlash, Eye, Storefront, ShieldCheck, Tag, Check, ArrowRight, Info, CurrencyCircleDollar } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getStorePrivacySettings, updateStorePrivacySettings } from "@/services/private-store.functions";
import { WorkspaceAccessDenied } from "@/components/workspace/workspace-access-denied";
import { toast } from "sonner";

export const Route = createFileRoute("/workspace/configuracoes/privacidade-loja")({
  head: () => ({
    meta: [{ title: "Privacidade | Workspace Waesy" }],
  }),
  loader: async () => {
    try {
    const settings = await getStorePrivacySettings().catch(() => null);
    return { settings };
    } catch (err) {
      console.error("[loader:workspace.configuracoes.privacidade-loja] Unhandled loader error:", err);
      return { settings: null };
    }
  },
  component: StorePrivacySettingsPage,
});

function StorePrivacySettingsPage() {
  const { settings: initialSettings } = ((Route.useLoaderData?.() as any) || {});
  const [isPending, startTransition] = useTransition();

  const { data: settings, refetch } = useQuery({
    queryKey: ["store-privacy-settings"],
    queryFn: () => getStorePrivacySettings(),
    initialData: initialSettings,
  });

  const [isHidden, setIsHidden] = useState(settings?.isHiddenFromDirectory || false);
  const [accessType, setAccessType] = useState<"public" | "password_protected" | "members_only">(
    settings?.accessType || "public"
  );
  const [password, setPassword] = useState("");
  const [marketplaceEnabled, setMarketplaceEnabled] = useState(
    settings?.marketplaceCommissionEnabled !== false
  );
  const [onlyCatalogMode, setOnlyCatalogMode] = useState(settings?.onlyCatalogMode || false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings?.storeId) return;

    if (accessType === "password_protected" && !password.trim() && !settings.hasPasswordConfigured) {
      toast.error("Defina uma senha para proteger sua loja.");
      return;
    }

    startTransition(async () => {
      try {
        await updateStorePrivacySettings({
          data: {
            storeId: settings.storeId,
            isHiddenFromDirectory: isHidden,
            accessType,
            accessPassword: password.trim() || undefined,
            marketplaceCommissionEnabled: marketplaceEnabled,
            onlyCatalogMode,
          },
        });
        toast.success("Configurações de privacidade salvas.");
        refetch();
      } catch (err: any) {
        toast.error(err.message || "Erro ao salvar configurações.");
      }
    });
  };

  if (!settings?.storeId) {
    return (
      <WorkspaceAccessDenied
        role="colaborador"
        path="/workspace/configuracoes/privacidade-loja"
      />
    );
  }

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <header className="space-y-1 border-b border-border/60 pb-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Link to="/workspace/configuracoes" className="hover:text-foreground">
            Configurações
          </Link>
          <span>/</span>
          <span className="text-foreground">Privacidade</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
          Privacidade da Loja
        </h1>
      </header>

      <form onSubmit={handleSave} className="space-y-6">
        <section className="rounded-lg border border-border/60 bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <EyeSlash size={18} weight="bold" className="text-primary" />
                <span>Ocultar do Diretório Público</span>
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
                Bloqueia a exibição na busca geral e no diretório, mantendo acesso apenas por link direto.
              </p>
            </div>
            <Switch checked={isHidden} onCheckedChange={setIsHidden} />
          </div>
        </section>

        <section className="rounded-lg border border-border/60 bg-card p-5 sm:p-6 space-y-5">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <LockKey size={18} weight="bold" className="text-primary" />
            <span>Acesso ao Catálogo</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                id: "public",
                label: "Público",
                desc: "Qualquer visitante com o link pode ver os itens.",
                icon: Eye,
              },
              {
                id: "password_protected",
                label: "Com Senha",
                desc: "Exige senha prévia para abrir o catálogo.",
                icon: LockKey,
              },
              {
                id: "members_only",
                label: "Apenas Membros",
                desc: "Somente clientes com conta aprovada.",
                icon: ShieldCheck,
              },
            // empty-state: opcoes de acesso estaticas
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAccessType(opt.id as any)}
                className={`p-4 rounded-lg border text-left transition-colors duration-200 cursor-pointer flex flex-col justify-between space-y-2 min-h-11 ${
                  accessType === opt.id
                    ? "border-primary bg-primary/10 ring-1 ring-primary/20"
                    : "border-border/60 bg-muted/20 hover:border-foreground/20"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                <div className="flex items-center justify-between">
                  <opt.icon
                    size={20}
                    weight="bold"
                    className={accessType === opt.id ? "text-primary" : "text-muted-foreground"}
                  />
                  {accessType === opt.id && <Check size={16} weight="bold" className="text-primary" />}
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-foreground">{opt.label}</h3>
                  <p className="text-xs text-muted-foreground leading-tight mt-1">{opt.desc}</p>
                </div>
              </button>
            ))}
          </div>

          {accessType === "password_protected" && (
            <div className="p-4 rounded-lg bg-muted/40 border border-border/60 space-y-2 pt-3">
              <Label htmlFor="storePass" className="text-xs font-semibold">
                {settings?.hasPasswordConfigured
                  ? "Alterar Senha de Acesso"
                  : "Senha de Acesso"}
              </Label>
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  id="storePass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Deixe em branco para manter a atual"
                  className="h-11 min-h-11 rounded-lg text-xs max-w-xs font-mono"
                />
                {settings?.hasPasswordConfigured && (
                  <Badge variant="outline" className="text-xs font-mono text-emerald-700 dark:text-emerald-400 border-emerald-500/30">
                    Senha ativa
                  </Badge>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border/60 bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <CurrencyCircleDollar size={18} weight="bold" className="text-primary" />
                <span>Divulgação no Marketplace</span>
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
                A taxa de intermediação aplica-se apenas a vendas originadas pelo Marketplace público.
              </p>
            </div>
            <Switch
              checked={marketplaceEnabled}
              onCheckedChange={setMarketplaceEnabled}
            />
          </div>

          <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-foreground">Modo Catálogo</span>
              <p className="text-xs text-muted-foreground">
                Exibe itens como portfólio sem checkout online, direcionando para WhatsApp.
              </p>
            </div>
            <Switch
              checked={onlyCatalogMode}
              onCheckedChange={setOnlyCatalogMode}
            />
          </div>
        </section>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="submit"
            disabled={isPending}
            className="rounded-lg h-11 min-h-11 px-6 font-semibold text-xs bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isPending ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
