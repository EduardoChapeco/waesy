/**
 * travel-contract.functions.ts — BFF para Contratos Turísticos & Assinatura Eletrônica Jurídica (SHA-256)
 * Tabelas canônicas: contracts + contract_versions + signature_envelopes + signature_evidence
 * Padrão BigTech | Zero Mocks | Persistência Real no Supabase
 */

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { getServerIdentity, requireStaff } from "@/lib/server-access";
import { generatePixBrCode } from "@/lib/pix-payload";
import { formatMoney } from "@/lib/money";
import { buildUnifiedTripIntelligence } from "@/lib/travel/destination-regulatory-intelligence";

// ─── Tipagens Canônicas do Contrato Turístico ──────────────────────────────────

export interface ContractClauseDTO {
  number: number;
  section: string;
  clause_text: string;
  is_mandatory: boolean;
  legal_basis?: string;
}

export interface ContractSignerDTO {
 signer_name: string;
 signer_document: string;
 signer_email?: string | null;
 signer_phone?: string | null;
 signed_at: string;
 ip_address: string;
 user_agent: string;
 signature_image_url?: string | null;
 content_hash: string;
 auth_serial: string;
}

export type ContractStatus = "draft" | "sent" | "pending_signature" | "signed" | "cancelled";

export interface TravelContractDTO {
 id: string;
 store_id: string | null;
 agency_name: string;
 agency_cnpj?: string | null;
 agency_address?: string | null;
 agency_whatsapp?: string | null;
 public_token: string;
 proposal_id?: string | null;
  lead_id?: string | null;
 contract_title: string;
 client_name: string;
 client_document: string;
 client_email?: string | null;
 client_phone: string;
 client_address?: string | null;
 passengers: Array<{ name: string; document?: string; birth_date?: string }>;
 destination: string;
 travel_start_date?: string | null;
 travel_end_date?: string | null;
 package_summary: string;
 total_value_cents: number;
 payment_conditions: string;
 clauses: ContractClauseDTO[];
 signatures: ContractSignerDTO[];
 status: ContractStatus;
 signed_at?: string | null;
 content_hash?: string | null;
 certificate_serial?: string | null;
 pdf_url?: string | null;
 created_at: string;
 updated_at: string;
}

// ─── Cláusulas Canônicas Padrão Embratur / CDC ────────────────────────────────

export const CANONICAL_TOURISM_CLAUSES: ContractClauseDTO[] = [
 {
 number: 1,
 section: "DO OBJETO DO CONTRATO",
 clause_text:
 "O presente contrato tem por objeto a intermediação e prestação de serviços de turismo especificados no anexo/proposta, compreendendo os serviços de transporte, hospedagem, passeios e assessoria contratados.",
 is_mandatory: true,
 },
 {
 number: 2,
 section: "DAS CONDIÇÕES DE PAGAMENTO",
 clause_text:
 "O CONTRATANTE se obriga a efetuar o pagamento do valor total acordado nas condições, prazos e modalidades descritas no resumo financeiro deste instrumento.",
 is_mandatory: true,
 },
 {
 number: 3,
 section: "DOS DOCUMENTOS DE VIAGEM",
 clause_text:
 "É de responsabilidade exclusiva do CONTRATANTE e passageiros portar documento oficial de identificação com foto em perfeito estado de conservação (RG ou CNH) e, para viagens internacionais, passaporte válido por no mínimo 6 meses, vistos consulares e comprovantes de vacinas exigidos pelos países de destino.",
 is_mandatory: true,
 },
 {
 number: 4,
 section: "DAS POLÍTICAS DE CANCELAMENTO E REEMBOLSO",
 clause_text:
 "Em caso de desistência ou cancelamento por parte do CONTRATANTE, aplicar-se-ão as penalidades contratuais e taxas das operadoras/cias aéreas envolvidas, deduzidas as despesas administrativas comprovadas, em estrita observância à legislação de proteção ao consumidor.",
 is_mandatory: true,
 },
 {
 number: 5,
 section: "DO FORO",
 clause_text:
 "Fica eleito o foro da Comarca da sede da agência para dirimir quaisquer controvérsias oriundas do presente instrumento, com renúncia a qualquer outro, por mais privilegiado que seja.",
 is_mandatory: true,
 },
];

// ─── Helpers ───────────────────────────────────────────────────────────────────

/** Mapeia status canônico contracts → ContractStatus */
function toContractStatus(s: string): ContractStatus {
	 if (s === "signed" || s === "completed") return "signed";
	 if (s === "cancelled") return "cancelled";
	 if (s === "sent") return "sent";
	 if (s === "pending_signature" || s === "signing") return "pending_signature";
	 return "draft";
}

