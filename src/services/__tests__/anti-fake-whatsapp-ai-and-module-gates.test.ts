import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  isWhatsAppInstanceTrulyConnected,
  getStoreConnectedWhatsAppInstance,
  requireStoreConnectedWhatsApp,
} from "@/lib/whatsapp/whatsapp-connection-ssot.server";
import { requireStoreModuleAccess } from "@/lib/auth-guards.server";
import {
  extractLeadDossierFromThreadServer,
  buildMultiNicheCopilotContextAndReply,
} from "@/services/omnichannel-ai-copilot.server";
import { parseTravelIntentDeterministically } from "@/lib/travel/travel-intent-parser";

function createInMemoryDb(tables: Record<string, any[]>) {
  const from = (tableName: string) => {
    const state = {
      filters: [] as Array<(r: any) => boolean>,
      limitCount: null as number | null,
      updatePayload: null as Record<string, any> | null,
    };

    const applyFilters = () => {
      let rows = [...(tables[tableName] || [])];
      for (const fn of state.filters) rows = rows.filter(fn);
      if (state.limitCount != null) rows = rows.slice(0, state.limitCount);
      return rows;
    };

    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        state.filters.push((r) => r?.[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        state.filters.push((r) => r?.[col] !== val);
        return chain;
      },
      in: (col: string, vals: any[]) => {
        state.filters.push((r) => vals.includes(r?.[col]));
        return chain;
      },
      or: (clause: string) => {
        const parts = clause.split(",").map((p) => p.trim());
        state.filters.push((r) =>
          parts.some((p) => {
            const [c, op, v] = p.split(".");
            if (op === "eq") return String(r?.[c] ?? "") === v;
            return false;
          }),
        );
        return chain;
      },
      order: () => chain,
      limit: (n: number) => {
        state.limitCount = n;
        return chain;
      },
      update: (payload: Record<string, any>) => {
        state.updatePayload = payload;
        return chain;
      },
      maybeSingle: async () => {
        const rows = applyFilters();
        return { data: rows[0] || null, error: null };
      },
      single: async () => {
        const rows = applyFilters();
        return { data: rows[0] || null, error: rows[0] ? null : { message: "not_found" } };
      },
      then: (resolve: any, reject?: any) => {
        try {
          const rows = applyFilters();
          if (state.updatePayload) {
            for (const row of rows) Object.assign(row, state.updatePayload);
          }
          resolve({ data: rows, error: null });
        } catch (err) {
          if (reject) reject(err);
        }
      },
    };
    return chain;
  };
  return { from, tables };
}

