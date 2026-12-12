import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";

export const GenerateStaffMagicLinkSchema = z.object({
  storeId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional().nullable(),
  roomId: z.string().uuid().optional().nullable(),
  email: z.string().email("E-mail inválido"),
  phone: z.string().max(40).optional().nullable(),
  fullName: z.string().min(2, "Nome obrigatório").max(160),
  role: z
    .enum([
      "admin",
      "manager",
      "seller",
      "cashier",
      "finance",
      "stock",
      "content",
      "support",
      "partner_professional",
      "courier",
    ])
    .default("seller"),
  expiresInHours: z.number().int().min(1).max(720).default(72),
  maxUses: z.number().int().min(1).max(10).default(1),
});

export type GenerateStaffMagicLinkInput = z.infer<typeof GenerateStaffMagicLinkSchema>;

export async function hashMagicToken(rawToken: string): Promise<string> {
  const encoded = new TextEncoder().encode(rawToken);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateCryptoMagicToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function _generateStaffMagicLink(
  input: GenerateStaffMagicLinkInput,
  deps?: { db?: any; identity?: any },
) {
  const db = deps?.db ?? getServerClient();
  const identity = deps?.identity ?? (await getServerIdentity());
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const targetStoreId = input.storeId || identity.store_id;
  if (!targetStoreId || (targetStoreId !== identity.store_id && !identity.isPlatformAdmin)) {
    throw new Error("Acesso negado: escopo de loja divergente para geração de Magic Link.");
  }

  if (identity.role === "manager" && input.role === "admin") {
    throw new Error("Gerentes não podem emitir Magic Link com cargo de Administrador.");
  }

  const rawToken = generateCryptoMagicToken();
  const tokenHash = await hashMagicToken(rawToken);
  const expiresAt = new Date(Date.now() + (input.expiresInHours || 72) * 3600 * 1000).toISOString();

  const { data: inserted, error } = await db
    .from("staff_magic_links")
    .insert({
      store_id: targetStoreId,
      employee_id: input.employeeId || null,
      room_id: input.roomId || null,
      email: input.email.trim().toLowerCase(),
      phone: input.phone?.trim() || null,
      full_name: input.fullName.trim(),
      role: input.role,
      token_hash: tokenHash,
      expires_at: expiresAt,
      max_uses: input.maxUses || 1,
      use_count: 0,
      created_by: identity.id || null,
    })
    .select("id, store_id, email, full_name, role, expires_at, max_uses, created_at")
    .single();

  if (error || !inserted) {
    throw new Error("Erro ao gerar Magic Link de colaborador: " + (error?.message || "falha desconhecida"));
  }

  return {
    id: inserted.id as string,
    storeId: targetStoreId,
    email: inserted.email as string,
    fullName: inserted.full_name as string,
    role: inserted.role as string,
    expiresAt: inserted.expires_at as string,
    token: rawToken,
    magicLinkUrl: `/entrar?staffToken=${encodeURIComponent(rawToken)}&storeId=${encodeURIComponent(targetStoreId)}`,
  };
}

export async function _revokeStaffMagicLink(
  input: { id: string; storeId?: string },
  deps?: { db?: any; identity?: any },
) {
  const db = deps?.db ?? getServerClient();
  const identity = deps?.identity ?? (await getServerIdentity());
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const targetStoreId = input.storeId || identity.store_id;
  if (!targetStoreId || (targetStoreId !== identity.store_id && !identity.isPlatformAdmin)) {
    throw new Error("Acesso negado ao revogar Magic Link de outra loja.");
  }

  const { data, error } = await db
    .from("staff_magic_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", input.id)
    .eq("store_id", targetStoreId)
    .is("revoked_at", null)
    .select("id, revoked_at")
    .maybeSingle();

  if (error) {
    throw new Error("Erro ao revogar Magic Link: " + error.message);
  }
  if (!data) {
    throw new Error("Magic Link não encontrado nesta loja ou já revogado.");
  }
  return { success: true, id: data.id as string, revokedAt: data.revoked_at as string };
}

export async function _validateAndConsumeStaffMagicLink(
  input: { token: string; expectedStoreId?: string },
  deps?: { db?: any; now?: Date },
) {
  const rawToken = (input.token || "").trim();
  if (rawToken.length < 32) {
    throw new Error("Token de acesso inválido.");
  }

  const db = deps?.db ?? getServerClient();
  const tokenHash = await hashMagicToken(rawToken);
  const nowMs = (deps?.now ?? new Date()).getTime();

  const { data: linkRow, error } = await db
    .from("staff_magic_links")
    .select("id, store_id, employee_id, room_id, email, phone, full_name, role, expires_at, max_uses, use_count, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !linkRow) {
    throw new Error("Magic Link não encontrado ou inválido.");
  }

  if (input.expectedStoreId && linkRow.store_id !== input.expectedStoreId) {
    throw new Error("Magic Link pertence a outra empresa (violação de escopo multi-tenant).");
  }

  if (linkRow.revoked_at) {
    throw new Error("Este Magic Link foi revogado pelo gestor.");
  }

  if (new Date(linkRow.expires_at).getTime() <= nowMs) {
    throw new Error("Este Magic Link expirou. Solicite um novo link ao gestor.");
  }

  if ((linkRow.use_count ?? 0) >= (linkRow.max_uses ?? 1)) {
    throw new Error("Este Magic Link já atingiu o limite de utilizações.");
  }

  const nextUseCount = (linkRow.use_count ?? 0) + 1;
  const nowIso = new Date(nowMs).toISOString();

  const { error: updateErr } = await db
    .from("staff_magic_links")
    .update({
      use_count: nextUseCount,
      used_at: nowIso,
    })
    .eq("id", linkRow.id)
    .eq("store_id", linkRow.store_id);

  if (updateErr) {
    throw new Error("Erro ao registrar uso do Magic Link: " + updateErr.message);
  }

  return {
    valid: true as const,
    id: linkRow.id as string,
    storeId: linkRow.store_id as string,
    employeeId: (linkRow.employee_id as string | null) || null,
    roomId: (linkRow.room_id as string | null) || null,
    email: linkRow.email as string,
    phone: (linkRow.phone as string | null) || null,
    fullName: linkRow.full_name as string,
    role: linkRow.role as string,
  };
}

export const generateStaffMagicLink = createServerFn({ method: "POST" })
  .validator(GenerateStaffMagicLinkSchema)
  .handler(async ({ data }) => _generateStaffMagicLink(data));

export const revokeStaffMagicLink = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), storeId: z.string().uuid().optional() }))
  .handler(async ({ data }) => _revokeStaffMagicLink(data));

