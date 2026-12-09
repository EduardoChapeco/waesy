import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { assertStoreAccess, STAFF_ROLES, type ServerIdentity } from "@/lib/identity-core";
import { KDSOrderCard } from "@/components/pos/kds-order-card";
import { ListingFiscalSection } from "@/components/ad-engine/editor/sections/listing-fiscal-section";

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("SPEC-20261203-ALL-MODULES-ORPHAN-RESCUE-E2E — Ondas A–F", () => {
  describe("Onda A — CRM (REG-14), Chat Tags (REG-19), Suporte (REG-20) & Chat Commerce (REG-21)", () => {
    it("wires archiveLead, listArchivedLeads, deduplicateAndLinkLead, getLeadStats and TravelLeadQualificationSheet in workspace.crm.tsx", () => {
      const src = readRepoFile("src/routes/workspace.crm.tsx");
      expect(src).toContain("archiveLead");
      expect(src).toContain("listArchivedLeads");
      expect(src).toContain("deduplicateAndLinkLead");
      expect(src).toContain("getLeadStats");
      expect(src).toContain("TravelLeadQualificationSheet");
    });

    it("mounts ChatThreadTagsDialog and ChatCommerceDrawer in AtendimentoChatWorkspace using valid setText state setter", () => {
      const src = readRepoFile("src/components/atendimento/AtendimentoChatWorkspace.tsx");
      expect(src).toContain("ChatThreadTagsDialog");
      expect(src).toContain("ChatCommerceDrawer");
      expect(src).not.toContain("setReplyText");
      expect(src).toContain("setText");

      const tagsSrc = readRepoFile("src/components/chat/chat-thread-tags-bar.tsx");
      expect(tagsSrc).toContain("listChatThreadTags");
      expect(tagsSrc).toContain("createChatThreadTag");
      expect(tagsSrc).toContain("assignTagToThread");
      expect(tagsSrc).toContain("removeTagFromThread");

      const commerceSrc = readRepoFile("src/components/chat/chat-commerce-drawer.tsx");
      expect(commerceSrc).toContain("searchChatCommerceProducts");
      expect(commerceSrc).toContain("addChatCartItem");
      expect(commerceSrc).toContain("processChatOrderPayment");
      expect(commerceSrc).toContain("createChatAppointment");
      expect(commerceSrc).toContain("requestChatQuote");
    });

    it("wires SupportMacrosAndSupervisionSheet in workspace.suporte.tsx", () => {
      const src = readRepoFile("src/routes/workspace.suporte.tsx");
      expect(src).toContain("SupportMacrosAndSupervisionSheet");

      const sheetSrc = readRepoFile("src/components/support/support-macros-and-supervision-sheet.tsx");
      expect(sheetSrc).toContain("saveSupportMacro");
      expect(sheetSrc).toContain("deleteSupportMacro");
      expect(sheetSrc).toContain("handoverSupportTicket");
      expect(sheetSrc).toContain("escalateTicketSla");
    });
  });

  describe("Onda B — Turismo Qualificação, Signatários & Operações Rodoviárias (REG-08, REG-10)", () => {
    it("hardens validateEventTicketCheckin with assertStoreAccess in tourism-operations.functions.ts", () => {
      const src = readRepoFile("src/services/tourism-operations.functions.ts");
      const fnIndex = src.indexOf("export const validateEventTicketCheckin");
      expect(fnIndex).toBeGreaterThan(-1);
      const fnSlice = src.slice(fnIndex, fnIndex + 2200);
      expect(fnSlice).toContain("assertStoreAccess(identity, STAFF_ROLES");
    });

    it("integrates NewGroupTourWizard, /workspace/turismo/frota and /workspace/turismo/grupos/$id in workspace.turismo.grupos.index.tsx without deleted BusOperationsAndCheckinSheet (DEC-619)", () => {
      const routeSrc = readRepoFile("src/routes/workspace.turismo.grupos.index.tsx");
      expect(routeSrc).toContain("NewGroupTourWizard");
      expect(routeSrc).toContain("listVehicleLayouts");
      expect(routeSrc).toContain('"/workspace/turismo/frota"');
      expect(routeSrc).toContain("/workspace/turismo/grupos/${t.id}");
      expect(routeSrc).not.toContain("BusOperationsAndCheckinSheet");
      expect(
        existsSync(
          resolve(
            process.cwd(),
            "src/components/tourism/group-tours/bus-operations-and-checkin-sheet.tsx",
          ),
        ),
      ).toBe(false);
    });

    it("mounts TravelContractSignersSheet in workspace.turismo.contratos.index.tsx", () => {
      const routeSrc = readRepoFile("src/routes/workspace.turismo.contratos.index.tsx");
      expect(routeSrc).toContain("TravelContractSignersSheet");
    });
  });

  describe("Onda C — Viagens Corporativas (REG-13)", () => {
    it("enforces Zero-Trust getServerIdentity + assertStoreAccess on all 6 previously unguarded corporate-travel endpoints", () => {
      const src = readRepoFile("src/services/corporate-travel.functions.ts");
      const targets = [
        "export const listCorporateContracts",
        "export const getCorporateCreditLine",
        "export const listCorporateTravelBudgets",
        "export const listCorporateTravelAdvances",
        "export const listCorporateTravelExpenses",
        "export const generateCorporateTravelerMagicLink",
      ];
      for (const anchor of targets) {
        const idx = src.indexOf(anchor);
        expect(idx, `Missing ${anchor}`).toBeGreaterThan(-1);
        const body = src.slice(idx, idx + 1200);
        expect(body, `${anchor} must call getServerIdentity()`).toContain("getServerIdentity()");
        expect(body, `${anchor} must call assertStoreAccess`).toContain("assertStoreAccess(");
      }
    });

    it("mounts CorporateGovernanceFinancePanel under governanca tab in workspace.turismo.corporativo.tsx", () => {
      const routeSrc = readRepoFile("src/routes/workspace.turismo.corporativo.tsx");
      expect(routeSrc).toContain("CorporateGovernanceFinancePanel");
      expect(routeSrc).toContain('"governanca"');
    });
  });

  describe("Onda D — Contratos Quitação SHA-256, Reconciliação CPF & Modelos (REG-24)", () => {
    it("hardens settleContractAndIssueDischarge and getOrPrepareCountertopEnvelope against cross-tenant IDOR", () => {
      const src = readRepoFile("src/services/contracts.functions.ts");
      const settleIdx = src.indexOf("export const settleContractAndIssueDischarge");
      const countertopIdx = src.indexOf("export const getOrPrepareCountertopEnvelope");
      expect(settleIdx).toBeGreaterThan(-1);
      expect(countertopIdx).toBeGreaterThan(-1);

      const settleSlice = src.slice(settleIdx, settleIdx + 1200);
      expect(settleSlice).toContain("getServerIdentity()");
      expect(settleSlice).toContain("assertStoreAccess(identity, STAFF_ROLES, contract.store_id)");

      const countertopSlice = src.slice(countertopIdx, countertopIdx + 1400);
      expect(countertopSlice).toContain("getServerIdentity()");
      expect(countertopSlice).toContain("store_id");
      expect(countertopSlice).toContain("assertStoreAccess(identity, STAFF_ROLES, contract.store_id)");
    });

    it("rejects cross-tenant access and unauthenticated callers via assertStoreAccess while allowing same-tenant staff", () => {
      const tenantAStaff: ServerIdentity = {
        id: "user-a",
        email: "staff-a@waesy.com",
        role: "manager",
        store_id: "store-a",
        memberships: [{ store_id: "store-a", role: "manager" }],
        isPlatformAdmin: false,
      };
      const anonymous: ServerIdentity = {
        id: null,
        email: null,
        role: null,
        store_id: null,
        memberships: [],
        isPlatformAdmin: false,
      };

      expect(() => assertStoreAccess(tenantAStaff, STAFF_ROLES, "store-a")).not.toThrow();
      expect(() => assertStoreAccess(tenantAStaff, STAFF_ROLES, "store-b")).toThrow();
      expect(() => assertStoreAccess(anonymous, STAFF_ROLES, "store-a")).toThrow();
    });

    it("wires ContractGovernanceToolsSheet in workspace.contratos.index.tsx", () => {
      const routeSrc = readRepoFile("src/routes/workspace.contratos.index.tsx");
      expect(routeSrc).toContain("ContractGovernanceToolsSheet");
      expect(routeSrc).toContain("Quitar Contrato (SHA-256)");
    });
  });

  describe("Onda E — PDV Governança, Mesas, Multi-Pagamento & KDS por Item (REG-26)", () => {
    it("wires PdvSettingsSheet + processPosMultiPayment, RestaurantTablesManagerSheet, and KdsDedicatedQueueSheet", () => {
      const pdvSrc = readRepoFile("src/routes/workspace.pdv.index.tsx");
      expect(pdvSrc).toContain("PdvSettingsSheet");
      expect(pdvSrc).toContain("processPosMultiPayment");

      const comandasSrc = readRepoFile("src/routes/workspace.pdv.comandas.tsx");
      expect(comandasSrc).toContain("RestaurantTablesManagerSheet");

      const cozinhaSrc = readRepoFile("src/routes/workspace.pdv.cozinha.tsx");
      expect(cozinhaSrc).toContain("KdsDedicatedQueueSheet");
    });

    it("renders KDSOrderCard cleanly via SSR with order items and actionable CTA", () => {
      const html = renderToStaticMarkup(
        React.createElement(KDSOrderCard, {
          order: {
            id: "kds-1",
            orderNumber: "1042",
            customerName: "Mesa 07",
            tableNumber: "07",
            source: "table",
            priority: "urgent",
            status: "queued",
            createdAt: new Date().toISOString(),
            items: [{ id: "it-1", name: "Burger Artesanal", quantity: 2, notes: "Sem cebola" }],
          },
        }),
      );
      expect(html).toContain("#1042");
      expect(html).toContain("Burger Artesanal");
      expect(html).toContain("Sem cebola");
      expect(html).toContain("Iniciar Preparo");
    });
  });

  describe("Onda F — Ad-Engine Reforma Tributária 2026 (REG-29)", () => {
    it("renders ListingFiscalSection ONLY for retail/shipping niches inside Workspace and stays silent for Turismo and Civil", () => {
      const retailWorkspaceHtml = renderToStaticMarkup(
        React.createElement(ListingFiscalSection, {
          niche: "retail",
          isWorkspace: true,
          value: { ncm_code: "21069090", ibs_rate: 15.5, cbs_rate: 8.8 },
          onChange: () => {},
        }),
      );
      expect(retailWorkspaceHtml).toContain("Reforma Tributária 2026");
      expect(retailWorkspaceHtml).toContain("21069090");
      expect(retailWorkspaceHtml).toContain("Alíquota IBS");
      expect(retailWorkspaceHtml).toContain("Alíquota CBS");

      const tourismHtml = renderToStaticMarkup(
        React.createElement(ListingFiscalSection, {
          niche: "turismo",
          isWorkspace: true,
          value: {},
          onChange: () => {},
        }),
      );
      expect(tourismHtml).toBe("");

      const civilRetailHtml = renderToStaticMarkup(
        React.createElement(ListingFiscalSection, {
          niche: "retail",
          isWorkspace: false,
          value: {},
          onChange: () => {},
        }),
      );
      expect(civilRetailHtml).toBe("");
    });

    it("integrates ListingFiscalSection and persists fiscal_reforma_2026 in SpecializedClassifiedEditor", () => {
      const src = readRepoFile("src/components/classifieds/creator/SpecializedClassifiedEditor.tsx");
      expect(src).toContain("ListingFiscalSection");
      expect(src).toContain("fiscal_reforma_2026");
    });
  });
});
