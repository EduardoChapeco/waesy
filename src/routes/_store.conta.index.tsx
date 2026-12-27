import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { formatMoney } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listCustomerOrders } from "@/services/order.functions";
import { getProfile, getUserSession, signOut, syncSessionToCookies } from "@/services/auth.functions";
import { getBrowserClient } from "@/lib/supabase";
import { getMyStoresList } from "@/services/store.functions";
import { listUserNotifications } from "@/services/notifications.functions";
import { getMyCreatorProfilesList } from "@/services/affiliates.functions";
import { cn } from "@/lib/utils";
import { ContextSwitcher } from "@/components/profile/context-switcher";
import { getMyCourierProfile } from "@/services/mobility.functions";
import { setTenantContext } from "@/services/identity.functions";
import { setClientContextCookies, getClientActiveContext } from "@/lib/context-auth";
import { Shield, Store, ArrowRight, Plus, ShoppingBag, Calendar, Ticket, Bookmark, Plane, CreditCard, Coins, Gift, HelpCircle, RotateCcw, Layers, LogOut, User, ChevronRight, Building2, Lock, ShieldCheck, Briefcase, Wallet, FileText, Trophy, Bell, MessageCircle, Handshake, MapPin, Car, Star, RefreshCw, Users, Bike } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_store/conta/")({
  head: () => ({ meta: [{ title: "Conta | Waesy" }] }),
  loader: async () => {
    try {
      let session = await getUserSession().catch(() => null);
      if ((!session || (!session.id && !session.user)) && typeof window !== "undefined") {
        try {
          const supabase = getBrowserClient();
          const { data } = await supabase.auth.getSession();
          if (data?.session?.access_token && data?.session?.refresh_token) {
            await syncSessionToCookies({
              data: {
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token,
              },
            }).catch(() => null);
            session = await getUserSession().catch(() => null);
          }
        } catch {
          // Fallback silencioso
        }
      }
      if (!session || (!session.id && !session.user)) {
        return {
          orders: [],
          profile: null,
          session: null,
          stores: [],
          notifications: [],
          creatorProfiles: [],
          courierProfile: null,
        };
      }
      const [ordersRes, profileRes, storesRes, notificationsRes, creatorsRes, courierRes] = await Promise.all([
        listCustomerOrders().catch(() => []),
        getProfile().catch(() => null),
        getMyStoresList().catch(() => []),
        listUserNotifications().catch(() => []),
        getMyCreatorProfilesList().catch(() => []),
        getMyCourierProfile().catch(() => null),
      ]);
      return {
        orders: ordersRes || [],
        profile: profileRes || null,
        session: session || null,
        stores: storesRes && storesRes.length > 0 ? storesRes : (session?.memberships || []),
        notifications: notificationsRes || [],
        creatorProfiles: creatorsRes || [],
        courierProfile: courierRes || null,
      };
    } catch {
      return {
        orders: [],
        profile: null,
        session: null,
        stores: [],
        notifications: [],
        creatorProfiles: [],
        courierProfile: null,
      };
    }
  },
  component: AccountDashboardPage,
});

interface AccountSectionItem {
  to: string;
  label: string;
  icon: any;
  badge?: string | number | null;
  badgeVariant?: "default" | "secondary" | "destructive" | "outline";
}

interface AccountGroup {
  title: string;
  items: AccountSectionItem[];
}

