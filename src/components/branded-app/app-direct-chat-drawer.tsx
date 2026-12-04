import React from "react";
import { useMutation } from "@tanstack/react-query";
import { ChatCircleDots, ShieldCheck, WhatsappLogo, X } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AppClientPortalChatView } from "@/components/branded-app/app-client-portal-chat-and-tickets";
import { AppContextualAuthCard } from "@/components/branded-app/app-contextual-auth-card";
import { unlockClientStorePortalByCodeFn } from "@/services/branded-app.functions";

export interface AppDirectChatDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  storeName: string;
  storeLogoUrl?: string | null;
  storeWhatsapp?: string | null;
  authenticated: boolean;
  accessToken?: string | null;
  allowSelfSignup?: boolean;
  onAuthenticated?: () => Promise<void> | void;
  onAccessTokenChange?: (token: string | null) => void;
}

/**
 * Conversa direta estilo WhatsApp, 100% isolada ao tenant do App Próprio.
 * Substitui o chat solto dentro de abas e elimina qualquer menu externo (Noor/Waesy).
 */
export function AppDirectChatDrawer({
  open,
  onOpenChange,
  storeId,
  storeName,
  storeLogoUrl,
  storeWhatsapp,
  authenticated,
  accessToken,
  allowSelfSignup = true,
  onAuthenticated,
  onAccessTokenChange,
}: AppDirectChatDrawerProps) {
  const cleanWa = String(storeWhatsapp || "").replace(/\D/g, "");
  const storageKey = `waesy_app_portal_token:${storeId}`;

  const { mutate: unlockByCode, isPending: isUnlocking } = useMutation({
    mutationFn: unlockClientStorePortalByCodeFn,
    onSuccess: async (res) => {
      if (res?.magicToken) {
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem(storageKey, res.magicToken);
          } catch {}
        }
        onAccessTokenChange?.(res.magicToken);
        toast.success(`Acesso liberado (${res.clientCode})!`);
        await onAuthenticated?.();
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Não foi possível validar o código.");
    },
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md p-0 flex flex-col bg-background pt-safe-modal"
      >
        <SheetHeader className="px-4 py-3 border-b border-border bg-card flex flex-row items-center justify-between gap-3 space-y-0">
          <div className="flex items-center gap-3 min-w-0">
            {storeLogoUrl ? (
              <img
                src={storeLogoUrl}
                alt={storeName}
                className="size-10 rounded-full object-cover border border-border shrink-0"
              />
            ) : (
              <div className="size-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <ChatCircleDots className="size-5" weight="bold" />
              </div>
            )}
            <div className="min-w-0">
              <SheetTitle className="text-sm font-extrabold text-foreground truncate">
                {storeName}
              </SheetTitle>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4 text-primary shrink-0" weight="bold" />
                <span className="truncate">Atendimento Direto</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cleanWa && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <a
                  href={`https://wa.me/${cleanWa}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Abrir conversa no WhatsApp"
                >
                  <WhatsappLogo className="size-4 text-success" weight="bold" />
                  <span className="hidden sm:inline">WhatsApp</span>
                </a>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Fechar conversa"
              className="size-11 min-h-11 min-w-11 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-5" />
            </Button>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 flex flex-col">
          {authenticated ? (
            <div className="flex-1 flex flex-col">
              <div className="mb-3 flex items-center justify-between">
                <Badge variant="secondary" className="text-xs font-semibold gap-1">
                  <ShieldCheck className="size-3.5 text-primary" weight="bold" />
                  <span>Conversa isolada neste aplicativo</span>
                </Badge>
              </div>
              <AppClientPortalChatView
                storeId={storeId}
                storeName={storeName}
                accessToken={accessToken}
              />
            </div>
          ) : (
            <div className="my-auto py-4">
              <AppContextualAuthCard
                storeId={storeId}
                storeName={storeName}
                storeWhatsapp={storeWhatsapp}
                allowSelfSignup={allowSelfSignup}
                isUnlockingCode={isUnlocking}
                onUnlockByCode={(payload) => unlockByCode({ data: payload })}
                onAuthenticatedSession={onAuthenticated}
              />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
