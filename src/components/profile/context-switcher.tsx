/**
 * context-switcher.tsx — Alternador de Identidades & Contextos Waesy (Instagram-like Switcher)
 *
 * Isola estritamente as 3 personas do ecossistema:
 * 1. 👤 Conta Civil (Root Transacional / Compras / CPF / Contratos)
 * 2. 🎭 Personas de Criador (Vitrines / Biolinks / Parcerias / Conteúdo)
 * 3. 🏢 Empresas & Lojas (Workspaces / Operação / PDV / Catálogo)
 *
 * Padrão Apple HIG & Instagram Multi-Account Switcher com acionamento em 1 clique.
 */

import React, { useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { User, Building2, Star, Check, Plus, ChevronDown, ShieldCheck, Store, Layers, ArrowRight, Bike, Navigation } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { setTenantContext } from "@/services/identity.functions";
import { setClientContextCookies, purgeClientSessionResidue } from "@/lib/context-auth";

export interface ContextMembership {
  store_id: string;
  name: string;
  role: string;
  logo_url?: string | null;
  slug?: string;
  category?: string;
}

export interface CreatorPersona {
  id: string;
  name: string;
  handle: string;
  avatarUrl?: string | null;
  category?: string;
  isPrimary?: boolean;
}

export type ActiveContextType = "civil" | "store" | "creator" | "courier";

export interface ActiveContextState {
  type: ActiveContextType;
  id: string;
  name: string;
  handle?: string;
  avatarUrl?: string | null;
}

export interface ContextSwitcherProps {
  currentContextType?: ActiveContextType;
  activeProfileId?: string | null;
  currentStoreId?: string | null;
  civilUser: {
    id?: string;
    name: string;
    email: string;
    username?: string;
    avatarUrl?: string | null;
    role?: string | null;
  };
  personas?: CreatorPersona[];
  stores?: ContextMembership[];
  hasCreatorProfile?: boolean;
  creatorHandle?: string | null;
  hasCourierProfile?: boolean;
  courierVehicle?: string | null;
  onContextChange?: (context: ActiveContextState) => void;
  className?: string;
  triggerVariant?: "minimal" | "pill" | "avatar";
}

export const ContextSwitcher: React.FC<ContextSwitcherProps> = ({
  currentContextType = "civil",
  activeProfileId,
  currentStoreId,
  civilUser,
  personas = [],
  stores = [],
  hasCreatorProfile = false,
  creatorHandle,
  hasCourierProfile = false,
  courierVehicle,
  onContextChange,
  className = "",
  triggerVariant = "pill",
}) => {
  const navigate = useNavigate();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  // Deriva personas unificadas (se houver creatorHandle mas personas vazio)
  const resolvedPersonas: CreatorPersona[] =
    personas.length > 0
      ? personas
      : hasCreatorProfile || creatorHandle
      ? [
          {
            id: "creator_primary",
            name: `${civilUser.name.split(" ")[0]} Criador`,
            handle: creatorHandle || civilUser.username || "criador",
            avatarUrl: civilUser.avatarUrl,
            category: "Criador & Artista",
            isPrimary: true,
          },
        ]
      : [];

  const activeStore = stores.find(
    (s) => s.store_id === (currentStoreId || activeProfileId)
  );

  const activePersona = resolvedPersonas.find(
    (p) => p.id === activeProfileId || p.handle === creatorHandle
  );

  // ── 1. Alternar para a Conta Civil (Root Transacional) ──
  const handleSwitchToCivil = async () => {
    purgeClientSessionResidue();
    setClientContextCookies({ context: "civil" });
    await setTenantContext({ data: { store_id: null } }).catch(() => null);

    const state: ActiveContextState = {
      type: "civil",
      id: civilUser.id || "civil_root",
      name: civilUser.name,
      handle: civilUser.username,
      avatarUrl: civilUser.avatarUrl,
    };

    onContextChange?.(state);
    toast.success(`Contexto ativo: ${civilUser.name} (Conta Civil)`);
    setIsOpen(false);
    window.location.href = "/conta";
  };

  // ── 2. Alternar para uma Persona de Criador ──
  const handleSwitchToCreator = async (persona: CreatorPersona) => {
    const handleClean = persona.handle || "criador";
    purgeClientSessionResidue();
    setClientContextCookies({ context: "creator", creatorHandle: handleClean });
    await setTenantContext({ data: { store_id: null } }).catch(() => null);

    const state: ActiveContextState = {
      type: "creator",
      id: persona.id,
      name: persona.name,
      handle: persona.handle,
      avatarUrl: persona.avatarUrl,
    };

    onContextChange?.(state);
    toast.success(`Contexto ativo: ${persona.name} (@${persona.handle})`);
    setIsOpen(false);
    window.location.href = "/conta/criadores";
  };

  // ── 3. Alternar para uma Empresa / Workspace ──
  const handleSwitchToStore = async (store: ContextMembership) => {
    purgeClientSessionResidue();
    setClientContextCookies({ context: "store", storeId: store.store_id });
    await setTenantContext({ data: { store_id: store.store_id } }).catch(() => null);

    const state: ActiveContextState = {
      type: "store",
      id: store.store_id,
      name: store.name,
      avatarUrl: store.logo_url,
    };

    onContextChange?.(state);
    toast.success(`Workspace ativo: ${store.name}`);
    setIsOpen(false);
    window.location.href = `/workspace?storeId=${encodeURIComponent(store.store_id)}`;
  };

  // ── 4. Alternar para o Modo Condutor / Waesy Go ──
  const handleSwitchToCourier = async () => {
    purgeClientSessionResidue();
    setClientContextCookies({ context: "courier" });
    await setTenantContext({ data: { store_id: null } }).catch(() => null);

    const state: ActiveContextState = {
      type: "courier",
      id: civilUser.id || "courier_root",
      name: `${civilUser.name.split(" ")[0]} (Waesy Go)`,
      avatarUrl: civilUser.avatarUrl,
    };

    onContextChange?.(state);
    toast.success("Modo Condutor (Waesy Go) ativado");
    setIsOpen(false);
    window.location.href = "/conta/entregador";
  };

  // ── Rótulo & Ícone Ativo no Gatilho ──
  const isPlatformAdmin =
    (civilUser as any)?.role === "platform_admin" ||
    (civilUser as any)?.role === "master" ||
    (civilUser as any)?.role === "admin";
  const triggerLabel =
    currentContextType === "courier"
      ? "Waesy Go"
      : currentContextType === "store" && activeStore
      ? activeStore.name
      : currentContextType === "creator" && activePersona
      ? activePersona.name
      : civilUser.name.split(" ")[0];

  const triggerAvatar =
    currentContextType === "store" && activeStore?.logo_url
      ? activeStore.logo_url
      : currentContextType === "creator" && activePersona?.avatarUrl
      ? activePersona.avatarUrl
      : civilUser.avatarUrl;

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger asChild>
        {triggerVariant === "minimal" ? (
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-2 p-1 rounded-full hover:bg-muted/60 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              className
            )}
            title="Alternar Perfil ou Empresa"
          >
            <div className="size-8 rounded-full bg-muted border border-border/80 overflow-hidden flex items-center justify-center shrink-0">
              {triggerAvatar ? (
                <img src={triggerAvatar} alt={triggerLabel} className="size-full object-cover" />
              ) : currentContextType === "courier" ? (
                <Bike className="size-4 text-emerald-600" />
              ) : currentContextType === "store" ? (
                <Building2 className="size-4 text-primary" />
              ) : currentContextType === "creator" ? (
                <Star className="size-4 text-warning-strong" />
              ) : (
                <User className="size-4 text-foreground" />
              )}
            </div>
            <ChevronDown className="size-3 text-muted-foreground" />
          </button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "h-11 min-h-11 px-3 rounded-lg border-border/80 bg-background hover:bg-muted/40 text-xs font-semibold flex items-center gap-2 max-w-56 cursor-pointer shadow-2xs focus-visible:ring-2 focus-visible:ring-primary",
              className
            )}
          >
            <div className="size-6 rounded-full bg-muted overflow-hidden shrink-0 flex items-center justify-center border border-border/40">
              {triggerAvatar ? (
                <img src={triggerAvatar} alt={triggerLabel} className="size-full object-cover" />
              ) : currentContextType === "courier" ? (
                <Bike className="size-4 text-emerald-600" />
              ) : currentContextType === "store" ? (
                <Building2 className="size-4 text-primary" />
              ) : currentContextType === "creator" ? (
                <Star className="size-4 text-warning-strong" />
              ) : (
                <User className="size-4 text-foreground" />
              )}
            </div>
            <span className="truncate text-foreground font-bold">{triggerLabel}</span>
            <ChevronDown className="size-3 text-muted-foreground shrink-0" />
          </Button>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-80 p-2 rounded-lg bg-card border border-border/80 shadow-overlay font-sans animate-in fade-in zoom-in-95 duration-100 z-50"
      >
        <div className="px-3 py-2 flex items-center justify-between border-b border-border/40 mb-1">
          <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground">
            Alternar Perfil
          </span>
          <Badge variant="outline" className="text-3xs font-mono capitalize">
            {currentContextType === "civil"
              ? "Civil / Compras"
              : currentContextType === "creator"
              ? "Criador / Parcerias"
              : currentContextType === "courier"
              ? "Waesy Go / Condutor"
              : "Empresa / Workspace"}
          </Badge>
        </div>

                {/* Atalho VIP Admin Master */}
        {isPlatformAdmin && (
          <div className="mb-2">
            <DropdownMenuItem
              onClick={() => {
                setIsOpen(false);
                window.location.href = "/admin-master";
              }}
              className="p-3 rounded-lg cursor-pointer flex items-center justify-between gap-3 bg-primary/10 text-primary font-bold border border-primary/30 hover:bg-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck className="size-4" />
                <span className="text-xs">Admin Master (Painel Global)</span>
              </div>
              <ArrowRight className="size-4 shrink-0" />
            </DropdownMenuItem>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            1. CONTA CIVIL (ROOT TRANSACIONAL / COMPRAS)
        ══════════════════════════════════════════════════════════════ */}
        <div className="space-y-1">
          <span className="px-3 py-1 text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
            Conta Pessoal (Root)
          </span>

          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
            onClick={handleSwitchToCivil}
            className={cn(
              "p-3 rounded-lg cursor-pointer flex items-center justify-between gap-3 transition-colors",
              currentContextType === "civil"
                ? "bg-primary/10 text-primary font-bold border border-primary/20"
                : "hover:bg-muted/60 text-foreground"
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0 overflow-hidden">
                {civilUser.avatarUrl ? (
                  <img src={civilUser.avatarUrl} alt={civilUser.name} className="size-full object-cover" />
                ) : (
                  <User className="size-4" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold truncate text-foreground">{civilUser.name}</span>
                  <Badge variant="outline" className="text-3xs px-1 py-0 font-medium">
                    Civil
                  </Badge>
                </div>
                <p className="text-2xs text-muted-foreground truncate">
                  @{civilUser.username || civilUser.email.split("@")[0]} • Compras, CPF & Contratos
                </p>
              </div>
            </div>
            {currentContextType === "civil" && (
              <Check className="size-4 text-primary shrink-0 stroke-bold" />
            )}
          </DropdownMenuItem>
        </div>

        {/* ══════════════════════════════════════════════════════════════
            2. PERSONAS DE CRIADOR (VITRINES / BIOLINKS / ARTISTAS)
        ══════════════════════════════════════════════════════════════ */}
        {resolvedPersonas.length > 0 && (
          <div className="mt-2 space-y-1">
            <span className="px-3 py-1 text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
              Personas e Marcas Pessoais
            </span>

            {resolvedPersonas.map((persona) => {
              const isSelected =
                currentContextType === "creator" &&
                (activeProfileId === persona.id || creatorHandle === persona.handle);

              return (
                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                  key={persona.id}
                  onClick={() => handleSwitchToCreator(persona)}
                  className={cn(
                    "p-3 rounded-lg cursor-pointer flex items-center justify-between gap-3 transition-colors",
                    isSelected
                      ? "bg-warning/10 text-warning-strong font-bold border border-warning/20"
                      : "hover:bg-muted/60 text-foreground"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-9 rounded-lg bg-warning/10 text-warning-strong border border-warning/20 flex items-center justify-center shrink-0 overflow-hidden">
                      {persona.avatarUrl ? (
                        <img src={persona.avatarUrl} alt={persona.name} className="size-full object-cover" />
                      ) : (
                        <Star className="size-4" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold truncate text-foreground">{persona.name}</span>
                        <Badge
                          variant="outline"
                          className="text-3xs px-1 py-0 font-medium text-warning-strong border-warning/30"
                        >
                          Criador
                        </Badge>
                      </div>
                      <p className="text-2xs text-muted-foreground truncate">
                        @{persona.handle} • {persona.category || "Biolink & Parcerias"}
                      </p>
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="size-4 text-warning-strong shrink-0 stroke-bold" />
                  )}
                </DropdownMenuItem>
              );
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            3. EMPRESAS & LOJAS (WORKSPACES OPERACIONAIS)
        ══════════════════════════════════════════════════════════════ */}
        {stores.length > 0 && (
          <div className="mt-2 space-y-1">
            <span className="px-3 py-1 text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
              Workspaces e Unidades
            </span>

            {stores.map((store) => {
              const isSelected =
                currentContextType === "store" &&
                (currentStoreId === store.store_id || activeProfileId === store.store_id);

              return (
                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                  key={store.store_id}
                  onClick={() => handleSwitchToStore(store)}
                  className={cn(
                    "p-3 rounded-lg cursor-pointer flex items-center justify-between gap-3 transition-colors",
                    isSelected
                      ? "bg-muted font-bold text-foreground border border-border"
                      : "hover:bg-muted/60 text-foreground"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-9 rounded-lg bg-muted border border-border/80 overflow-hidden flex items-center justify-center shrink-0">
                      {store.logo_url ? (
                        <img src={store.logo_url} alt={store.name} className="size-full object-cover" />
                      ) : (
                        <Building2 className="size-4 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold truncate text-foreground">{store.name}</span>
                        <Badge variant="outline" className="text-3xs px-1 py-0 font-medium">
                          {store.role === "owner" ? "Dono" : store.role}
                        </Badge>
                      </div>
                      <p className="text-2xs text-muted-foreground truncate">
                        Workspace • PDV & Catálogo
                      </p>
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="size-4 text-primary shrink-0 stroke-bold" />
                  )}
                </DropdownMenuItem>
              );
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            4. WAESY GO (ENTREGADOR, MOTORISTA & FRETES)
        ══════════════════════════════════════════════════════════════ */}
        <div className="mt-2 space-y-1">
          <span className="px-3 py-1 text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
            Waesy Go • Logística & Mobilidade
          </span>

          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
            onClick={handleSwitchToCourier}
            className={cn(
              "p-3 rounded-lg cursor-pointer flex items-center justify-between gap-3 transition-colors",
              currentContextType === "courier"
                ? "bg-emerald-500/10 text-emerald-600 font-bold border border-emerald-500/20"
                : "hover:bg-muted/60 text-foreground"
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-lg bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <Bike className="size-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold truncate text-foreground">
                    {hasCourierProfile ? "Painel do Condutor" : "Seja um Condutor"}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-3xs px-1 py-0 font-medium text-emerald-600 border-emerald-500/30"
                  >
                    Waesy Go
                  </Badge>
                </div>
                <p className="text-2xs text-muted-foreground truncate">
                  {hasCourierProfile
                    ? (courierVehicle ? `${courierVehicle} • Taxa Fixa R$ 0,99` : "Entregas, Corridas & Fretes")
                    : "Cadastre sua moto, carro ou caminhão (0% comissão)"}
                </p>
              </div>
            </div>
            {currentContextType === "courier" ? (
              <Check className="size-4 text-emerald-600 shrink-0 stroke-bold" />
            ) : (
              <ArrowRight className="size-4 text-muted-foreground shrink-0" />
            )}
          </DropdownMenuItem>
        </div>

        <DropdownMenuSeparator className="my-2" />

        {/* ══════════════════════════════════════════════════════════════
            4. AÇÕES DE EXPANSÃO DE ENTIDADE (CRIAR LOJA OU PERSONA)
        ══════════════════════════════════════════════════════════════ */}
        <div className="space-y-1 pt-1">
          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
            onClick={() => {
              navigate({ to: "/criar-negocio" });
              setIsOpen(false);
            }}
            className="p-2 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 cursor-pointer flex items-center gap-2"
          >
            <Plus className="size-4" />
            <span>+ Criar Nova Empresa ou Loja</span>
          </DropdownMenuItem>

          <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
            onClick={() => {
              navigate({ to: "/conta/criadores" });
              setIsOpen(false);
            }}
            className="p-2 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-muted/60 cursor-pointer flex items-center gap-2"
          >
            <Star className="size-4 text-warning-strong" />
            <span>+ Criar Nova Persona de Criador</span>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
