import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  Bell,
  Clock,
  ExternalLink,
  Layers,
  MessageSquare,
  Smartphone,
  Users,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatefulNavIcon } from "@/components/ui/stateful-nav-icon";
import { cn } from "@/lib/utils";

export type AtendimentoSubmoduleKey =
  | "overview"
  | "whatsapp"
  | "grupos"
  | "filas"
  | "atendentes"
  | "horarios"
  | "notificacoes"
  | "automacoes";

const SUBMODULE_TABS: Array<{
  key: AtendimentoSubmoduleKey;
  label: string;
  to: string;
  icon: typeof BarChart3;
}> = [
  {
    key: "overview",
    label: "Visão Geral",
    to: "/workspace/atendimento",
    icon: BarChart3,
  },
  {
    key: "whatsapp",
    label: "Canais WhatsApp",
    to: "/workspace/atendimento/whatsapp",
    icon: Smartphone,
  },
  {
    key: "grupos",
    label: "Grupos",
    to: "/workspace/atendimento/grupos",
    icon: Users,
  },
  {
    key: "filas",
    label: "Filas",
    to: "/workspace/atendimento/filas",
    icon: Layers,
  },
  {
    key: "atendentes",
    label: "Atendentes",
    to: "/workspace/atendimento/atendentes",
    icon: Users,
  },
  {
    key: "horarios",
    label: "Horários",
    to: "/workspace/atendimento/horarios",
    icon: Clock,
  },
  {
    key: "notificacoes",
    label: "Notificações",
    to: "/workspace/notificacoes",
    icon: Bell,
  },
  {
    key: "automacoes",
    label: "Automações",
    to: "/workspace/whatsapp/automacoes",
    icon: Zap,
  },
];

export interface AtendimentoSubmoduleHeaderProps {
  activeKey: AtendimentoSubmoduleKey;
  title: string;
  /** Quando falso, omite o botão primário de Chat (para páginas que já possuem outro CTA primário soberano). */
  showPrimaryChatCta?: boolean;
  rightSlot?: React.ReactNode;
}

export function AtendimentoSubmoduleHeader({
  activeKey,
  title,
  showPrimaryChatCta = true,
  rightSlot,
}: AtendimentoSubmoduleHeaderProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold text-foreground tracking-tight truncate">
            {title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {rightSlot}
          <Button
            asChild
            variant={showPrimaryChatCta ? "default" : "outline"}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2"
          >
            <a
              href="/workspace/atendimento/chat"
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageSquare className="size-4" />
              <span>{showPrimaryChatCta ? "Abrir Chat" : "Chat"}</span>
              <ExternalLink className="size-3 opacity-70" />
            </a>
          </Button>
        </div>
      </div>

      {/* Navegação compacta apenas no mobile onde a sidebar esquerda está recolhida */}
      <nav
        aria-label="Submódulos de Atendimento"
        className="waesy-tab-strip md:hidden items-center gap-1 border-b border-border/60 pb-2"
      >
        {SUBMODULE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.key === activeKey;
          return (
            <Link
              key={tab.key}
              to={tab.to as any}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "h-11 min-h-11 px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "bg-rail-active text-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-rail-hover",
              )}
            >
              <StatefulNavIcon icon={Icon} active={isActive} size={16} className="size-4 shrink-0" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
