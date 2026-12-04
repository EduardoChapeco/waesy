import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CANONICAL_HARD_REFRESH_CONFIRM_PHRASE,
  isValidHardRefreshConfirmText,
  normalizeHardRefreshConfirmText,
} from "@/lib/hard-refresh-utils";

const {
  mockGetServerIdentity,
  mockClearIdentityCache,
  mockRpc,
  mockFrom,
  mockLogSystemError,
  mockLogAuditAction,
} = vi.hoisted(() => ({
  mockGetServerIdentity: vi.fn(),
  mockClearIdentityCache: vi.fn(),
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
  mockLogSystemError: vi.fn(),
  mockLogAuditAction: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: () => chain,
      inputValidator: () => chain,
      handler: (fn: any) => fn,
    };
    return chain;
  },
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    rpc: mockRpc,
    from: mockFrom,
  }),
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/identity-core")>(
    "@/lib/identity-core",
  );
  return {
    ...actual,
    getServerIdentity: mockGetServerIdentity,
    clearIdentityCache: mockClearIdentityCache,
    requireAdmin: vi.fn(),
  };
});

vi.mock("@/lib/logger", () => ({
  logSystemError: mockLogSystemError,
}));

vi.mock("@/services/audit.functions", () => ({
  logAuditAction: mockLogAuditAction,
}));

import { _executeHardRefresh, _getHardRefreshPreview } from "@/services/store.functions";

const STORE_ID = "a125c626-d853-4746-8308-a87e931d8675";
const ACTOR_ID = "d59f2eb4-b08b-4aad-88e9-9827b8eb176d";