/** Converte row de contracts + contract_versions + signature_evidence para TravelContractDTO */
function rowToContractDTO(contract: any, version: any, storeRow?: any): TravelContractDTO {
 let meta: Record<string, any> = {};
 try {
 if (contract.metadata) meta = contract.metadata;
 } catch (err) {
   console.warn("[travel-contract.functions] non-blocking operation failed:", err);
 }

 const storeSettings = storeRow?.settings || {};
 const rawClauses = Array.isArray(version?.clauses) && version.clauses.length > 0 ? version.clauses : CANONICAL_TOURISM_CLAUSES;
 const clauses: ContractClauseDTO[] = rawClauses.map((cl: any, idx: number) => ({
   number: Number(cl.number || idx + 1),
   section: String(cl.section || cl.title || `DISPOSIÇÃO ${idx + 1}`).replace(/^CLÁUSULA\s+\d+[ªº]?\s*[-—]\s*/i, ""),
   clause_text: String(cl.clause_text || cl.content || ""),
   is_mandatory: cl.is_mandatory ?? true,
 }));

  const vars = (version?.variables as Record<string, any>) || {};
  return {
 id: contract.id,
 store_id: contract.store_id || meta.store_id || null,
 agency_name: storeRow?.name || meta.agency_name || vars.empresa_nome || "",
 agency_cnpj: storeRow?.cnpj || meta.agency_cnpj || vars.empresa_cnpj || null,
 agency_address: storeRow?.address || meta.agency_address || null,
 agency_whatsapp: storeSettings.whatsapp_phone || storeSettings.phone || meta.agency_whatsapp || null,
 public_token: contract.verification_code || contract.id,
 proposal_id: meta.proposal_id || (contract.entity_type === "travel_proposal" ? contract.entity_id : null) || null,
 contract_title: version?.title || contract.title || "Contrato de Viagem",
 client_name: meta.client_name || vars.cliente_nome || vars.contratante_nome || "",
 client_document: meta.client_document || vars.cpf || vars.cliente_documento || "",
 client_email: meta.client_email || vars.email || null,
 client_phone: meta.client_phone || vars.telefone || "",
 client_address: meta.client_address || vars.endereco || null,
 passengers: meta.passengers || [],
 destination: meta.destination || vars.destino_hotel || vars.destino || "",
 travel_start_date: meta.travel_start_date || null,
 travel_end_date: meta.travel_end_date || null,
 package_summary: meta.package_summary || "",
 total_value_cents: Number(meta.total_value_cents || 0),
 payment_conditions: meta.payment_conditions || "",
 clauses,
 signatures: meta.signatures || [],
 status: toContractStatus(contract.status),
 signed_at: meta.signed_at || null,
 content_hash: meta.content_hash || version?.hash_sha256 || null,
 certificate_serial: meta.certificate_serial || null,
 pdf_url: meta.pdf_url || null,
 created_at: contract.created_at,
 updated_at: contract.updated_at,
 };
}

// ─── Gestão de Cláusulas da Agência (Settings) ────────────────────────────────

 export const getAgencyTourismClauses = createServerFn({ method: "GET" }).handler(
  async (): Promise<ContractClauseDTO[]> => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();

  const { EXCELENCIA_TOUR_49_CLAUSES_TEMPLATE } = await import(
    "@/lib/data/excelencia-tour-49-clauses-template"
  );

  let agencyPenaltyPct = 30;
  if (identity?.store_id) {
    const { data: policyRows } = await supabase
      .from("agency_contract_cancellation_policies")
      .select("default_fine_pct, is_default")
      .eq("store_id", identity.store_id)
      .order("is_default", { ascending: false })
      .limit(3);
    const list = Array.isArray(policyRows) ? policyRows : [];
    const def = list.find((p: any) => Boolean(p?.is_default)) || list[0];
    if (def && Number.isFinite(Number(def.default_fine_pct))) {
      agencyPenaltyPct = Number(def.default_fine_pct);
    }

    const { data: store } = await supabase
      .from("stores")
      .select("settings")
      .eq("id", identity.store_id)
      .maybeSingle();

    const customClauses = (store?.settings as any)?.tourism_contract_clauses;
    if (Array.isArray(customClauses) && customClauses.length > 0) {
      return customClauses;
    }
  }

  return EXCELENCIA_TOUR_49_CLAUSES_TEMPLATE.clauses.map((c) => ({
    number: c.order,
    section: c.title,
    clause_text: c.content.replace(/\{\{agency_penalty_pct\}\}/g, String(agencyPenaltyPct)),
    is_mandatory: c.is_mandatory,
  }));
  },
 );

export const saveAgencyTourismClauses = createServerFn({ method: "POST" })
 .validator(
 z.object({
 clauses: z.array(
 z.object({
 number: z.number(),
 section: z.string().min(2),
 clause_text: z.string().min(5),
 is_mandatory: z.boolean().default(true),
 }),
 ),
 }),
 )
 .handler(async ({ data }): Promise<{ success: boolean }> => {
 const supabase = getServerClient();
 const identity = await requireStaff();

 if (!identity?.store_id) throw new Error("Loja não encontrada na sessão.");

 const { data: store, error: fetchStoreErr } = await supabase
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .maybeSingle();
 if (fetchStoreErr) throw new Error("Erro ao carregar configurações da agência: " + fetchStoreErr.message);

 const currentSettings = (store?.settings as Record<string, any>) || {};
 const { error } = await supabase
 .from("stores")
 .update({ settings: { ...currentSettings, tourism_contract_clauses: data.clauses } })
 .eq("id", identity.store_id);

 if (error) throw new Error("Erro ao salvar cláusulas: " + error.message);
 return { success: true };
 });

export const resetAgencyTourismClauses = createServerFn({ method: "POST" }).handler(
 async (): Promise<{ success: boolean }> => {
 const supabase = getServerClient();
 const identity = await requireStaff();

 if (!identity?.store_id) throw new Error("Loja não encontrada na sessão.");

 const { data: store, error: fetchStoreErr } = await supabase
 .from("stores")
 .select("settings")
 .eq("id", identity.store_id)
 .maybeSingle();
 if (fetchStoreErr) throw new Error("Erro ao carregar configurações da agência: " + fetchStoreErr.message);

 const currentSettings = (store?.settings as Record<string, any>) || {};
 delete currentSettings.tourism_contract_clauses;

 const { error } = await supabase
 .from("stores")
 .update({ settings: currentSettings })
 .eq("id", identity.store_id);

 if (error) throw new Error("Erro ao restaurar minuta padrão: " + error.message);
 return { success: true };
 },
);

