import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { cleanDocument, validateCnpjMod11, validateCpfMod11 } from "@/lib/document-validator";
import { isPartnerLawEligibleStore } from "@/lib/niches/niche-semantics";
import {
  STAFF_MEMBER_ROLES,
  assertStoreStaffSeatAvailable,
  checkStoreStaffSeatLimit,
} from "@/lib/architecture/module-plan-governance";
import {
  DEFAULT_CONCURRENCY_LIMIT,
  MAX_FINITE_CONCURRENCY_LIMIT,
  extractGovernanceAgentPermission,
  normalizeConcurrencyLimit,
  resolveEffectiveConcurrencyLimit,
  toLegacySafeSqlConcurrencyValue,
  type ConcurrencyLimitValue,
} from "@/lib/atendimento/concurrency-limits";

const contractorDocumentSchema = z
 .string()
 .trim()
 .max(20, "Documento excede o tamanho permitido.")
 .refine((value) => {
  if (!value) return true;
  const digits = cleanDocument(value);
  if (digits.length === 11) return validateCpfMod11(value);
  if (digits.length === 14) return validateCnpjMod11(value);
  return /^[0-9A-Za-z./-]{5,20}$/.test(value);
 }, "Informe um CPF, CNPJ ou RG válido.");

// ---------------------------------------------------------------------------
// Schemas & Shared Sync Helpers (Equipe & Vínculo de Atendimento/RH)
// ---------------------------------------------------------------------------

export const teamMemberOperationalFieldsSchema = z.object({
  phone: z.string().max(40).nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  defaultDepartmentSlug: z.string().max(80).nullable().optional(),
  whatsappInstanceId: z.string().uuid().nullable().optional(),
  isAttendanceAgent: z.boolean().optional(),
  attendancePresence: z.enum(["online", "busy", "away", "offline"]).optional(),
  maxConcurrentChats: z.number().int().min(1).max(MAX_FINITE_CONCURRENCY_LIMIT).nullable().optional(),
  maxConcurrentTickets: z.number().int().min(1).max(MAX_FINITE_CONCURRENCY_LIMIT).nullable().optional(),
  attendanceSchedule: z
    .array(
      z.object({
        days: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
        startTime: z.string().default("08:00"),
        endTime: z.string().default("18:00"),
        shifts: z.array(z.object({ startTime: z.string(), endTime: z.string() })).optional(),
        active: z.boolean().default(true),
      }),
    )
    .optional(),
  canTransferChats: z.boolean().optional(),
  canCloseChats: z.boolean().optional(),
  canManageWhatsappQr: z.boolean().optional(),
  onlyAssignedOrSector: z.boolean().optional(),
  contractType: z.string().max(60).nullable().optional(),
  commissionPercent: z.number().min(0).max(100).nullable().optional(),
  commissionEnabled: z.boolean().optional(),
  includeInGoals: z.boolean().optional(),
  feeBearer: z.string().max(60).nullable().optional(),
  canViewUnmaskedContacts: z.boolean().optional(),
  autoDeductSupplies: z.boolean().optional(),
});

export const CANONICAL_INVITE_ROLES = [
  "admin",
  "manager",
  "seller",
  "cashier",
  "finance",
  "accounting",
  "rh",
  "operations",
  "kitchen",
  "cook",
  "waiter",
  "content",
  "stock",
  "support",
] as const;

export const inviteTeamMemberSchema = teamMemberOperationalFieldsSchema.extend({
  email: z.string().email(),
  fullName: z.string().min(1),
  role: z.enum(CANONICAL_INVITE_ROLES),
  allowedLocationIds: z.array(z.string().uuid()).nullable().optional(),
  initialPassword: z.string().min(6, "A senha inicial deve ter no mínimo 6 caracteres.").max(120).optional().nullable(),
});

export const updateTeamMemberProfileSchema = teamMemberOperationalFieldsSchema.extend({
  profileId: z.string().uuid(),
  fullName: z.string().min(1).optional(),
  role: z.enum(["owner", ...CANONICAL_INVITE_ROLES]).optional(),
  allowedLocationIds: z.array(z.string().uuid()).nullable().optional(),
  newPassword: z.string().min(6, "A nova senha deve ter no mínimo 6 caracteres.").max(120).optional().nullable(),
});

export const toggleAgentPresenceSchema = z.object({
  profileId: z.string().uuid().optional(),
  presence: z.enum(["online", "busy", "away", "offline"]),
  storeId: z.string().uuid().optional(),
});

async function resolveAndValidateOperationalLinks(
  db: any,
  storeId: string,
  input: {
    departmentId?: string | null;
    defaultDepartmentSlug?: string | null;
    whatsappInstanceId?: string | null;
  },
) {
  let resolvedDepartmentId: string | null | undefined = input.departmentId;
  let resolvedDepartmentSlug: string | null | undefined = input.defaultDepartmentSlug;

  if (input.departmentId) {
    const { data: dept, error } = await db
      .from("chat_departments")
      .select("id, slug, store_id")
      .eq("id", input.departmentId)
      .eq("store_id", storeId)
      .maybeSingle();
    if (error) throw new Error(`Falha ao validar setor: ${error.message}`);
    if (!dept) throw new Error("Setor informado não pertence a esta loja.");
    resolvedDepartmentId = dept.id;
    resolvedDepartmentSlug = dept.slug;
  } else if (input.departmentId === null) {
    resolvedDepartmentId = null;
    if (input.defaultDepartmentSlug === undefined) resolvedDepartmentSlug = null;
  } else if (input.defaultDepartmentSlug) {
    const { data: dept } = await db
      .from("chat_departments")
      .select("id, slug")
      .eq("slug", input.defaultDepartmentSlug)
      .eq("store_id", storeId)
      .maybeSingle();
    if (dept) {
      resolvedDepartmentId = dept.id;
      resolvedDepartmentSlug = dept.slug;
    }
  }

  let resolvedWhatsappInstanceId: string | null | undefined = input.whatsappInstanceId;
  if (input.whatsappInstanceId) {
    const { data: inst, error } = await db
      .from("whatsapp_channel_instances")
      .select("id, store_id")
      .eq("id", input.whatsappInstanceId)
      .eq("store_id", storeId)
      .maybeSingle();
    if (error) throw new Error(`Falha ao validar canal WhatsApp: ${error.message}`);
    if (!inst) throw new Error("Canal WhatsApp informado não pertence a esta loja.");
    resolvedWhatsappInstanceId = inst.id;
  } else if (input.whatsappInstanceId === null) {
    resolvedWhatsappInstanceId = null;
  }

  return {
    departmentId: resolvedDepartmentId,
    defaultDepartmentSlug: resolvedDepartmentSlug,
    whatsappInstanceId: resolvedWhatsappInstanceId,
  };
}

