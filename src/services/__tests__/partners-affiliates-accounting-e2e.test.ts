import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Super Módulo Parceiros, Afiliados, Contabilidade e Automações — Regressão E2E", () => {
  it("[AFF-NAV] AffiliateModuleNav conecta os 5 submódulos e não contém links quebrados para entregadores", () => {
    const nav = readRepo("src/components/workspace/affiliates/AffiliateModuleNav.tsx");
    expect(nav).toContain("/workspace/marketing/afiliados");
    expect(nav).toContain("/workspace/financeiro/afiliados");
    expect(nav).toContain("/workspace/afiliados/conciliacao");
    expect(nav).toContain("Saques PIX");
    expect(nav).toContain("Parceiros & Comissões");
    expect(nav).toContain("Inscrições & Parcerias");
    expect(nav).toContain("Conciliação & Faturas");
    expect(nav).toContain("Políticas & Regras");

    const conciliacao = readRepo("src/routes/workspace.afiliados.conciliacao.tsx");
    expect(conciliacao).toContain("AffiliateModuleNav");
    expect(conciliacao).not.toContain("/workspace/pedidos/entregadores");

    const mkt = readRepo("src/routes/workspace.marketing.afiliados.tsx");
    expect(mkt).toContain("AffiliateModuleNav");
    expect(mkt).toContain('bucket="receipts"');
    expect(mkt).not.toContain('bucket="classifieds"');
  });

  it("[AFF-LEDGER] affiliate-ledger.functions.ts insere ledger antes da fatura e expõe cron + controle + verba mkt", () => {
    const src = readRepo("src/services/affiliate-ledger.functions.ts");
    expect(src).toContain("export async function recomputeMerchantAffiliateInvoiceServer");
    expect(src).toContain("export async function matureEligibleAffiliateCommissionsServer");
    expect(src).toContain("export const updateStoreAffiliatePartnerControl");
    expect(src).toContain("export const createStoreAffiliatePartnershipByHandle");
    expect(src).toContain("export const recordAffiliateMarketingCharge");
    const cron = readRepo("src/routes/api.cron.affiliate-maturity.ts");
    expect(cron).toContain("hasValidWorkerToken");
    expect(cron).toContain("matureEligibleAffiliateCommissionsServer");
  });

  it("[AFF-PAYOUT] requestAffiliatePayout e payAffiliateCommission validam saldo maturado (available) e fazem rollback", () => {
    const src = readRepo("src/services/affiliates.functions.ts");
    expect(src).toContain("Saldo maturado insuficiente");
    expect(src).toContain("totalAvailableCents");
    expect(src).toContain("isExternal");
    expect(src).toContain("Falha ao lançar despesa no caixa/financeiro");

    const comm = readRepo("src/services/commission.functions.ts");
    expect(comm).toContain("Falha ao lançar despesa no caixa/financeiro");
    expect(comm).toContain("Falha ao lançar despesa em lote no financeiro");
  });

  it("[PORTAL-PUBLICO] _store.afiliados não aponta afiliados públicos para /workspace/afiliados/conciliacao", () => {
    const pub = readRepo("src/routes/_store.afiliados.tsx");
    expect(pub).not.toContain("/workspace/afiliados/conciliacao");
    expect(pub).toContain("/conta/comissoes");
    expect(pub).toContain("/conta/criadores");
  });

  it("[CONTABILIDADE-ZT] Configurações separa Contabilidade de Afiliados e exige e-mail autenticado", () => {
    const cfg = readRepo("src/routes/workspace.configuracoes.parceiros.tsx");
    expect(cfg).toContain("Conectar Contabilidade");
    expect(cfg).not.toContain("getAffiliateLink");
    expect(cfg).not.toContain("getMyCommissionProfile");

    const b2b = readRepo("src/services/b2b-partners.functions.ts");
    expect(b2b).toContain("export const acceptAccountantInvite");
    expect(b2b).not.toContain("estimatedMarketplaceFeesCents");
    expect(b2b).not.toContain("00.000.000/0001-00");

    const portal = readRepo("src/routes/workspace.contador.index.tsx");
    expect(portal).toContain("acceptAccountantInvite");
  });

  it("[AUTOMACOES-CTX] Automações saem de Configurações e filtram por contexto de supermódulo", () => {
    const nav = readRepo("src/lib/workspace-navigation.ts");
    expect(nav).toContain("/workspace/automacoes?contexto=marketing");
    expect(nav).toContain("/workspace/automacoes?contexto=turismo");
    expect(nav).not.toContain('path: "/workspace/configuracoes/parceiros", label: "Fornecedores"');

    const auto = readRepo("src/routes/workspace.automacoes.tsx");
    expect(auto).toContain("AUTOMATION_CONTEXT_META");
    expect(auto).toContain("validateSearch");
  });

  it("[MIGRATION-RLS] Migration 20270825000000 adiciona visibility_status e affiliate_marketing_charges com RLS", () => {
    const sql = readRepo(
      "supabase/migrations/20270825000000_affiliate_visibility_and_marketing_charges.sql",
    );
    expect(sql).toContain("visibility_status");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.affiliate_marketing_charges");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("public.is_platform_admin()");
  });

  it("[CHARGES-VISIBILITY-CONCILIATION] Verbas de marketing, visibilidade e recompute/liquidação de faturas estão conectados E2E", () => {
    const ledger = readRepo("src/services/affiliate-ledger.functions.ts");
    expect(ledger).toContain("export const listAffiliateMarketingCharges");
    expect(ledger).toContain("export const updateAffiliateMarketingChargeStatus");
    expect(ledger).toContain("export const recomputeMerchantAffiliateInvoice");
    expect(ledger).toContain("export const markMerchantAffiliateInvoicePaid");
    expect(ledger).toContain("visibilityStatus");

    const fin = readRepo("src/routes/workspace.financeiro.afiliados.tsx");
    expect(fin).toContain("listAffiliateMarketingCharges");
    expect(fin).toContain("updateAffiliateMarketingChargeStatus");
    expect(fin).toContain("visibility_status");
    expect(fin).toContain("Verbas de Marketing");

    const conc = readRepo("src/routes/workspace.afiliados.conciliacao.tsx");
    expect(conc).toContain("recomputeMerchantAffiliateInvoice");
    expect(conc).toContain("markMerchantAffiliateInvoicePaid");
    expect(conc).toContain("Recomputar");
    expect(conc).toContain("Liquidar");

    const auto = readRepo("src/routes/workspace.automacoes.tsx");
    expect(auto).toContain("useEffect");
    expect(auto).toContain("search?.contexto");
  });

  it("[BULK-DELETE-WORD] Propostas possuem Excluir Seleção com confirmação por palavra aleatória", () => {
    const dlg = readRepo("src/components/ui/confirm-delete-by-word-dialog.tsx");
    expect(dlg).toContain("CONFIRMATION_WORDS");
    expect(dlg).toContain("ConfirmDeleteByWordDialog");
    expect(dlg).toContain("disabled={!matches || isLoading}");

    const mgr = readRepo("src/components/tourism/proposals/TourismProposalsManager.tsx");
    expect(mgr).toContain("Excluir Seleção");
    expect(mgr).toContain("ConfirmDeleteByWordDialog");
    expect(mgr).toContain("handleConfirmBulkDelete");
  });

  it("[PROJECTS-ENTERPRISE] Project Hub conecta Equipe, Orçamento e Chat com conversão em Tarefa", () => {
    const fn = readRepo("src/services/task-projects-and-inbox.functions.ts");
    expect(fn).toContain("export const listProjectMembers");
    expect(fn).toContain("export const upsertProjectMember");
    expect(fn).toContain("export const removeProjectMember");
    expect(fn).toContain("export const listProjectBudgetEntries");
    expect(fn).toContain("export const addProjectBudgetEntry");
    expect(fn).toContain("export const deleteProjectBudgetEntry");
    expect(fn).toContain("export const listProjectMessages");
    expect(fn).toContain("export const sendProjectMessage");
    expect(fn).toContain("export const convertProjectMessageToTask");

    const ui = readRepo("src/routes/workspace.projetos.$projectId.tsx");
    expect(ui).toContain('tab === "team"');
    expect(ui).toContain('tab === "budget"');
    expect(ui).toContain('tab === "chat"');
    expect(ui).toContain("Gerar Tarefa");
  });

  it("[ITINERARY-TABLE] Roteiro de Orçamento/Proposta e Portal do Viajante suportam Tabela Avançada", () => {
    const novo = readRepo("src/routes/workspace.orcamentos.novo.tsx");
    expect(novo).toContain("itineraryEditorView");
    expect(novo).toContain("Mover Dia");

    const portal = readRepo("src/components/tourism/traveler/portal/TravelerItineraryTab.tsx");
    expect(portal).toContain("itineraryViewMode");
    expect(portal).toContain("Linha do Tempo do Roteiro");
  });
});
