/**
 * Kanban Configuration Server Functions (Waesy BFF)
 * 
 * Permite que lojistas e gestores personalizem colunas, nomes, cores e propósitos de Kanbans
 * (Tarefas, Comercial/CRM, Orçamentos, Suporte, Turismo).
 * 
 * 100% Real no Supabase | Zero Mocks | Multi-Tenant Seguro por store_id
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  getNicheKanbanPreset,
  getNicheKanbanStages,
  listAllNicheKanbanPresets,
  resolveKanbanNicheId,
  type KanbanCardVariant,
  type KanbanPurpose,
} from "@/lib/niches/kanban-niche-taxonomy";

import type {
  TaskPhaseAutomations,
  TaskPhaseRules,
} from "@/lib/tasks/pipe-engine";

export type { KanbanCardVariant, KanbanPurpose };

export type KanbanDepartment = "rh" | "compras" | "operacoes" | "comercial" | "projetos" | "geral";

export type KanbanNiche = string;

export interface KanbanStageDTO {
  id?: string;
  stage_key: string;
  title: string;
  purpose: KanbanPurpose;
  color: string;
  sort_order: number;
  is_visible: boolean;
  description?: string;
  sla_minutes?: number;
  wip_limit?: number;
  phase_rules?: TaskPhaseRules;
  automations?: TaskPhaseAutomations;
  card_variant?: KanbanCardVariant;
  department?: KanbanDepartment;
  niche?: KanbanNiche;
  synonyms?: string[];
  conversion_event_name?: string | null;
  auto_cadence_workflow_id?: string | null;
}

export interface KanbanPresetDefinition {
  presetKey: string;
  title: string;
  department: KanbanDepartment;
  niche: KanbanNiche;
  cardVariant: KanbanCardVariant;
  stages: KanbanStageDTO[];
}

export const KANBAN_DEFAULTS: Record<string, KanbanStageDTO[]> = {
  tasks: [
    { stage_key: "todo", title: "A Fazer", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
    { stage_key: "in_progress", title: "Em Andamento", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "review", title: "Em Revisão", purpose: "review", color: "var(--warning)", sort_order: 2, is_visible: true },
    { stage_key: "done", title: "Concluído", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true },
  ],
  turismo: getNicheKanbanStages("tourism").map((s) => ({
    stage_key: s.stage_key,
    title: s.title,
    purpose: s.purpose,
    color: s.color,
    sort_order: s.sort_order,
    is_visible: s.is_visible,
    sla_minutes: s.sla_minutes,
    description: s.description,
    card_variant: s.card_variant || "commercial",
    department: "comercial" as const,
    niche: "turismo",
    synonyms: s.synonyms,
  })),
  commercial_crm: getNicheKanbanStages("generic").map((s) => ({
    stage_key: s.stage_key,
    title: s.title,
    purpose: s.purpose,
    color: s.color,
    sort_order: s.sort_order,
    is_visible: s.is_visible,
    sla_minutes: s.sla_minutes,
    description: s.description,
    card_variant: s.card_variant || "commercial",
    department: "comercial" as const,
    niche: "geral",
    synonyms: s.synonyms,
  })),
  quotes: [
    { stage_key: "draft", title: "Rascunhos", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
    { stage_key: "sent", title: "Enviados", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "negotiating", title: "Negociando", purpose: "review", color: "var(--warning)", sort_order: 2, is_visible: true },
    { stage_key: "approved", title: "Aprovados", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true },
    { stage_key: "rejected", title: "Recusados", purpose: "lost", color: "var(--destructive)", sort_order: 4, is_visible: true },
  ],
  support_tickets: [
    { stage_key: "open", title: "Aguardando Análise", purpose: "inbox", color: "var(--warning)", sort_order: 0, is_visible: true },
    { stage_key: "in_progress", title: "Em Atendimento", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "resolved", title: "Resolvidos", purpose: "won", color: "var(--success)", sort_order: 2, is_visible: true },
    { stage_key: "archived", title: "Arquivados", purpose: "archived", color: "var(--muted-foreground)", sort_order: 3, is_visible: true },
  ],
  appointments: [
    { stage_key: "pending", title: "Pendente", purpose: "inbox", color: "var(--warning)", sort_order: 0, is_visible: true },
    { stage_key: "confirmed", title: "Confirmado", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "in_service", title: "Em Atendimento", purpose: "in_progress", color: "var(--accent-foreground)", sort_order: 2, is_visible: true },
    { stage_key: "completed", title: "Concluído", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true },
    { stage_key: "cancelled", title: "Cancelado", purpose: "lost", color: "var(--destructive)", sort_order: 4, is_visible: true },
  ],
  agenda: [
    { stage_key: "pending", title: "Pendente", purpose: "inbox", color: "var(--warning)", sort_order: 0, is_visible: true },
    { stage_key: "confirmed", title: "Confirmado", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "in_service", title: "Em Atendimento", purpose: "in_progress", color: "var(--accent-foreground)", sort_order: 2, is_visible: true },
    { stage_key: "completed", title: "Concluído", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true },
    { stage_key: "cancelled", title: "Cancelado", purpose: "lost", color: "var(--destructive)", sort_order: 4, is_visible: true },
  ],
  orders: [
    { stage_key: "pending", title: "Pendente", purpose: "inbox", color: "var(--warning)", sort_order: 0, is_visible: true },
    { stage_key: "preparing", title: "Em Preparo", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "ready", title: "Pronto", purpose: "review", color: "var(--accent-foreground)", sort_order: 2, is_visible: true },
    { stage_key: "dispatched", title: "Em Despacho", purpose: "in_progress", color: "var(--primary)", sort_order: 3, is_visible: true },
    { stage_key: "delivered", title: "Entregue", purpose: "won", color: "var(--success)", sort_order: 4, is_visible: true },
    { stage_key: "cancelled", title: "Cancelado", purpose: "lost", color: "var(--destructive)", sort_order: 5, is_visible: true },
  ],
  pedidos: [
    { stage_key: "pending", title: "Pendente", purpose: "inbox", color: "var(--warning)", sort_order: 0, is_visible: true },
    { stage_key: "preparing", title: "Em Preparo", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "ready", title: "Pronto", purpose: "review", color: "var(--accent-foreground)", sort_order: 2, is_visible: true },
    { stage_key: "dispatched", title: "Em Despacho", purpose: "in_progress", color: "var(--primary)", sort_order: 3, is_visible: true },
    { stage_key: "delivered", title: "Entregue", purpose: "won", color: "var(--success)", sort_order: 4, is_visible: true },
    { stage_key: "cancelled", title: "Cancelado", purpose: "lost", color: "var(--destructive)", sort_order: 5, is_visible: true },
  ],
  customers: [
    { stage_key: "lead", title: "Novo Lead", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
    { stage_key: "prospect", title: "Em Sondagem", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "active", title: "Cliente Ativo", purpose: "won", color: "var(--success)", sort_order: 2, is_visible: true },
    { stage_key: "vip", title: "Cliente VIP", purpose: "won", color: "var(--accent-foreground)", sort_order: 3, is_visible: true },
    { stage_key: "inactive", title: "Inativo", purpose: "lost", color: "var(--destructive)", sort_order: 4, is_visible: true },
  ],
  clientes: [
    { stage_key: "lead", title: "Novo Lead", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true },
    { stage_key: "prospect", title: "Em Sondagem", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true },
    { stage_key: "active", title: "Cliente Ativo", purpose: "won", color: "var(--success)", sort_order: 2, is_visible: true },
    { stage_key: "vip", title: "Cliente VIP", purpose: "won", color: "var(--accent-foreground)", sort_order: 3, is_visible: true },
    { stage_key: "inactive", title: "Inativo", purpose: "lost", color: "var(--destructive)", sort_order: 4, is_visible: true },
  ],
};

export const KANBAN_PRESETS_CATALOG: Record<string, KanbanPresetDefinition> = {
  hr_recruitment: {
    presetKey: "hr_recruitment",
    title: "RH: Recrutamento e Seleção",
    department: "rh",
    niche: "geral",
    cardVariant: "hr_talent",
    stages: [
      { stage_key: "talent_pool", title: "Banco de Talentos", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true, card_variant: "hr_talent", department: "rh" },
      { stage_key: "screening", title: "Triagem Curricular", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true, card_variant: "hr_talent", department: "rh" },
      { stage_key: "technical_interview", title: "Entrevista Técnica", purpose: "in_progress", color: "var(--warning)", sort_order: 2, is_visible: true, card_variant: "hr_talent", department: "rh" },
      { stage_key: "proposal", title: "Proposta Feita", purpose: "review", color: "var(--accent-foreground)", sort_order: 3, is_visible: true, card_variant: "hr_talent", department: "rh" },
      { stage_key: "hired", title: "Contratado", purpose: "won", color: "var(--success)", sort_order: 4, is_visible: true, card_variant: "hr_talent", department: "rh" },
      { stage_key: "future_pool", title: "Banco Futuro", purpose: "archived", color: "var(--muted-foreground)", sort_order: 5, is_visible: true, card_variant: "hr_talent", department: "rh" },
    ],
  },
  hr_onboarding: {
    presetKey: "hr_onboarding",
    title: "RH: Admissão e Onboarding",
    department: "rh",
    niche: "geral",
    cardVariant: "hr_onboarding",
    stages: [
      { stage_key: "admission_approved", title: "Admissão Aprovada", purpose: "inbox", color: "var(--primary)", sort_order: 0, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "docs_collection", title: "Coleta de Documentos", purpose: "in_progress", color: "var(--warning)", sort_order: 1, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "medical_exam", title: "Exame Admissional ASO", purpose: "in_progress", color: "var(--warning-strong)", sort_order: 2, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "contract_signing", title: "Contrato Assinado", purpose: "review", color: "var(--accent-foreground)", sort_order: 3, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "setup_access", title: "Acessos e Equipamentos", purpose: "review", color: "var(--primary)", sort_order: 4, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "active_integrated", title: "Colaborador Integrado", purpose: "won", color: "var(--success)", sort_order: 5, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
    ],
  },
  hr_offboarding: {
    presetKey: "hr_offboarding",
    title: "RH: Desligamento",
    department: "rh",
    niche: "geral",
    cardVariant: "hr_onboarding",
    stages: [
      { stage_key: "notice", title: "Aviso Prévio", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "exit_interview", title: "Entrevista de Saída", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "demissional_aso", title: "ASO Demissional", purpose: "in_progress", color: "var(--warning)", sort_order: 2, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "asset_return", title: "Devolução de Ativos", purpose: "review", color: "var(--warning-strong)", sort_order: 3, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "trct_homologation", title: "Homologação TRCT", purpose: "won", color: "var(--success)", sort_order: 4, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
      { stage_key: "archived", title: "Prontuário Arquivado", purpose: "archived", color: "var(--muted-foreground)", sort_order: 5, is_visible: true, card_variant: "hr_onboarding", department: "rh" },
    ],
  },
  purchasing_supplies: {
    presetKey: "purchasing_supplies",
    title: "Compras e Fornecedores",
    department: "compras",
    niche: "geral",
    cardVariant: "purchasing",
    stages: [
      { stage_key: "internal_req", title: "Requisição Interna", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true, card_variant: "purchasing", department: "compras" },
      { stage_key: "quotation", title: "Cotação Fornecedores", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true, card_variant: "purchasing", department: "compras" },
      { stage_key: "approval", title: "Aprovação de Alçada", purpose: "review", color: "var(--warning)", sort_order: 2, is_visible: true, card_variant: "purchasing", department: "compras" },
      { stage_key: "po_issued", title: "Pedido Emitido", purpose: "review", color: "var(--accent-foreground)", sort_order: 3, is_visible: true, card_variant: "purchasing", department: "compras" },
      { stage_key: "in_transit", title: "Em Trânsito", purpose: "in_progress", color: "var(--primary)", sort_order: 4, is_visible: true, card_variant: "purchasing", department: "compras" },
      { stage_key: "dock_received", title: "Recebido na Doca", purpose: "won", color: "var(--success)", sort_order: 5, is_visible: true, card_variant: "purchasing", department: "compras" },
    ],
  },
  kds_kitchen: {
    presetKey: "kds_kitchen",
    title: "KDS Cozinha e Bar",
    department: "operacoes",
    niche: "gastronomia",
    cardVariant: "kds",
    stages: [
      { stage_key: "order_inbox", title: "Pedido Recebido", purpose: "inbox", color: "var(--primary)", sort_order: 0, is_visible: true, sla_minutes: 5, card_variant: "kds", department: "operacoes", niche: "gastronomia" },
      { stage_key: "preparing", title: "Em Preparo", purpose: "in_progress", color: "var(--warning)", sort_order: 1, is_visible: true, sla_minutes: 15, card_variant: "kds", department: "operacoes", niche: "gastronomia" },
      { stage_key: "finishing", title: "Montagem e Finalização", purpose: "review", color: "var(--accent-foreground)", sort_order: 2, is_visible: true, sla_minutes: 5, card_variant: "kds", department: "operacoes", niche: "gastronomia" },
      { stage_key: "ready_expedition", title: "Pronto para Expedição", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true, sla_minutes: 3, card_variant: "kds", department: "operacoes", niche: "gastronomia" },
      { stage_key: "collected", title: "Retirado pelo Garçom", purpose: "archived", color: "var(--muted-foreground)", sort_order: 4, is_visible: true, card_variant: "kds", department: "operacoes", niche: "gastronomia" },
    ],
  },
  picking_separation: {
    presetKey: "picking_separation",
    title: "Separação e Picking",
    department: "operacoes",
    niche: "supermercado",
    cardVariant: "picking",
    stages: [
      { stage_key: "pending_separation", title: "Fila de Separação", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true, sla_minutes: 10, card_variant: "picking", department: "operacoes", niche: "supermercado" },
      { stage_key: "picking_active", title: "Em Separação", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true, sla_minutes: 20, card_variant: "picking", department: "operacoes", niche: "supermercado" },
      { stage_key: "weight_check", title: "Pesagem e Bipagem", purpose: "review", color: "var(--warning)", sort_order: 2, is_visible: true, sla_minutes: 8, card_variant: "picking", department: "operacoes", niche: "supermercado" },
      { stage_key: "packed_checkout", title: "Embalado e Conferido", purpose: "won", color: "var(--success)", sort_order: 3, is_visible: true, sla_minutes: 5, card_variant: "picking", department: "operacoes", niche: "supermercado" },
      { stage_key: "waiting_courier", title: "Aguardando Entregador", purpose: "review", color: "var(--accent-foreground)", sort_order: 4, is_visible: true, sla_minutes: 10, card_variant: "picking", department: "operacoes", niche: "supermercado" },
    ],
  },
  service_order_workshop: {
    presetKey: "service_order_workshop",
    title: "Oficina: Ordem de Serviço",
    department: "operacoes",
    niche: "oficina",
    cardVariant: "service_order",
    stages: [
      { stage_key: "reception", title: "Check-in do Veículo", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
      { stage_key: "diagnosis", title: "Diagnóstico Técnico", purpose: "in_progress", color: "var(--warning)", sort_order: 1, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
      { stage_key: "budget_approval", title: "Orçamento com Cliente", purpose: "review", color: "var(--primary)", sort_order: 2, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
      { stage_key: "parts_waiting", title: "Aguardando Peças", purpose: "review", color: "var(--warning-strong)", sort_order: 3, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
      { stage_key: "repair_active", title: "Reparo em Execução", purpose: "in_progress", color: "var(--accent-foreground)", sort_order: 4, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
      { stage_key: "quality_test", title: "Teste de Rodagem", purpose: "review", color: "var(--primary)", sort_order: 5, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
      { stage_key: "delivered", title: "Entregue ao Cliente", purpose: "won", color: "var(--success)", sort_order: 6, is_visible: true, card_variant: "service_order", department: "operacoes", niche: "oficina" },
    ],
  },
  projects_engineering: {
    presetKey: "projects_engineering",
    title: "Imobiliária: Projetos e Obras",
    department: "projetos",
    niche: "imobiliaria",
    cardVariant: "standard",
    stages: [
      { stage_key: "briefing", title: "Briefing e Viabilidade", purpose: "inbox", color: "var(--muted-foreground)", sort_order: 0, is_visible: true, card_variant: "standard", department: "projetos", niche: "imobiliaria" },
      { stage_key: "draft_design", title: "Anteprojeto", purpose: "in_progress", color: "var(--primary)", sort_order: 1, is_visible: true, card_variant: "standard", department: "projetos", niche: "imobiliaria" },
      { stage_key: "executive", title: "Projeto Executivo", purpose: "in_progress", color: "var(--accent-foreground)", sort_order: 2, is_visible: true, card_variant: "standard", department: "projetos", niche: "imobiliaria" },
      { stage_key: "legal_approval", title: "Aprovação e Alvará", purpose: "review", color: "var(--warning)", sort_order: 3, is_visible: true, card_variant: "standard", department: "projetos", niche: "imobiliaria" },
      { stage_key: "construction", title: "Obra em Andamento", purpose: "in_progress", color: "var(--warning-strong)", sort_order: 4, is_visible: true, card_variant: "standard", department: "projetos", niche: "imobiliaria" },
      { stage_key: "keys_delivered", title: "Entrega de Chaves", purpose: "won", color: "var(--success)", sort_order: 5, is_visible: true, card_variant: "standard", department: "projetos", niche: "imobiliaria" },
    ],
  },
  tourism_crm: {
    presetKey: "tourism_crm",
    title: "Turismo: Atendimento e Vendas",
    department: "comercial",
    niche: "turismo",
    cardVariant: "commercial",
    stages: [
      { stage_key: "new", title: "Novos Contatos", purpose: "inbox", color: "var(--primary)", sort_order: 0, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
      { stage_key: "contact", title: "Sondagem e Briefing", purpose: "in_progress", color: "var(--warning)", sort_order: 1, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
      { stage_key: "qualified", title: "Cotação em Montagem", purpose: "in_progress", color: "var(--accent-foreground)", sort_order: 2, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
      { stage_key: "proposal", title: "Proposta Enviada", purpose: "review", color: "var(--primary)", sort_order: 3, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
      { stage_key: "negotiation", title: "Em Fechamento", purpose: "review", color: "var(--warning-strong)", sort_order: 4, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
      { stage_key: "won", title: "Viagem Confirmada", purpose: "won", color: "var(--success)", sort_order: 5, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
      { stage_key: "lost", title: "Desistência", purpose: "lost", color: "var(--destructive)", sort_order: 6, is_visible: true, card_variant: "commercial", department: "comercial", niche: "turismo" },
    ],
  },
};

// Adicionar presets de operacoes e todos os presets multi-nicho no catalogo e KANBAN_DEFAULTS
listAllNicheKanbanPresets().forEach((nichePreset) => {
  const mappedStages: KanbanStageDTO[] = nichePreset.stages.map((s) => ({
    stage_key: s.stage_key,
    title: s.title,
    purpose: s.purpose,
    color: s.color,
    sort_order: s.sort_order,
    is_visible: s.is_visible,
    sla_minutes: s.sla_minutes,
    description: s.description,
    card_variant: s.card_variant || nichePreset.cardVariant,
    department: "comercial",
    niche: nichePreset.nicheId,
    synonyms: s.synonyms,
  }));
  const catalogKey = `${nichePreset.nicheId}_crm`;
  if (!KANBAN_PRESETS_CATALOG[catalogKey]) {
    KANBAN_PRESETS_CATALOG[catalogKey] = {
      presetKey: catalogKey,
      title: `CRM ${nichePreset.label}`,
      department: "comercial",
      niche: nichePreset.nicheId,
      cardVariant: nichePreset.cardVariant,
      stages: mappedStages,
    };
  }
  if (!KANBAN_PRESETS_CATALOG[nichePreset.nicheId]) {
    KANBAN_PRESETS_CATALOG[nichePreset.nicheId] = {
      presetKey: nichePreset.nicheId,
      title: `CRM ${nichePreset.label}`,
      department: "comercial",
      niche: nichePreset.nicheId,
      cardVariant: nichePreset.cardVariant,
      stages: mappedStages,
    };
  }
  KANBAN_DEFAULTS[`crm_${nichePreset.nicheId}`] = mappedStages;
  if (!KANBAN_DEFAULTS[nichePreset.nicheId]) {
    KANBAN_DEFAULTS[nichePreset.nicheId] = mappedStages;
  }
});

Object.entries(KANBAN_PRESETS_CATALOG).forEach(([key, preset]) => {
  KANBAN_DEFAULTS[key] = preset.stages;
});

export function resolveKanbanDefaults(
  module: string,
  department?: string,
  niche?: string
): KanbanStageDTO[] {
  const effectiveNiche =
    niche ||
    (department && !["comercial", "operacoes", "rh", "financeiro", "projetos", "suporte", "marketing"].includes(department)
      ? department
      : undefined);

  if (module === "tourism" || module === "turismo" || effectiveNiche === "turismo" || effectiveNiche === "tourism") {
    return KANBAN_DEFAULTS.turismo;
  }

  if (effectiveNiche && (module === "commercial_crm" || module === "crm" || !module || !KANBAN_DEFAULTS[module])) {
    const preset = getNicheKanbanPreset(effectiveNiche);
    return preset.stages.map((s) => ({
      stage_key: s.stage_key,
      title: s.title,
      purpose: s.purpose,
      color: s.color,
      sort_order: s.sort_order,
      is_visible: s.is_visible,
      sla_minutes: s.sla_minutes,
      description: s.description,
      card_variant: s.card_variant || preset.cardVariant,
      department: "comercial",
      niche: preset.nicheId,
      synonyms: s.synonyms,
    }));
  }

  if (module && KANBAN_DEFAULTS[module]) {
    return KANBAN_DEFAULTS[module];
  }

  if (department) {
    const match = Object.values(KANBAN_PRESETS_CATALOG).find(
      (p) => p.department === department && (!niche || p.niche === niche || p.niche === "geral")
    );
    if (match) return match.stages;
  }

  if (niche) {
    const resolvedNiche = resolveKanbanNicheId(niche);
    const match =
      Object.values(KANBAN_PRESETS_CATALOG).find((p) => p.niche === niche || p.niche === resolvedNiche);
    if (match) return match.stages;
  }

  return KANBAN_DEFAULTS.tasks;
}

const TaskPhaseRulesSchema = z
  .object({
    require_assignee: z.boolean().optional(),
    require_attachment: z.boolean().optional(),
    require_checklist_complete: z.boolean().optional(),
    require_due_date: z.boolean().optional(),
    require_description: z.boolean().optional(),
    require_comment: z.boolean().optional(),
    lock_editing_to_assignees: z.boolean().optional(),
    allowed_editor_profile_ids: z.array(z.string().uuid()).optional(),
    allowed_editor_roles: z.array(z.string().min(1).max(32)).optional(),
    is_review_stage: z.boolean().optional(),
    review_approver_profile_ids: z.array(z.string().uuid()).optional(),
    auto_hide_on_enter: z.boolean().optional(),
    auto_hide_after_days: z.number().int().min(0).max(365).nullable().optional(),
    hide_from_non_assignees: z.boolean().optional(),
  })
  .optional();

const TaskPhaseAutomationsSchema = z
  .object({
    notify_assignees: z.boolean().optional(),
    notify_whatsapp: z.boolean().optional(),
    spawn_next_recurrence: z.boolean().optional(),
    sync_crm_lead_status: z.string().nullable().optional(),
    auto_assign_profile_ids: z.array(z.string().uuid()).optional(),
    auto_assign_mode: z.enum(["keep", "replace", "append"]).optional(),
    auto_hide_on_enter: z.boolean().optional(),
  })
  .optional();

const StageSchema = z.object({
  id: z.string().uuid().optional(),
  stage_key: z.string().min(1),
  title: z.string().min(1),
  purpose: z.enum(["inbox", "in_progress", "review", "won", "lost", "archived"]),
  color: z.string().min(3),
  sort_order: z.number().int().min(0),
  is_visible: z.boolean(),
  description: z.string().optional(),
  sla_minutes: z.number().int().positive().optional(),
  wip_limit: z.number().int().min(0).optional(),
  phase_rules: TaskPhaseRulesSchema,
  automations: TaskPhaseAutomationsSchema,
  card_variant: z.enum(["standard", "commercial", "kds", "picking", "service_order", "hr_talent", "hr_onboarding", "purchasing"]).optional(),
  department: z.enum(["rh", "compras", "operacoes", "comercial", "projetos", "geral"]).optional(),
  niche: z.string().min(1).max(64).optional(),
  synonyms: z.array(z.string()).optional(),
  conversion_event_name: z.string().max(64).nullable().optional(),
  auto_cadence_workflow_id: z.string().uuid().nullable().optional(),
});

/**
 * Listar estágios de Kanban para um módulo específico
 */