export const updateContractClauses = createServerFn({ method: "POST" })
 .validator(
 z.object({
 contractId: z.string().uuid(),
 clauses: z.array(
 z.object({
 number: z.number(),
 section: z.string().min(2),
 clause_text: z.string().min(5),
 is_mandatory: z.boolean().default(true),
 }),
 ),
 }),
 )
 .handler(async ({ data: { contractId, clauses } }): Promise<{ success: boolean }> => {
 const supabase = getServerClient();
 const identity = await requireStaff();
 if (!identity?.id || !identity.store_id) throw new Error("Sessão staff sem loja ativa.");

 // Verifica status e posse de tenant no contrato canônico
 const { data: contract, error: findErr } = await supabase
 .from("contracts")
 .select("id, store_id, metadata, status, current_version")
 .eq("id", contractId)
 .maybeSingle();

 if (findErr || !contract) throw new Error("Contrato não encontrado.");
 const meta = (contract.metadata as Record<string, any>) || {};
 const contractStoreId = contract.store_id || meta.store_id || null;
 if (
 contractStoreId !== identity.store_id &&
 identity.role !== "platform_admin"
 ) {
 throw new Error("Acesso não autorizado para alterar cláusulas deste contrato.");
 }
 if (contract.status === "signed" || contract.status === "completed") {
 throw new Error("Contrato já assinado digitalmente não pode ter suas cláusulas alteradas.");
 }

 // Bloqueia edição caso a versão atual esteja selada (is_sealed)
 const { data: currentVersion } = await supabase
 .from("contract_versions")
 .select("is_sealed")
 .eq("contract_id", contractId)
 .eq("version_number", contract.current_version)
 .maybeSingle();
 if (currentVersion?.is_sealed) {
 throw new Error("Versão atual selada criptograficamente não pode ter cláusulas alteradas.");
 }

 // Atualiza a versão atual
 const { error } = await supabase
 .from("contract_versions")
 .update({ clauses })
 .eq("contract_id", contractId)
 .eq("version_number", contract.current_version);

 if (error) throw new Error("Erro ao atualizar cláusulas do contrato: " + error.message);
 return { success: true };
 });

// ─── 2. Criação de Contrato de Viagem ──────────────────────────────────────────

async function computeContractMarkdownSha256(content: string): Promise<string> {
	 const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
	 return Array.from(new Uint8Array(digest))
	   .map((b) => b.toString(16).padStart(2, "0"))
	   .join("");
}

/**
 * Injeta o anexo informativo regulatório (taxas locais, escalas, documentação/vistos)
 * diretamente na versão não-selada do contrato canônico (`contracts` + `contract_versions`).
 * Não-bloqueante: falhas são registradas em log sem abortar a emissão do contrato.
 */
async function appendRegulatoryAnnexToCanonicalContract(params: {
	 supabase: ReturnType<typeof getServerClient>;
	 contractId: string;
	 storeId: string;
	 proposalId: string;
}): Promise<void> {
	 const { supabase, contractId, storeId, proposalId } = params;
	 try {
	   const { data: propData } = await supabase
	     .from("travel_proposals")
	     .select("destination_city, title, flights, adults_count, children_count, travel_start_date, travel_end_date, custom_fields")
	     .eq("id", proposalId)
	     .eq("store_id", storeId)
	     .maybeSingle();

	   if (!propData) return;

	   const pAny = propData as any;
	   const unified = buildUnifiedTripIntelligence({
	     destination: [pAny.destination_city, pAny.title].filter(Boolean).join(" "),
	     flights: Array.isArray(pAny.flights) ? pAny.flights : [],
	     paxCount: Math.max(1, (Number(pAny.adults_count) || 1) + (Number(pAny.children_count) || 0)),
	     departureDate: pAny.travel_start_date || null,
	     returnDate: pAny.travel_end_date || null,
	     overrides: pAny.custom_fields?.regulatory_overrides || null,
	     customNote: pAny.custom_fields?.regulatory_custom_note || null,
	   });

	   if (!unified.contractClauseText) return;

	   const { data: contractRow } = await supabase
	     .from("contracts")
	     .select("id, store_id, metadata, current_version")
	     .eq("id", contractId)
	     .maybeSingle();

	   if (!contractRow) return;
	   const meta = (contractRow.metadata as Record<string, any>) || {};
	   const contractStoreId = contractRow.store_id || meta.store_id || null;
	   if (contractStoreId && contractStoreId !== storeId) return;

	   const { data: currentVersion } = await supabase
	     .from("contract_versions")
	     .select("id, clauses, content_markdown, is_sealed")
	     .eq("contract_id", contractId)
	     .eq("version_number", contractRow.current_version || 1)
	     .maybeSingle();

	   if (!currentVersion || currentVersion.is_sealed) return;

	   const existingClauses: ContractClauseDTO[] = Array.isArray(currentVersion.clauses)
	     ? (currentVersion.clauses as ContractClauseDTO[])
	     : [];
	   const alreadyHasAnnex = existingClauses.some(
	     (c) => c.section === "TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO",
	   );
	   if (alreadyHasAnnex) return;

	   const nextClauses: ContractClauseDTO[] = [
	     ...existingClauses,
	     {
	       number: existingClauses.length + 1,
	       section: "TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO",
	       clause_text: unified.contractClauseText,
	       is_mandatory: true,
	       legal_basis: "Lei nº 11.771/2008 e Dever de Informação (CDC Art. 6º, III)",
	     },
	   ];

	   const baseMarkdown = String(currentVersion.content_markdown || "");
	   const nextMarkdown = baseMarkdown.includes("TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO")
	     ? baseMarkdown
	     : `${baseMarkdown}\n\n## TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO\n${unified.contractClauseText}`;
	   const nextHash = await computeContractMarkdownSha256(nextMarkdown);

	   await supabase
	     .from("contract_versions")
	     .update({
	       clauses: nextClauses as any,
	       content_markdown: nextMarkdown,
	       hash_sha256: nextHash,
	     })
	     .eq("id", currentVersion.id)
	     .eq("contract_id", contractId)
	     .eq("is_sealed", false);
	 } catch (clauseErr: any) {
	   console.warn(
	     "[travel-contract] Anexo regulatório não-bloqueante:",
	     clauseErr?.message || clauseErr,
	   );
	 }
}

