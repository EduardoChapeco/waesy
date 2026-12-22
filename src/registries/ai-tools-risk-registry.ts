/**
 * ai-tools-risk-registry.ts — Registry Canônico de Classificação de Risco de Ferramentas de IA
 * Classifica todas as ferramentas em 5 níveis de risco estritos:
 * 1. READ: Execução automática e segura sem efeitos colaterais.
 * 2. WRITE: Operações internas reversíveis (ex: atualizar rascunho, salvar anotação).
 * 3. EXTERNAL_WRITE: Interação com APIs externas e serviços terceiros (ex: webhooks, envios).
 * 4. FINANCIAL: Movimentação de saldos, $WZ, pagamentos ou concessão de créditos (exige confirmação explícita).
 * 5. IRREVERSIBLE: Deleção de registros, cancelamento definitivo ou publicação ao vivo (exige 2-pass approval).
 */

export type ToolRiskTier = "READ" | "WRITE" | "EXTERNAL_WRITE" | "FINANCIAL" | "IRREVERSIBLE";

export interface ToolRiskDefinition {
  toolName: string;
  category: string;
  description: string;
  riskTier: ToolRiskTier;
  requiresExplicitConfirmation: boolean;
  requiresTwoPassApproval: boolean;
  estimatedTokens: number;
}