describe("Anti-Fake SSOT: WhatsApp Connection, Module Gates & Omnichannel AI Honesty", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. SSOT real de conexão WhatsApp (whatsapp-connection-ssot.server.ts)", () => {
    it("rejeita is_active=true quando status é pending, disconnected, degraded, error, draft ou revoked", () => {
      for (const badStatus of ["draft", "pending", "disconnected", "degraded", "error", "revoked", "disabled"]) {
        expect(
          isWhatsAppInstanceTrulyConnected({
            id: "inst-1",
            provider: "evolution_api",
            is_active: true,
            status: badStatus,
            public_config: {},
          }),
        ).toBe(false);
      }
    });

    it("rejeita status=connected quando session_revoked=true ou diagnostic_state degradado", () => {
      expect(
        isWhatsAppInstanceTrulyConnected({
          id: "inst-1",
          provider: "evolution_api",
          is_active: true,
          status: "connected",
          public_config: { session_revoked: true },
        }),
      ).toBe(false);

      expect(
        isWhatsAppInstanceTrulyConnected({
          id: "inst-1",
          provider: "evolution_api",
          is_active: true,
          status: "connected",
          public_config: { diagnostic_state: "gateway_unreachable" },
        }),
      ).toBe(false);
    });

    it("rejeita meta_cloud_api sem phone_number_id e aprova apenas instância verdadeiramente conectada", () => {
      expect(
        isWhatsAppInstanceTrulyConnected({
          id: "inst-meta",
          provider: "meta_cloud_api",
          is_active: true,
          status: "connected",
          phone_number_id: "",
        }),
      ).toBe(false);

      expect(
        isWhatsAppInstanceTrulyConnected({
          id: "inst-ok",
          provider: "evolution_api",
          is_active: true,
          status: "connected",
          public_config: { session_revoked: false, diagnostic_state: "healthy" },
        }),
      ).toBe(true);
    });

    it("requireStoreConnectedWhatsApp lança erro explícito quando loja não possui instância conectada", async () => {
      const dbEmpty = createInMemoryDb({ whatsapp_channel_instances: [] });
      await expect(requireStoreConnectedWhatsApp(dbEmpty, "store-1")).rejects.toThrow(/Nenhum WhatsApp está conectado/i);

      const dbPending = createInMemoryDb({
        whatsapp_channel_instances: [
          {
            id: "inst-p",
            store_id: "store-1",
            display_name: "WhatsApp Principal",
            provider: "evolution_api",
            is_active: true,
            status: "pending",
            public_config: {},
          },
        ],
      });
      const res = await getStoreConnectedWhatsAppInstance(dbPending, "store-1");
      expect(res.connected).toBe(false);
      expect(res.status).toBe("pending");
      await expect(requireStoreConnectedWhatsApp(dbPending, "store-1")).rejects.toThrow(/aguardando leitura do QR Code/i);
    });
  });

  describe("2. Gate real de módulos (requireStoreModuleAccess)", () => {
    it("bloqueia loja no plano free sem módulo module_omnichannel_whatsapp ou module_ai_copilot_voice", async () => {
      const db = createInMemoryDb({
        stores: [
          {
            id: "store-free",
            name: "Agência Free",
            slug: "agencia-free",
            is_platform_root: false,
            plan_tier: "free",
            subscription_tier: "free",
            subscription_status: "active",
            enabled_modules: [],
            settings: {},
          },
        ],
      });
      const staffIdentity = {
        id: "user-1",
        role: "owner",
        store_id: "store-free",
        memberships: [{ store_id: "store-free", role: "owner" }],
      };

      await expect(
        requireStoreModuleAccess("module_omnichannel_whatsapp", "store-free", { db, identity: staffIdentity }),
      ).rejects.toThrow(/não está ativo no plano atual/i);

      await expect(
        requireStoreModuleAccess("module_ai_copilot_voice", "store-free", { db, identity: staffIdentity }),
      ).rejects.toThrow(/não está ativo no plano atual/i);
    });

    it("bloqueia até Admin Master quando o módulo foi explicitamente desativado em settings.disabled_modules", async () => {
      const db = createInMemoryDb({
        stores: [
          {
            id: "store-off",
            name: "Agência Sem WA",
            slug: "agencia-sem-wa",
            is_platform_root: true,
            plan_tier: "enterprise",
            subscription_tier: "enterprise",
            subscription_status: "active",
            enabled_modules: ["module_omnichannel_whatsapp"],
            settings: { disabled_modules: ["module_omnichannel_whatsapp"] },
          },
        ],
      });
      const masterIdentity = { id: "master-1", role: "platform_admin", isPlatformAdmin: true, store_id: "store-off" };

      await expect(
        requireStoreModuleAccess("module_omnichannel_whatsapp", "store-off", { db, identity: masterIdentity }),
      ).rejects.toThrow(/está desativado para esta empresa/i);
    });

    it("libera loja enterprise com módulo ativo e assinatura regular", async () => {
      const db = createInMemoryDb({
        stores: [
          {
            id: "store-ent",
            name: "Agência Enterprise",
            slug: "agencia-enterprise",
            is_platform_root: false,
            plan_tier: "enterprise",
            subscription_tier: "enterprise",
            subscription_status: "active",
            enabled_modules: ["module_omnichannel_whatsapp", "module_ai_copilot_voice"],
            settings: {},
          },
        ],
      });
      const staffIdentity = {
        id: "user-2",
        role: "owner",
        store_id: "store-ent",
        memberships: [{ store_id: "store-ent", role: "owner" }],
      };
      const res = await requireStoreModuleAccess("module_omnichannel_whatsapp", "store-ent", {
        db,
        identity: staffIdentity,
      });
      expect(res.moduleActive).toBe(true);
    });
  });

  describe("3. Auto-preenchimento do WhatsApp sem mentira (extractLeadDossierFromThreadServer)", () => {
    it("falha explicitamente quando WhatsApp não está conectado (requireConnectedWhatsApp: true)", async () => {
      const db = createInMemoryDb({
        whatsapp_channel_instances: [],
        leads_crm: [{ id: "lead-1", store_id: "store-1", full_name: "Eduardo", phone: "49999999999", destination: "Porto Seguro" }],
        chat_threads: [],
        chat_messages: [],
        stores: [{ id: "store-1", name: "Excelência Tour", primary_niche_id: "tourism", settings: {} }],
      });

      await expect(
        extractLeadDossierFromThreadServer({
          db,
          storeId: "store-1",
          leadId: "lead-1",
          requireConnectedWhatsApp: true,
        }),
      ).rejects.toThrow(/Nenhum WhatsApp está conectado/i);
    });

    it("falha explicitamente quando não existe conversa WhatsApp vinculada ao lead", async () => {
      const db = createInMemoryDb({
        whatsapp_channel_instances: [
          { id: "wa-1", store_id: "store-1", provider: "evolution_api", is_active: true, status: "connected", public_config: {} },
        ],
        leads_crm: [{ id: "lead-1", store_id: "store-1", full_name: "Eduardo", phone: "49999999999", destination: "Porto Seguro" }],
        chat_threads: [],
        chat_messages: [],
        stores: [{ id: "store-1", name: "Excelência Tour", primary_niche_id: "tourism", settings: {} }],
      });

      await expect(
        extractLeadDossierFromThreadServer({
          db,
          storeId: "store-1",
          leadId: "lead-1",
          requireConnectedWhatsApp: true,
        }),
      ).rejects.toThrow(/Nenhuma conversa de WhatsApp vinculada/i);
    });

    it("falha explicitamente quando a conversa existe mas tem 0 mensagens", async () => {
      const db = createInMemoryDb({
        whatsapp_channel_instances: [
          { id: "wa-1", store_id: "store-1", provider: "evolution_api", is_active: true, status: "connected", public_config: {} },
        ],
        leads_crm: [{ id: "lead-1", store_id: "store-1", full_name: "Eduardo", phone: "+5549999999999" }],
        chat_threads: [{ id: "th-1", store_id: "store-1", lead_id: "lead-1", primary_phone_e164: "+5549999999999", metadata: {} }],
        chat_messages: [],
        stores: [{ id: "store-1", name: "Excelência Tour", primary_niche_id: "tourism", settings: {} }],
      });

      await expect(
        extractLeadDossierFromThreadServer({
          db,
          storeId: "store-1",
          leadId: "lead-1",
          requireConnectedWhatsApp: true,
        }),
      ).rejects.toThrow(/não possui mensagens registradas/i);
    });

    it("falha em buildMultiNicheCopilotContextAndReply quando thread não existe ou está vazia sem instrução", async () => {
      const db = createInMemoryDb({
        stores: [{ id: "store-1", name: "Excelência Tour", primary_niche_id: "tourism", settings: {} }],
        chat_threads: [{ id: "th-empty", store_id: "store-1", metadata: {} }],
        chat_messages: [],
      });

      await expect(
        buildMultiNicheCopilotContextAndReply({ db, storeId: "store-1", threadId: "th-empty" }),
      ).rejects.toThrow(/não possui mensagens/i);

      await expect(
        buildMultiNicheCopilotContextAndReply({ db, storeId: "store-1", threadId: "th-missing" }),
      ).rejects.toThrow(/Conversa não encontrada/i);
    });
  });

  describe("4. Honesty checks em Parser Determinístico e Dossiê CRM", () => {
    it("parseTravelIntentDeterministically retorna confidenceScore 0 quando nenhum campo útil é extraído", () => {
      const empty = parseTravelIntentDeterministically("olá bom dia tudo bem");
      expect(empty.confidenceScore).toBe(0);
    });

    it("TourismPipeCardDossier não contém prova forense LGPD fabricada nem fake score 70/100 ou visto padrão EUA", () => {
      const dossierPath = path.resolve(
        process.cwd(),
        "src/components/tourism/crm/TourismPipeCardDossier.tsx",
      );
      const src = fs.readFileSync(dossierPath, "utf8");
      expect(src).not.toContain("177.136.241.112");
      expect(src).not.toContain("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
      expect(src).not.toContain("ds160_ties_analysis?.tiesScore || 70");
      expect(src).not.toContain("B1/B2 Turismo e Negócios");
      expect(src).toContain("checkStoreWhatsAppStatus");
      expect(src).toContain("formatWhatsAppWaMePhone");
    });

    it("SeoGeoOptimizationPanel não contém setTimeout fingindo IA e whatsapp-corporate-travel-tools não escreve em whatsapp_outbox_queue", () => {
      const seoSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/seo/SeoGeoOptimizationPanel.tsx"),
        "utf8",
      );
      expect(seoSrc).not.toContain("Otimizar Metatags com IA");
      expect(seoSrc).not.toContain("setTimeout(");

      const corpToolsSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/services/whatsapp-corporate-travel-tools.server.ts"),
        "utf8",
      );
      expect(corpToolsSrc).not.toContain("whatsapp_outbox_queue");
      expect(corpToolsSrc).toContain("requireStoreConnectedWhatsApp");
    });
  });
});