export const createTravelContract = createServerFn({ method: "POST" })
	.validator(
	 z.object({
	 proposalId: z.string().uuid().optional(),
	 leadId: z.string().uuid().optional(),
	 templateId: z.string().optional(),
	 compiledMarkdown: z.string().optional(),
	 customFields: z.record(z.unknown()).optional(),
	 itinerary: z.array(z.any()).optional(),
	 contractTitle: z.string().min(3, "Título obrigatório"),
	 clientName: z.string().min(2, "Nome do cliente obrigatório"),
	 clientDocument: z.string().min(11).max(32),
	 clientEmail: z.string().email().max(254).optional(),
	 clientPhone: z.string().min(8, "Telefone obrigatório"),
	 clientAddress: z.string().optional(),
	 destination: z.string().min(2, "Destino obrigatório"),
	 travelStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
	 travelEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
	 packageSummary: z.string().min(5, "Resumo do pacote obrigatório"),
	 totalValueCents: z.number().int().min(0),
	 paymentConditions: z.string().min(3, "Condições de pagamento obrigatórias"),
	 passengers: z.array(z.object({ name: z.string().trim().min(2).max(160), document: z.string().max(32).optional() })).max(40).default([]),
	 customClauses: z.array(z.object({ number: z.number().int(), section: z.string().min(2).max(160), clause_text: z.string().min(5).max(8000), is_mandatory: z.boolean().optional() })).max(100).optional(),
	 })
	 )
	.handler(async ({ data: input }): Promise<{ success: boolean; id: string; publicToken: string }> => {
	 const supabase = getServerClient();
	 const identity = await requireStaff();
	 if (!identity.id || !identity.store_id) throw new Error("Sessão staff sem loja ativa.");
	 const { data: result, error } = await supabase.rpc("create_staff_travel_contract", {
	 p_contract_data: input,
	 p_store_id: identity.store_id,
	 p_actor_profile_id: identity.id,
	 });
	 if (error) throw new Error("Falha ao emitir contrato: " + error.message);
	 if (!result?.success || !result.contract_id || !result.public_token) {
	 throw new Error("A emissão do contrato não foi confirmada pelo servidor.");
	 }

	 if (input.proposalId) {
	   await appendRegulatoryAnnexToCanonicalContract({
	     supabase,
	     contractId: result.contract_id,
	     storeId: identity.store_id,
	     proposalId: input.proposalId,
	   });
	 }

	 return { success: true, id: result.contract_id, publicToken: result.public_token };
	 });

export const createContractFromProposal = createServerFn({ method: "POST" })
	.validator(
	 z.object({
	 proposalId: z.string().uuid(),
	 clientDocument: z.string().max(32).optional(),
	 customTitle: z.string().max(180).optional(),
	 allowAdminOverride: z.boolean().optional(),
	})
	)
	.handler(async ({ data: input }): Promise<{ success: boolean; id: string; publicToken: string }> => {
	 const supabase = getServerClient();
	 const identity = await requireStaff();
	 if (!identity.id || !identity.store_id) throw new Error("Sessão staff sem loja ativa.");

	 const {
	   ensureStaffProposalAcceptanceForAction,
	   normalizeAndValidateCpfCnpj,
	 } = await import("./travel-proposal-staff-acceptance.server");

	 const normalizedClientDocument = normalizeAndValidateCpfCnpj(input.clientDocument);

	 let loadedPropRow: Record<string, any> | null = null;
	 if (input.allowAdminOverride) {
	   const { data: propRow, error: propErr } = await supabase
	     .from("travel_proposals")
	     .select("*")
	     .eq("id", input.proposalId)
	     .eq("store_id", identity.store_id)
	     .maybeSingle();
	   if (propErr) throw new Error("Não foi possível carregar a proposta: " + propErr.message);
	   if (!propRow) throw new Error("Proposta não encontrada nesta loja.");
	   loadedPropRow = propRow as Record<string, any>;

	   await ensureStaffProposalAcceptanceForAction({
	     supabase,
	     storeId: identity.store_id,
	     proposalId: input.proposalId,
	     actorProfileId: identity.id,
	     proposalRow: loadedPropRow,
	     clientDocument: normalizedClientDocument,
	     reason: "staff_direct_contract_emission",
	   });
	 }

	 const { data: result, error } = await supabase.rpc("create_staff_travel_contract_from_proposal", {
	 p_proposal_id: input.proposalId,
	 p_store_id: identity.store_id,
	 p_actor_profile_id: identity.id,
	 p_client_document: normalizedClientDocument,
	 });

	 if (error) throw new Error("Falha ao emitir contrato da proposta: " + error.message);
	 if (!result?.success || !result.contract_id || !result.public_token) {
	 throw new Error("A emissão do contrato não foi confirmada pelo servidor.");
	 }

	 await appendRegulatoryAnnexToCanonicalContract({
	   supabase,
	   contractId: result.contract_id,
	   storeId: identity.store_id,
	   proposalId: input.proposalId,
	 });

	 const customTitleClean = input.customTitle?.trim() || "";
	 if (customTitleClean) {
	   await Promise.all([
	     supabase
	       .from("contracts")
	       .update({ title: customTitleClean })
	       .eq("id", result.contract_id)
	       .eq("store_id", identity.store_id),
	     supabase
	       .from("contract_versions")
	       .update({ title: customTitleClean })
	       .eq("contract_id", result.contract_id)
	       .eq("is_sealed", false),
	   ]);
	 }

	 if (!loadedPropRow) {
	   const { data: propForLink } = await supabase
	     .from("travel_proposals")
	     .select("id, title, lead_id, customer_id, converted_trip_id, pricing")
	     .eq("id", input.proposalId)
	     .eq("store_id", identity.store_id)
	     .maybeSingle();
	   if (propForLink) loadedPropRow = propForLink as Record<string, any>;
	 }

	 if (loadedPropRow) {
	   const { propagateProposalContractIssuance } = await import(
	     "./contract-proposal-propagation.server"
	   );
	   await propagateProposalContractIssuance({
	     supabase,
	     storeId: identity.store_id,
	     actorProfileId: identity.id,
	     contractId: result.contract_id,
	     publicToken: result.public_token,
	     contractTitle: customTitleClean || String(loadedPropRow.title || "Contrato de Viagem"),
	     proposalId: input.proposalId,
	     proposalRow: loadedPropRow,
	     totalValueCents: Number(
	       loadedPropRow.pricing?.total_price_cents || loadedPropRow.pricing?.total_cents || 0,
	     ),
	   });
	 }

	 return { success: true, id: result.contract_id, publicToken: result.public_token };
	 });

// ─── Buscar Contrato por ID (Workspace) ──────────────────────────────────────