function isLegacyConcurrencyConstraintOrColumnError(err: any): boolean {
  const code = String(err?.code || "");
  const msg = `${String(err?.message || "")} ${String(err?.details || "")}`.toLowerCase();
  const mentionsConcurrency =
    msg.includes("max_concurrent_chats") || msg.includes("max_concurrent_tickets");
  if (!mentionsConcurrency) return false;
  return (
    code === "23502" ||
    code === "23514" ||
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("not-null") ||
    msg.includes("check constraint") ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  );
}

function buildLegacySafeMemberConcurrencyPayload(
  payload: Record<string, any>,
  err: any,
): Record<string, any> {
  const msg = `${String(err?.message || "")} ${String(err?.details || "")}`.toLowerCase();
  const next = { ...payload };
  if (
    "max_concurrent_tickets" in next &&
    msg.includes("max_concurrent_tickets") &&
    (msg.includes("schema cache") || msg.includes("does not exist") || String(err?.code || "") === "42703" || String(err?.code || "") === "PGRST204")
  ) {
    delete next.max_concurrent_tickets;
  } else if ("max_concurrent_tickets" in next) {
    next.max_concurrent_tickets = toLegacySafeSqlConcurrencyValue(
      normalizeConcurrencyLimit(next.max_concurrent_tickets),
    );
  }
  if ("max_concurrent_chats" in next) {
    next.max_concurrent_chats = toLegacySafeSqlConcurrencyValue(
      normalizeConcurrencyLimit(next.max_concurrent_chats),
    );
  }
  return next;
}

async function syncMemberAttendanceGovernanceAndDepartments(
  db: any,
  storeId: string,
  profileId: string,
  memberRow: Record<string, any>,
  departmentExplicitlyUpdated: boolean,
  canonicalLimits?: {
    maxConcurrentChats?: ConcurrencyLimitValue;
    maxConcurrentTickets?: ConcurrencyLimitValue;
  },
) {
  if (departmentExplicitlyUpdated) {
    try {
      const { data: depts } = await db
        .from("chat_departments")
        .select("id, assigned_agent_ids")
        .eq("store_id", storeId);

      for (const dept of depts || []) {
        const currentIds: string[] = Array.isArray(dept.assigned_agent_ids)
          ? dept.assigned_agent_ids
          : [];
        const shouldInclude =
          Boolean(memberRow.department_id) &&
          dept.id === memberRow.department_id &&
          memberRow.is_attendance_agent !== false;
        const alreadyIncluded = currentIds.includes(profileId);

        if (shouldInclude && !alreadyIncluded) {
          await db
            .from("chat_departments")
            .update({
              assigned_agent_ids: [...currentIds, profileId],
              updated_at: new Date().toISOString(),
            })
            .eq("id", dept.id)
            .eq("store_id", storeId);
        } else if (!shouldInclude && alreadyIncluded) {
          await db
            .from("chat_departments")
            .update({
              assigned_agent_ids: currentIds.filter((id) => id !== profileId),
              updated_at: new Date().toISOString(),
            })
            .eq("id", dept.id)
            .eq("store_id", storeId);
        }
      }
    } catch (err) {
      console.warn("[admin-team] Aviso ao sincronizar assigned_agent_ids em chat_departments:", err);
    }
  }

  try {
    const { data: storeRow } = await db
      .from("stores")
      .select("id, settings")
      .eq("id", storeId)
      .maybeSingle();

    if (storeRow) {
      const currentSettings = ((storeRow.settings || {}) as Record<string, any>);
      const currentGov = ((currentSettings.whatsapp_governance || {}) as Record<string, any>);
      const rawAgentPerms = currentGov.agentPermissions;
      const existingGovPerm = extractGovernanceAgentPermission(currentSettings, profileId);
      const effectiveMaxChats =
        canonicalLimits?.maxConcurrentChats !== undefined
          ? canonicalLimits.maxConcurrentChats
          : resolveEffectiveConcurrencyLimit(
              memberRow.max_concurrent_chats,
              existingGovPerm?.maxConcurrentChats,
            );
      const effectiveMaxTickets =
        canonicalLimits?.maxConcurrentTickets !== undefined
          ? canonicalLimits.maxConcurrentTickets
          : resolveEffectiveConcurrencyLimit(
              memberRow.max_concurrent_tickets,
              existingGovPerm?.maxConcurrentTickets,
            );
      const permPatch = {
        profileId,
        canTransfer: memberRow.can_transfer_chats !== false,
        canClose: memberRow.can_close_chats !== false,
        canManageQr: Boolean(memberRow.can_manage_whatsapp_qr),
        onlyOwnOrSector: Boolean(memberRow.only_assigned_or_sector),
        defaultDepartmentSlug: memberRow.default_department_slug || "triagem",
        departmentId: memberRow.department_id || null,
        whatsappInstanceId: memberRow.whatsapp_instance_id || null,
        maxConcurrentChats: effectiveMaxChats,
        maxConcurrentTickets: effectiveMaxTickets,
        isAttendanceAgent: memberRow.is_attendance_agent !== false,
      };

      const nextAgentPerms = Array.isArray(rawAgentPerms)
        ? [
            ...rawAgentPerms.filter((entry: any) => entry?.profileId !== profileId),
            permPatch,
          ]
        : {
            ...(rawAgentPerms && typeof rawAgentPerms === "object" ? rawAgentPerms : {}),
            [profileId]: {
              ...((rawAgentPerms && typeof rawAgentPerms === "object" ? rawAgentPerms[profileId] : null) || {}),
              ...permPatch,
            },
          };

      const nextGov = {
        ...currentGov,
        agentPermissions: nextAgentPerms,
      };

      await db
        .from("stores")
        .update({ settings: { ...currentSettings, whatsapp_governance: nextGov } })
        .eq("id", storeId);
    }
  } catch (err) {
    console.warn("[admin-team] Aviso ao sincronizar whatsapp_governance em stores.settings:", err);
  }
}

