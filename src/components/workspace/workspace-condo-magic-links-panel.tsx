import React, { useEffect, useState } from "react";
import { Building2, Copy, KeyRound, Plus, ShieldOff, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteStoreRoom,
  getCondoOperationsConfig,
  saveCondoPartnerRules,
  upsertStoreRoom,
} from "@/services/store-operations-setup.functions";
import {
  generateStaffMagicLink,
  listStaffMagicLinks,
  revokeStaffMagicLink,
} from "@/services/staff-magic-link.functions";
import { toast } from "sonner";

export function WorkspaceCondoMagicLinksPanel() {
  const [operationalModel, setOperationalModel] = useState<"single" | "condo_salon_partner">("single");
  const [defaultPartnerPct, setDefaultPartnerPct] = useState(70);
  const [rooms, setRooms] = useState<any[]>([]);
  const [magicLinks, setMagicLinks] = useState<any[]>([]);
  const [roomName, setRoomName] = useState("");
  const [roomPct, setRoomPct] = useState("70");

  const [linkName, setLinkName] = useState("");
  const [linkEmail, setLinkEmail] = useState("");
  const [linkRole, setLinkRole] = useState<"seller" | "partner_professional" | "cashier" | "manager">("seller");

  const loadAll = async () => {
    try {
      const [condo, links] = await Promise.all([
        getCondoOperationsConfig(),
        listStaffMagicLinks().catch(() => []),
      ]);
      setOperationalModel(condo.operationalModel);
      if (condo.rules?.default_partner_pct !== undefined) {
        setDefaultPartnerPct(Number(condo.rules.default_partner_pct));
      }
      setRooms(condo.rooms || []);
      setMagicLinks(links || []);
    } catch {
      // Silencioso quando usuário não tem permissão de gestor
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleToggleModel = async (nextModel: "single" | "condo_salon_partner") => {
    try {
      await saveCondoPartnerRules({
        data: {
          operationalModel: nextModel,
          perPartnerFeeCents: 0,
          defaultSplitMode: "percentage",
          defaultPartnerPct,
          defaultHostPct: Math.max(0, 100 - defaultPartnerPct),
          autoSplitPix: true,
        },
      });
      setOperationalModel(nextModel);
      toast.success("Modelo operacional atualizado.");
    } catch (e: any) {
      toast.error(e?.message || "Erro ao salvar modelo operacional.");
    }
  };

  const handleAddRoom = async () => {
    if (!roomName.trim()) {
      toast.error("Informe o nome da sala.");
      return;
    }
    try {
      await upsertStoreRoom({
        data: {
          name: roomName.trim(),
          code: `S${String(rooms.length + 1).padStart(2, "0")}`,
          capacity: 1,
          splitMode: "percentage",
          splitPartnerPct: Math.max(0, Math.min(100, Number(roomPct) || 70)),
          fixedFeeCents: 0,
        },
      });
      setRoomName("");
      toast.success("Sala cadastrada.");
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao cadastrar sala.");
    }
  };

  const handleDeleteRoom = async (id: string) => {
    try {
      await deleteStoreRoom({ data: { id } });
      toast.success("Sala removida.");
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao remover sala.");
    }
  };

  const handleCreateMagicLink = async () => {
    if (linkName.trim().length < 2 || !linkEmail.includes("@")) {
      toast.error("Informe nome e e-mail válido para o Magic Link.");
      return;
    }
    try {
      const res = await generateStaffMagicLink({
        data: {
          fullName: linkName.trim(),
          email: linkEmail.trim(),
          role: linkRole,
          expiresInHours: 72,
          maxUses: 1,
        },
      });
      const fullUrl =
        typeof window !== "undefined" ? `${window.location.origin}${res.magicLinkUrl}` : res.magicLinkUrl;
      navigator.clipboard?.writeText(fullUrl);
      setLinkName("");
      setLinkEmail("");
      toast.success("Magic Link gerado e copiado para a área de transferência!");
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao gerar Magic Link.");
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await revokeStaffMagicLink({ data: { id } });
      toast.success("Magic Link revogado.");
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao revogar Magic Link.");
    }
  };

  return (
    <div className="space-y-6 pt-6 border-t border-border/60">
      {/* Bloco 1: Condomínio / Salão-Parceiro & Salas */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="size-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">
              Salas &amp; Modelo Condomínio / Salão-Parceiro
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={operationalModel === "single" ? "default" : "outline"}
              onClick={() => handleToggleModel("single")}
              className="h-11 min-h-11 px-3 rounded-xl text-xs cursor-pointer"
            >
              Empresa Única
            </Button>
            <Button
              type="button"
              variant={operationalModel === "condo_salon_partner" ? "default" : "outline"}
              onClick={() => handleToggleModel("condo_salon_partner")}
              className="h-11 min-h-11 px-3 rounded-xl text-xs cursor-pointer"
            >
              Condomínio / Salão-Parceiro (R$ 0 base)
            </Button>
          </div>
        </div>

        {operationalModel === "condo_salon_partner" && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Nome da sala (ex: Sala 02 - Podologia)"
                className="h-11 min-h-11 rounded-xl text-sm sm:col-span-2"
              />
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={roomPct}
                  onChange={(e) => setRoomPct(e.target.value)}
                  placeholder="% Parceiro"
                  className="h-11 min-h-11 w-24 rounded-xl text-sm"
                />
                <Button
                  type="button"
                  onClick={handleAddRoom}
                  className="h-11 min-h-11 flex-1 rounded-xl text-xs font-semibold gap-1 cursor-pointer"
                >
                  <Plus className="size-4" />
                  <span>Sala</span>
                </Button>
              </div>
            </div>

            {rooms.length > 0 && (
              <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
                {rooms.map((rm) => (
                  <div key={rm.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground truncate">
                      {rm.code} · {rm.name} ({rm.split_partner_pct}% parceiro)
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteRoom(rm.id)}
                      aria-label={`Remover ${rm.name}`}
                      className="h-11 w-11 min-h-11 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bloco 2: Magic Links Criptográficos de Equipe */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">
            Magic Links Escopados da Equipe ({magicLinks.length})
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Input
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
            placeholder="Nome do colaborador"
            className="h-11 min-h-11 rounded-xl text-sm"
          />
          <Input
            type="email"
            value={linkEmail}
            onChange={(e) => setLinkEmail(e.target.value)}
            placeholder="E-mail"
            className="h-11 min-h-11 rounded-xl text-sm"
          />
          <select
            value={linkRole}
            onChange={(e) => setLinkRole(e.target.value as any)}
            aria-label="Cargo do colaborador"
            className="h-11 min-h-11 rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="seller">Vendedor / Consultor</option>
            <option value="partner_professional">Profissional Parceiro</option>
            <option value="cashier">Caixa / PDV</option>
            <option value="manager">Gerente</option>
          </select>
          <Button
            type="button"
            onClick={handleCreateMagicLink}
            className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
          >
            <Copy className="size-4" />
            <span>Gerar &amp; Copiar Link</span>
          </Button>
        </div>

        {magicLinks.length > 0 && (
          <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
            {magicLinks.map((lnk) => {
              const isRevoked = Boolean(lnk.revoked_at);
              const isUsed = (lnk.use_count || 0) >= (lnk.max_uses || 1);
              return (
                <div key={lnk.id} className="p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-foreground truncate">{lnk.full_name}</span>
                      <Badge variant={isRevoked ? "destructive" : isUsed ? "secondary" : "outline"} className="text-2xs">
                        {isRevoked ? "Revogado" : isUsed ? "Utilizado" : "Ativo"}
                      </Badge>
                    </div>
                    <p className="text-2xs text-muted-foreground truncate">
                      {lnk.email} · {lnk.role} · Expira em {new Date(lnk.expires_at).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  {!isRevoked && !isUsed && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRevoke(lnk.id)}
                      className="h-11 min-h-11 px-3 rounded-xl text-xs text-destructive gap-1 cursor-pointer"
                    >
                      <ShieldOff className="size-3.5" />
                      <span>Revogar</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
