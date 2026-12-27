import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Store, ChevronsUpDown, Check, Settings, ExternalLink, Plus } from "lucide-react";
import { resolveSubsystemFromHost } from "@/lib/vertical-subsystems";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { formatWorkspaceRoleLabel } from "@/lib/workspace-contextual-actions";

interface WorkspaceAccountSwitcherProps {
  memberships: any[];
  activeStoreId?: string;
  activeStore?: any;
  userDisplayName: string;
  userEmail?: string;
  userAvatarUrl?: string | null;
  isSwitching: boolean;
  compact?: boolean;
  onSwitchStore?: (storeId: string) => void;
}

export function WorkspaceAccountSwitcher({
  memberships,
  activeStoreId,
  activeStore,
  userDisplayName,
  userEmail,
  userAvatarUrl,
  isSwitching,
  compact = false,
  onSwitchStore,
}: WorkspaceAccountSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [storeSearch, setStoreSearch] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [storeLogoFailed, setStoreLogoFailed] = useState(false);
  const [failedMemberLogos, setFailedMemberLogos] = useState<Record<string, boolean>>({});

  const userInitial = (userDisplayName || "U").charAt(0).toUpperCase();
  const activeMembership = memberships.find((m) => m.store_id === activeStoreId);
  const filteredMemberships = memberships.filter((m) => {
    if (!storeSearch.trim()) return true;
    const hay = `${m.name || ""} ${m.slug || ""} ${m.city || ""}`.toLowerCase();
    return hay.includes(storeSearch.trim().toLowerCase());
  });
  const storeLogoUrl =
    activeStore?.logo_url ||
    activeStore?.settings?.logoUrl ||
    activeStore?.settings?.logo_url ||
    activeStore?.store?.logo_url ||
    activeStore?.store?.settings?.logoUrl ||
    null;

  useEffect(() => {
    setStoreLogoFailed(false);
  }, [storeLogoUrl]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {compact ? (
          <button
            type="button"
            disabled={isSwitching}
            data-testid="workspace-rail-store-switcher"
            aria-label={`Trocar empresa ativa: ${activeStore?.name || "Meu Negócio"}`}
            title={`${activeStore?.name || "Meu Negócio"} • ${activeStore ? getNicheSemantics(activeStore).name : "Empresa"}`}
            className="size-11 min-w-11 min-h-11 p-0 overflow-hidden rounded-xl flex items-center justify-center bg-transparent hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {storeLogoUrl && !storeLogoFailed ? (
              <img
                src={storeLogoUrl}
                alt={activeStore?.name || "Logotipo da empresa"}
                onError={() => setStoreLogoFailed(true)}
                className="size-full object-cover shrink-0"
              />
            ) : (
              <div className="size-full rounded-xl bg-foreground text-background flex items-center justify-center font-bold text-xs shrink-0">
                <Store className="size-5" />
              </div>
            )}
          </button>
        ) : (
          <button
            type="button"
            disabled={isSwitching}
            className="flex w-full items-center justify-between h-11 min-h-11 px-2 rounded-xl bg-transparent hover:bg-rail-hover transition-colors text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`Espaço de Trabalho: ${activeStore?.name || "Meu Negócio"}`}
          >
            <div className="flex flex-1 items-center gap-2 min-w-0">
              {storeLogoUrl && !storeLogoFailed ? (
                <img
                  src={storeLogoUrl}
                  alt={activeStore?.name || "Logotipo da empresa"}
                  onError={() => setStoreLogoFailed(true)}
                  className="size-8 rounded-lg object-cover shrink-0 bg-muted"
                />
              ) : (
                <div className="size-8 rounded-lg bg-foreground text-background flex items-center justify-center font-bold text-xs shrink-0">
                  <Store className="size-4" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h2 className="text-xs font-bold text-foreground truncate leading-tight">
                  {activeStore?.name || "Meu Negócio"}
                </h2>
                <p className="text-2xs text-muted-foreground truncate leading-tight mt-1">
                  {activeStore ? getNicheSemantics(activeStore).name : "Empresa"}
                  {activeMembership?.role ? ` • ${formatWorkspaceRoleLabel(activeMembership.role)}` : ""}
                </p>
              </div>
            </div>
            <ChevronsUpDown className="size-3.5 text-muted-foreground shrink-0 ml-1 group-hover:text-foreground transition-colors" />
          </button>
        )}
      </PopoverTrigger>

      <PopoverContent
        side={compact ? "right" : "bottom"}
        align="start"
        sideOffset={8}
        className="w-80 sm:w-88 p-2 rounded-2xl border border-border bg-popover overflow-hidden space-y-2"
      >
        {/* ── 1. Topo: Empresa Ativa em Destaque ── */}
        <div className="p-3 rounded-xl bg-muted/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {storeLogoUrl && !storeLogoFailed ? (
              <img
                src={storeLogoUrl}
                alt=""
                onError={() => setStoreLogoFailed(true)}
                className="size-9 rounded-lg object-cover shrink-0 bg-muted"
              />
            ) : (
              <div className="size-9 rounded-lg bg-foreground text-background flex items-center justify-center font-bold text-xs shrink-0">
                {activeStore?.name ? activeStore.name.slice(0, 2).toUpperCase() : "LJ"}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-foreground truncate">
                  {activeStore?.name || "Loja Ativa"}
                </h3>
                <Badge
                  variant="secondary"
                  className="text-3xs font-mono font-bold uppercase px-2 py-0 h-4 shrink-0"
                >
                  Ativa
                </Badge>
              </div>
              <p className="text-2xs text-muted-foreground truncate mt-1">
                {activeStore?.city ? `${activeStore.city} • ` : ""}
                {activeStore ? getNicheSemantics(activeStore).name : "Em Operação"}
              </p>
            </div>
          </div>
          <Link
            to="/workspace/configuracoes"
            onClick={() => setOpen(false)}
            className="size-9 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
            title="Configurações da Empresa"
          >
            <Settings className="size-4" />
          </Link>
        </div>

        {/* ── 2. Troca Rápida Inline de Empresas & Gestão de Lojas ── */}
        <div className="space-y-2 px-1">
          <div className="flex items-center justify-between px-1 py-1">
            <span className="text-2xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
              {memberships.length > 1 ? `Minhas Empresas (${memberships.length})` : "Empresa Conectada"}
            </span>
          </div>

          {memberships.length > 3 && (
            <input
              type="text"
              value={storeSearch}
              onChange={(e) => setStoreSearch(e.target.value)}
              placeholder="Buscar empresa..."
              className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg bg-muted/50 border border-border/60 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          )}

          {memberships.length > 1 && onSwitchStore ? (
            <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
              {filteredMemberships.map((m) => {
                const isCurrent = m.store_id === activeStoreId;
                return (
                  <button
                    key={m.store_id}
                    type="button"
                    disabled={isSwitching || isCurrent}
                    onClick={() => {
                      setOpen(false);
                      onSwitchStore(m.store_id);
                    }}
                    className={cn(
                      "w-full flex items-center justify-between p-2 rounded-xl text-left min-h-11 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isCurrent
                        ? "bg-muted text-foreground"
                        : "hover:bg-muted/60 text-foreground",
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="size-7 rounded-lg bg-muted/60 flex items-center justify-center font-bold text-2xs shrink-0 overflow-hidden">
                        {m.logo_url && !failedMemberLogos[m.store_id] ? (
                          <img
                            src={m.logo_url}
                            alt={m.name || ""}
                            onError={() =>
                              setFailedMemberLogos((prev) => ({ ...prev, [m.store_id]: true }))
                            }
                            className="size-full object-cover"
                          />
                        ) : (
                          <span>{(m.name || "LJ").slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate text-foreground">
                          {m.name || "Empresa"}
                        </p>
                        <p className="text-2xs text-muted-foreground truncate">
                          {formatWorkspaceRoleLabel(m.role)}
                        </p>
                      </div>
                    </div>
                    {isCurrent && (
                      <div className="size-5 rounded-full bg-foreground text-background flex items-center justify-center shrink-0">
                        <Check className="size-3" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              className={cn(
                "w-full flex items-center justify-between p-2 rounded-xl bg-muted text-foreground text-left min-h-11",
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                {userAvatarUrl && !avatarFailed ? (
                  <img
                    src={userAvatarUrl}
                    alt={userDisplayName}
                    onError={() => setAvatarFailed(true)}
                    className="size-7 rounded-full object-cover shrink-0 bg-muted"
                  />
                ) : (
                  <div className="size-7 rounded-full bg-foreground text-background flex items-center justify-center font-bold text-xs shrink-0">
                    {userInitial}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate text-foreground">
                    {userDisplayName}
                  </p>
                  <p className="text-2xs text-muted-foreground truncate">
                    {activeMembership?.role || "Operador"}
                    {userEmail ? ` • ${userEmail}` : ""}
                  </p>
                </div>
              </div>
              <div className="size-5 rounded-full bg-foreground text-background flex items-center justify-center shrink-0">
                <Check className="size-3" />
              </div>
            </div>
          )}

          <Link
            to="/onboarding/empresa"
            search={(() => {
              if (typeof window === "undefined") return undefined;
              const sub = resolveSubsystemFromHost(window.location.host);
              if (sub && sub.id !== "waesy" && (sub.category === "vertical_workspace" || sub.category === "saas_brand")) {
                return { vertical: sub.id } as any;
              }
              return undefined;
            })()}
            onClick={() => setOpen(false)}
            className="w-full flex items-center justify-center gap-2 h-11 min-h-11 px-3 rounded-xl border border-dashed border-border hover:bg-muted text-xs font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Criar Nova Empresa</span>
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