// ---------------------------------------------------------------------------
// Team Management (Equipe)
// ---------------------------------------------------------------------------

async function findAuthUserByEmail(
  db: any,
  normalizedEmail: string,
): Promise<{ id: string; email?: string | null } | null> {
  if (typeof db?.schema === "function") {
    try {
      const { data: authRow, error } = await db
        .schema("auth")
        .from("users")
        .select("id, email")
        .ilike("email", normalizedEmail)
        .maybeSingle();
      if (!error && authRow?.id) {
        return { id: authRow.id, email: authRow.email ?? null };
      }
    } catch {
      // Fallback para Auth Admin API quando o schema auth nao esta exposto ao PostgREST.
    }
  }

  if (typeof db?.auth?.admin?.listUsers !== "function") {
    return null;
  }

  const perPage = 200;
  let firstSeenPageSignature: string | null = null;
  for (let page = 1; page <= 25; page += 1) {
    const { data: listData, error } = await db.auth.admin.listUsers({ page, perPage });
    if (error) break;
    const users: any[] = listData?.users || [];
    if (users.length === 0) break;

    const match = users.find((u: any) => String(u?.email || "").toLowerCase().trim() === normalizedEmail);
    if (match?.id) {
      return { id: match.id, email: match.email ?? null };
    }

    const pageSignature = `${users.length}:${users[0]?.id || ""}:${users[users.length - 1]?.id || ""}`;
    if (firstSeenPageSignature && page > 1 && pageSignature === firstSeenPageSignature) {
      break;
    }
    if (page === 1) firstSeenPageSignature = pageSignature;
    if (users.length < perPage) break;
  }

  return null;
}

export async function _listTeamMembers(deps?: { db?: any; identity?: any }) {
  const db = deps?.db ?? getServerClient();
  const identity = deps?.identity ?? (await getServerIdentity());
  assertStoreAccess(identity, [...STAFF_MEMBER_ROLES]);

  const effectiveRole =
    (identity.memberships || []).find((m: any) => m.store_id === identity.store_id)?.role ||
    identity.role;
  const canReadFinancialContract = ["owner", "admin", "manager", "finance", "master", "platform_admin"].includes(
    effectiveRole,
  );

  const [membersRes, { data: departments }, { data: instances }, { data: storeRow }] =
    await Promise.all([
      db
        .from("workspace_members")
        .select(
          "id, profile_id, role, allowed_location_ids, created_at, department_id, default_department_slug, whatsapp_instance_id, is_attendance_agent, attendance_presence, max_concurrent_chats, max_concurrent_tickets, attendance_schedule, can_transfer_chats, can_close_chats, can_manage_whatsapp_qr, only_assigned_or_sector, contract_type, commission_percent, commission_enabled, include_in_goals, fee_bearer, can_view_unmasked_contacts, auto_deduct_supplies, profiles(id, full_name, avatar_url, phone)",
        )
        .eq("store_id", identity.store_id)
        .in("role", [...STAFF_MEMBER_ROLES])
        .order("created_at", { ascending: true })
        .then(async (res: any) => {
          if (res.error && /commission_enabled|include_in_goals|allowed_location_ids/i.test(res.error.message)) {
            return db
              .from("workspace_members")
              .select(
                "id, profile_id, role, created_at, department_id, default_department_slug, whatsapp_instance_id, is_attendance_agent, attendance_presence, max_concurrent_chats, max_concurrent_tickets, attendance_schedule, can_transfer_chats, can_close_chats, can_manage_whatsapp_qr, only_assigned_or_sector, contract_type, commission_percent, fee_bearer, can_view_unmasked_contacts, auto_deduct_supplies, profiles(id, full_name, avatar_url, phone)",
              )
              .eq("store_id", identity.store_id)
              .in("role", [...STAFF_MEMBER_ROLES])
              .order("created_at", { ascending: true });
          }
          return res;
        }),
      db
        .from("chat_departments")
        .select("id, name, slug, color")
        .eq("store_id", identity.store_id),
      db
        .from("whatsapp_channel_instances")
        .select("id, display_name, display_phone_number, status")
        .eq("store_id", identity.store_id),
      db
        .from("stores")
        .select("id, name, primary_niche_id, vertical_sku, settings")
        .eq("id", identity.store_id)
        .maybeSingle(),
    ]);

  const { data: members, error } = membersRes;
  if (error) throw error;

  const partnerLawEligible = storeRow ? isPartnerLawEligibleStore(storeRow) : false;
  const defaultContractType = partnerLawEligible ? "partner_law" : "clt";

  const deptById = new Map<string, any>((departments || []).map((d: any) => [d.id, d]));
  const deptBySlug = new Map<string, any>((departments || []).map((d: any) => [d.slug, d]));
  const instanceById = new Map<string, any>((instances || []).map((i: any) => [i.id, i]));

  const profiles =
    members?.map((m: any) => {
      const dept =
        (m.department_id ? deptById.get(m.department_id) : null) ||
        (m.default_department_slug ? deptBySlug.get(m.default_department_slug) : null) ||
        null;
      const waInst = m.whatsapp_instance_id ? instanceById.get(m.whatsapp_instance_id) || null : null;
      const resolvedContractType = canReadFinancialContract
        ? !partnerLawEligible && storeRow && (!m.contract_type || m.contract_type === "partner_law")
          ? "clt"
          : m.contract_type || defaultContractType
        : null;
      const govPerm = extractGovernanceAgentPermission(storeRow?.settings, m.profile_id);
      const effectiveMaxChats = resolveEffectiveConcurrencyLimit(
        m.max_concurrent_chats,
        govPerm?.maxConcurrentChats,
      );
      const effectiveMaxTickets = resolveEffectiveConcurrencyLimit(
        m.max_concurrent_tickets,
        govPerm?.maxConcurrentTickets,
      );
      return {
        id: m.profile_id,
        member_id: m.id || null,
        role: m.role,
        allowed_location_ids: Array.isArray(m.allowed_location_ids)
          ? m.allowed_location_ids
          : null,
        created_at: m.created_at,
        full_name: m.profiles?.full_name || "",
        avatar_url: m.profiles?.avatar_url || null,
        phone: m.profiles?.phone || null,
        department_id: m.department_id || dept?.id || null,
        default_department_slug: m.default_department_slug || dept?.slug || null,
        department: dept
          ? { id: dept.id, name: dept.name, slug: dept.slug, color: dept.color || null }
          : null,
        whatsapp_instance_id: m.whatsapp_instance_id || null,
        whatsapp_instance: waInst
          ? {
              id: waInst.id,
              display_name: waInst.display_name,
              display_phone_number: waInst.display_phone_number || null,
              status: waInst.status,
            }
          : null,
        is_attendance_agent: m.is_attendance_agent ?? true,
        attendance_presence: m.attendance_presence || "online",
        max_concurrent_chats: effectiveMaxChats,
        max_concurrent_tickets: effectiveMaxTickets,
        attendance_schedule: Array.isArray(m.attendance_schedule) ? m.attendance_schedule : [],
        can_transfer_chats: m.can_transfer_chats ?? true,
        can_close_chats: m.can_close_chats ?? true,
        can_manage_whatsapp_qr: m.can_manage_whatsapp_qr ?? false,
        only_assigned_or_sector: m.only_assigned_or_sector ?? false,
        contract_type: resolvedContractType,
        commission_percent: canReadFinancialContract
          ? (m.commission_percent ?? (partnerLawEligible ? 60 : 0))
          : null,
        commission_enabled: m.commission_enabled !== false,
        include_in_goals: m.include_in_goals !== false,
        fee_bearer: canReadFinancialContract ? m.fee_bearer || "proportional" : null,
        can_view_unmasked_contacts: m.can_view_unmasked_contacts ?? false,
        auto_deduct_supplies: canReadFinancialContract ? (m.auto_deduct_supplies ?? true) : null,
      };
    }) || [];

  if (profiles.length === 0) return [];

  const userIds = profiles.map((p: any) => p.id);
  const emailMap = new Map<string, string | null>();

  if (typeof db?.schema === "function") {
    try {
      const { data: authUsers, error: authError } = await db
        .schema("auth")
        .from("users")
        .select("id, email")
        .in("id", userIds);

      if (!authError && authUsers) {
        authUsers.forEach((u: any) => emailMap.set(u.id, u.email || null));
      }
    } catch {
      // Fallback para Auth Admin API por ID abaixo.
    }
  }

  if (emailMap.size === 0 && typeof db?.auth?.admin?.getUserById === "function") {
    try {
      await Promise.all(
        userIds.slice(0, 50).map(async (uid: string) => {
          const { data } = await db.auth.admin.getUserById(uid);
          if (data?.user?.email) {
            emailMap.set(uid, data.user.email);
          }
        }),
      );
    } catch (e) {
      console.error("[admin-team] Error fetching auth emails via admin API:", e);
    }
  }

  return profiles.map((p: any) => ({
    ...p,
    email: emailMap.get(p.id) || null,
  }));
}