export const getTravelContractById = createServerFn({ method: "GET" })
 .validator(z.object({ id: z.string().min(1) }))
 .handler(async ({ data }): Promise<TravelContractDTO | null> => {
 const supabase = getServerClient();
 const identity = await requireStaff();

 if (!identity?.id || !identity.store_id) throw new Error("Não autorizado.");

 const { data: contract, error: cErr } = await supabase
 .from("contracts")
 .select("*")
 .eq("id", data.id)
 .maybeSingle();

 if (cErr || !contract) return null;

 const meta = (contract.metadata as Record<string, any>) || {};
 const contractStoreId = contract.store_id || meta.store_id || null;
 if (
 contractStoreId !== identity.store_id &&
 contract.creator_id !== identity.id &&
 identity.role !== "platform_admin"
 ) {
 throw new Error("Acesso não autorizado a contrato de outra loja.");
 }

 // Busca a versão atual
 const { data: version } = await supabase
 .from("contract_versions")
 .select("*")
 .eq("contract_id", data.id)
 .eq("version_number", contract.current_version)
 .maybeSingle();

 let storeRow: any = null;
 const resolvedStoreIdForHydration = contract.store_id || meta.store_id || null;
 if (resolvedStoreIdForHydration) {
 const { data: s } = await supabase
 .from("stores")
 .select("name, cnpj, address, settings")
 .eq("id", resolvedStoreIdForHydration)
 .maybeSingle();
 storeRow = s;
 }

 return rowToContractDTO(contract, version, storeRow);
 });

// ─── Buscar Contrato Público por Token (Mobile Signature) ──────────────────

export const getPublicTravelContractByToken = createServerFn({ method: "GET" })
	.validator(z.object({ token: z.string().min(8).max(160) }))
	.handler(async ({ data }): Promise<TravelContractDTO | null> => {
	 const supabase = getServerClient();
	 const { data: contract, error } = await supabase.rpc("get_public_travel_contract_by_token", { p_token: data.token });
	 // Fallback se o RPC não retornar ou falhar
	 if (!error && contract && typeof contract === "object" && contract.public_token === data.token && typeof contract.id === "string") {
	   const rawClauses = Array.isArray((contract as any).clauses) && (contract as any).clauses.length > 0 ? (contract as any).clauses : CANONICAL_TOURISM_CLAUSES;
	   return {
	     ...(contract as TravelContractDTO),
	     clauses: rawClauses.map((cl: any, idx: number) => ({
	       number: Number(cl.number || idx + 1),
	       section: String(cl.section || cl.title || `DISPOSIÇÃO ${idx + 1}`).replace(/^CLÁUSULA\s+\d+[ªº]?\s*[-—]\s*/i, ""),
	       clause_text: String(cl.clause_text || cl.content || ""),
	       is_mandatory: cl.is_mandatory ?? true,
	     })),
	   };
	 }
	 return null;
	 });

// ─── Assinar Contrato Eletronicamente (SHA-256 + Certificado Digital) ──────

export const signTravelContract = createServerFn({ method: "POST" })
	.validator(
	 z.object({
	 token: z.string().min(8).max(160),
	 signerName: z.string().trim().min(2).max(160),
	 signerDocument: z.string().min(11).max(32),
	 signerEmail: z.string().trim().email().max(254),
	 signatureImage: z.string().max(350000).optional(),
	 acceptedTerms: z.boolean(),
	})
	)
	.handler(async ({ data }): Promise<{ success: boolean; certificateSerial: string; message: string }> => {
	 if (!data.acceptedTerms) throw new Error("O aceite explícito dos termos é obrigatório.");
	 if (typeof data.signerEmail !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.signerEmail.trim())) {
	 throw new Error("Um e-mail válido do signatário é obrigatório.");
	 }
	 const request = getRequest();
	 const { getRealClientIP } = await import("@/lib/network-telemetry.server");
	 const supabase = getServerClient();
	 const { data: result, error } = await supabase.rpc("sign_public_travel_contract", {
	 p_token: data.token,
	 p_signer_name: data.signerName.trim(),
	 p_signer_document: data.signerDocument.replace(/\D/g, ""),
	 p_signer_email: data.signerEmail.trim().toLowerCase(),
	 p_signature_image: data.signatureImage ?? null,
	 p_ip_address: getRealClientIP(request),
	 p_user_agent: request.headers.get("user-agent")?.slice(0, 1024) ?? "",
	 p_accepted_terms: true,
	 });
	 if (error) throw new Error("Falha ao registrar a assinatura: " + error.message);
	 if (!result?.success || typeof result.certificate_serial !== "string") {
	 throw new Error("A assinatura não foi confirmada pelo servidor.");
	 }
	 return { success: true, certificateSerial: result.certificate_serial, message: result.message };
	 });

// ─── Listagem de Contratos da Agência (Workspace) ──────────────────────────

export const listAgencyTravelContracts = createServerFn({ method: "GET" })
 .validator(
 z
 .object({
 status: z.string().optional(),
 search: z.string().optional(),
 })
 .optional()
 )
 .handler(async ({ data }): Promise<TravelContractDTO[]> => {
 const supabase = getServerClient();
 const identity = await requireStaff();

 if (!identity?.id || !identity.store_id) return [];

 let query = supabase
 .from("contracts")
 .select("*")
 .in("category", ["tourism", "tourism_package"])
 .order("created_at", { ascending: false });

 query = query.or(`store_id.eq.${identity.store_id},metadata->>store_id.eq.${identity.store_id}`);

 if (data?.status && data.status !== "all") {
 query = query.eq("status", data.status);
 }

 const { data: rows, error } = await query;

 if (error) throw new Error(`[travel-contract:listContracts] Falha ao consultar contratos: ${error?.message}`);

 // Busca versões em lote
 const contractIds = rows.map((r: any) => r.id);
 const { data: versions } = contractIds.length > 0
 ? await supabase
 .from("contract_versions")
 .select("*")
 .in("contract_id", contractIds)
 : { data: [] };

 const versionMap = new Map<string, any>();
 (versions || []).forEach((v: any) => {
 const existing = versionMap.get(v.contract_id);
 if (!existing || v.version_number > existing.version_number) {
 versionMap.set(v.contract_id, v);
 }
 });

 return rows
 .filter((r: any) => {
 const meta = r.metadata as Record<string, any> || {};
 if (!data?.search) return true;
 const s = data.search.toLowerCase();
 return (
 (meta.client_name || "").toLowerCase().includes(s) ||
 (meta.destination || "").toLowerCase().includes(s) ||
 (r.title || "").toLowerCase().includes(s)
 );
 })
 .map((row: any) => rowToContractDTO(row, versionMap.get(row.id), null));
 });

