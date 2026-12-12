import React, { useState } from "react";
import { Building2, KeyRound, Plus, Trash2, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/design-system/components";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export type OnboardingOperationalModel = "single" | "condo_salon_partner";

export interface OnboardingRoomItem {
  name: string;
  code: string;
  capacity: number;
  splitMode: "percentage" | "fixed_monthly" | "fixed_per_service";
  splitPartnerPct: number;
  fixedFeeCents: number;
}

export interface OnboardingTeamMemberItem {
  fullName: string;
  email: string;
  phone: string;
  role:
    | "admin"
    | "manager"
    | "seller"
    | "cashier"
    | "finance"
    | "stock"
    | "content"
    | "support"
    | "partner_professional"
    | "courier";
  jobTitle: string;
  employmentType: "clt" | "pj" | "internship" | "apprentice" | "temporary" | "freelancer";
  baseSalaryCents: number;
  commissionPct: number;
  partnerSplitPct: number;
  roomIndex: number | null;
  generateMagicLink: boolean;
}

interface OnboardingTeamCondoSectionProps {
  niche: string;
  operationalModel: OnboardingOperationalModel;
  onOperationalModelChange: (model: OnboardingOperationalModel) => void;
  defaultPartnerPct: number;
  onDefaultPartnerPctChange: (pct: number) => void;
  rooms: OnboardingRoomItem[];
  onRoomsChange: (next: OnboardingRoomItem[]) => void;
  teamMembers: OnboardingTeamMemberItem[];
  onTeamMembersChange: (next: OnboardingTeamMemberItem[]) => void;
}

const SHARED_SPACE_NICHES = new Set(["beauty_salon", "barbershop", "healthcare", "services"]);

export function OnboardingTeamCondoSection({
  niche,
  operationalModel,
  onOperationalModelChange,
  defaultPartnerPct,
  onDefaultPartnerPctChange,
  rooms,
  onRoomsChange,
  teamMembers,
  onTeamMembersChange,
}: OnboardingTeamCondoSectionProps) {
  const supportsCondo = SHARED_SPACE_NICHES.has(niche);
  const isTourismOrSales = niche === "tourism" || niche === "events" || niche === "retail";

  const [roomName, setRoomName] = useState("");
  const [roomPct, setRoomPct] = useState(String(defaultPartnerPct || 70));

  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPhone, setMemberPhone] = useState("");
  const [memberRole, setMemberRole] = useState<OnboardingTeamMemberItem["role"]>(
    operationalModel === "condo_salon_partner" ? "partner_professional" : "seller",
  );
  const [memberEmployment, setMemberEmployment] = useState<OnboardingTeamMemberItem["employmentType"]>(
    operationalModel === "condo_salon_partner" ? "pj" : "clt",
  );
  const [memberCommission, setMemberCommission] = useState(isTourismOrSales ? "10" : "0");
  const [memberRoomIdx, setMemberRoomIdx] = useState<string>("none");
  const [memberMagicLink, setMemberMagicLink] = useState(true);

  const handleAddRoom = () => {
    if (!roomName.trim()) {
      toast.error("Informe o nome da sala ou estação.");
      return;
    }
    const pct = Math.max(0, Math.min(100, Number(roomPct) || defaultPartnerPct));
    const nextRoom: OnboardingRoomItem = {
      name: roomName.trim(),
      code: `S${String(rooms.length + 1).padStart(2, "0")}`,
      capacity: 1,
      splitMode: "percentage",
      splitPartnerPct: pct,
      fixedFeeCents: 0,
    };
    onRoomsChange([...rooms, nextRoom]);
    setRoomName("");
    toast.success(`Sala "${nextRoom.name}" adicionada.`);
  };

  const handleRemoveRoom = (idx: number) => {
    const removed = rooms[idx];
    const prev = [...rooms];
    onRoomsChange(rooms.filter((_, i) => i !== idx));
    toast(`Sala "${removed?.name}" removida.`, {
      action: { label: "Desfazer", onClick: () => onRoomsChange(prev) },
    });
  };

  const handleAddMember = () => {
    if (memberName.trim().length < 2) {
      toast.error("Informe o nome completo do colaborador.");
      return;
    }
    if (memberMagicLink && (!memberEmail.trim() || !memberEmail.includes("@"))) {
      toast.error("Informe um e-mail válido para gerar o Magic Link de acesso.");
      return;
    }
    const parsedRoomIdx = memberRoomIdx !== "none" ? Number(memberRoomIdx) : null;
    const nextMember: OnboardingTeamMemberItem = {
      fullName: memberName.trim(),
      email: memberEmail.trim().toLowerCase(),
      phone: memberPhone.trim(),
      role: memberRole,
      jobTitle:
        memberRole === "partner_professional"
          ? "Profissional Parceiro"
          : memberRole === "seller"
            ? "Consultor / Vendedor"
            : memberRole === "cashier"
              ? "Operador de Caixa"
              : memberRole === "manager"
                ? "Gerente"
                : memberRole === "courier"
                  ? "Entregador"
                  : "Atendente",
      employmentType: memberEmployment,
      baseSalaryCents: 0,
      commissionPct: Math.max(0, Math.min(100, Number(memberCommission) || 0)),
      partnerSplitPct: defaultPartnerPct,
      roomIndex: Number.isFinite(parsedRoomIdx as number) ? parsedRoomIdx : null,
      generateMagicLink: memberMagicLink,
    };
    onTeamMembersChange([...teamMembers, nextMember]);
    setMemberName("");
    setMemberEmail("");
    setMemberPhone("");
    toast.success(`Colaborador "${nextMember.fullName}" adicionado.`);
  };

  const handleRemoveMember = (idx: number) => {
    const removed = teamMembers[idx];
    const prev = [...teamMembers];
    onTeamMembersChange(teamMembers.filter((_, i) => i !== idx));
    toast(`Colaborador "${removed?.fullName}" removido.`, {
      action: { label: "Desfazer", onClick: () => onTeamMembersChange(prev) },
    });
  };

  return (
    <div className="pt-4 border-t border-border/50 space-y-5">
      {supportsCondo && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              <span className="text-xs font-semibold text-foreground">
                Modelo Operacional do Espaço
              </span>
            </div>
            {operationalModel === "condo_salon_partner" && (
              <Badge variant="secondary" className="text-2xs">
                Anfitrião R$ 0,00 base · Cobrança por parceiro ativo
              </Badge>
            )}
          </div>

          <SegmentedControl
            fullWidth
            value={operationalModel}
            onChange={(val) => onOperationalModelChange(val as OnboardingOperationalModel)}
            options={[
              { id: "single", label: "Empresa Única" },
              { id: "condo_salon_partner", label: "Condomínio / Salão-Parceiro" },
            ]}
          />

          {operationalModel === "condo_salon_partner" && (
            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1">
                  <label className="text-2xs font-medium text-muted-foreground">
                    Repasse Padrão Profissional (%)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={defaultPartnerPct}
                    onChange={(e) => onDefaultPartnerPctChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                    className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-medium text-muted-foreground">
                    Nova Sala / Estação
                  </label>
                  <Input
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Ex: Sala 01 - Estética"
                    className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={roomPct}
                    onChange={(e) => setRoomPct(e.target.value)}
                    placeholder="% Split"
                    className="h-11 min-h-11 w-24 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddRoom}
                    className="h-11 min-h-11 flex-1 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-4" />
                    <span>Sala</span>
                  </Button>
                </div>
              </div>

              {rooms.length > 0 && (
                <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
                  {rooms.map((rm, idx) => (
                    <div key={`${rm.code}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-foreground truncate">
                        {rm.code} · {rm.name} ({rm.splitPartnerPct}% parceiro / {100 - rm.splitPartnerPct}% casa)
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveRoom(idx)}
                        aria-label={`Remover ${rm.name}`}
                        className="h-11 w-11 min-h-11 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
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
      )}

      {/* Equipe, RH & Magic Link */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <span className="text-xs font-semibold text-foreground">
              Equipe, Parceiros &amp; Magic Link ({teamMembers.length})
            </span>
          </div>
          <span className="text-2xs text-muted-foreground">Opcional · Editável depois em RH &amp; Equipe</span>
        </div>

        {teamMembers.length > 0 && (
          <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
            {teamMembers.map((m, idx) => (
              <div key={`${m.fullName}-${idx}`} className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-foreground truncate">{m.fullName}</p>
                    {m.generateMagicLink && (
                      <Badge variant="outline" className="text-2xs gap-1">
                        <KeyRound className="size-3 text-primary" />
                        <span>Magic Link</span>
                      </Badge>
                    )}
                  </div>
                  <p className="text-2xs text-muted-foreground truncate">
                    {m.jobTitle} · {m.employmentType.toUpperCase()} · {m.email || "Sem e-mail"}
                    {m.commissionPct > 0 ? ` · ${m.commissionPct}% comissão` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemoveMember(idx)}
                  aria-label={`Remover ${m.fullName}`}
                  className="h-11 w-11 min-h-11 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="Nome do colaborador ou parceiro"
            className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Input
            type="email"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="E-mail (para Magic Link)"
            className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Select value={memberRole} onValueChange={(v) => setMemberRole(v as OnboardingTeamMemberItem["role"])}>
            <SelectTrigger className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring">
              <SelectValue placeholder="Papel / Cargo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="partner_professional" className="min-h-11">Profissional Parceiro</SelectItem>
              <SelectItem value="seller" className="min-h-11">Vendedor / Consultor</SelectItem>
              <SelectItem value="cashier" className="min-h-11">Operador de Caixa / PDV</SelectItem>
              <SelectItem value="support" className="min-h-11">Atendente Talk CRM</SelectItem>
              <SelectItem value="manager" className="min-h-11">Gerente</SelectItem>
              <SelectItem value="courier" className="min-h-11">Entregador</SelectItem>
            </SelectContent>
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Select
              value={memberEmployment}
              onValueChange={(v) => setMemberEmployment(v as OnboardingTeamMemberItem["employmentType"])}
            >
              <SelectTrigger className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring">
                <SelectValue placeholder="Vínculo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clt" className="min-h-11">CLT</SelectItem>
                <SelectItem value="pj" className="min-h-11">PJ / Parceiro</SelectItem>
                <SelectItem value="freelancer" className="min-h-11">Freelancer</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="number"
              min={0}
              max={100}
              value={memberCommission}
              onChange={(e) => setMemberCommission(e.target.value)}
              placeholder="% Comissão"
              className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>

        {operationalModel === "condo_salon_partner" && rooms.length > 0 && (
          <Select value={memberRoomIdx} onValueChange={setMemberRoomIdx}>
            <SelectTrigger className="h-11 min-h-11 rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-ring">
              <SelectValue placeholder="Vincular a uma sala (opcional)" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" className="min-h-11">Sem sala fixa</SelectItem>
              {rooms.map((rm, idx) => (
                <SelectItem key={`${rm.code}-${idx}`} value={String(idx)} className="min-h-11">
                  {rm.code} · {rm.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer min-h-11">
            <Switch checked={memberMagicLink} onCheckedChange={setMemberMagicLink} />
            <span>Gerar Magic Link de acesso único</span>
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={handleAddMember}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Membro</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
