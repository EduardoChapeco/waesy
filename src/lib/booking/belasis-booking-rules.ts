/**
 * belasis-booking-rules.ts
 *
 * Regras puras e testáveis (SSOT) do motor de Agendamentos, Comandas de Salão,
 * Bloqueios/Intervalos, Comissões de Profissionais e Prontuário/Anamnese.
 */

export interface BookingTimeInterval {
  from: string; // "HH:mm"
  to: string;   // "HH:mm"
  break_start?: string | null; // "HH:mm"
  break_end?: string | null;   // "HH:mm"
}

export interface TimeBlockWindow {
  starts_at: string;
  ends_at: string;
  resource_id?: string | null;
}

export interface ComandaExtraItem {
  id: string;
  item_type: "service" | "product";
  reference_id?: string | null;
  title: string;
  quantity: number;
  unit_price_cents: number;
  professional_resource_id?: string | null;
}

export interface AppointmentCheckoutTotals {
  baseServiceCents: number;
  extrasTotalCents: number;
  subtotalCents: number;
  discountCents: number;
  tipCents: number;
  /** Valor total a cobrar do cliente (serviço coberto por passe zera o baseServiceCents na cobrança). */
  netChargeCents: number;
  /** Base bruta usada para comissão do profissional (inclui valor da sessão do passe!). */
  commissionBaseCents: number;
}

/**
 * Converte "HH:mm" ou "HH:mm:ss" em minutos desde 00:00.
 */
export function parseHmToMinutes(hm: string | null | undefined): number | null {
  if (!hm || typeof hm !== "string") return null;
  const match = hm.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/**
 * Divide um intervalo de trabalho em sub-intervalos removendo o intervalo de almoço/pausa.
 */
export function splitIntervalByBreak(interval: BookingTimeInterval): Array<{ fromMinutes: number; toMinutes: number }> {
  const start = parseHmToMinutes(interval.from);
  const end = parseHmToMinutes(interval.to);
  if (start === null || end === null || end <= start) return [];

  const bStart = parseHmToMinutes(interval.break_start);
  const bEnd = parseHmToMinutes(interval.break_end);

  if (bStart === null || bEnd === null || bEnd <= bStart || bEnd <= start || bStart >= end) {
    return [{ fromMinutes: start, toMinutes: end }];
  }

  const out: Array<{ fromMinutes: number; toMinutes: number }> = [];
  if (bStart > start) {
    out.push({ fromMinutes: start, toMinutes: Math.min(bStart, end) });
  }
  if (bEnd < end) {
    out.push({ fromMinutes: Math.max(bEnd, start), toMinutes: end });
  }
  return out;
}

/**
 * Verifica se uma janela proposta [slotStart, slotEnd) conflita com qualquer bloqueio ativo.
 * Um bloqueio com `resource_id == null` aplica-se a toda a loja (ex.: feriado/fechamento).
 */
export function isSlotBlockedByResourceBlock(
  slotStart: Date,
  slotEnd: Date,
  blocks: TimeBlockWindow[],
  targetResourceId?: string | null,
): boolean {
  if (!Array.isArray(blocks) || blocks.length === 0) return false;
  const sMs = slotStart.getTime();
  const eMs = slotEnd.getTime();

  return blocks.some((b) => {
    if (b.resource_id && targetResourceId && b.resource_id !== targetResourceId) {
      return false;
    }
    const bStart = new Date(b.starts_at).getTime();
    const bEnd = new Date(b.ends_at).getTime();
    if (!Number.isFinite(bStart) || !Number.isFinite(bEnd) || bEnd <= bStart) return false;
    return sMs < bEnd && eMs > bStart;
  });
}

/**
 * Resolve o beneficiário real da comissão de um agendamento:
 * 1. Override explícito informado no checkout/conclusão
 * 2. Profissional vinculado ao `booking_resources.employee_id`
 * 3. `completed_by` explícito
 * 4. Operador logado (fallback final)
 */
export function resolveAppointmentCommissionBeneficiary(params: {
  explicitProfessionalEmployeeId?: string | null;
  resourceEmployeeId?: string | null;
  completedBy?: string | null;
  actorId?: string | null;
}): string | null {
  return (
    params.explicitProfessionalEmployeeId ||
    params.resourceEmployeeId ||
    params.completedBy ||
    params.actorId ||
    null
  );
}

/**
 * Calcula totais da Comanda / Fechamento de Atendimento sem inventar valores.
 * Regra Belasis: atendimento coberto por passe/pacote não cobra novamente o serviço
 * base do cliente, MAS mantém a base da sessão (`passUnitPriceCents || baseServiceCents`)
 * para remunerar corretamente a comissão do profissional!
 */
export function calculateAppointmentCheckoutTotals(params: {
  baseServiceCents: number;
  hasActivePass: boolean;
  passUnitPriceCents?: number | null;
  extraItems?: ComandaExtraItem[];
  discountCents?: number;
  tipCents?: number;
}): AppointmentCheckoutTotals {
  const baseServiceCents = Math.max(0, Math.round(Number(params.baseServiceCents || 0)));
  const extrasTotalCents = (params.extraItems || []).reduce((acc, item) => {
    const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
    const unit = Math.max(0, Math.round(Number(item.unit_price_cents || 0)));
    return acc + qty * unit;
  }, 0);

  const chargeableBaseCents = params.hasActivePass ? 0 : baseServiceCents;
  const subtotalCents = chargeableBaseCents + extrasTotalCents;
  const discountCents = Math.min(subtotalCents, Math.max(0, Math.round(Number(params.discountCents || 0))));
  const tipCents = Math.max(0, Math.round(Number(params.tipCents || 0)));
  const netChargeCents = Math.max(0, subtotalCents - discountCents + tipCents);

  const sessionValueForCommission = params.hasActivePass
    ? Math.max(0, Math.round(Number(params.passUnitPriceCents || baseServiceCents)))
    : baseServiceCents;

  const extraServicesCents = (params.extraItems || [])
    .filter((i) => i.item_type === "service")
    .reduce(
      (acc, i) => acc + Math.max(1, Math.round(Number(i.quantity || 1))) * Math.max(0, Math.round(Number(i.unit_price_cents || 0))),
      0,
    );

  const commissionBaseCents = Math.max(0, sessionValueForCommission + extraServicesCents);

  return {
    baseServiceCents,
    extrasTotalCents,
    subtotalCents,
    discountCents,
    tipCents,
    netChargeCents,
    commissionBaseCents,
  };
}

/**
 * Sanitiza URLs de anexos clínicos (fotos Antes/Depois), bloqueando protocolos perigosos.
 */
export function sanitizeClinicalAttachmentUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return null;
}

/**
 * Detecta erro PostgreSQL / PostgREST de coluna ou tabela inexistente para fallback defensivo
 * enquanto uma migration aditiva ainda não foi aplicada no banco remoto.
 */
export function isMissingSchemaObjectError(error: any): boolean {
  const code = String(error?.code || "");
  const msg = String(error?.message || error || "");
  return (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    /column .* does not exist/i.test(msg) ||
    /relation .* does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
}