// ─── 7. Exclusão de Contrato de Viagem ────────────────────────────────────────

export const deleteTravelContract = createServerFn({ method: "POST" })
 .validator(z.object({ id: z.string().uuid() }))
 .handler(async ({ data }): Promise<{ success: boolean }> => {
 const supabase = getServerClient();
 const identity = await requireStaff();

 if (!identity?.id || !identity.store_id) throw new Error("Sessão staff sem loja ativa.");

 const { data: existingContract, error: lookupErr } = await supabase
 .from("contracts")
 .select("id, store_id, metadata, status")
 .eq("id", data.id)
 .maybeSingle();

 if (lookupErr || !existingContract) {
 throw new Error("Contrato não encontrado.");
 }
 const meta = (existingContract.metadata as Record<string, any>) || {};
 const contractStoreId = existingContract.store_id || meta.store_id || null;
 if (
 contractStoreId !== identity.store_id &&
 identity.role !== "platform_admin"
 ) {
 throw new Error("Acesso negado: contrato pertence a outra loja.");
 }
 if (existingContract.status === "signed" || existingContract.status === "completed") {
 throw new Error("Contratos já assinados possuem fé pública e não podem ser excluídos.");
 }

 // Remove versões associadas primeiro
 const { error: verErr } = await supabase.from("contract_versions").delete().eq("contract_id", data.id);
 if (verErr) throw new Error(`Erro ao remover versões do contrato: ${verErr.message}`);

 // Remove o contrato com trava de tenant
 const { error } = await supabase
 .from("contracts")
 .delete()
 .eq("id", data.id);

  if (error) {
    throw new Error(`Erro ao excluir contrato: ${error.message}`);
  }

  return { success: true };
});

export const duplicateTravelContract = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ success: boolean; id: string; publicToken: string }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();
    if (!identity.id || !identity.store_id) throw new Error("Sessão staff sem loja ativa.");

    const { data: contract, error: findErr } = await supabase
      .from("contracts")
      .select("*")
      .eq("id", data.id)
      .single();

    if (findErr || !contract) throw new Error("Contrato original não encontrado.");
    const meta = (contract.metadata as Record<string, any>) || {};
    if (
      (contract.store_id || meta.store_id) &&
      (contract.store_id || meta.store_id) !== identity.store_id &&
      identity.role !== "platform_admin"
    ) {
      throw new Error("Acesso não autorizado a este contrato.");
    }

    const { data: version } = await supabase
      .from("contract_versions")
      .select("*")
      .eq("contract_id", data.id)
      .eq("version_number", contract.current_version)
      .maybeSingle();

    const clonedTitle = `${version?.title || contract.title || "Contrato de Viagem"} (Cópia)`;
    const { data: result, error: rpcErr } = await supabase.rpc("create_staff_travel_contract", {
      p_contract_data: {
        proposalId: meta.proposal_id || undefined,
        leadId: meta.lead_id || undefined,
        contractTitle: clonedTitle,
        clientName: meta.client_name || "Cliente a definir",
        clientDocument: meta.client_document || "00000000000",
        clientEmail: meta.client_email || undefined,
        clientPhone: meta.client_phone || "0000000000",
        clientAddress: meta.client_address || undefined,
        destination: meta.destination || "Destino a definir",
        travelStartDate: meta.travel_start_date || undefined,
        travelEndDate: meta.travel_end_date || undefined,
        packageSummary: meta.package_summary || clonedTitle,
        totalValueCents: Number(meta.total_value_cents) || 0,
        paymentConditions: meta.payment_conditions || "A combinar com a agência",
        passengers: Array.isArray(meta.passengers) ? meta.passengers : [],
        customClauses: Array.isArray(version?.clauses) ? version.clauses : undefined,
      },
      p_store_id: identity.store_id,
      p_actor_profile_id: identity.id,
    });

    if (rpcErr) throw new Error("Falha ao duplicar contrato: " + rpcErr.message);
    if (!result?.success || !result.contract_id || !result.public_token) {
      throw new Error("A duplicação do contrato não foi confirmada pelo servidor.");
    }
    return { success: true, id: result.contract_id, publicToken: result.public_token };
  });

