import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { isPlatformAdminIdentity } from "@/lib/identity-core";

export interface SystemOnboardingStep {
  id: string;
  title: string;
  description: string | null;
  media_url: string | null;
  media_type: "image" | "video";
  step_order: number;
}

export const getSystemOnboardingSteps = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  
  if (!identity?.id) return { show: false, steps: [] };

  try {
    // Check if user already completed it
    const { data: profile } = await db
      .from("profiles")
      .select("onboarding_completed_at")
      .eq("id", identity.id)
      .single();

    if (profile?.onboarding_completed_at) {
      return { show: false, steps: [] };
    }

    // Fetch active steps
    const { data: steps, error } = await db
      .from("system_onboarding_steps")
      .select("id, title, description, media_url, media_type, step_order")
      .eq("is_active", true)
      .order("step_order", { ascending: true });

    if (error || !steps || steps.length === 0) {
      return { show: false, steps: [] };
    }

    return { show: true, steps: steps as SystemOnboardingStep[] };
  } catch (err) {
    console.error("[getSystemOnboardingSteps] Error:", err);
    return { show: false, steps: [] };
  }
});

export const completeSystemOnboarding = createServerFn({ method: "POST" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  
  if (!identity?.id) throw new Error("Não autorizado");

  try {
    const { error } = await db
      .from("profiles")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("id", identity.id);
    if (error) throw error;
    return true;
  } catch (err: any) {
    throw new Error(err?.message || "Erro ao concluir onboarding");
  }
});

/**
 * Lista todos os passos cadastrados para o Admin Master gerenciar.
 */
export const listAllSystemOnboardingSteps = createServerFn({ method: "GET" }).handler(async (): Promise<SystemOnboardingStep[]> => {
  const db = getServerClient();
  const identity = await getServerIdentity();

  const isPlatformAdmin = isPlatformAdminIdentity(identity);

  if (!isPlatformAdmin) {
    return [];
  }

  try {
    const { data: steps, error } = await db
      .from("system_onboarding_steps")
      .select("id, title, description, media_url, media_type, step_order, is_active")
      .order("step_order", { ascending: true });

    if (error || !steps) return [];
    return steps as SystemOnboardingStep[];
  } catch (err) {
    console.error("[listAllSystemOnboardingSteps] Erro ao listar passos:", err);
    return [];
  }
});

/**
 * Salva ou atualiza um passo de onboarding pelo Admin Master.
 */
export const saveSystemOnboardingStep = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      title: z.string().trim().min(1),
      description: z.string().optional().nullable(),
      media_url: z.string().optional().nullable(),
      media_type: z.enum(["image", "video"]).optional(),
      step_order: z.number().int().optional(),
      is_active: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();

    const isPlatformAdmin = isPlatformAdminIdentity(identity);

    if (!isPlatformAdmin) {
      throw new Error("Apenas administradores master podem gerenciar os passos de onboarding.");
    }

    const payload = {
      title: data.title.trim(),
      description: data.description?.trim() || null,
      media_url: data.media_url?.trim() || null,
      media_type: data.media_type || "image",
      step_order: data.step_order ?? 0,
      is_active: data.is_active ?? true,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await db
        .from("system_onboarding_steps")
        .update(payload)
        .eq("id", data.id)
        .select()
        .single();
      if (error) throw new Error(`Falha ao atualizar passo: ${error.message}`);
      return updated;
    } else {
      const { data: inserted, error } = await db
        .from("system_onboarding_steps")
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error(`Falha ao criar passo: ${error.message}`);
      return inserted;
    }
  });

/**
 * Remove um passo de onboarding pelo Admin Master.
 */
export const deleteSystemOnboardingStep = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();

    const isPlatformAdmin = isPlatformAdminIdentity(identity);

    if (!isPlatformAdmin) {
      throw new Error("Apenas administradores master podem remover passos de onboarding.");
    }

    const { error } = await db
      .from("system_onboarding_steps")
      .delete()
      .eq("id", data.id);

    if (error) throw new Error(`Falha ao remover passo: ${error.message}`);
    return true;
  });

export interface B2bOnboardingLeadCardDTO {
  id: string;
  launch_lead_id: string | null;
  store_id: string | null;
  company_name: string;
  responsible_name: string;
  whatsapp: string | null;
  email: string | null;
  cnpj: string | null;
  city: string | null;
  niche: string | null;
  plan_tier: string;
  pipeline_stage:
    | "lead_captured"
    | "workspace_created"
    | "onboarding_in_progress"
    | "onboarding_completed"
    | "paid_subscriber"
    | "lost";
  onboarding_progress: number;
  estimated_mrr_cents: number;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  has_meta_click: boolean;
  has_google_click: boolean;
  follow_up_at: string | null;
  notes: string | null;
  created_at: string;
}