export const listTeamMembers = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const data = await _listTeamMembers();
    return data;
  } catch (e) {
    if (e instanceof SupabaseUnconfiguredError) throw e;
    console.error("[admin-team] listTeamMembers error:", e);
    throw new Error("Erro ao listar equipe.");
  }
});

export async function _updateTeamMemberRole(input: {
 id: string;
 role: "owner" | "admin" | "manager" | "seller" | "cashier" | "finance" | "content" | "customer";
}) {
 const db = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 // Prevent owner from demoting themselves
 if (input.id === identity.id && input.role !== "owner" && identity.role === "owner") {
 throw new Error("O dono da loja não pode rebaixar a si mesmo.");
 }

 // Fetch target user's current profile first to apply business rules
 const { data: targetProfile, error: fetchError } = await db
 .from("workspace_members")
 .select("role")
 .eq("profile_id", input.id)
 .eq("store_id", identity.store_id)
 .single();

 if (fetchError || !targetProfile) {
 throw new Error("Membro da equipe não encontrado ou pertence a outra loja.");
 }

 // 1. Only owner can edit owner
 if (targetProfile.role === "owner" && identity.role !== "owner") {
 throw new Error("Apenas o proprietário pode alterar suas próprias permissões.");
 }

 // 2. Only owner can promote someone to owner
 if (input.role === "owner" && identity.role !== "owner") {
 throw new Error("Apenas o proprietário pode transferir a propriedade da loja.");
 }

 const { data, error } = await db
 .from("workspace_members")
 .update({ role: input.role })
 .eq("profile_id", input.id)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) throw error;
 return data;
}

export const updateTeamMemberRole = createServerFn({ method: "POST" })
 .validator(
 z.object({
 id: z.string().uuid(),
 role: z.enum(["owner", ...CANONICAL_INVITE_ROLES, "customer"]),
 }),
 )
 .handler(async ({ data: input }) => {
 try {
 const data = await _updateTeamMemberRole(input as any);
 return data;
 } catch (e: unknown) {
 console.error("[admin-team] updateTeamMemberRole error:", e);
 throw new Error(e instanceof Error ? e.message : "Erro.");
 }
 });