export const updateTravelContractDraft = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      contractTitle: z.string().min(3).max(200).optional(),
      clientName: z.string().min(2).max(160).optional(),
      destination: z.string().min(2).max(160).optional(),
      packageSummary: z.string().min(3).max(2000).optional(),
      totalValueCents: z.number().int().min(0).optional(),
      paymentConditions: z.string().min(3).max(1000).optional(),
      travelStartDate: z.string().nullable().optional(),
      travelEndDate: z.string().nullable().optional(),
    })
  )
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const supabase = getServerClient();
    const identity = await requireStaff();
    if (!identity.id || !identity.store_id) throw new Error("Sessão staff sem loja ativa.");

    const { data: contract, error: findErr } = await supabase
      .from("contracts")
      .select("id, status, title, metadata, current_version, store_id")
      .eq("id", data.id)
      .single();

    if (findErr || !contract) throw new Error("Contrato não encontrado.");
    if (contract.status === "signed") {
      throw new Error("Contratos já assinados digitalmente não podem ter termos modificados.");
    }

    const meta = (contract.metadata as Record<string, any>) || {};
    if (
      (contract.store_id || meta.store_id) &&
      (contract.store_id || meta.store_id) !== identity.store_id &&
      identity.role !== "platform_admin"
    ) {
      throw new Error("Acesso não autorizado a este contrato.");
    }

    const nextMeta = {
      ...meta,
      ...(data.clientName !== undefined ? { client_name: data.clientName.trim() } : {}),
      ...(data.destination !== undefined ? { destination: data.destination.trim() } : {}),
      ...(data.packageSummary !== undefined ? { package_summary: data.packageSummary.trim() } : {}),
      ...(data.totalValueCents !== undefined ? { total_value_cents: data.totalValueCents } : {}),
      ...(data.paymentConditions !== undefined ? { payment_conditions: data.paymentConditions.trim() } : {}),
      ...(data.travelStartDate !== undefined ? { travel_start_date: data.travelStartDate } : {}),
      ...(data.travelEndDate !== undefined ? { travel_end_date: data.travelEndDate } : {}),
    };

    const nextTitle = data.contractTitle !== undefined ? data.contractTitle.trim() : contract.title;
    const { error: updErr } = await supabase
      .from("contracts")
      .update({
        title: nextTitle,
        metadata: nextMeta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id);

    if (updErr) throw new Error("Erro ao atualizar minuta do contrato: " + updErr.message);

    if (data.contractTitle !== undefined) {
      await supabase
        .from("contract_versions")
        .update({ title: nextTitle })
        .eq("contract_id", data.id)
        .eq("version_number", contract.current_version);
    }

    return { success: true };
  });

export const createContractAddendum = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      title: z.string().min(2),
      content: z.string().min(2),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: contractRow, error: contractErr } = await supabase
      .from("contracts")
      .select("id, store_id, metadata")
      .eq("id", data.contractId)
      .maybeSingle();

    if (contractErr || !contractRow) {
      throw new Error("Contrato não encontrado.");
    }
    const meta = (contractRow.metadata as Record<string, any>) || {};
    const contractStoreId = contractRow.store_id || meta.store_id || null;
    if (contractStoreId !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso não autorizado para adicionar aditivo neste contrato.");
    }

    const { data: addendum, error } = await supabase
      .from("contract_addendums")
      .insert({
        contract_id: data.contractId,
        title: data.title,
        content: data.content,
        status: "pending_signature",
      })
      .select("*")
      .single();

    if (error) throw new Error("Erro ao criar aditivo: " + error.message);

    const { error: auditErr } = await supabase.from("contract_audit_chain").insert({
      contract_id: data.contractId,
      action: "ADDENDUM_CREATED",
      metadata: { addendum_id: addendum.id, title: data.title, user_id: identity.id },
    });
    if (auditErr) {
      throw new Error("Aditivo criado, mas falha ao registrar trilha de auditoria: " + auditErr.message);
    }

    return addendum;
  });

export const listContractAddendums = createServerFn({ method: "GET" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { contractId } = data;
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: contractRow, error: contractErr } = await supabase
      .from("contracts")
      .select("id, store_id, metadata")
      .eq("id", contractId)
      .maybeSingle();

    if (contractErr || !contractRow) {
      throw new Error("Contrato não encontrado.");
    }
    const meta = (contractRow.metadata as Record<string, any>) || {};
    const contractStoreId = contractRow.store_id || meta.store_id || null;
    if (contractStoreId !== identity.store_id && identity.role !== "platform_admin") {
      throw new Error("Acesso não autorizado aos aditivos deste contrato.");
    }

    const { data: rows, error } = await supabase
      .from("contract_addendums")
      .select("*")
      .eq("contract_id", contractId)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(`Erro ao carregar aditivos do contrato: ${error.message}`);
    }

    return rows || [];
  });

export const GenerateTravelReservationCheckoutSchema = z.object({
  classifiedId: z.string().uuid().optional().nullable(),
  proposalId: z.string().uuid().optional().nullable(),
  leadId: z.string().uuid().optional().nullable(),
  storeId: z.string().uuid().optional().nullable(),
  clientName: z.string().min(2, "Nome do cliente obrigatório"),
  clientPhone: z.string().min(8, "Telefone obrigatório"),
  clientEmail: z.string().email().optional().nullable(),
  clientDocument: z.string().optional().nullable(),
  destination: z.string().min(2, "Destino obrigatório"),
  packageSummary: z.string().min(3, "Resumo do pacote obrigatório"),
  totalValueCents: z.number().int().min(0).default(0),
  travelStartDate: z.string().optional().nullable(),
  travelEndDate: z.string().optional().nullable(),
  passengers: z.array(z.object({ name: z.string(), document: z.string().optional() })).default([]),
  customFields: z.record(z.unknown()).optional(),
  itinerary: z.array(z.any()).optional(),
  generatePix: z.boolean().default(true),
});