describe("SPEC-20261204-HARD-REFRESH-SYSTEM-RESET-E2E", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockImplementation(() => ({
      delete: () => ({
        eq: vi.fn().mockResolvedValue({ count: 0, error: null }),
      }),
    }));
    mockLogAuditAction.mockResolvedValue(undefined);
  });

  describe("1. Normalização da frase de confirmação (EARS-HR-02)", () => {
    it("aceita frase canônica com acento, minúsculas e espaços extras", () => {
      expect(normalizeHardRefreshConfirmText("  confirmar   exclusão total  ")).toBe(
        CANONICAL_HARD_REFRESH_CONFIRM_PHRASE,
      );
      expect(isValidHardRefreshConfirmText("CONFIRMAR EXCLUSÃO TOTAL")).toBe(true);
      expect(isValidHardRefreshConfirmText("CONFIRMAR EXCLUSAO TOTAL")).toBe(true);
      expect(isValidHardRefreshConfirmText("confirmar exclusão total")).toBe(true);
    });

    it("rejeita frases parciais ou vazias", () => {
      expect(isValidHardRefreshConfirmText("")).toBe(false);
      expect(isValidHardRefreshConfirmText("CONFIRMAR")).toBe(false);
      expect(isValidHardRefreshConfirmText("CONFIRMAR EXCLUSAO")).toBe(false);
    });
  });

  describe("2. Contrato BFF _executeHardRefresh — Positivo, Negativo e Anti-Fake (EARS-HR-01..06)", () => {
    it("executa RPC com parâmetros normalizados para proprietário (incluindo store_owner/proprietario)", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: ACTOR_ID,
        role: "store_owner",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "store_owner" }],
      });
      mockRpc.mockResolvedValue({
        data: {
          success: true,
          status: "success",
          store_id: STORE_ID,
          message: "Hard Refresh concluido com sucesso (1312 registros removidos).",
          total_rows_deleted: 1312,
          deleted_counts: {
            whatsapp_provider_webhook_events: 1234,
            whatsapp_contact_identities: 61,
            travel_quotes: 8,
            travel_quote_sessions: 8,
            travel_timeline_events: 1,
          },
          stats: {
            orders: 0,
            leads: 0,
            customers: 0,
            trips: 0,
            proposals: 0,
            quotes: 8,
            tasks: 0,
            chat_threads: 0,
            whatsapp_records: 1295,
            contracts: 0,
            financial: 0,
            products: 0,
            total_rows_deleted: 1312,
          },
        },
        error: null,
      });

      const res = await _executeHardRefresh({
        confirmText: "  CONFIRMAR EXCLUSÃO TOTAL ",
        storeId: STORE_ID,
        includeCatalog: false,
        includeWhatsappMetadata: true,
      });

      expect(mockRpc).toHaveBeenCalledWith("execute_hard_refresh", {
        p_confirm_text: "CONFIRMAR EXCLUSAO TOTAL",
        p_store_id: STORE_ID,
        p_actor_id: ACTOR_ID,
        p_include_catalog: false,
        p_include_whatsapp_metadata: true,
      });
      expect(res.success).toBe(true);
      expect(res.total_rows_deleted).toBe(1312);
      expect(res.stats.whatsapp_records).toBe(1295);
      expect(res.stats.quotes).toBe(8);
      expect(mockLogAuditAction).toHaveBeenCalledTimes(1);
      expect(mockClearIdentityCache).toHaveBeenCalledWith(ACTOR_ID);
    });

    it("permite platform_admin operar em storeId explícito sem bloqueio indevido", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: ACTOR_ID,
        role: "platform_admin",
        isPlatformAdmin: true,
        store_id: null,
        memberships: [],
      });
      mockRpc.mockResolvedValue({
        data: {
          success: true,
          status: "success",
          store_id: STORE_ID,
          total_rows_deleted: 5,
          deleted_counts: { leads_crm: 5 },
          stats: { leads: 5, total_rows_deleted: 5 },
        },
        error: null,
      });

      const res = await _executeHardRefresh({
        confirmText: "CONFIRMAR EXCLUSAO TOTAL",
        storeId: STORE_ID,
        includeCatalog: true,
        includeWhatsappMetadata: true,
      });

      expect(mockRpc).toHaveBeenCalledWith(
        "execute_hard_refresh",
        expect.objectContaining({
          p_store_id: STORE_ID,
          p_include_catalog: true,
        }),
      );
      expect(res.total_rows_deleted).toBe(5);
    });

    it("bloqueia usuários sem papel de proprietário (ex.: seller/customer)", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: ACTOR_ID,
        role: "seller",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "seller" }],
      });

      await expect(
        _executeHardRefresh({
          confirmText: "CONFIRMAR EXCLUSAO TOTAL",
          storeId: STORE_ID,
          includeCatalog: false,
          includeWhatsappMetadata: true,
        }),
      ).rejects.toThrow(/Unauthorized/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejeita frase incorreta antes de chamar o banco", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: ACTOR_ID,
        role: "owner",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "owner" }],
      });

      await expect(
        _executeHardRefresh({
          confirmText: "ZERAR TUDO",
          storeId: STORE_ID,
          includeCatalog: false,
          includeWhatsappMetadata: true,
        }),
      ).rejects.toThrow(/Frase de segurança incorreta/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("ANTI-FAKE: propaga erro real da RPC (ex.: 42703/23503), registra em system_error_logs e NUNCA devolve sucesso fictício", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: ACTOR_ID,
        role: "owner",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "owner" }],
      });
      mockRpc.mockResolvedValue({
        data: null,
        error: {
          code: "23503",
          message:
            'update or delete on table "orders" violates foreign key constraint "payments_order_id_fkey"',
          details: 'Key (id)=(...) is still referenced from table "payments".',
        },
      });

      await expect(
        _executeHardRefresh({
          confirmText: "CONFIRMAR EXCLUSAO TOTAL",
          storeId: STORE_ID,
          includeCatalog: false,
          includeWhatsappMetadata: true,
        }),
      ).rejects.toThrow(/23503.*payments_order_id_fkey/);

      expect(mockLogSystemError).toHaveBeenCalledWith(
        expect.objectContaining({
          route: "store.executeHardRefresh",
          contractName: "executeHardRefresh",
          severity: "critical",
        }),
      );
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("reporta offload_warnings de forma transparente quando o nó secundário falha", async () => {
      mockGetServerIdentity.mockResolvedValue({
        id: ACTOR_ID,
        role: "owner",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "owner" }],
      });
      mockRpc.mockResolvedValue({
        data: {
          success: true,
          status: "success",
          store_id: STORE_ID,
          total_rows_deleted: 10,
          deleted_counts: { leads_crm: 10 },
          stats: { leads: 10, total_rows_deleted: 10 },
        },
        error: null,
      });
      mockFrom.mockImplementation((tbl: string) => ({
        delete: () => ({
          eq: vi.fn().mockResolvedValue(
            tbl === "pixel_dispatch_log"
              ? { count: null, error: { message: "offload timeout" } }
              : { count: 2, error: null },
          ),
        }),
      }));

      const res = await _executeHardRefresh({
        confirmText: "CONFIRMAR EXCLUSAO TOTAL",
        storeId: STORE_ID,
        includeCatalog: false,
        includeWhatsappMetadata: true,
      });

      expect(res.offload_warnings).toEqual(["pixel_dispatch_log: offload timeout"]);
      expect(res.stats.offload_rows_deleted).toBe(14);
      expect(res.total_rows_deleted).toBe(24);
    });

    it("_getHardRefreshPreview agrega contagens reais e sinaliza elegibilidade por papel (owner vs seller)", async () => {
      const tableCounts: Record<string, number> = {
        whatsapp_provider_webhook_events: 1234,
        whatsapp_contact_identities: 61,
        travel_quotes: 8,
        travel_quote_sessions: 8,
        categories: 6,
      };
      mockFrom.mockImplementation((tbl: string) => ({
        select: () => ({
          eq: vi.fn().mockResolvedValue({ count: tableCounts[tbl] ?? 0, error: null }),
        }),
      }));

      mockGetServerIdentity.mockResolvedValueOnce({
        id: ACTOR_ID,
        role: "owner",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "owner" }],
      });
      const ownerPreview = await _getHardRefreshPreview({ storeId: STORE_ID });
      expect(ownerPreview.can_execute).toBe(true);
      expect(ownerPreview.counts.whatsapp_records).toBe(1295);
      expect(ownerPreview.counts.quotes).toBe(16);
      expect(ownerPreview.total_operational).toBe(1311);
      expect(ownerPreview.total_catalog).toBe(6);

      mockGetServerIdentity.mockResolvedValueOnce({
        id: ACTOR_ID,
        role: "seller",
        store_id: STORE_ID,
        memberships: [{ store_id: STORE_ID, role: "seller" }],
      });
      const sellerPreview = await _getHardRefreshPreview({ storeId: STORE_ID });
      expect(sellerPreview.can_execute).toBe(false);
    });
  });

  describe("3. Auditoria Estática da Migration 20270721000000 e Contratos de UI", () => {
    const root = process.cwd();
    const migrationSql = fs.readFileSync(
      path.join(
        root,
        "supabase/migrations/20270721000000_fix_execute_hard_refresh_complete_tenant_wipe.sql",
      ),
      "utf8",
    );

    it("remove definitivamente referência inexistente a stores.owner_id (bug SQL 42703)", () => {
      const executableSql = migrationSql
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n");
      expect(executableSql).not.toMatch(/\bs\.owner_id\b/i);
      expect(executableSql).not.toMatch(/\bstores\.owner_id\b/i);
    });

    it("mantém ordem topológica estrita contra violações FK (23503) e não tenta deletar ledgers imutáveis", () => {
      const idxOf = (tbl: string) => {
        const idx = migrationSql.indexOf(`'${tbl}'`);
        expect(idx, `Tabela '${tbl}' ausente na migration`).toBeGreaterThan(-1);
        return idx;
      };

      // Filhos NO ACTION / RESTRICT antes de seus pais
      expect(idxOf("commercial_invoices")).toBeLessThan(idxOf("contracts"));
      expect(idxOf("commercial_invoices")).toBeLessThan(idxOf("customers_crm"));
      expect(idxOf("commercial_invoices")).toBeLessThan(idxOf("leads_crm"));
      expect(idxOf("commercial_invoices")).toBeLessThan(idxOf("orders"));
      expect(idxOf("payments")).toBeLessThan(idxOf("orders"));
      expect(idxOf("gift_cards")).toBeLessThan(idxOf("exchanges"));
      expect(idxOf("exchanges")).toBeLessThan(idxOf("orders"));
      expect(idxOf("wms_picking_sessions")).toBeLessThan(idxOf("orders"));
      expect(idxOf("rma_requests")).toBeLessThan(idxOf("orders"));
      expect(idxOf("travel_commission_allocations")).toBeLessThan(idxOf("travel_sales"));
      expect(idxOf("travel_sale_payments")).toBeLessThan(idxOf("travel_sales"));
      expect(idxOf("travel_sales")).toBeLessThan(idxOf("travel_proposals"));
      expect(idxOf("travel_sales")).toBeLessThan(idxOf("travel_proposal_acceptances"));
      expect(idxOf("inventory_adjustments_log")).toBeLessThan(idxOf("products"));
      expect(idxOf("booking_appointments")).toBeLessThan(idxOf("booking_resources"));

      // Auto-FK reversal_of_id quebrada antes de deletar group_tour_cash_ledger
      expect(migrationSql).toContain("SET reversal_of_id = NULL");

      // Tabelas operacionais reais antes deixadas para trás
      expect(migrationSql).toContain("'workspace_tasks'");
      expect(migrationSql).toContain("'travel_quotes'");
      expect(migrationSql).toContain("public.travel_quote_sessions");
      expect(migrationSql).toContain("'whatsapp_provider_webhook_events'");
      expect(migrationSql).toContain("'whatsapp_contact_identities'");
      expect(migrationSql).toContain("'whatsapp_groups_directory'");
      expect(migrationSql).toContain("'whatsapp_group_membership_events'");
      expect(migrationSql).toContain("'group_click_sessions'");
      expect(migrationSql).toContain("'store_ad_daily_metrics'");
      expect(migrationSql).toContain("'meta_audience_sync_logs'");
      expect(migrationSql).toContain("'pwa_telemetry'");
      expect(migrationSql).toContain("public.notifications");
      expect(migrationSql).toContain("'chat_thread_routing_events'");
      expect(migrationSql).toContain("'ad_attribution_touchpoints'");
      expect(migrationSql).toContain("'corporate_email_threads'");

      // Red Team: p_actor_id restrito estritamente a service_role/postgres
      expect(migrationSql).toContain("COALESCE(auth.role(), '') = 'service_role'");

      // Preserva ledgers imutáveis (compliance) e conexões WhatsApp
      expect(migrationSql).not.toContain("'financial_immutable_ledger'");
      expect(migrationSql).not.toContain("'token_ledger_transactions'");
      expect(migrationSql).not.toContain("'transaction_certificates'");
      expect(migrationSql).not.toContain("'travel_commission_audit'");
      expect(migrationSql).not.toContain("'whatsapp_channel_instances'");
    });

    it("UI de Configurações e WhatsApp purgam cache local do chat e não possuem fallback silencioso no BFF", () => {
      const storeFnSrc = fs.readFileSync(
        path.join(root, "src/services/store.functions.ts"),
        "utf8",
      );
      expect(storeFnSrc).not.toContain("HardRefreshRPCFallback");

      const configRouteSrc = fs.readFileSync(
        path.join(root, "src/routes/workspace.configuracoes.index.tsx"),
        "utf8",
      );
      expect(configRouteSrc).toContain("isValidHardRefreshConfirmText");
      expect(configRouteSrc).toContain("clearAllChatClientCache()");
      expect(configRouteSrc).toContain("activeQueryClient.clear?.()");
      expect(configRouteSrc).toContain("storeId: store?.id || undefined");
      expect(configRouteSrc).toContain("getHardRefreshPreview");
      expect(configRouteSrc).toContain('aria-describedby="hard-refresh-confirm-hint"');
      expect(configRouteSrc).toContain('role="alert"');

      const waRouteSrc = fs.readFileSync(
        path.join(root, "src/routes/workspace.atendimento.whatsapp.tsx"),
        "utf8",
      );
      expect(waRouteSrc).toContain("clearAllChatClientCache()");
    });
  });
});
