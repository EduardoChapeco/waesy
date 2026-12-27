import type { LucideIcon } from "lucide-react";
import {
  Briefcase,
  Building2,
  Bus,
  Calendar,
  ChefHat,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Layers,
  Newspaper,
  Package,
  Plane,
  Scale,
  ShoppingBag,
  Tags,
  Ticket,
  Users,
  UtensilsCrossed,
  Wrench,
} from "lucide-react";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

export interface ContextualQuickAction {
  id: string;
  label: string;
  shortLabel: string;
  path: string;
  icon: LucideIcon;
  description?: string;
}

export interface ContextualQuickActionsResult {
  domainLabel: string;
  primary: ContextualQuickAction;
  items: ContextualQuickAction[];
}

const ROLE_LABELS_PT: Record<string, string> = {
  owner: "Proprietário",
  proprietario: "Proprietário",
  admin: "Administrador",
  manager: "Gerente",
  gerente: "Gerente",
  seller: "Vendedor",
  vendedor: "Vendedor",
  finance: "Financeiro",
  stock: "Estoque",
  content: "Conteúdo",
  support: "Suporte",
  collaborator: "Colaborador",
};

export function formatWorkspaceRoleLabel(role?: string | null): string {
  const key = String(role || "").trim().toLowerCase();
  if (!key) return "Operador";
  return ROLE_LABELS_PT[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

const HEALTH_AND_BOOKING_NICHES = new Set([
  "beauty_salon",
  "barbershop",
  "aesthetics_clinic",
  "healthcare",
  "dental",
  "psychology",
  "vet_petshop",
  "services",
  "education",
]);

const SERVICE_ORDER_NICHES = new Set([
  "automotive",
  "tech_repair",
  "accounting",
]);

/**
 * Resolve ações rápidas "Novo +" contextuais por nicho E por rota/módulo ativo.
 * Todos os caminhos apontam exclusivamente para rotas reais existentes no roteador.
 */
export function resolveContextualQuickActions(
  storeData: any,
  currentPath: string,
): ContextualQuickActionsResult {
  const semantics = getNicheSemantics(storeData);
  const unifiedNicheId = resolveUnifiedNicheId(storeData);
  const niche = semantics.nicheId;
  const path = String(currentPath || "/workspace");

  // 1. Ações base especializadas por nicho (sem vazamento semântico)
  let baseItems: ContextualQuickAction[];
  let domainLabel = semantics.name || "Workspace";

  if (niche === "tourism" || unifiedNicheId === "tourism") {
    domainLabel = "Turismo";
    baseItems = [
      {
        id: "new_proposal",
        label: "Nova Proposta",
        shortLabel: "Nova Proposta",
        path: "/workspace/turismo/propostas/novo",
        icon: FileSpreadsheet,
        description: "Criar proposta comercial de viagem",
      },
      {
        id: "new_quote",
        label: "Nova Cotação",
        shortLabel: "Cotação",
        path: "/workspace/turismo/cotacoes",
        icon: Plane,
        description: "Abrir pipeline de cotações",
      },
      {
        id: "new_group",
        label: "Excursões e Grupos",
        shortLabel: "Novo Grupo",
        path: "/workspace/turismo/grupos",
        icon: Bus,
        description: "Gerenciar saídas e poltronas",
      },
      {
        id: "new_contract",
        label: "Novo Contrato",
        shortLabel: "Contrato",
        path: "/workspace/contratos/novo",
        icon: FileText,
        description: "Emitir contrato digital",
      },
      {
        id: "new_customer",
        label: "Novo Viajante",
        shortLabel: "Viajante",
        path: "/workspace/clientes",
        icon: Users,
        description: "Cadastrar cliente no CRM",
      },
    ];
  } else if (niche === "gastronomy" || unifiedNicheId === "gastronomy") {
    domainLabel = "Gastronomia";
    baseItems = [
      {
        id: "open_pdv",
        label: "Novo Pedido (PDV)",
        shortLabel: "Novo Pedido",
        path: "/workspace/pdv",
        icon: CreditCard,
        description: "Lançar venda ou balcão",
      },
      {
        id: "open_tables",
        label: "Mesas e Comandas",
        shortLabel: "Comanda",
        path: "/workspace/pdv/comandas",
        icon: UtensilsCrossed,
        description: "Abrir ou gerenciar mesa",
      },
      {
        id: "open_kds",
        label: "Cozinha KDS",
        shortLabel: "Cozinha",
        path: "/workspace/pdv/cozinha",
        icon: ChefHat,
        description: "Acompanhar fila de preparo",
      },
      {
        id: "new_menu_item",
        label: "Novo Item Cardápio",
        shortLabel: "Novo Item",
        path: "/workspace/catalogo/produtos/novo",
        icon: Package,
        description: "Adicionar prato ou bebida",
      },
    ];
  } else if (niche === "legal" || unifiedNicheId === "law_firm") {
    domainLabel = "Jurídico";
    baseItems = [
      {
        id: "new_case",
        label: "Novo Processo",
        shortLabel: "Novo Processo",
        path: "/workspace/advocacia",
        icon: Scale,
        description: "Abrir carteira processual",
      },
      {
        id: "new_contract",
        label: "Novo Contrato",
        shortLabel: "Contrato",
        path: "/workspace/contratos/novo",
        icon: FileText,
        description: "Gerar minuta ou procuração",
      },
      {
        id: "new_hearing",
        label: "Nova Audiência",
        shortLabel: "Audiência",
        path: "/workspace/agenda",
        icon: Calendar,
        description: "Agendar prazo ou reunião",
      },
      {
        id: "new_fee",
        label: "Novo Honorário",
        shortLabel: "Honorário",
        path: "/workspace/orcamentos/novo",
        icon: FileSpreadsheet,
        description: "Criar proposta de honorários",
      },
    ];
  } else if (SERVICE_ORDER_NICHES.has(unifiedNicheId) || SERVICE_ORDER_NICHES.has(niche)) {
    domainLabel = "Ordens de Serviço";
    baseItems = [
      {
        id: "new_os",
        label: "Nova Ordem de Serviço",
        shortLabel: "Nova OS",
        path: "/workspace/ordens-servico",
        icon: Wrench,
        description: "Abrir OS em bancada",
      },
      {
        id: "new_budget",
        label: "Novo Orçamento",
        shortLabel: "Orçamento",
        path: "/workspace/orcamentos/novo",
        icon: FileSpreadsheet,
        description: "Enviar orçamento ao cliente",
      },
      {
        id: "new_part",
        label: "Nova Peça / Item",
        shortLabel: "Nova Peça",
        path: "/workspace/catalogo/produtos/novo",
        icon: Package,
        description: "Cadastrar item no catálogo",
      },
      {
        id: "new_client",
        label: "Novo Cliente",
        shortLabel: "Cliente",
        path: "/workspace/clientes",
        icon: Users,
        description: "Cadastrar cliente",
      },
    ];
  } else if (
    HEALTH_AND_BOOKING_NICHES.has(unifiedNicheId) ||
    HEALTH_AND_BOOKING_NICHES.has(niche)
  ) {
    const isHealth = ["healthcare", "dental", "psychology", "aesthetics_clinic"].includes(
      unifiedNicheId,
    );
    domainLabel = isHealth ? "Clínica" : "Agenda";
    baseItems = [
      {
        id: "new_appointment",
        label: isHealth ? "Nova Consulta" : "Novo Agendamento",
        shortLabel: isHealth ? "Nova Consulta" : "Agendar",
        path: "/workspace/agenda",
        icon: Calendar,
        description: "Marcar horário na grade",
      },
      {
        id: "new_service",
        label: isHealth ? "Novo Procedimento" : "Novo Serviço",
        shortLabel: "Novo Serviço",
        path: "/workspace/agenda/servicos",
        icon: Layers,
        description: "Gerenciar serviços e duração",
      },
      {
        id: "open_pdv",
        label: "Abrir Caixa / PDV",
        shortLabel: "Caixa PDV",
        path: "/workspace/pdv",
        icon: CreditCard,
        description: "Receber comanda ou atendimento",
      },
      {
        id: "new_patient",
        label: isHealth ? "Novo Paciente" : "Novo Cliente",
        shortLabel: isHealth ? "Paciente" : "Cliente",
        path: "/workspace/clientes",
        icon: Users,
        description: "Cadastrar na base CRM",
      },
    ];
  } else if (niche === "events" || unifiedNicheId === "events") {
    domainLabel = "Eventos";
    baseItems = [
      {
        id: "new_event",
        label: "Novo Evento",
        shortLabel: "Novo Evento",
        path: "/workspace/eventos",
        icon: Ticket,
        description: "Gerenciar lotes e check-in",
      },
      {
        id: "new_contract",
        label: "Novo Contrato",
        shortLabel: "Contrato",
        path: "/workspace/contratos/novo",
        icon: FileText,
        description: "Emitir contrato de patrocínio",
      },
      {
        id: "new_campaign",
        label: "Novo Anúncio",
        shortLabel: "Anúncio",
        path: "/workspace/marketing/anuncios/novo",
        icon: Tags,
        description: "Divulgar ingressos",
      },
    ];
  } else if (niche === "real_estate" || unifiedNicheId === "real_estate") {
    domainLabel = "Imobiliária";
    baseItems = [
      {
        id: "new_property",
        label: "Novo Imóvel",
        shortLabel: "Novo Imóvel",
        path: "/workspace/catalogo/produtos/novo",
        icon: Building2,
        description: "Publicar imóvel na carteira",
      },
      {
        id: "new_proposal",
        label: "Nova Proposta",
        shortLabel: "Proposta",
        path: "/workspace/orcamentos/novo",
        icon: FileSpreadsheet,
        description: "Elaborar proposta comercial",
      },
      {
        id: "new_contract",
        label: "Novo Contrato",
        shortLabel: "Contrato",
        path: "/workspace/contratos/novo",
        icon: FileText,
        description: "Emitir locação ou venda",
      },
      {
        id: "new_client",
        label: "Novo Cliente",
        shortLabel: "Cliente",
        path: "/workspace/clientes",
        icon: Users,
        description: "Cadastrar lead ou proprietário",
      },
    ];
  } else {
    domainLabel = semantics.name || "Comércio";
    baseItems = [
      {
        id: "new_product",
        label: "Novo Produto",
        shortLabel: "Novo Produto",
        path: "/workspace/catalogo/produtos/novo",
        icon: Package,
        description: "Cadastrar item no catálogo",
      },
      {
        id: "open_pdv",
        label: "Nova Venda (PDV)",
        shortLabel: "Abrir PDV",
        path: "/workspace/pdv",
        icon: CreditCard,
        description: "Vender no balcão",
      },
      {
        id: "new_budget",
        label: "Novo Orçamento",
        shortLabel: "Orçamento",
        path: "/workspace/orcamentos/novo",
        icon: FileSpreadsheet,
        description: "Enviar orçamento",
      },
      {
        id: "new_category",
        label: "Nova Categoria",
        shortLabel: "Categoria",
        path: "/workspace/catalogo/categorias/novo",
        icon: Tags,
        description: "Organizar vitrine",
      },
      {
        id: "new_order_list",
        label: "Ver Pedidos",
        shortLabel: "Pedidos",
        path: "/workspace/pedidos",
        icon: ShoppingBag,
        description: "Gerenciar pedidos ativos",
      },
    ];
  }

  // 2. Promoção contextual por módulo/rota ativa (prioriza criação do módulo aberto)
  let modulePriority: ContextualQuickAction | null = null;
  if (path.startsWith("/workspace/contratos")) {
    modulePriority = {
      id: "ctx_contract",
      label: "Novo Contrato",
      shortLabel: "Novo Contrato",
      path: "/workspace/contratos/novo",
      icon: FileText,
      description: "Emitir novo contrato",
    };
  } else if (path.startsWith("/workspace/orcamentos")) {
    modulePriority = {
      id: "ctx_budget",
      label: "Novo Orçamento",
      shortLabel: "Novo Orçamento",
      path: "/workspace/orcamentos/novo",
      icon: FileSpreadsheet,
      description: "Criar novo orçamento",
    };
  } else if (path.startsWith("/workspace/noticias")) {
    modulePriority = {
      id: "ctx_article",
      label: "Nova Matéria",
      shortLabel: "Nova Matéria",
      path: "/workspace/noticias/novo",
      icon: Newspaper,
      description: "Publicar notícia editorial",
    };
  } else if (path.startsWith("/workspace/empregos")) {
    modulePriority = {
      id: "ctx_job",
      label: "Nova Vaga",
      shortLabel: "Nova Vaga",
      path: "/workspace/empregos/novo",
      icon: Briefcase,
      description: "Publicar oportunidade",
    };
  } else if (path.startsWith("/workspace/catalogo/categorias")) {
    modulePriority = {
      id: "ctx_category",
      label: "Nova Categoria",
      shortLabel: "Nova Categoria",
      path: "/workspace/catalogo/categorias/novo",
      icon: Tags,
      description: "Criar categoria",
    };
  } else if (path.startsWith("/workspace/turismo/propostas")) {
    modulePriority = {
      id: "ctx_travel_proposal",
      label: "Nova Proposta",
      shortLabel: "Nova Proposta",
      path: "/workspace/turismo/propostas/novo",
      icon: FileSpreadsheet,
      description: "Criar proposta de viagem",
    };
  }

  const deduped: ContextualQuickAction[] = [];
  const seenPaths = new Set<string>();
  const pushUnique = (action: ContextualQuickAction) => {
    if (seenPaths.has(action.path)) return;
    seenPaths.add(action.path);
    deduped.push(action);
  };

  if (modulePriority) pushUnique(modulePriority);
  for (const item of baseItems) pushUnique(item);

  return {
    domainLabel,
    primary: deduped[0],
    items: deduped,
  };
}
