import { Link, useRouterState } from "@tanstack/react-router";
import { Layers, ArrowUpDown, ShieldCheck, Receipt } from "lucide-react";
import { cn } from "@/lib/utils";

const SUBSCRIPTION_NAV_ITEMS = [
  {
    to: "/workspace/configuracoes/planos",
    label: "Meu Plano",
    icon: Layers,
    exact: true,
  },
  {
    to: "/workspace/configuracoes/planos/escolher",
    label: "Escolher Plano",
    icon: ArrowUpDown,
    exact: false,
  },
  {
    to: "/workspace/configuracoes/planos/modulos",
    label: "Módulos & Add-ons",
    icon: ShieldCheck,
    exact: false,
  },
  {
    to: "/workspace/financeiro/faturas",
    label: "Faturas",
    icon: Receipt,
    exact: false,
  },
] as const;

export function SubscriptionModuleNav({ openInvoicesCount = 0 }: { openInvoicesCount?: number }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <nav
      aria-label="Navegação de Assinatura e Faturas"
      className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3"
    >
      {SUBSCRIPTION_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = item.exact
          ? pathname === item.to || pathname === `${item.to}/`
          : pathname === item.to || pathname.startsWith(`${item.to}/`);

        return (
          <Link
            key={item.to}
            to={item.to as any}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 h-11 min-h-11 px-4 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              isActive
                ? "bg-muted border border-border text-foreground font-bold"
                : "bg-transparent border border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span>{item.label}</span>
            {item.to === "/workspace/financeiro/faturas" && openInvoicesCount > 0 && (
              <span
                className={cn(
                  "px-2 py-1 rounded-full text-xs font-mono font-bold",
                  isActive
                    ? "bg-background text-foreground"
                    : "bg-destructive/15 text-destructive",
                )}
              >
                {openInvoicesCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