export const listKanbanStages = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      module: z.string().min(1),
      department: z.enum(["rh", "compras", "operacoes", "comercial", "projetos", "geral"]).optional(),
      niche: z.string().min(1).max(64).optional(),
    })
  )
  .handler(async ({ data: { storeId, module, department, niche } }): Promise<KanbanStageDTO[]> => {
    const db = getServerClient();
    let effectiveNiche = niche;

    if (!effectiveNiche && (module === "commercial_crm" || module === "crm" || module === "turismo" || module === "tourism")) {
      try {
        const { data: storeInfo } = await db
          .from("stores")
          .select("primary_niche_id, settings")
          .eq("id", storeId)
          .maybeSingle();
        if (storeInfo) {
          effectiveNiche = resolveKanbanNicheId(storeInfo as any);
        }
      } catch {
        // Fallback silencioso para resolver defaults pelo parametro de entrada
      }
    }

    const defaults = resolveKanbanDefaults(module, department, effectiveNiche);

    try {
      const { data: rows, error } = await db
        .from("kanban_stage_configs")
        .select("*")
        .eq("store_id", storeId)
        .eq("module", module)
        .order("sort_order", { ascending: true });

      if (error) {
        console.warn(`[kanban-config] Aviso ao buscar estágios customizados para ${module}: ${error.message}. Usando defaults canônicos.`);
        return defaults;
      }

      if (!rows || rows.length === 0) {
        return defaults;
      }

      if ((module === "turismo" || module === "tourism" || effectiveNiche === "turismo" || effectiveNiche === "tourism") && rows.some((r: any) => r.stage_key === "todo")) {
        console.warn(`[kanban-config] Estágios legados com 'todo' detectados para turismo. Usando defaults canônicos.`);
        return defaults;
      }

      return rows.map((r: any) => {
        const defaultMatch = defaults.find((d) => d.stage_key === r.stage_key);
        return {
          id: r.id,
          stage_key: r.stage_key,
          title: r.title,
          purpose: r.purpose as KanbanPurpose,
          color: r.color,
          sort_order: r.sort_order,
          is_visible: r.is_visible,
          sla_minutes: r.sla_minutes ?? defaultMatch?.sla_minutes,
          wip_limit: typeof r.wip_limit === "number" ? r.wip_limit : defaultMatch?.wip_limit ?? 0,
          phase_rules: (r.phase_rules && typeof r.phase_rules === "object" ? r.phase_rules : defaultMatch?.phase_rules) ?? {},
          automations: (r.automations && typeof r.automations === "object" ? r.automations : defaultMatch?.automations) ?? {},
          card_variant: r.card_variant ?? defaultMatch?.card_variant,
          department: r.department ?? defaultMatch?.department,
          niche: r.niche ?? defaultMatch?.niche,
          description: r.description ?? defaultMatch?.description,
          synonyms: defaultMatch?.synonyms,
          conversion_event_name: r.conversion_event_name ?? null,
          auto_cadence_workflow_id: r.auto_cadence_workflow_id ?? null,
        };
      });
    } catch (err: any) {
      console.error(`[kanban-config] Erro no listKanbanStages para ${module}:`, err?.message);
      return defaults;
    }
  });

