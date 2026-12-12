import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOff, RotateCcw, Search, ShieldCheck, SlidersHorizontal, UserCheck, Users } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  cleanupTeamAndDuplicateLeadsInStore,
  listIgnoredCommercialContacts,
  restoreLead,
} from "@/services/crm.functions";
import { getContactScopeLabel } from "@/lib/whatsapp-contact-scope";

export interface IgnoredCommercialContactsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestoredOrCleaned?: () => Promise<void> | void;
}

export function IgnoredCommercialContactsDrawer({
  open,
  onOpenChange,
  onRestoredOrCleaned,
}: IgnoredCommercialContactsDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [ignoredLeads, setIgnoredLeads] = useState<any[]>([]);
  const [protectedPhones, setProtectedPhones] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listIgnoredCommercialContacts();
      setIgnoredLeads(res?.ignoredLeads || []);
      setProtectedPhones(res?.protectedTeamPhones || []);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao carregar contatos ignorados.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadData();
    }
  }, [open, loadData]);

  const filteredIgnoredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ignoredLeads;
    return ignoredLeads.filter((item) => {
      const name = String(item.full_name || item.title || "").toLowerCase();
      const phone = String(item.phone || "").toLowerCase();
      const reason = String(item.custom_fields?.archived_reason || "").toLowerCase();
      return name.includes(q) || phone.includes(q) || reason.includes(q);
    });
  }, [ignoredLeads, searchQuery]);

  const handleRestore = async (leadId: string, name: string) => {
    setRestoringId(leadId);
    try {
      await restoreLead({ data: { leadId } });
      setIgnoredLeads((prev) => prev.filter((l) => l.id !== leadId));
      toast.success(`"${name}" restaurado ao funil comercial.`);
      await onRestoredOrCleaned?.();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível restaurar o contato.");
    } finally {
      setRestoringId(null);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await cleanupTeamAndDuplicateLeadsInStore();
      const total = (res?.suppressedTeamCount || 0) + (res?.mergedDuplicatesCount || 0);
      if (total > 0) {
        toast.success(
          `Higienização concluída: ${res.suppressedTeamCount} contato(s) interno(s) ocultado(s) e ${res.mergedDuplicatesCount} duplicata(s) consolidada(s).`,
        );
      } else {
        toast.success("Funil limpo: nenhum número da equipe ou duplicata encontrado.");
      }
      await loadData();
      await onRestoredOrCleaned?.();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao higienizar funil comercial.");
    } finally {
      setCleaning(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg flex flex-col p-0 gap-0">
        <SheetHeader className="px-6 py-5 border-b border-border/60 space-y-1 text-left">
          <div className="flex items-center gap-2">
            <EyeOff className="size-4 text-muted-foreground" />
            <SheetTitle className="text-base font-bold">Contatos Ignorados &amp; Equipe</SheetTitle>
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            Contatos ocultados do funil comercial continuam conversando normalmente no WhatsApp sem gerar cards duplicados.
          </SheetDescription>
        </SheetHeader>

        <div className="p-4 border-b border-border/60 bg-muted/20 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-medium text-foreground inline-flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-600" />
              <span>{protectedPhones.length} número(s) da loja/equipe protegidos</span>
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cleaning}
              onClick={handleCleanup}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-xl gap-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SlidersHorizontal className="size-4 text-primary" />
              <span>{cleaning ? "Higienizando..." : "Limpar Equipe e Duplicados"}</span>
            </Button>
          </div>

          <div className="relative">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome ou telefone..."
              className="pl-9 h-11 sm:h-9 rounded-xl text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Ocultados / Arquivados ({filteredIgnoredLeads.length})
              </h4>
            </div>

            {loading ? (
              <div className="space-y-2">
                <div className="h-16 rounded-xl bg-muted/50 animate-pulse motion-reduce:animate-none motion-reduce:transition-none" />
                <div className="h-16 rounded-xl bg-muted/50 animate-pulse motion-reduce:animate-none motion-reduce:transition-none" />
              </div>
            ) : filteredIgnoredLeads.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Nenhum contato ignorado ou arquivado encontrado.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredIgnoredLeads.map((item) => {
                  const name = item.full_name || item.title || item.phone || "Contato";
                  const scope = item.custom_fields?.contact_scope || (item.custom_fields?.ignored_as_non_lead ? "ignored" : null);
                  const reason = item.custom_fields?.archived_reason;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-border/70 bg-card p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-foreground truncate">{name}</span>
                          {scope && (
                            <Badge variant="secondary" className="text-3xs px-2 py-0">
                              {getContactScopeLabel(scope)}
                            </Badge>
                          )}
                        </div>
                        {item.phone && (
                          <div className="text-2xs font-mono text-muted-foreground">{item.phone}</div>
                        )}
                        {reason && (
                          <div className="text-2xs text-muted-foreground truncate">{reason}</div>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={restoringId === item.id}
                        onClick={() => void handleRestore(item.id, name)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-xl gap-1 text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <RotateCcw className="size-4" />
                        <span>{restoringId === item.id ? "Restaurando..." : "Restaurar"}</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {protectedPhones.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-2">
                <Users className="size-4" />
                <span>Bloqueio Automático da Loja &amp; Equipe ({protectedPhones.length})</span>
              </h4>
              <div className="space-y-2">
                {protectedPhones.map((entry) => (
                  <div
                    key={entry.canonicalDigits}
                    className="rounded-xl border border-border/50 bg-muted/20 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-semibold text-foreground truncate">{entry.label}</div>
                      <div className="text-2xs font-mono text-muted-foreground">{entry.phoneE164}</div>
                    </div>
                    <Badge variant="outline" className="text-3xs shrink-0 gap-1">
                      <UserCheck className="size-3 text-emerald-600" />
                      <span>{getContactScopeLabel(entry.scope)}</span>
                    </Badge>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
