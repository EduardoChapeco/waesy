import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, STAFF_ROLES } from "@/lib/server-access";

export {
  updateThreadAiHandoffMode,
  updateThreadAiAgentConfig,
  generateTourismAiCopilotReply,
  generateSmartContextualAiReply,
  getStoreAiAutomationConfigFn,
  saveStoreAiAutomationConfigFn,
  runConversationVitalityAiAudit,
} from "../chat.functions";

export const getWhatsAppOutboxHealthFn = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id;
    if (!storeId) {
      return {
        workerStatus: "unknown" as const,
        lastSeenAt: null,
        pendingCount: 0,
        failedCount: 0,
        deadLetterCount: 0,
        isHealthy: true,
      };
    }
    assertStoreAccess(identity, STAFF_ROLES, storeId);
    const db = getServerClient();
    const { getWhatsAppOutboxHeartbeat } = await import("../whatsapp-outbox.worker");
    return getWhatsAppOutboxHeartbeat(db, storeId);
  });