export const listB2bOnboardingKanbanLeads = createServerFn({ method: "GET" }).handler(async () => {
  const db = getServerClient();
  const identity = await getServerIdentity();
  if (!isPlatformAdminIdentity(identity)) {
    return {
      cards: [] as B2bOnboardingLeadCardDTO[],
      kpis: {
        totalLeads: 0,
        workspacesCreated: 0,
        activated100: 0,
        paidSubscribers: 0,
        attributedCount: 0,
        estimatedMrrCents: 0,
      },
    };
  }

  const [{ data: rawLeads }, { data: rawStores }] = await Promise.all([
    db.from("launch_leads").select("*").order("created_at", { ascending: false }).limit(200),
    db
      .from("stores")
      .select("id, name, slug, phone, email, cnpj, city, state, primary_niche_id, plan_tier, subscription_tier, settings, created_at")
      .neq("slug", "waesy-root")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const storesById = new Map<string, any>();
  for (const s of rawStores || []) {
    storesById.set(s.id, s);
  }

  const seenStoreIds = new Set<string>();
  const cards: B2bOnboardingLeadCardDTO[] = [];

  for (const l of (rawLeads || []) as any[]) {
    const linkedStore = l.store_id ? storesById.get(l.store_id) : null;
    if (l.store_id) seenStoreIds.add(l.store_id);
    const stSettings = ((linkedStore?.settings as Record<string, any>) || {});
    const progress =
      typeof stSettings.onboarding_progress === "number"
        ? stSettings.onboarding_progress
        : Number(l.onboarding_progress || 0);
    const tier = String(linkedStore?.subscription_tier || linkedStore?.plan_tier || l.plan_tier || "free");
    const isPaid = ["starter", "professional", "pro", "enterprise", "max"].includes(tier.toLowerCase());

    let stage: B2bOnboardingLeadCardDTO["pipeline_stage"] =
      l.pipeline_stage ||
      (l.metadata?.pipeline_stage as any) ||
      (l.status === "converted"
        ? "paid_subscriber"
        : l.store_id
          ? progress >= 100
            ? "onboarding_completed"
            : progress >= 25
              ? "onboarding_in_progress"
              : "workspace_created"
          : "lead_captured");

    if (isPaid && stage !== "lost") stage = "paid_subscriber";
    else if (progress >= 100 && stage !== "paid_subscriber" && stage !== "lost") stage = "onboarding_completed";

    const attrSnap =
      l.attribution_snapshot && typeof l.attribution_snapshot === "object"
        ? l.attribution_snapshot
        : l.metadata?.attribution || {};

    cards.push({
      id: l.id,
      launch_lead_id: l.id,
      store_id: l.store_id || null,
      company_name: linkedStore?.name || l.company_name || l.name || "Empresa",
      responsible_name: l.name || linkedStore?.name || "Responsável",
      whatsapp: l.whatsapp || linkedStore?.phone || null,
      email: l.email || linkedStore?.email || null,
      cnpj: l.cnpj || linkedStore?.cnpj || null,
      city: l.city || (linkedStore?.city ? `${linkedStore.city}${linkedStore.state ? ` - ${linkedStore.state}` : ""}` : null),
      niche: l.niche || linkedStore?.primary_niche_id || stSettings.niche || null,
      plan_tier: tier,
      pipeline_stage: stage,
      onboarding_progress: progress,
      estimated_mrr_cents: Number(l.estimated_mrr_cents || (isPaid ? 19700 : 0)),
      utm_source: l.utm_source || attrSnap.utmSource || attrSnap.utm_source || null,
      utm_medium: l.utm_medium || attrSnap.utmMedium || attrSnap.utm_medium || null,
      utm_campaign: l.utm_campaign || attrSnap.utmCampaign || attrSnap.utm_campaign || null,
      has_meta_click: Boolean(l.fbclid || l.fbc || l.fbp || attrSnap.fbclid || attrSnap.fbc),
      has_google_click: Boolean(l.gclid || l.gbraid || l.wbraid || attrSnap.gclid || attrSnap.gbraid || attrSnap.wbraid),
      follow_up_at: l.follow_up_at || null,
      notes: l.notes || null,
      created_at: l.created_at,
    });
  }

  for (const s of rawStores || []) {
    if (seenStoreIds.has(s.id)) continue;
    const stSettings = ((s.settings as Record<string, any>) || {});
    const progress = typeof stSettings.onboarding_progress === "number" ? stSettings.onboarding_progress : 0;
    const tier = String(s.subscription_tier || s.plan_tier || stSettings.subscription_tier || "free");
    const isPaid = ["starter", "professional", "pro", "enterprise", "max"].includes(tier.toLowerCase());
    const stage: B2bOnboardingLeadCardDTO["pipeline_stage"] = isPaid
      ? "paid_subscriber"
      : progress >= 100
        ? "onboarding_completed"
        : progress >= 25
          ? "onboarding_in_progress"
          : "workspace_created";

    cards.push({
      id: `store_${s.id}`,
      launch_lead_id: null,
      store_id: s.id,
      company_name: s.name || "Empresa",
      responsible_name: stSettings.trade_name || s.name || "Titular",
      whatsapp: s.phone || null,
      email: s.email || null,
      cnpj: s.cnpj || null,
      city: s.city ? `${s.city}${s.state ? ` - ${s.state}` : ""}` : null,
      niche: s.primary_niche_id || stSettings.niche || null,
      plan_tier: tier,
      pipeline_stage: stage,
      onboarding_progress: progress,
      estimated_mrr_cents: isPaid ? 19700 : 0,
      utm_source: stSettings.utm_source || null,
      utm_medium: stSettings.utm_medium || null,
      utm_campaign: stSettings.utm_campaign || null,
      has_meta_click: Boolean(stSettings.fbclid || stSettings.fbc),
      has_google_click: Boolean(stSettings.gclid),
      follow_up_at: null,
      notes: null,
      created_at: s.created_at,
    });
  }

  const kpis = {
    totalLeads: cards.length,
    workspacesCreated: cards.filter((c) => c.store_id !== null || c.pipeline_stage !== "lead_captured").length,
    activated100: cards.filter((c) => c.onboarding_progress >= 100 || c.pipeline_stage === "onboarding_completed" || c.pipeline_stage === "paid_subscriber").length,
    paidSubscribers: cards.filter((c) => c.pipeline_stage === "paid_subscriber").length,
    attributedCount: cards.filter((c) => Boolean(c.utm_source || c.utm_campaign || c.has_meta_click || c.has_google_click)).length,
    estimatedMrrCents: cards
      .filter((c) => c.pipeline_stage === "paid_subscriber")
      .reduce((sum, c) => sum + (c.estimated_mrr_cents || 0), 0),
  };

  return { cards, kpis };
});

export const moveB2bOnboardingKanbanLead = createServerFn({ method: "POST" })
  .validator(
    (d: {
      launchLeadId?: string | null;
      storeId?: string | null;
      companyName?: string;
      whatsapp?: string | null;
      email?: string | null;
      toStage:
        | "lead_captured"
        | "workspace_created"
        | "onboarding_in_progress"
        | "onboarding_completed"
        | "paid_subscriber"
        | "lost";
      estimatedMrrCents?: number;
      followUpAt?: string | null;
      notes?: string | null;
    }) => d,
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await getServerIdentity();
    if (!isPlatformAdminIdentity(identity)) {
      throw new Error("Apenas administradores master podem mover empresas no Kanban B2B.");
    }

    const { syncB2bOnboardingFunnelEvent } = await import("./marketing-credentials.server");
    const syncRes = await syncB2bOnboardingFunnelEvent({
      db,
      stage: data.toStage,
      launchLeadId: data.launchLeadId || null,
      storeId: data.storeId || null,
      companyName: data.companyName || "Empresa",
      name: data.companyName || "Empresa",
      whatsapp: data.whatsapp || null,
      email: data.email || null,
      estimatedMrrCents: data.estimatedMrrCents,
    });

    const targetLeadId = syncRes.launchLeadId || data.launchLeadId;
    if (targetLeadId && (data.followUpAt !== undefined || data.notes !== undefined)) {
      await db
        .from("launch_leads")
        .update({
          pipeline_stage: data.toStage,
          ...(data.followUpAt !== undefined ? { follow_up_at: data.followUpAt } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetLeadId)
        .then(() => null, () => null);
    } else if (targetLeadId) {
      await db
        .from("launch_leads")
        .update({
          pipeline_stage: data.toStage,
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetLeadId)
        .then(() => null, () => null);
    }

    return { success: true, launchLeadId: targetLeadId, stage: data.toStage };
  });
