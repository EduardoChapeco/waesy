import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Bell,
  Building2,
  Download,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  User,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatWorkspaceRoleLabel } from "@/lib/workspace-contextual-actions";

export interface WorkspaceProfileMenuProps {
  variant?: "rail" | "full";
  userDisplayName: string;
  userEmail?: string;
  userAvatarUrl?: string | null;
  userRole?: string;
  activeStoreName?: string;
  membershipsCount?: number;
  isPlatformAdmin?: boolean;
  isWorkspaceStandalone?: boolean;
  hasInstallPrompt?: boolean;
  onInstallApp?: () => void;
  onLogout: () => void;
  onNavigate?: () => void;
}

export function WorkspaceProfileMenu({
  variant = "rail",
  userDisplayName,
  userEmail,
  userAvatarUrl,
  userRole,
  activeStoreName,
  membershipsCount = 0,
  isPlatformAdmin = false,
  isWorkspaceStandalone = false,
  hasInstallPrompt = false,
  onInstallApp,
  onLogout,
  onNavigate,
}: WorkspaceProfileMenuProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [userAvatarUrl]);

  const userInitial = (userDisplayName || "U").trim().charAt(0).toUpperCase() || "U";
  const roleLabel = formatWorkspaceRoleLabel(userRole);
  const isRail = variant === "rail";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid={isRail ? "workspace-rail-profile-trigger" : "workspace-mobile-profile-trigger"}
          aria-label={`Conta de ${userDisplayName}`}
          title={`${userDisplayName} (${roleLabel})`}
          className={cn(
            "cursor-pointer transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isRail
              ? "size-11 min-w-11 min-h-11 p-0 overflow-hidden rounded-xl flex items-center justify-center hover:opacity-90"
              : "w-full min-h-11 px-3 py-2 rounded-xl bg-sidebar-active hover:bg-rail-hover text-foreground flex items-center gap-3 text-left",
          )}
        >
          {userAvatarUrl && !avatarFailed ? (
            <img
              src={userAvatarUrl}
              alt={userDisplayName}
              onError={() => setAvatarFailed(true)}
              className={cn(
                "object-cover bg-muted shrink-0",
                isRail ? "size-full" : "size-8 rounded-full",
              )}
            />
          ) : (
            <span
              className={cn(
                "bg-foreground text-background text-xs font-bold flex items-center justify-center shrink-0",
                isRail ? "size-full rounded-xl" : "size-8 rounded-full",
              )}
            >
              {userInitial}
            </span>
          )}
          {!isRail && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-foreground truncate">{userDisplayName}</p>
              <p className="text-2xs text-muted-foreground truncate">
                {roleLabel}
                {activeStoreName ? ` • ${activeStoreName}` : ""}
              </p>
            </div>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side={isRail ? "right" : "top"}
        align={isRail ? "end" : "start"}
        sideOffset={8}
        className="w-64 rounded-2xl p-2 border border-border/60 bg-popover"
      >
        <DropdownMenuLabel className="font-normal px-2 py-2 flex items-center gap-3">
          {userAvatarUrl && !avatarFailed ? (
            <img
              src={userAvatarUrl}
              alt={userDisplayName}
              onError={() => setAvatarFailed(true)}
              className="size-10 rounded-full object-cover shrink-0 bg-muted"
            />
          ) : (
            <span className="size-10 rounded-full bg-foreground text-background text-sm font-bold flex items-center justify-center shrink-0">
              {userInitial}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-foreground truncate">{userDisplayName}</p>
            {userEmail && (
              <p className="text-2xs font-mono text-muted-foreground truncate">{userEmail}</p>
            )}
            <span className="inline-block mt-1 px-2 py-1 rounded-md text-2xs font-semibold bg-muted text-foreground truncate max-w-full">
              {roleLabel}
              {activeStoreName ? ` • ${activeStoreName}` : ""}
            </span>
          </div>
        </DropdownMenuLabel>

        <DropdownMenuSeparator className="bg-border/50" />

        <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
          <Link to="/workspace/perfil" search={{ tab: undefined }} onClick={onNavigate}>
            <User className="size-4 mr-2 text-muted-foreground shrink-0" />
            <span>Meu Perfil</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
          <Link to="/workspace/notificacoes" onClick={onNavigate}>
            <Bell className="size-4 mr-2 text-muted-foreground shrink-0" />
            <span>Notificações</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
          <Link to="/workspace/configuracoes" onClick={onNavigate}>
            <Settings className="size-4 mr-2 text-muted-foreground shrink-0" />
            <span>Configurações</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
          <Link to="/workspace/perfil" search={{ tab: "seguranca" }} onClick={onNavigate}>
            <ShieldCheck className="size-4 mr-2 text-muted-foreground shrink-0" />
            <span>Segurança e Senha</span>
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
          <Link to="/workspace/perfil" search={{ tab: "assinatura" }} onClick={onNavigate}>
            <ShieldCheck className="size-4 mr-2 text-muted-foreground shrink-0" />
            <span>Assinatura Digital</span>
          </Link>
        </DropdownMenuItem>

        {!isWorkspaceStandalone && onInstallApp && (
          <DropdownMenuItem
            onClick={() => {
              onNavigate?.();
              onInstallApp();
            }}
            className="rounded-xl cursor-pointer text-xs min-h-11 font-medium text-primary"
          >
            <Download className="size-4 mr-2 text-primary shrink-0" />
            <span>{hasInstallPrompt ? "Instalar App do Painel" : "Como Instalar App"}</span>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator className="bg-border/50" />

        <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
          <Link to="/onboarding/empresa" onClick={onNavigate}>
            <Plus className="size-4 mr-2 text-muted-foreground shrink-0" />
            <span>Criar Nova Empresa</span>
          </Link>
        </DropdownMenuItem>

        {membershipsCount >= 1 && (
          <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-xs min-h-11">
            <Link to="/auth/portal-selector" onClick={onNavigate}>
              <Building2 className="size-4 mr-2 text-muted-foreground shrink-0" />
              <span>Trocar Empresa ({membershipsCount})</span>
            </Link>
          </DropdownMenuItem>
        )}

        {isPlatformAdmin && (
          <DropdownMenuItem
            asChild
            className="rounded-xl cursor-pointer text-xs font-semibold text-primary min-h-11"
          >
            <Link to="/admin-master" onClick={onNavigate}>
              <ShieldCheck className="size-4 mr-2 text-primary shrink-0" />
              <span>Painel Admin Master</span>
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator className="bg-border/50" />

        <DropdownMenuItem
          onClick={() => {
            onNavigate?.();
            onLogout();
          }}
          className="rounded-xl cursor-pointer text-xs text-destructive focus:text-destructive min-h-11"
        >
          <LogOut className="size-4 mr-2 shrink-0" />
          <span>Sair da Conta</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
