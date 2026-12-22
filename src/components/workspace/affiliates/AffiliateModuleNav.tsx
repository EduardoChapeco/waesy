import { Link, useRouterState } from "@tanstack/react-router";
import { Banknote, Users, Receipt, SlidersHorizontal, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface AffiliateNavItem {
  id: string;
  label: string;
  to: "/workspace/marketing/afiliados" | "/workspace/financeiro/afiliados" | "/workspace/afiliados/conciliacao";
  search?: { tab?: "painel" | "parcerias" | "politicas" };
  icon: typeof Banknote;
  isActive: (pathname: string, tab?: string) => boolean;
}

const AFFILIATE_MODULE_ITEMS: AffiliateNavItem[] = [
  {
    id: "saques",
    label: "Saques PIX",
    to: "/workspace/marketing/afiliados",
    icon: Banknote,
    isActive: (pathname) => pathname.startsWith("/workspace/marketing/afiliados"),
  },
  {
    id: "painel",
    label: "Parceiros & Comissões",
    to: "/workspace/financeiro/afiliados",
    search: { tab: "painel" },
    icon: Users,
    isActive: (pathname, tab) =>
      pathname.startsWith("/workspace/financeiro/afiliados") && (!tab || tab === "painel"),
  },
  {
    id: "parcerias",
    label: "Inscrições & Parcerias",
    to: "/workspace/financeiro/afiliados",
    search: { tab: "parcerias" },
    icon: UserCheck,
    isActive: (pathname, tab) =>
      pathname.startsWith("/workspace/financeiro/afiliados") && tab === "parcerias",
  },
  {
    id: "conciliacao",
    label: "Conciliação & Faturas",
    to: "/workspace/afiliados/conciliacao",
    icon: Receipt,
    isActive: (pathname) => pathname.startsWith("/workspace/afiliados/conciliacao"),
  },
  {
    id: "politicas",
    label: "Políticas & Regras",
    to: "/workspace/financeiro/afiliados",
    search: { tab: "politicas" },
    icon: SlidersHorizontal,
    isActive: (pathname, tab) =>
      pathname.startsWith("/workspace/financeiro/afiliados") && tab === "politicas",
  },
];

export function AffiliateModuleNav({ activeTabOverride }: { activeTabOverride?: string }) {
  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const searchTab =
    activeTabOverride ??
    (typeof (location.search as Record<string, unknown> | undefined)?.tab === "string"
      ? String((location.search as Record<string, unknown>).tab)
      : undefined);

  return (
    <nav
      aria-label="Submódulos de Afiliados e Parceiros"
      className="flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-border/70 bg-muted/40 p-1 w-full" /* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */
    >
      {AFFILIATE_MODULE_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.isActive(pathname, searchTab);
        return (
          <Link
            key={item.id}
            to={item.to}
            search={item.search as any}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              active
                ? "bg-card text-foreground border border-border/70 shadow-2xs"
                : "text-muted-foreground hover:text-foreground hover:bg-card/60",
            )}
          >
            <Icon className="size-3.5 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
