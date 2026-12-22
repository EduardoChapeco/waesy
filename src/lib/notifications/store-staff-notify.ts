import type { SupabaseClient } from "@supabase/supabase-js";

export interface NotifyStoreStaffInput {
  db: SupabaseClient<any, "public", any>;
  storeId: string;
  type: "order" | "new_lead" | "interaction" | "system";
  title: string;
  message: string;
  linkUrl?: string | null;
  authorName?: string | null;
}

/**
 * Notifica dono e membros ativos da loja na tabela `notifications` (alimenta NotificationBell em tempo real).
 * Nunca propaga exceção para não bloquear o fluxo transacional principal.
 */
export async function notifyStoreStaff({
  db,
  storeId,
  type,
  title,
  message,
  linkUrl = null,
  authorName = null,
}: NotifyStoreStaffInput): Promise<void> {
  if (!storeId) return;
  try {
    const recipientIds = new Set<string>();

    const { data: memberRows } = await db
      .from("workspace_members")
      .select("user_id, profile_id")
      .eq("store_id", storeId)
      .neq("role", "customer");

    if (Array.isArray(memberRows)) {
      for (const m of memberRows) {
        const uid = m?.user_id || m?.profile_id;
        if (uid) recipientIds.add(String(uid));
      }
    }

    if (recipientIds.size === 0) return;

    const rows = Array.from(recipientIds).map((userId) => ({
      user_id: userId,
      store_id: storeId,
      type,
      title,
      message,
      link_url: linkUrl,
      author_name: authorName,
      is_read: false,
    }));

    const { error } = await db.from("notifications").insert(rows);
    if (error) {
      console.warn("[notifyStoreStaff] Falha ao inserir notificações:", error.message);
    }
  } catch (err: any) {
    console.warn("[notifyStoreStaff] Exceção ignorada:", err?.message || err);
  }
}
