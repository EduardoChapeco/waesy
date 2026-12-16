/**
 * travel-regulatory-reminders.server.ts — Motor Idempotente de Lembretes de Taxas, Escalas & Vistos
 * Executado pelo cron diário (/api/cron/ai-scheduled-tasks).
 */

export interface RegulatoryReminderTickResult {
  tripsScanned: number;
  remindersTriggered: number;
  itemsMarked: number;
}

export async function processUpcomingRegulatoryDeadlinesTick(
  db: any,
  options?: { daysAhead?: number; reminderWindowDays?: number; now?: Date },
): Promise<RegulatoryReminderTickResult> {
  const now = options?.now || new Date();
  const daysAhead = options?.daysAhead ?? 30;
  const reminderWindowDays = options?.reminderWindowDays ?? 3;

  const todayIso = now.toISOString().slice(0, 10);
  const horizonIso = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dueCutoffIso = new Date(now.getTime() + reminderWindowDays * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const { data: trips, error } = await db
    .from("tourism_trips")
    .select("id, store_id, trip_number, client_name, client_whatsapp, destination_city, title, travel_start_date, portal_content, status")
    .neq("status", "cancelled")
    .gte("travel_start_date", todayIso)
    .lte("travel_start_date", horizonIso)
    .limit(50);

  if (error || !Array.isArray(trips)) {
    return { tripsScanned: 0, remindersTriggered: 0, itemsMarked: 0 };
  }

  let remindersTriggered = 0;
  let itemsMarked = 0;

  for (const trip of trips as any[]) {
    const portal = trip.portal_content && typeof trip.portal_content === "object" ? trip.portal_content : null;
    if (!portal) continue;

    const fees = Array.isArray(portal.extra_fees) ? portal.extra_fees : [];
    const procs = Array.isArray(portal.required_procedures) ? portal.required_procedures : [];
    const dueTitles: string[] = [];

    const nextFees = fees.map((f: any) => {
      if (f?.status === "paid") return f;
      const dl = f?.due_date ? String(f.due_date).slice(0, 10) : null;
      if (dl && dl <= dueCutoffIso && f?.last_reminded_at !== todayIso) {
        dueTitles.push(`${f.title} (Prazo: ${dl})`);
        itemsMarked++;
        return { ...f, last_reminded_at: todayIso };
      }
      return f;
    });

    const nextProcs = procs.map((p: any) => {
      if (p?.status === "concluido") return p;
      const dl = p?.deadline ? String(p.deadline).slice(0, 10) : null;
      if (dl && dl <= dueCutoffIso && p?.last_reminded_at !== todayIso) {
        dueTitles.push(`${p.title} (Prazo: ${dl})`);
        itemsMarked++;
        return { ...p, last_reminded_at: todayIso };
      }
      return p;
    });

    if (dueTitles.length === 0) continue;

    await db
      .from("tourism_trips")
      .update({
        portal_content: {
          ...portal,
          extra_fees: nextFees,
          required_procedures: nextProcs,
        },
        updated_at: now.toISOString(),
      })
      .eq("id", trip.id)
      .eq("store_id", trip.store_id);

    remindersTriggered++;
  }

  // Varredura multi-nicho de Ordens de Serviço (service_orders) com entrega próxima
  try {
    const { data: serviceOrders } = await db
      .from("service_orders")
      .select("id, store_id, client_name, equipment_name, estimated_delivery_at, inspection_checklist, status")
      .not("status", "in", '("delivered","cancelled")')
      .gte("estimated_delivery_at", todayIso)
      .lte("estimated_delivery_at", dueCutoffIso)
      .limit(50);

    if (Array.isArray(serviceOrders)) {
      for (const os of serviceOrders as any[]) {
        const checklist = Array.isArray(os.inspection_checklist) ? os.inspection_checklist : [];
        let changed = false;
        const nextChecklist = checklist.map((c: any) => {
          if (!c?.ok && c?.last_reminded_at !== todayIso) {
            changed = true;
            itemsMarked++;
            return { ...c, last_reminded_at: todayIso };
          }
          return c;
        });
        if (changed) {
          await db
            .from("service_orders")
            .update({ inspection_checklist: nextChecklist, updated_at: now.toISOString() })
            .eq("id", os.id)
            .eq("store_id", os.store_id);
          remindersTriggered++;
        }
      }
    }
  } catch {
    // não-bloqueante para ambientes sem service_orders
  }

  return {
    tripsScanned: trips.length,
    remindersTriggered,
    itemsMarked,
  };
}
