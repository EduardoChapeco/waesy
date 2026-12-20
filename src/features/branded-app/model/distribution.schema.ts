/**
 * distribution.schema.ts — Contratos puros da Onda 12 (Mídia, BioLink, Cupons, Convites e Distribuição).
 */

import { z } from "zod";
import { AppActionSchema, isSafeAppRuntimeUrl } from "./app-document.schema";

export const LinkActionDTOSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(64),
  subtitle: z.string().max(120).optional(),
  iconName: z.string().max(48).optional(),
  tone: z.enum(["neutral", "primary", "success", "warning", "danger"]).default("primary"),
  action: AppActionSchema,
  visible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(100).default(0),
});
export type LinkActionDTO = z.infer<typeof LinkActionDTOSchema>;

export const CouponDTOSchema = z.object({
  couponId: z.string().min(1).max(120),
  code: z.string().trim().min(2).max(40),
  discountLabel: z.string().min(1).max(48),
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  isActive: z.boolean().default(true),
  minOrderCents: z.number().int().nonnegative().nullable().optional(),
});
export type CouponDTO = z.infer<typeof CouponDTOSchema>;

export const InviteDTOSchema = z.object({
  code: z.string().trim().min(4).max(32),
  scope: z.enum(["app_member", "event_guest", "affiliate"]),
  status: z.enum(["active", "revoked", "expired"]),
  expiresAt: z.string().datetime().nullable(),
});
export type InviteDTO = z.infer<typeof InviteDTOSchema>;

export const ShareTargetDTOSchema = z.object({
  canonicalUrl: z.string().url().refine(isSafeAppRuntimeUrl, "URL de compartilhamento inválida."),
  supportsQr: z.boolean().default(true),
  supportsEmbed: z.boolean().default(false),
  supportsSms: z.boolean().default(false),
});
export type ShareTargetDTO = z.infer<typeof ShareTargetDTOSchema>;

export function isCouponEligibleAt(
  coupon: Pick<CouponDTO, "isActive" | "startsAt" | "endsAt" | "minOrderCents">,
  orderTotalCents: number | null,
  nowMs: number = Date.now(),
): boolean {
  if (!coupon.isActive) return false;
  if (coupon.startsAt && Date.parse(coupon.startsAt) > nowMs) return false;
  if (coupon.endsAt && Date.parse(coupon.endsAt) < nowMs) return false;
  if (coupon.minOrderCents != null && orderTotalCents != null && orderTotalCents < coupon.minOrderCents) {
    return false;
  }
  return true;
}

export function isSafeDistributionUrl(raw: string): boolean {
  return isSafeAppRuntimeUrl(raw);
}