function AccountDashboardPage() {
  const navigate = useNavigate();
  const loaderData = (Route.useLoaderData() || {}) as any;
  const orders = loaderData.orders || [];
  const profile = loaderData.profile || null;
  const session = loaderData.session || null;
  const rawStores = (loaderData.stores as any[]) || [];
  const notifications = (loaderData.notifications as any[]) || [];
  const unreadNotifsCount = notifications.filter((n: any) => !n.isRead).length;

  const sessionMemberships = (session?.memberships as any[]) || [];
  const profileMemberships = (profile?.memberships as any[]) || [];
  const stores =
    rawStores.length > 0
      ? rawStores
      : sessionMemberships.length > 0
      ? sessionMemberships
      : profileMemberships;

  const creatorProfiles = (loaderData.creatorProfiles as any[]) || [];
  const courierProfile = loaderData.courierProfile || null;

  const activeContextFromCookie = typeof window !== "undefined"
    ? (document.cookie.match(/waesy_active_context=([^;]+)/)?.[1] as any) || "civil"
    : "civil";
  const activeTenantFromCookie = typeof window !== "undefined"
    ? document.cookie.match(/waesy_active_tenant=([^;]+)/)?.[1] || null
    : null;
  const activeCreatorFromCookie = typeof window !== "undefined"
    ? document.cookie.match(/waesy_active_creator=([^;]+)/)?.[1] || null
    : null;
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && getClientActiveContext() === "store") {
      setClientContextCookies({ context: "civil" });
    }
  }, []);

  const isAuthenticated = !!(session?.user || profile?.id);

  const userRole = profile?.role || session?.role || session?.user?.user_metadata?.role || "customer";
  const isMasterAdmin = userRole === "platform_admin" || userRole === "master" || userRole === "admin";

  const userName = profile?.fullName || session?.fullName || session?.user?.user_metadata?.full_name || "Membro Waesy";
  const userEmail = profile?.email || session?.email || session?.user?.email || "";
  const userHandle = profile?.username || session?.username || session?.user?.user_metadata?.username || userEmail.split("@")[0] || "membro";
  const userAvatar = profile?.avatarUrl || session?.avatarUrl || session?.user?.user_metadata?.avatar_url || "";

  // Seta o cookie de tenant ativo e navega para o workspace da loja correta
  const handleOpenWorkspace = async (storeId: string) => {
    try {
      setClientContextCookies({ context: "store", storeId });
      await setTenantContext({ data: { store_id: storeId } });
      window.location.href = `/workspace?storeId=${encodeURIComponent(storeId)}`;
    } catch (err: any) {
      toast.error(err?.message || "Erro ao acessar workspace.");
    }
  };

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    try {
      if (typeof window !== "undefined") {
        await getBrowserClient().auth.signOut().catch(() => {});
      }
      await signOut();
      toast.success("Sessão encerrada com sucesso.");
      if (typeof window !== "undefined") {
        setClientContextCookies({ context: "civil" });
        window.location.href = "/";
      }
    } catch {
      toast.error("Erro ao encerrar sessão.");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const ACCOUNT_GROUPS: AccountGroup[] = [
    {
      title: "Comunicação",
      items: [
        {
          to: "/conta/notificacoes",
          label: "Notificações",
          icon: Bell,
          badge: unreadNotifsCount > 0 ? `${unreadNotifsCount} nova${unreadNotifsCount > 1 ? "s" : ""}` : null,
          badgeVariant: "default",
        },
        { to: "/conta/conversas", label: "Mensagens", icon: MessageCircle },
        { to: "/conta/negociacoes", label: "Negociações", icon: Handshake },
        { to: "/conta/trocas", label: "Trocas", icon: RefreshCw },
      ],
    },
    {
      title: "Atividades",
      items: [
        {
          to: "/conta/pedidos",
          label: "Pedidos",
          icon: ShoppingBag,
          badge: orders.length > 0 ? `${orders.length}` : null,
          badgeVariant: "secondary",
        },
        { to: "/conta/agendamentos", label: "Agendamentos", icon: Calendar },
        { to: "/conta/ingressos", label: "Ingressos", icon: Ticket },
        { to: "/conta/eventos", label: "Meus Eventos", icon: Calendar },
        { to: "/conta/viagens", label: "Viagens", icon: Plane },
        { to: "/conta/pacotes", label: "Pacotes", icon: Ticket },
        { to: "/conta/enderecos", label: "Endereços", icon: MapPin },
        { to: "/conta/salvos", label: "Favoritos", icon: Bookmark },
        { to: "/conta/mobilidade", label: "Mobilidade", icon: Car },
      ],
    },
    {
      title: "Oportunidades",
      items: [
        { to: "/conta/curriculo", label: "Currículo", icon: FileText },
        { to: "/conta/candidaturas", label: "Candidaturas", icon: Briefcase },
        { to: "/conta/classificados", label: "Anúncios", icon: Layers },
        { to: "/conta/criadores", label: "Criadores", icon: Star },
        { to: "/conta/comissoes", label: "Afiliados", icon: Coins },
        {
          to: "/conta/entregador",
          label: "Waesy Go",
          icon: Bike,
          badge: courierProfile ? "Ativo" : "Condutor",
          badgeVariant: courierProfile ? "default" : "outline",
        },
      ],
    },
    {
      title: "Financeiro",
      items: [
        { to: "/conta/financas", label: "Carteira", icon: Wallet },
        { to: "/conta/carnes", label: "Carnês", icon: CreditCard },
        { to: "/conta/pagamentos", label: "Pagamentos", icon: CreditCard },
        { to: "/conta/creditos", label: "Créditos", icon: Coins },
        { to: "/conta/tokens", label: "Tokens", icon: Coins },
        { to: "/conta/gift-cards", label: "Presentes", icon: Gift },
        { to: "/conta/concursos", label: "Cupons", icon: Ticket },
        { to: "/convite", label: "Fundador", icon: Trophy },
      ],
    },
    {
      title: "Documentos & Equipe",
      items: [
        { to: "/conta/contratos", label: "Contratos", icon: FileText },
        { to: "/conta/verificacao", label: "Verificação", icon: ShieldCheck },
        { to: "/conta/colaborador", label: "Colaborador", icon: Users },
        { to: "/profissional" as any, label: "App Prof.", icon: Briefcase },
        { to: "/garcom" as any, label: "App Garçom", icon: Store },
      ],
    },
    {
      title: "Segurança",
      items: [
        { to: "/conta/seguranca", label: "Acesso", icon: Lock },
        { to: "/conta/avaliacoes", label: "Avaliações", icon: Star },
        { to: "/conta/suporte", label: "Atendimento", icon: HelpCircle },
      ],
    },
  ];

  // ── ESTADO NÃO AUTENTICADO: TELA LIMPA DE BOAS-VINDAS / LOGIN ──
  if (!isAuthenticated) {
    return (
      <div className="w-full max-w-md mx-auto py-16 px-4 text-center space-y-6 animate-in fade-in duration-200">
        <div className="size-16 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mx-auto">
          <User className="size-8" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-foreground">Sua Conta no Waesy</h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Faça login para gerenciar seus pedidos, agendamentos, carteira e acessar o painel das suas empresas.
          </p>
        </div>

        <div className="space-y-3 pt-2">
          <Button
            asChild
            className="w-full h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground shadow-xs cursor-pointer"
          >
            <Link to="/entrar">Entrar com Minha Conta</Link>
          </Button>

          <Button
            asChild
            variant="outline"
            className="w-full h-11 rounded-lg text-xs font-semibold cursor-pointer hover:bg-muted"
          >
            <Link to="/cadastro">Criar Nova Conta</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto space-y-4 sm:space-y-6 pb-20 px-0 sm:px-4 md:px-0 animate-in fade-in duration-200">
      {/* ── 1. Header do Perfil Unificado em Card Squircle Canônico Bidirecional ── */}
      <div className="bg-card rounded-lg border border-border/60 p-3 sm:px-5 sm:py-3 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Lado Esquerdo: Avatar Squircle + Identidade e Metadados do Usuário */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
            <div className="size-12 sm:size-12 rounded-lg bg-muted/80 overflow-hidden shrink-0 flex items-center justify-center border border-border/60 shadow-2xs">
              {userAvatar ? (
                <img src={userAvatar} alt={userName} className="size-full object-cover" />
              ) : (
                <span className="text-base sm:text-lg font-black text-primary select-none">{userName.charAt(0).toUpperCase()}</span>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-bold text-foreground truncate tracking-tight">{userName}</h1>
                {isMasterAdmin && (
                  <Badge className="bg-primary/10 text-primary border-primary/25 text-2xs font-mono tracking-wide px-2 py-1 rounded-md">
                    MASTER ADMIN
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground font-mono truncate">
                @{userHandle} • {userEmail}
              </p>
            </div>
          </div>

          {/* Lado Direito: Toolbar de Ações em Cards Squircle Padronizados (Linha Única) */}
          <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar py-1 shrink-0">
            <ContextSwitcher
              currentContextType="civil"
              activeProfileId={activeCreatorFromCookie || activeTenantFromCookie}
              currentStoreId={activeTenantFromCookie}
              civilUser={{
                name: userName,
                email: userEmail,
                username: userHandle,
                avatarUrl: userAvatar,
                role: isMasterAdmin ? "platform_admin" : (session?.role || session?.user?.role),
              }}
              personas={creatorProfiles.map((cp: any) => ({
                id: cp.handle || cp.id,
                name: cp.stage_name || cp.name || cp.handle,
                handle: cp.handle,
                avatarUrl: cp.avatar_url,
                category: cp.category || cp.niche,
              }))}
              stores={stores.map((st: any) => ({
                store_id: st.id || st.store_id,
                name: st.name || st.store_name || "Minha Empresa",
                role: st.role || "owner",
                logo_url: st.logo_url || st.settings?.logoUrl,
                slug: st.slug,
              }))}
              hasCreatorProfile={profile?.is_creator || creatorProfiles.length > 0}
              creatorHandle={profile?.creator_handle || (creatorProfiles[0]?.handle) || userHandle}
              hasCourierProfile={!!courierProfile}
              courierVehicle={courierProfile?.vehicle_model || courierProfile?.vehicle_type}
            />

            {isMasterAdmin && (
              <Button asChild size="sm" variant="default" className="rounded-lg text-xs h-11 min-h-11 px-3 font-bold bg-primary text-primary-foreground gap-2 cursor-pointer active:scale-98 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shadow-2xs shrink-0">
                <Link to="/admin-master">
                  <Shield className="size-4" />
                  <span>Master</span>
                </Link>
              </Button>
            )}

            <Button asChild variant="outline" size="sm" className="rounded-lg text-xs h-11 min-h-11 px-3 font-semibold border-border/80 bg-background hover:bg-muted/40 cursor-pointer active:scale-98 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shadow-2xs shrink-0">
              <Link to="/conta/perfil">Editar Perfil</Link>
            </Button>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={isLoggingOut}
              className="h-11 min-h-11 px-3 rounded-lg border border-border/80 hover:border-destructive/40 text-xs font-semibold text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer flex items-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shadow-2xs active:scale-98"
              title="Encerrar Sessão"
            >
              <LogOut className="size-4 shrink-0" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── 1.1 Barra Compacta de Atalhos em Cards Squircle Canônicos (Bidirecional) ── */}
      <div className="flex flex-nowrap overflow-x-auto scroll-area-carousel no-scrollbar gap-2 sm:grid sm:grid-cols-4 sm:gap-3 pb-1">
        <Link
          to="/conta/pedidos"
          className="h-11 min-h-11 px-3 rounded-lg border border-border/60 bg-card hover:bg-muted/40 transition-colors flex items-center justify-between gap-2 cursor-pointer shadow-2xs shrink-0 min-w-36 sm:min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="size-4 text-muted-foreground shrink-0" />
            <span className="text-xs font-semibold text-foreground truncate">Pedidos</span>
          </div>
          <Badge variant="secondary" className="text-2xs font-bold h-5 px-2 shrink-0 rounded-md">
            {orders.length}
          </Badge>
        </Link>

        <Link
          to="/conta/notificacoes"
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg border transition-colors flex items-center justify-between gap-2 cursor-pointer shadow-2xs shrink-0 min-w-36 sm:min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            unreadNotifsCount > 0
              ? "border-primary/40 bg-primary/[0.04] hover:bg-primary/[0.08]"
              : "border-border/60 bg-card hover:bg-muted/40"
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Bell className={cn("size-4 shrink-0", unreadNotifsCount > 0 ? "text-primary" : "text-muted-foreground")} />
            <span className="text-xs font-semibold text-foreground truncate">Notificações</span>
          </div>
          <Badge variant={unreadNotifsCount > 0 ? "default" : "secondary"} className="text-2xs font-bold h-5 px-2 shrink-0 rounded-md">
            {unreadNotifsCount}
          </Badge>
        </Link>

        <Link
          to="/conta/negociacoes"
          className="h-11 min-h-11 px-3 rounded-lg border border-border/60 bg-card hover:bg-muted/40 transition-colors flex items-center justify-between gap-2 cursor-pointer shadow-2xs shrink-0 min-w-36 sm:min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Handshake className="size-4 text-muted-foreground shrink-0" />
            <span className="text-xs font-semibold text-foreground truncate">Negociações</span>
          </div>
          <ChevronRight className="size-3.5 text-muted-foreground/50 shrink-0" />
        </Link>

        <Link
          to="/conta/salvos"
          className="h-11 min-h-11 px-3 rounded-lg border border-border/60 bg-card hover:bg-muted/40 transition-colors flex items-center justify-between gap-2 cursor-pointer shadow-2xs shrink-0 min-w-36 sm:min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Bookmark className="size-4 text-muted-foreground shrink-0" />
            <span className="text-xs font-semibold text-foreground truncate">Salvos</span>
          </div>
          <ChevronRight className="size-3.5 text-muted-foreground/50 shrink-0" />
        </Link>
      </div>

      {/* ── 2. SELETOR DE PERFIL: EMPRESAS & LOJAS DO USUÁRIO ── */}
      {stores.length > 0 && (
        <div className="bg-card rounded-lg border border-border/60 overflow-hidden shadow-2xs">
          <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-border/40 bg-muted/15">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              <h2 className="text-sm font-bold text-foreground tracking-tight">Meus Negócios</h2>
              <Badge variant="secondary" className="text-2xs font-mono rounded-md">
                {stores.length}
              </Badge>
            </div>
            <Button asChild variant="ghost" size="sm" className="rounded-lg text-xs font-semibold h-11 min-h-11 px-3 text-primary hover:bg-primary/10 cursor-pointer shadow-2xs active:scale-98">
              <Link to="/criar-negocio">
                <Plus className="size-4 mr-2" />
                <span>Criar</span>
              </Link>
            </Button>
          </div>

          <div className="p-4 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {stores.map((st: any) => {
              const storeId = st.id || st.store_id;
              const storeName = st.name || st.store_name || "Minha Empresa";
              const storeRole = st.role === "owner" ? "Proprietário" : st.role === "admin" ? "Administrador" : "Colaborador";
              const logoUrl = st.logo_url || st.settings?.logoUrl;

              return (
                <div
                  key={storeId}
                  className="p-4 sm:p-4 rounded-lg border border-border/60 hover:border-primary/50 transition-colors bg-background flex items-center justify-between gap-3 group shadow-2xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-11 rounded-lg bg-muted border border-border/40 overflow-hidden flex items-center justify-center shrink-0">
                      {logoUrl ? (
                        <img src={logoUrl} alt={storeName} className="size-full object-cover" />
                      ) : (
                        <Store className="size-5 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs sm:text-sm font-bold text-foreground truncate">{storeName}</p>
                      <p className="text-2xs text-muted-foreground font-medium">{storeRole}</p>
                    </div>
                  </div>

                  <Button
                    onClick={() => handleOpenWorkspace(storeId)}
                    size="sm"
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 gap-2 cursor-pointer shadow-2xs shrink-0 active:scale-98"
                  >
                    <span>Entrar</span>
                    <ArrowRight className="size-3.5" />
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── 2.1 CONVERSÃO PARA CONTA PRO (Ponte de Conversão) ── */}
      {stores.length === 0 && (
        <div className="bg-card rounded-lg border border-border/60 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Store className="size-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">Abrir Empresa</h2>
              <p className="text-xs text-muted-foreground">Gerencie catálogo, vendas e operação completa no Workspace.</p>
            </div>
          </div>
          <Button asChild size="sm" className="rounded-lg text-xs sm:text-sm font-bold bg-primary text-primary-foreground h-11 min-h-11 px-4 sm:px-5 shrink-0 shadow-2xs cursor-pointer active:scale-98">
            <Link to="/criar-negocio">
              <span>Criar Empresa</span>
              <ArrowRight className="size-4 ml-2" />
            </Link>
          </Button>
        </div>
      )}

      {/* ── 3. Categorias & Hub de Serviços Agrupados (WhatsApp List & Apple HIG Nativo) ── */}
      <div className="space-y-4">
        {ACCOUNT_GROUPS.map((group) => (
          <div
            key={group.title}
            className="bg-card border-y border-border/40 sm:border sm:rounded-lg overflow-hidden shadow-2xs"
          >
            <div className="px-4 py-3 bg-muted/15 border-b border-border/30">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono">
                {group.title}
              </h2>
            </div>

            <div className="divide-y divide-border/30">
              {group.items.map((sec) => {
                const Icon = sec.icon;
                return (
                  <Link
                    key={sec.to}
                    to={sec.to}
                    className="flex items-center justify-between px-4 py-4 hover:bg-muted/40 active:bg-muted/60 transition-colors cursor-pointer group min-h-12"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <Icon className="size-5 text-muted-foreground group-hover:text-foreground shrink-0 transition-colors" strokeWidth={1.75} />
                      <span className="text-xs sm:text-sm font-medium text-foreground truncate">
                        {sec.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {sec.badge && (
                        <Badge
                          variant={sec.badgeVariant || "secondary"}
                          className="text-xs font-medium font-mono h-5 px-2"
                        >
                          {sec.badge}
                        </Badge>
                      )}
                      <ChevronRight className="size-4 text-muted-foreground/60 group-hover:text-foreground transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Default export removed for TanStack Router code-splitting optimization
export default AccountDashboardPage;