export const AI_TOOLS_RISK_REGISTRY: Record<string, ToolRiskDefinition> = {
  // ─── NÍVEL 1: READ ──────────────────────────────────────────────────────────
  search_catalog_products: {
    toolName: "search_catalog_products",
    category: "catalog",
    description: "Busca produtos e estoques públicos locais",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 60,
  },
  query_places_directory: {
    toolName: "query_places_directory",
    category: "places",
    description: "Consulta estabelecimentos e locais do guia",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 75,
  },
  read_document_content: {
    toolName: "read_document_content",
    category: "artifacts",
    description: "Lê o conteúdo textual de um documento ou relatório",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 50,
  },
  vitality_audit_forgotten_and_cooling: {
    toolName: "vitality_audit_forgotten_and_cooling",
    category: "vitality",
    description: "Audita conversas esquecidas pela equipe e leads esfriando sem retorno do cliente",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 140,
  },
  vitality_diagnose_conversations_ai: {
    toolName: "vitality_diagnose_conversations_ai",
    category: "vitality",
    description: "Executa diagnóstico semântico com IA sobre conversas silenciosas e atualiza resumos",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 180,
  },
  attendance_get_sector_overview: {
    toolName: "attendance_get_sector_overview",
    category: "attendance",
    description: "Consulta métricas, filas e carga por setor de atendimento e atendente",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 120,
  },
  attendance_get_thread_conversation: {
    toolName: "attendance_get_thread_conversation",
    category: "attendance",
    description: "Lê o histórico recente de uma conversa de WhatsApp/chat da loja",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 120,
  },
  attendance_transfer_or_assign_thread: {
    toolName: "attendance_transfer_or_assign_thread",
    category: "attendance",
    description: "Transfere setor ou atribui atendente responsável em uma conversa",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 80,
  },
  crm_list_leads: {
    toolName: "crm_list_leads",
    category: "crm",
    description: "Lista leads e oportunidades do funil CRM com valor e vitalidade",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 130,
  },
  crm_update_lead_stage_or_details: {
    toolName: "crm_update_lead_stage_or_details",
    category: "crm",
    description: "Move lead de estágio no Kanban com persistência tripla ou oculta não-lead",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 90,
  },
  crm_search_customers: {
    toolName: "crm_search_customers",
    category: "crm",
    description: "Pesquisa clientes cadastrados, pedidos e segmento RFV",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 100,
  },
  support_get_tickets_overview: {
    toolName: "support_get_tickets_overview",
    category: "support",
    description: "Consolida chamados de suporte internos e do app cliente com CSAT e prazos",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 120,
  },
  support_create_or_update_ticket: {
    toolName: "support_create_or_update_ticket",
    category: "support",
    description: "Abre ou atualiza chamado de suporte operacional",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 90,
  },
  sales_get_performance_report: {
    toolName: "sales_get_performance_report",
    category: "financial",
    description: "Gera relatório de vendas, receitas, despesas, contas a pagar e comissões",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 140,
  },
  tasks_list_and_manage: {
    toolName: "tasks_list_and_manage",
    category: "tasks",
    description: "Lista, cria ou atualiza tarefas operacionais da loja (com projeto, etiquetas, capa, localização, datas e observadores)",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 110,
  },
  workspace_projects_manage: {
    toolName: "workspace_projects_manage",
    category: "tasks",
    description: "Lista, cria, atualiza ou arquiva projetos do Workspace (workspace_projects)",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 100,
  },
  workspace_inbox_triage: {
    toolName: "workspace_inbox_triage",
    category: "tasks",
    description: "Lista demandas pendentes do Inbox omnichannel (e-mail/formulário/capturas), converte em tarefa ou dispensa item",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 115,
  },
  email_list_corporate_inbox: {
    toolName: "email_list_corporate_inbox",
    category: "email",
    description: "Lista e-mails corporativos por categoria IA e urgência",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 110,
  },
  email_get_thread_digest: {
    toolName: "email_get_thread_digest",
    category: "email",
    description: "Lê digest compacto (~60 tokens) e delta sem citações de uma thread de e-mail",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 65,
  },
  catalog_manage_products: {
    toolName: "catalog_manage_products",
    category: "catalog",
    description: "Consulta produtos/estoque ou atualiza quantidade em estoque",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 95,
  },
  scheduling_list_appointments: {
    toolName: "scheduling_list_appointments",
    category: "scheduling",
    description: "Lista agendamentos e ordens de serviço da loja",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 100,
  },
  workspace_get_executive_pulse: {
    toolName: "workspace_get_executive_pulse",
    category: "workspace",
    description: "Retorna pulso executivo consolidado da loja adaptado ao nicho ativo",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 140,
  },
  copilot_build_data_table: {
    toolName: "copilot_build_data_table",
    category: "workspace",
    description: "Monta tabela estruturada com totais a partir de dados reais coletados",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 90,
  },
  get_weather_forecast: {
    toolName: "get_weather_forecast",
    category: "weather",
    description: "Consulta previsão climática local",
    riskTier: "READ",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 40,
  },

  // ─── NÍVEL 2: WRITE ─────────────────────────────────────────────────────────
  update_working_memory: {
    toolName: "update_working_memory",
    category: "memory",
    description: "Atualiza variáveis de contexto e rascunhos na memória de trabalho",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 35,
  },
  generate_spreadsheet_artifact: {
    toolName: "generate_spreadsheet_artifact",
    category: "builder",
    description: "Gera ou atualiza planilha XLSX no painel",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 120,
  },
  draft_commercial_proposal: {
    toolName: "draft_commercial_proposal",
    category: "proposals",
    description: "Cria um rascunho de proposta comercial",
    riskTier: "WRITE",
    requiresExplicitConfirmation: false,
    requiresTwoPassApproval: false,
    estimatedTokens: 180,
  },

  // ─── NÍVEL 3: EXTERNAL_WRITE ───────────────────────────────────────────────
  send_outbound_webhook: {
    toolName: "send_outbound_webhook",
    category: "integrations",
    description: "Envia requisição HTTP POST para webhook externo configurado",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 100,
  },
  send_connector_email: {
    toolName: "send_connector_email",
    category: "connectors",
    description: "Envia e-mail através da conta conectada do usuário",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 150,
  },
  email_send_corporate: {
    toolName: "email_send_corporate",
    category: "corporate_email",
    description: "Dispara e-mail corporativo real via Resend/Waesy Mail",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 150,
  },
  email_forward_to_whatsapp: {
    toolName: "email_forward_to_whatsapp",
    category: "corporate_email",
    description: "Encaminha resumo de e-mail para atendimento WhatsApp",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 100,
  },
  connector_github_ops: {
    toolName: "connector_github_ops",
    category: "connectors",
    description: "Operações de leitura/escrita em repositórios GitHub",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 140,
  },
  connector_vercel_deploy: {
    toolName: "connector_vercel_deploy",
    category: "connectors",
    description: "Deploy de aplicação na Vercel",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: true,
    estimatedTokens: 160,
  },
  connector_slack_post: {
    toolName: "connector_slack_post",
    category: "connectors",
    description: "Publicação de mensagem externa no Slack",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 100,
  },
  connector_notion_ops: {
    toolName: "connector_notion_ops",
    category: "connectors",
    description: "Escrita em páginas/bancos do Notion",
    riskTier: "EXTERNAL_WRITE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 120,
  },
  transact_unified_listing: {
    toolName: "transact_unified_listing",
    category: "financial",
    description: "Inicia transação comercial sobre anúncio unificado",
    riskTier: "FINANCIAL",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: true,
    estimatedTokens: 120,
  },

  // ─── NÍVEL 4: FINANCIAL ───────────────────────────────────────────────────
  deduct_wz_tokens: {
    toolName: "deduct_wz_tokens",
    category: "financial",
    description: "Dedução ou liquidação de tokens $WZ da carteira civil",
    riskTier: "FINANCIAL",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 80,
  },
  create_order_payment_intent: {
    toolName: "create_order_payment_intent",
    category: "financial",
    description: "Gera intenção de pagamento PIX ou cartão para pedido",
    riskTier: "FINANCIAL",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: false,
    estimatedTokens: 90,
  },

  // ─── NÍVEL 5: IRREVERSIBLE ────────────────────────────────────────────────
  delete_thread_or_artifact: {
    toolName: "delete_thread_or_artifact",
    category: "storage",
    description: "Exclusão permanente de conversa, tarefa ou arquivo gerado",
    riskTier: "IRREVERSIBLE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: true,
    estimatedTokens: 40,
  },
  publish_live_omnibuilder_site: {
    toolName: "publish_live_omnibuilder_site",
    category: "builder",
    description: "Publica e substitui versão oficial de site ou biolink na internet",
    riskTier: "IRREVERSIBLE",
    requiresExplicitConfirmation: true,
    requiresTwoPassApproval: true,
    estimatedTokens: 110,
  },
};

/**
 * Avalia se uma ferramenta pode ser executada automaticamente ou exige confirmação prévia
 */
export function evaluateToolExecutionGate(toolName: string): {
  allowedAutoExecute: boolean;
  requiresUserPrompt: boolean;
  riskTier: ToolRiskTier;
} {
  const def = AI_TOOLS_RISK_REGISTRY[toolName];
  if (!def) {
    // Por segurança default, ferramenta desconhecida é tratada como WRITE com confirmação
    return {
      allowedAutoExecute: false,
      requiresUserPrompt: true,
      riskTier: "WRITE",
    };
  }

  if (def.riskTier === "READ") {
    return { allowedAutoExecute: true, requiresUserPrompt: false, riskTier: def.riskTier };
  }

  if (def.riskTier === "WRITE" && !def.requiresExplicitConfirmation) {
    return { allowedAutoExecute: true, requiresUserPrompt: false, riskTier: def.riskTier };
  }

  return {
    allowedAutoExecute: false,
    requiresUserPrompt: true,
    riskTier: def.riskTier,
  };
}