/**
 * Salvar estágios customizados de Kanban
 */
export const saveKanbanStages = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      module: z.string().min(1),
      stages: z.array(StageSchema),
    })
  )
  .handler(async ({ data: { storeId, module, stages } }) => {
    const db = getServerClient();
    const { getServerIdentity, assertStoreAccess } = await import("@/lib/server-access");
    const { STAFF_ROLES } = await import("@/lib/identity-core");
    const identity = await getServerIdentity();
    (assertStoreAccess as any)(identity, STAFF_ROLES, storeId);

    try {
      const recordsToUpsert = stages.map((s, idx) => ({
        store_id: storeId,
        module,
        stage_key: s.stage_key,
        title: s.title,
        purpose: s.purpose,
        color: s.color,
        sort_order: idx,
        is_visible: s.is_visible,
        sla_minutes: s.sla_minutes ?? null,
        wip_limit: typeof s.wip_limit === "number" ? s.wip_limit : 0,
        phase_rules: s.phase_rules ?? {},
        automations: s.automations ?? {},
        card_variant: s.card_variant ?? null,
        department: s.department ?? null,
        niche: s.niche ?? null,
        description: s.description ?? null,
        conversion_event_name: s.conversion_event_name ?? null,
        auto_cadence_workflow_id: s.auto_cadence_workflow_id ?? null,
        updated_at: new Date().toISOString(),
      }));

      let { error } = await db
        .from("kanban_stage_configs")
        .upsert(recordsToUpsert, { onConflict: "store_id,module,stage_key" });

      if (error && /column .* does not exist/i.test(error.message || "")) {
        const legacyRecords = recordsToUpsert.map(
          ({
            wip_limit: _w,
            phase_rules: _r,
            automations: _a,
            conversion_event_name: _ce,
            auto_cadence_workflow_id: _ac,
            ...rest
          }) => rest,
        );
        const fallbackRes = await db
          .from("kanban_stage_configs")
          .upsert(legacyRecords, { onConflict: "store_id,module,stage_key" });
        error = fallbackRes.error;
      }

      // Remove estágios excluídos pelo usuário para manter paridade estrita
      if (!error && stages.length > 0) {
        const activeKeys = new Set(stages.map((s) => s.stage_key));
        const { data: existingRows } = await db
          .from("kanban_stage_configs")
          .select("id, stage_key")
          .eq("store_id", storeId)
          .eq("module", module);
        const staleIds = (existingRows || [])
          .filter((r: any) => !activeKeys.has(r.stage_key))
          .map((r: any) => r.id);
        if (staleIds.length > 0) {
          await db.from("kanban_stage_configs").delete().in("id", staleIds).eq("store_id", storeId);
        }
      }

      if (error) {
        console.error(`[kanban-config] Falha ao persistir estágios customizados (${module}):`, error);
        throw new Error(`Erro ao salvar colunas do Kanban: ${error.message}`);
      }

      return { status: "ok" as const, count: stages.length };
    } catch (err: any) {
      console.error(`[kanban-config] Erro interno no saveKanbanStages:`, err);
      throw new Error(err?.message || "Falha ao salvar configurações do Kanban");
    }
  });

/**
 * Restaurar estágios padrão de fábrica
 */
export const resetKanbanStages = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      module: z.string().min(1),
    })
  )
  .handler(async ({ data: { storeId, module } }) => {
    const db = getServerClient();
    const { getServerIdentity, assertStoreAccess } = await import("@/lib/server-access");
    const { STAFF_ROLES } = await import("@/lib/identity-core");
    const identity = await getServerIdentity();
    (assertStoreAccess as any)(identity, STAFF_ROLES, storeId);

    const { error } = await db
      .from("kanban_stage_configs")
      .delete()
      .eq("store_id", storeId)
      .eq("module", module);

    if (error) {
      throw new Error(`Erro ao restaurar colunas padrão: ${error.message}`);
    }

    return { status: "ok" as const, defaults: resolveKanbanDefaults(module) };
  });