export async function _inviteTeamMember(
  input: z.infer<typeof inviteTeamMemberSchema>,
  deps?: { db?: any; identity?: any },
) {
  const db = deps?.db ?? getServerClient();
  const identity = deps?.identity ?? (await getServerIdentity());
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  // Prevent lower roles from creating higher privileged roles
  if (identity.role === "manager" && input.role === "admin") {
    throw new Error("Gerentes não podem convidar membros com cargo de Administrador.");
  }

  let targetUserId: string | null = null;
  const normalizedEmail = input.email.toLowerCase().trim();

  const resolvedLinks = await resolveAndValidateOperationalLinks(db, identity.store_id, {
    departmentId: input.departmentId,
    defaultDepartmentSlug: input.defaultDepartmentSlug,
    whatsappInstanceId: input.whatsappInstanceId,
  });

  const [{ data: storeRow }, { data: currentMembers }] = await Promise.all([
    db
      .from("stores")
      .select("id, name, slug, primary_niche_id, vertical_sku, is_platform_root, plan_tier, settings")
      .eq("id", identity.store_id)
      .single(),
    db
      .from("workspace_members")
      .select("profile_id")
      .eq("store_id", identity.store_id)
      .in("role", [...STAFF_MEMBER_ROLES]),
  ]);

  const activeMemberIds = new Set((currentMembers || []).map((m: any) => m.profile_id).filter(Boolean));
  if (storeRow) {
    const seatStatus = checkStoreStaffSeatLimit(storeRow, activeMemberIds.size);
    if (!seatStatus.allowed) {
      const existingUser = await findAuthUserByEmail(db, normalizedEmail);
      if (existingUser?.id && activeMemberIds.has(existingUser.id)) {
        targetUserId = existingUser.id;
      } else {
        assertStoreStaffSeatAvailable(storeRow, activeMemberIds.size);
      }
    }
  }

  const requestedPassword = input.initialPassword?.trim() || null;
  const effectiveInitialPassword =
    requestedPassword && requestedPassword.length >= 6
      ? requestedPassword
      : `Waesy#${crypto.randomUUID().slice(0, 12)}!`;
  let wasCreatedNewAuthUser = false;

  if (!targetUserId) {
    // 1. Tenta criar usuário novo já confirmado para acesso direto ao Workspace (sem conta civil)
    const { data: authData, error: authError } = await db.auth.admin.createUser({
      email: normalizedEmail,
      password: effectiveInitialPassword,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
        store_id: identity.store_id,
        role: input.role,
        is_staff_account: true,
      },
    });

    if (authError) {
      if (
        authError.message?.toLowerCase().includes("already") ||
        authError.message?.toLowerCase().includes("registered") ||
        authError.message?.toLowerCase().includes("exists")
      ) {
        // Localiza usuário já existente pelo e-mail com varredura paginada
        const existingUser = await findAuthUserByEmail(db, normalizedEmail);
        if (existingUser?.id) {
          targetUserId = existingUser.id;
        } else {
          throw new Error(`Erro ao localizar usuário existente: ${authError.message}`);
        }
      } else {
        throw new Error(`Erro ao registrar usuário: ${authError.message}`);
      }
    } else if (authData?.user?.id) {
      targetUserId = authData.user.id;
      wasCreatedNewAuthUser = true;
    }
  }

  if (!targetUserId) {
    throw new Error("Não foi possível identificar o usuário para vincular à equipe.");
  }

  if (storeRow) {
    assertStoreStaffSeatAvailable(storeRow, activeMemberIds.size, {
      isExistingStoreMember: activeMemberIds.has(targetUserId),
    });
  }

  // Se o gestor definiu explicitamente uma senha inicial para usuário que não pertence a outra loja, aplica no Auth Admin
  if (!wasCreatedNewAuthUser && requestedPassword && requestedPassword.length >= 6 && typeof db?.auth?.admin?.updateUserById === "function") {
    try {
      const { data: otherStoreLinks } = await db
        .from("workspace_members")
        .select("store_id")
        .eq("profile_id", targetUserId)
        .neq("store_id", identity.store_id);
      if (!Array.isArray(otherStoreLinks) || otherStoreLinks.length === 0) {
        await db.auth.admin.updateUserById(targetUserId, {
          password: requestedPassword,
          email_confirm: true,
        });
      }
    } catch (pwErr) {
      console.warn("[admin-team] Aviso ao aplicar senha inicial no usuário existente:", pwErr);
    }
  }

  // 2. Cria ou preenche apenas lacunas no perfil sem sobrescrever identidade global de outra loja
  const { data: existingProfile } = await db
    .from("profiles")
    .select("id, full_name, phone, approval_status")
    .eq("id", targetUserId)
    .maybeSingle();

  if (!existingProfile) {
    const profileUpsert: Record<string, any> = {
      id: targetUserId,
      full_name: input.fullName,
      approval_status: "approved",
    };
    if (input.phone !== undefined) {
      profileUpsert.phone = input.phone?.trim() || null;
    }
    await db.from("profiles").upsert(profileUpsert);
  } else {
    const profileFill: Record<string, any> = {};
    if (!String(existingProfile.full_name || "").trim() && input.fullName?.trim()) {
      profileFill.full_name = input.fullName.trim();
    }
    if (!existingProfile.phone && input.phone?.trim()) {
      profileFill.phone = input.phone.trim();
    }
    if (existingProfile.approval_status && existingProfile.approval_status !== "approved") {
      profileFill.approval_status = "approved";
    }
    if (Object.keys(profileFill).length > 0) {
      await db.from("profiles").update(profileFill).eq("id", targetUserId);
    }
  }

  const partnerLawEligible = storeRow ? isPartnerLawEligibleStore(storeRow) : false;
  const resolvedSegment = String(
    (storeRow?.settings as any)?.segment || storeRow?.primary_niche_id || "",
  )
    .trim()
    .toLowerCase();
  const isTourismStore =
    resolvedSegment === "tourism" || String(storeRow?.vertical_sku || "").toLowerCase().includes("turis");
  const resolvedContractType =
    input.contractType === "partner_law" && storeRow && !partnerLawEligible
      ? "clt"
      : input.contractType ?? (partnerLawEligible ? "partner_law" : "clt");

  const canonicalMaxChats: ConcurrencyLimitValue =
    input.maxConcurrentChats === undefined
      ? DEFAULT_CONCURRENCY_LIMIT
      : normalizeConcurrencyLimit(input.maxConcurrentChats);
  const canonicalMaxTickets: ConcurrencyLimitValue =
    input.maxConcurrentTickets === undefined
      ? DEFAULT_CONCURRENCY_LIMIT
      : normalizeConcurrencyLimit(input.maxConcurrentTickets);

  // 3. Insere ou atualiza vínculo completo no store_id da loja ativa
  const memberPayload: Record<string, any> = {
    profile_id: targetUserId,
    store_id: identity.store_id,
    role: input.role,
    department_id: resolvedLinks.departmentId ?? null,
    default_department_slug: resolvedLinks.defaultDepartmentSlug ?? null,
    whatsapp_instance_id: resolvedLinks.whatsappInstanceId ?? null,
    is_attendance_agent: input.isAttendanceAgent ?? true,
    attendance_presence: input.attendancePresence ?? "online",
    max_concurrent_chats: canonicalMaxChats,
    max_concurrent_tickets: canonicalMaxTickets,
    can_transfer_chats: input.canTransferChats ?? true,
    can_close_chats: input.canCloseChats ?? true,
    can_manage_whatsapp_qr: input.canManageWhatsappQr ?? false,
    only_assigned_or_sector: input.onlyAssignedOrSector ?? false,
    contract_type: resolvedContractType,
    commission_percent: input.commissionPercent ?? (isTourismStore ? 0 : partnerLawEligible ? 60 : 0),
    commission_enabled: input.commissionEnabled ?? true,
    include_in_goals: input.includeInGoals ?? true,
    fee_bearer: input.feeBearer ?? "proportional",
    can_view_unmasked_contacts: input.canViewUnmaskedContacts ?? false,
    auto_deduct_supplies: input.autoDeductSupplies ?? true,
    ...(input.allowedLocationIds !== undefined
      ? {
          allowed_location_ids:
            input.allowedLocationIds && input.allowedLocationIds.length > 0
              ? input.allowedLocationIds
              : null,
        }
      : {}),
  };

  let { data: savedMember, error: memberError } = await db
    .from("workspace_members")
    .upsert(memberPayload, { onConflict: "profile_id,store_id" })
    .select("*")
    .single();

  if (
    memberError &&
    (isLegacyConcurrencyConstraintOrColumnError(memberError) ||
      /commission_enabled|include_in_goals|allowed_location_ids/i.test(memberError.message))
  ) {
    const legacyBase = isLegacyConcurrencyConstraintOrColumnError(memberError)
      ? buildLegacySafeMemberConcurrencyPayload(memberPayload, memberError)
      : { ...memberPayload };
    delete (legacyBase as any).commission_enabled;
    delete (legacyBase as any).include_in_goals;
    if (/allowed_location_ids/i.test(memberError.message)) {
      delete (legacyBase as any).allowed_location_ids;
    }
    const retryRes = await db
      .from("workspace_members")
      .upsert(legacyBase, { onConflict: "profile_id,store_id" })
      .select("*")
      .single();
    savedMember = retryRes.data;
    memberError = retryRes.error;
  }

  if (memberError) {
    throw new Error(`Erro ao vincular membro à loja: ${memberError.message}`);
  }

  const normalizedSavedMember = {
    ...(savedMember || memberPayload),
    max_concurrent_chats: canonicalMaxChats,
    max_concurrent_tickets: canonicalMaxTickets,
  };

  await syncMemberAttendanceGovernanceAndDepartments(
    db,
    identity.store_id,
    targetUserId,
    normalizedSavedMember,
    resolvedLinks.departmentId !== undefined || resolvedLinks.defaultDepartmentSlug !== undefined,
    {
      maxConcurrentChats: canonicalMaxChats,
      maxConcurrentTickets: canonicalMaxTickets,
    },
  );

  return {
    status: "success" as const,
    profileId: targetUserId,
    member: normalizedSavedMember,
    email: normalizedEmail,
    initialPassword: wasCreatedNewAuthUser || Boolean(requestedPassword) ? effectiveInitialPassword : null,
    directAccessPath: `/painel?email=${encodeURIComponent(normalizedEmail)}&returnUrl=/workspace`,
  };
}

