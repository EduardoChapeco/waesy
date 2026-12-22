import { Link, useLocation } from "@tanstack/react-router";
import { LifeBuoy, Star, ShieldCheck, Bell } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SupportSubmoduleNavigationProps {
  activeModule?: "tickets" | "avaliacoes" | "qualidade" | "notificacoes";
  openTicketsCount?: number;
  criticalSlaCount?: number;
  className?: string;
}

export function SupportSubmoduleNavigation({
  activeModule,
  openTicketsCount,
  criticalSlaCount,
  className = "",
}: SupportSubmoduleNavigationProps) {
  const location = useLocation();
  const pathname = location.pathname;

  const currentActive =
    activeModule ||
    (pathname.includes("/workspace/avaliacoes")
      ? "avaliacoes"
      : pathname.includes("/workspace/qualidade")
        ? "qualidade"
        : pathname.includes("/workspace/notificacoes")
          ? "notificacoes"
          : "tickets");

  const items = [
    {
      id: "tickets",
      label: "Central de Suporte",
      href: "/workspace/suporte",
      icon: LifeBuoy,
      badge:
        criticalSlaCount && criticalSlaCount > 0
          ? `${criticalSlaCount} SLA`
          : openTicketsCount && openTicketsCount > 0
            ? String(openTicketsCount)
            : undefined,
      badgeVariant: criticalSlaCount && criticalSlaCount > 0 ? ("destructive" as const) : ("neutral" as const),
    },
    {
      id: "avaliacoes",
      label: "Avaliações",
      href: "/workspace/avaliacoes",
      icon: Star,
    },
    {
      id: "qualidade",
      label: "Qualidade",
      href: "/workspace/qualidade",
      icon: ShieldCheck,
    },
    {
      id: "notificacoes",
      label: "Alertas",
      href: "/workspace/notificacoes",
      icon: Bell,
    },
  ];

  return (
    <nav
      aria-label="Submódulos de Suporte e Qualidade"
      className={cn(
        "tab-strip w-full flex items-center gap-2 overflow-x-auto pb-3 border-b border-border/60 scrollbar-none",
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = currentActive === item.id;
        return (
          <Link
            key={item.id}
            to={item.href}
            className={cn(
              "min-h-11 h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring select-none",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span>{item.label}</span>
            {item.badge && (
              <span
                className={cn(
                  "ml-1 px-2 py-1 rounded-full text-xs font-mono font-bold leading-none",
                  isActive
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : item.badgeVariant === "destructive"
                      ? "bg-destructive/15 text-destructive"
                      : "bg-muted text-muted-foreground border border-border",
                )}
              >
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