export const generateTravelReservationCheckout = createServerFn({ method: "POST" })
  .validator(GenerateTravelReservationCheckoutSchema)
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    let storeId = input.storeId || identity?.store_id;

    if (!storeId && input.classifiedId) {
      const { data: cl } = await supabase
        .from("classifieds")
        .select("store_id")
        .eq("id", input.classifiedId)
        .maybeSingle();
      if (cl?.store_id) {
        storeId = cl.store_id;
      }
    }

    let storeRow: any = null;
    if (storeId) {
      const { data: s, error: storeError } = await supabase
        .from("stores")
        .select("id, name, cnpj, phone, settings")
        .eq("id", storeId)
        .maybeSingle();
      if (storeError) throw new Error("Erro ao carregar configuração da agência: " + storeError.message);
      storeRow = s;
    }

    // Validar e preparar a cobrança antes de qualquer escrita de contrato.
    let pixBrCode: string | null = null;
    if (input.generatePix && input.totalValueCents > 0) {
      const storeSettings = (storeRow?.settings as Record<string, unknown>) || {};
      const configuredPixKey = typeof storeSettings.pix_key === "string" ? storeSettings.pix_key.trim() : "";
      if (!configuredPixKey) {
        throw new Error("Chave Pix da agência não configurada. Configure a chave Pix nas configurações da empresa antes de gerar cobranças.");
      }
      pixBrCode = generatePixBrCode({
        pixKey: configuredPixKey,
        amountCents: input.totalValueCents,
        merchantName: (storeRow?.name || "AGENCIA DE TURISMO").trim(),
        merchantCity: "BRASIL",
        txId: (input.proposalId || input.classifiedId || "RESERVA").slice(0, 20),
        description: input.packageSummary.slice(0, 30),
      });
    }

    let actorProfileId: string | null = identity?.id || null;
    let contractId: string | null = null;
    let publicToken: string | null = null;

    if (storeId && actorProfileId) {
      const { data: contractResult, error: contractErr } = await supabase.rpc(
        "create_staff_travel_contract",
        {
          p_contract_data: {
            contractTitle: `Contrato de Viagem - ${input.destination}`,
            proposalId: input.proposalId || undefined,
            leadId: input.leadId || undefined,
            clientName: input.clientName,
            clientPhone: input.clientPhone,
            clientEmail: input.clientEmail || undefined,
            clientDocument: input.clientDocument || "00000000000",
            destination: input.destination,
            packageSummary: input.packageSummary,
            totalValueCents: input.totalValueCents,
            paymentConditions: input.generatePix && input.totalValueCents > 0
              ? `À vista via Pix no valor de ${formatMoney(input.totalValueCents)}`
              : "A combinar com a agência",
            travelStartDate: input.travelStartDate || undefined,
            travelEndDate: input.travelEndDate || undefined,
            passengers: input.passengers,
            ...(input.customFields ? { customFields: input.customFields } : {}),
            ...(input.itinerary ? { itinerary: input.itinerary } : {}),
          },
          p_store_id: storeId,
          p_actor_profile_id: actorProfileId,
        },
      );

      if (contractErr || !contractResult?.success) {
        throw new Error(
          `Erro ao gerar contrato de reserva: ${contractErr?.message || contractResult?.error || "falha no RPC"}`,
        );
      }
      contractId = contractResult.contract_id;
      publicToken = contractResult.public_token;
    }

    const appOrigin = process.env.VITE_APP_URL || "https://waesy.com";
    const contractUrl = publicToken ? `${appOrigin}/contrato/${publicToken}` : null;

    let whatsappMessage = `*Reserva de Viagem - ${input.destination}*\n` +
      `*Pacote:* ${input.packageSummary}\n` +
      `*Titular:* ${input.clientName} (${input.clientPhone})\n`;

    if (input.passengers.length > 0) {
      whatsappMessage += `*Passageiros:* ${input.passengers.map((p) => p.name).join(", ")}\n`;
    }
    if (input.totalValueCents > 0) {
      whatsappMessage += `*Valor Total:* ${formatMoney(input.totalValueCents)}\n`;
    }
    if (contractUrl) {
      whatsappMessage += `\n*Link para Assinatura do Contrato de Viagem:*\n${contractUrl}\n`;
    }
    if (pixBrCode) {
      whatsappMessage += `\n*Codigo Pix Copia e Cola para Sinal/Reserva:*\n${pixBrCode}\n`;
    }

    return {
      success: true,
      contractId,
      publicToken,
      contractUrl,
      pixBrCode,
      whatsappMessage,
    };
  });

// ─── 9. Gestão de Templates de Contratos & Cláusulas Customizadas ────────────

export const ContractClauseSchema = z.object({
  number: z.number().int().positive(),
  section: z.string().min(2),
  clause_text: z.string().min(5),
  is_mandatory: z.boolean().default(true),
});

export const SaveContractTemplateSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
  clauses: z.array(ContractClauseSchema).min(1, "O template deve conter ao menos uma cláusula"),
  isDefault: z.boolean().default(false),
});

export const listAgencyContractTemplates = createServerFn({ method: "GET" })
  .handler(async (): Promise<{
    templates: Array<{
      id: string;
      title: string;
      description?: string;
      clauses: ContractClauseDTO[];
      isDefault: boolean;
      updatedAt: string;
    }>;
  }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: rows, error } = await supabase
      .from("travel_contract_templates")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false });

    if (error || !rows || rows.length === 0) {
      // Retorna template canônico padrão Embratur/CDC
      return {
        templates: [
          {
            id: "default-canonical-template",
            title: "Contrato Padrão de Prestação de Serviços Turísticos",
            description: "Template regulamentado com cláusulas padrão Embratur, CDC e retenção de honorários de agência.",
            clauses: CANONICAL_TOURISM_CLAUSES,
            isDefault: true,
            updatedAt: new Date().toISOString(),
          },
        ],
      };
    }

    return {
      templates: rows.map((r: any) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        clauses: r.clauses || CANONICAL_TOURISM_CLAUSES,
        isDefault: !!r.is_default,
        updatedAt: r.updated_at || r.created_at,
      })),
    };
  });

export const saveAgencyContractTemplate = createServerFn({ method: "POST" })
  .validator(SaveContractTemplateSchema)
  .handler(async ({ data }) => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    if (data.id) {
      const { data: existingTpl, error: lookupErr } = await supabase
        .from("travel_contract_templates")
        .select("id, store_id")
        .eq("id", data.id)
        .maybeSingle();
      if (lookupErr) {
        throw new Error("Erro ao validar template existente: " + lookupErr.message);
      }
      if (existingTpl && existingTpl.store_id !== identity.store_id && identity.role !== "platform_admin") {
        throw new Error("Acesso negado: template pertence a outra agência.");
      }
    }

    if (data.isDefault) {
      const { error: resetErr } = await supabase
        .from("travel_contract_templates")
        .update({ is_default: false })
        .eq("store_id", identity.store_id);
      if (resetErr) {
        throw new Error("Erro ao atualizar template padrão anterior: " + resetErr.message);
      }
    }

    const { data: row, error } = await supabase
      .from("travel_contract_templates")
      .upsert(
        {
          id: data.id || undefined,
          store_id: identity.store_id,
          title: data.title,
          description: data.description || null,
          clauses: data.clauses,
          is_default: data.isDefault,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (error) {
      throw new Error("Erro ao salvar template de contrato: " + error.message);
    }

    return {
      success: true,
      template: row,
    };
  });