export const inviteTeamMember = createServerFn({ method: "POST" })
  .validator(inviteTeamMemberSchema)
  .handler(async ({ data: input }) => {
    try {
      return await _inviteTeamMember(input);
    } catch (e: unknown) {
      console.error("[admin-team] inviteTeamMember error:", e);
      throw new Error(e instanceof Error ? e.message : "Erro ao convidar membro.");
    }
  });

export async function _updateTeamMemberProfile(
  input: z.infer<typeof updateTeamMemberProfileSchema>,
  deps?: { db?: any; identity?: any },
) {
  const db = deps?.db ?? getServerClient();
  const identity = deps?.identity ?? (await getServerIdentity());
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const { data: targetMember, error: fetchError } = await db
    .from("workspace_members")
    .select("*")
    .eq("profile_id", input.profileId)
    .eq("store_id", identity.store_id)
    .maybeSingle();

  if (fetchError || !targetMember) {
    throw new Error("Membro da equipe não encontrado ou pertence a outra loja.");
  }

  if (targetMember.role === "owner" && identity.role !== "owner") {
    throw new Error("Apenas o proprietário principal pode alterar outro proprietário.");
  }

  if (input.role !== undefined) {
    if (input.role === "owner" && identity.role !== "owner") {
      throw new Error("Apenas o proprietário pode transferir a propriedade da loja.");
    }
    if (input.profileId === identity.id && input.role !== "owner" && identity.role === "owner") {
      throw new Error("O dono da loja não pode rebaixar a si mesmo.");
    }
    if (identity.role === "manager" && (input.role === "admin" || input.role === "owner")) {
      throw new Error("Gerentes não podem promover membros para Administrador ou Proprietário.");
    }
  }

  const [resolvedLinks, { data: storeRow }, { data: otherMemberships }] = await Promise.all([
    resolveAndValidateOperationalLinks(db, identity.store_id, {
      departmentId: input.departmentId,
      defaultDepartmentSlug: input.defaultDepartmentSlug,
      whatsappInstanceId: input.whatsappInstanceId,
    }),
    db
      .from("stores")
      .select("id, name, primary_niche_id, vertical_sku, settings")
      .eq("id", identity.store_id)
      .maybeSingle(),
    input.profileId === identity.id
      ? Promise.resolve({ data: [] as any[] })
      : db
          .from("workspace_members")
          .select("store_id")
          .eq("profile_id", input.profileId)
          .neq("store_id", identity.store_id),
  ]);

  const canMutateGlobalProfile =
    input.profileId === identity.id ||
    !Array.isArray(otherMemberships) ||
    otherMemberships.length === 0;

  if (canMutateGlobalProfile && (input.fullName !== undefined || input.phone !== undefined)) {
    const profilePatch: Record<string, any> = {};
    if (input.fullName !== undefined) profilePatch.full_name = input.fullName.trim();
    if (input.phone !== undefined) profilePatch.phone = input.phone?.trim() || null;
    const { error: profileErr } = await db
      .from("profiles")
      .update(profilePatch)
      .eq("id", input.profileId);
    if (profileErr) {
      throw new Error(`Erro ao atualizar dados pessoais: ${profileErr.message}`);
    }
  }

  const requestedNewPassword = input.newPassword?.trim() || null;
  let passwordUpdated = false;
  if (requestedNewPassword) {
    if (!canMutateGlobalProfile) {
      throw new Error(
        "Este colaborador também possui vínculo em outra empresa; a senha só pode ser alterada pelo próprio titular.",
      );
    }
    if (typeof db?.auth?.admin?.updateUserById === "function") {
      const { error: pwError } = await db.auth.admin.updateUserById(input.profileId, {
        password: requestedNewPassword,
        email_confirm: true,
      });
      if (pwError) {
        throw new Error(`Erro ao definir nova senha do colaborador: ${pwError.message}`);
      }
      passwordUpdated = true;
    }
  }

  const partnerLawEligible = storeRow ? isPartnerLawEligibleStore(storeRow) : true;
  const resolvedEditContractType =
    input.contractType === "partner_law" && storeRow && !partnerLawEligible
      ? "clt"
      : input.contractType;

  const memberPatch: Record<string, any> = {};
  if (input.role !== undefined) memberPatch.role = input.role;
  if (resolvedLinks.departmentId !== undefined) memberPatch.department_id = resolvedLinks.departmentId;
  if (resolvedLinks.defaultDepartmentSlug !== undefined) memberPatch.default_department_slug = resolvedLinks.defaultDepartmentSlug;
  if (resolvedLinks.whatsappInstanceId !== undefined) memberPatch.whatsapp_instance_id = resolvedLinks.whatsappInstanceId;
  if (input.isAttendanceAgent !== undefined) memberPatch.is_attendance_agent = input.isAttendanceAgent;
  if (input.attendancePresence !== undefined) memberPatch.attendance_presence = input.attendancePresence;
  const canonicalMaxChatsUpdate =
    input.maxConcurrentChats !== undefined
      ? normalizeConcurrencyLimit(input.maxConcurrentChats)
      : undefined;
  const canonicalMaxTicketsUpdate =
    input.maxConcurrentTickets !== undefined
      ? normalizeConcurrencyLimit(input.maxConcurrentTickets)
      : undefined;

  if (canonicalMaxChatsUpdate !== undefined) memberPatch.max_concurrent_chats = canonicalMaxChatsUpdate;
  if (canonicalMaxTicketsUpdate !== undefined) memberPatch.max_concurrent_tickets = canonicalMaxTicketsUpdate;
  if (input.attendanceSchedule !== undefined) memberPatch.attendance_schedule = input.attendanceSchedule;
  if (input.canTransferChats !== undefined) memberPatch.can_transfer_chats = input.canTransferChats;
  if (input.canCloseChats !== undefined) memberPatch.can_close_chats = input.canCloseChats;
  if (input.canManageWhatsappQr !== undefined) memberPatch.can_manage_whatsapp_qr = input.canManageWhatsappQr;
  if (input.onlyAssignedOrSector !== undefined) memberPatch.only_assigned_or_sector = input.onlyAssignedOrSector;
  if (resolvedEditContractType !== undefined) memberPatch.contract_type = resolvedEditContractType;
  if (input.commissionPercent !== undefined) memberPatch.commission_percent = input.commissionPercent;
  if (input.commissionEnabled !== undefined) memberPatch.commission_enabled = input.commissionEnabled;
  if (input.includeInGoals !== undefined) memberPatch.include_in_goals = input.includeInGoals;
  if (input.feeBearer !== undefined) memberPatch.fee_bearer = input.feeBearer;
  if (input.canViewUnmaskedContacts !== undefined) memberPatch.can_view_unmasked_contacts = input.canViewUnmaskedContacts;
  if (input.autoDeductSupplies !== undefined) memberPatch.auto_deduct_supplies = input.autoDeductSupplies;
  if (input.allowedLocationIds !== undefined) {
    memberPatch.allowed_location_ids =
      input.allowedLocationIds && input.allowedLocationIds.length > 0
        ? input.allowedLocationIds
        : null;
  }

  let updatedMember = targetMember;
  if (Object.keys(memberPatch).length > 0) {
    let { data, error: memberUpdateError } = await db
      .from("workspace_members")
      .update(memberPatch)
      .eq("profile_id", input.profileId)
      .eq("store_id", identity.store_id)
      .select("*")
      .single();

    if (
      memberUpdateError &&
      (isLegacyConcurrencyConstraintOrColumnError(memberUpdateError) ||
        /commission_enabled|include_in_goals|allowed_location_ids/i.test(memberUpdateError.message))
    ) {
      const legacyPatch = isLegacyConcurrencyConstraintOrColumnError(memberUpdateError)
        ? buildLegacySafeMemberConcurrencyPayload(memberPatch, memberUpdateError)
        : { ...memberPatch };
      delete (legacyPatch as any).commission_enabled;
      delete (legacyPatch as any).include_in_goals;
      if (/allowed_location_ids/i.test(memberUpdateError.message)) {
        delete (legacyPatch as any).allowed_location_ids;
      }
      if (Object.keys(legacyPatch).length > 0) {
        const retryRes = await db
          .from("workspace_members")
          .update(legacyPatch)
          .eq("profile_id", input.profileId)
          .eq("store_id", identity.store_id)
          .select("*")
          .single();
        data = retryRes.data;
        memberUpdateError = retryRes.error;
      } else {
        data = targetMember;
        memberUpdateError = null;
      }
    }

    if (!memberUpdateError && (input.commissionEnabled !== undefined || input.includeInGoals !== undefined)) {
      await db
        .from("agency_agent_commission_profiles")
        .update({
          ...(input.commissionEnabled !== undefined ? { is_commission_enabled: input.commissionEnabled } : {}),
          ...(input.includeInGoals !== undefined ? { include_in_team_goals: input.includeInGoals } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("store_id", identity.store_id)
        .eq("profile_id", input.profileId)
        .then(() => null, () => null);
    }

    if (memberUpdateError) {
      throw new Error(`Erro ao atualizar vínculos do colaborador: ${memberUpdateError.message}`);
    }
    updatedMember = {
      ...(data || { ...targetMember, ...memberPatch }),
      ...(canonicalMaxChatsUpdate !== undefined ? { max_concurrent_chats: canonicalMaxChatsUpdate } : {}),
      ...(canonicalMaxTicketsUpdate !== undefined ? { max_concurrent_tickets: canonicalMaxTicketsUpdate } : {}),
    };
  }

  await syncMemberAttendanceGovernanceAndDepartments(
    db,
    identity.store_id,
    input.profileId,
    updatedMember,
    resolvedLinks.departmentId !== undefined || resolvedLinks.defaultDepartmentSlug !== undefined,
    {
      ...(canonicalMaxChatsUpdate !== undefined ? { maxConcurrentChats: canonicalMaxChatsUpdate } : {}),
      ...(canonicalMaxTicketsUpdate !== undefined ? { maxConcurrentTickets: canonicalMaxTicketsUpdate } : {}),
    },
  );

  return { status: "success" as const, member: updatedMember, passwordUpdated };
}

export const updateTeamMemberProfile = createServerFn({ method: "POST" })
  .validator(updateTeamMemberProfileSchema)
  .handler(async ({ data: input }) => {
    try {
      return await _updateTeamMemberProfile(input);
    } catch (e: unknown) {
      console.error("[admin-team] updateTeamMemberProfile error:", e);
      throw new Error(e instanceof Error ? e.message : "Erro ao atualizar perfil da equipe.");
    }
  });

export async function _toggleAgentPresence(
  input: z.infer<typeof toggleAgentPresenceSchema>,
  deps?: { db?: any; identity?: any },
) {
  const db = deps?.db ?? getServerClient();
  const identity = deps?.identity ?? (await getServerIdentity());
  const targetStoreId = input.storeId || identity.store_id;
  assertStoreAccess(identity, [...STAFF_MEMBER_ROLES], targetStoreId);

  const targetProfileId = input.profileId || identity.id;
  if (targetProfileId !== identity.id) {
    assertStoreAccess(identity, ["owner", "admin", "manager"], targetStoreId);
  }

  const { data, error } = await db
    .from("workspace_members")
    .update({
      attendance_presence: input.presence,
      attendance_presence_updated_at: new Date().toISOString(),
    })
    .eq("store_id", targetStoreId)
    .eq("profile_id", targetProfileId)
    .select("profile_id, store_id, attendance_presence")
    .maybeSingle();

  if (error) {
    throw new Error(`Erro ao atualizar presença do atendente: ${error.message}`);
  }
  if (!data) {
    throw new Error("Colaborador não encontrado nesta loja.");
  }

  // Transbordo imediato quando o atendente entra em pausa/offline/ocupado
  if (input.presence === "away" || input.presence === "offline" || input.presence === "busy") {
    try {
      const { sweepIdleAttendanceOverflow } = await import(
        "@/services/attendance-routing-engine.server"
      );
      await sweepIdleAttendanceOverflow({ db, storeId: targetStoreId });
    } catch (overflowErr) {
      console.warn("[admin-team] Aviso no transbordo automático pós-presença:", overflowErr);
    }
  }

  return {
    status: "success" as const,
    profile_id: data.profile_id,
    attendance_presence: data.attendance_presence,
  };
}

export const toggleAgentPresence = createServerFn({ method: "POST" })
  .validator(toggleAgentPresenceSchema)
  .handler(async ({ data: input }) => {
    try {
      return await _toggleAgentPresence(input);
    } catch (e: unknown) {
      console.error("[admin-team] toggleAgentPresence error:", e);
      throw new Error(e instanceof Error ? e.message : "Erro ao atualizar presença.");
    }
  });

export async function _removeTeamMember(input: { profileId: string }) {
 const db = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin"]);

 if (input.profileId === identity.id) {
 throw new Error("Você não pode remover o seu próprio acesso da loja.");
 }

 // Verifica se o alvo é owner
 const { data: targetMember } = await db
 .from("workspace_members")
 .select("role")
 .eq("profile_id", input.profileId)
 .eq("store_id", identity.store_id)
 .maybeSingle();

 if (!targetMember) {
 throw new Error("Membro não encontrado nesta loja.");
 }

 if (targetMember.role === "owner" && identity.role !== "owner") {
 throw new Error("Apenas o proprietário principal pode remover outro proprietário.");
 }

 const { error } = await db
 .from("workspace_members")
 .delete()
 .eq("profile_id", input.profileId)
 .eq("store_id", identity.store_id);

 if (error) {
 throw new Error(`Erro ao revogar acesso: ${error.message}`);
 }

 return { status: "success" as const };
}

export const removeTeamMember = createServerFn({ method: "POST" })
 .validator(z.object({ profileId: z.string().uuid() }))
 .handler(async ({ data: input }) => {
 try {
 return await _removeTeamMember(input);
 } catch (e: unknown) {
 console.error("[admin-team] removeTeamMember error:", e);
 throw new Error(e instanceof Error ? e.message : "Erro ao remover membro.");
 }
 });

// ---------------------------------------------------------------------------
// External Contractors & Freelancers (Terceirizados & Parceiros Externos)
// ---------------------------------------------------------------------------

export const listContractors = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "finance"]);

  const { data, error } = await db
    .from("event_contractors")
    .select("*")
    .eq("store_id", identity.store_id)
    .order("name", { ascending: true });

  if (error) throw new Error("Erro ao listar terceirizados: " + error.message);
  return data || [];
});