export const listStaffMagicLinks = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);

  const { data, error } = await db
    .from("staff_magic_links")
    .select("id, store_id, employee_id, room_id, email, phone, full_name, role, expires_at, max_uses, use_count, used_at, revoked_at, created_at")
    .eq("store_id", identity.store_id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    throw new Error("Erro ao listar Magic Links: " + error.message);
  }
  return data || [];
});

export const consumeStaffMagicLink = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(32), expectedStoreId: z.string().uuid().optional() }))
  .handler(async ({ data }) => _validateAndConsumeStaffMagicLink(data));

export const redeemStaffMagicLinkForAuthenticatedUser = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(32), expectedStoreId: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const { getSSRClient } = await import("@/lib/supabase");
    const { clearIdentityCache } = await import("@/lib/server-access");
    const { setCookie } = await import("@tanstack/react-start/server");

    const ssr = await getSSRClient();
    const { data: authData } = await ssr.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) {
      throw new Error("Autentique-se para ativar seu Magic Link de colaborador.");
    }

    const db = getServerClient();
    const consumed = await _validateAndConsumeStaffMagicLink(
      { token: data.token, expectedStoreId: data.expectedStoreId },
      { db },
    );

    const { data: existingProfile } = await db
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    if (!existingProfile) {
      await db.from("profiles").insert({
        id: userId,
        full_name: consumed.fullName,
        role: consumed.role,
      });
    }

    const { error: memberErr } = await db.from("workspace_members").upsert(
      {
        profile_id: userId,
        user_id: userId,
        store_id: consumed.storeId,
        role: consumed.role,
        is_active: true,
      },
      { onConflict: "profile_id,store_id" },
    );

    if (memberErr) {
      throw new Error("Erro ao vincular colaborador à empresa: " + memberErr.message);
    }

    if (consumed.employeeId) {
      await db
        .from("employees")
        .update({ profile_id: userId })
        .eq("id", consumed.employeeId)
        .eq("store_id", consumed.storeId);
    }

    await clearIdentityCache().catch(() => {});

    const isProd = process.env.NODE_ENV === "production";
    const cookieOpts = {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax" as const,
      secure: isProd,
    };
    setCookie("waesy_active_context", "store", cookieOpts);
    setCookie("waesy_active_tenant", consumed.storeId, cookieOpts);
    setCookie("waesy_store_id", consumed.storeId, cookieOpts);

    return {
      success: true,
      storeId: consumed.storeId,
      role: consumed.role,
      fullName: consumed.fullName,
    };
  });