export const upsertContractor = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(2, "Nome é obrigatório"),
      serviceCategory: z.enum([
        "seguranca",
        "limpeza",
        "buffet",
        "som_iluminacao",
        "fotografia",
        "cenografia",
        "brigadistas",
        "atendimento",
        "outro",
      ]).default("outro"),
      documentNumber: contractorDocumentSchema.optional().nullable(),
      contactPhone: z.string().optional().nullable(),
      contactEmail: z.string().optional().nullable(),
      hourlyRateCents: z.number().int().min(0).default(0),
      fixedFeeCents: z.number().int().min(0).default(0),
      pixKey: z.string().optional().nullable(),
      status: z.enum(["active", "inactive", "blocked"]).default("active"),
      notes: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const payload: any = {
      store_id: identity.store_id,
      name: data.name.trim(),
      service_category: data.serviceCategory,
      document_number: data.documentNumber?.trim() || null,
      contact_phone: data.contactPhone?.trim() || null,
      contact_email: data.contactEmail?.trim() || null,
      hourly_rate_cents: data.hourlyRateCents,
      fixed_fee_cents: data.fixedFeeCents,
      pix_key: data.pixKey?.trim() || null,
      status: data.status,
      metadata: data.notes ? { notes: data.notes.trim() } : {},
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("event_contractors")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select()
        .single();
      if (error) throw new Error("Erro ao atualizar terceirizado: " + error.message);
      return updated;
    } else {
      const { data: created, error } = await db
        .from("event_contractors")
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error("Erro ao cadastrar terceirizado: " + error.message);
      return created;
    }
  });

export const deleteContractor = createServerFn({ method: "POST" })
  .validator(z.object({ contractorId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);

    const { error } = await db
      .from("event_contractors")
      .delete()
      .eq("id", data.contractorId)
      .eq("store_id", identity.store_id);

    if (error) throw new Error("Erro ao remover terceirizado: " + error.message);
    return { success: true };
  });
