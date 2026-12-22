import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Briefcase,
  Building2,
  Bus,
  Calendar,
  CarFront,
  ChefHat,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Flame,
  GraduationCap,
  Layers,
  Megaphone,
  Package,
  Plane,
  Scale,
  ShoppingBag,
  Stethoscope,
  Store,
  Ticket,
  Users,
  UtensilsCrossed,
  Wrench,
} from "lucide-react";
import type { NicheSemantics } from "@/lib/niches/niche-semantics";
import type { UnifiedNicheId } from "@/lib/niches/niche-ssot";

export interface NicheOperationalStatusCopy {
  openLabel: string;
  pausedLabel: string;
  reopenedToast: string;
  pausedToast: string;
  errorToast: string;
}

export interface NicheDashboardKpiLabels {
  grossRevenue: string;
  netRevenue: string;
  volume: string;
  averageTicket: string;
  cancellation: string;
  cancellationLossSub: string;
  slaLabel: string;
  summaryTitle: string;
  chartTitle: string;
  inProgressLabel: string;
  catalogActiveLabel: string;
}

export interface NicheQuickLink {
  label: string;
  path: string;
  icon: LucideIcon;
}

export interface NicheDepartmentTile {
  id: string;
  title: string;
  subtitle: string;
  path: string;
  search?: Record<string, any>;
  icon: LucideIcon;
}

export interface NicheDashboardConfig {
  statusCopy: NicheOperationalStatusCopy;
  kpiLabels: NicheDashboardKpiLabels;
  ordersDestination: string;
  catalogDestination: string;
  catalogSubtitle: (criticalStockCount: number) => string;
  channelLinks: NicheQuickLink[];
  departments: NicheDepartmentTile[];
  dataDomain:
    | "tourism"
    | "appointments"
    | "service_orders"
    | "high_value"
    | "gastronomy"
    | "events"
    | "commerce";
}

const APPOINTMENT_NICHES = new Set<string>([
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

const HEALTH_NICHES = new Set<string>([
  "healthcare",
  "dental",
  "psychology",
  "aesthetics_clinic",
]);

const SERVICE_ORDER_NICHES = new Set<string>([
  "automotive",
  "tech_repair",
  "accounting",
]);

export function resolveNicheDashboardConfig(
  semantics: NicheSemantics,
  unifiedNicheId: UnifiedNicheId | string,
): NicheDashboardConfig {
  const niche = semantics.nicheId;

  // 1. Operational Status Copy
  const statusCopy: NicheOperationalStatusCopy = (() => {
    if (niche === "tourism" || unifiedNicheId === "tourism") {
      return {
        openLabel: "Agência Aberta",
        pausedLabel: "Agência Pausada",
        reopenedToast: "Agência reaberta! Recebimento de solicitações ativo.",
        pausedToast: "Agência pausada por 60 min.",
        errorToast: "Erro ao alterar status da agência.",
      };
    }
    if (HEALTH_NICHES.has(unifiedNicheId)) {
      return {
        openLabel: "Clínica Aberta",
        pausedLabel: "Clínica Pausada",
        reopenedToast: "Clínica reaberta! Novos agendamentos ativos.",
        pausedToast: "Clínica pausada por 60 min.",
        errorToast: "Erro ao alterar status da clínica.",
      };
    }
    if (
      unifiedNicheId === "beauty_salon" ||
      unifiedNicheId === "barbershop" ||
      niche === "services" ||
      unifiedNicheId === "vet_petshop" ||
      niche === "pet"
    ) {
      return {
        openLabel: "Agenda Aberta",
        pausedLabel: "Agenda Pausada",
        reopenedToast: "Agenda reaberta! Novos horários disponíveis.",
        pausedToast: "Agenda pausada por 60 min.",
        errorToast: "Erro ao alterar status da agenda.",
      };
    }
    if (
      niche === "legal" ||
      unifiedNicheId === "law_firm" ||
      niche === "real_estate" ||
      unifiedNicheId === "accounting"
    ) {
      return {
        openLabel: "Atendimento Ativo",
        pausedLabel: "Atendimento Pausado",
        reopenedToast: "Atendimento reativado com sucesso.",
        pausedToast: "Atendimento pausado por 60 min.",
        errorToast: "Erro ao alterar status de atendimento.",
      };
    }
    if (niche === "gastronomy") {
      return {
        openLabel: "Restaurante Aberto",
        pausedLabel: "Restaurante Pausado",
        reopenedToast: "Restaurante reaberto! Recebimento de pedidos ativo.",
        pausedToast: "Restaurante pausado por 60 min.",
        errorToast: "Erro ao alterar status do restaurante.",
      };
    }
    return {
      openLabel: "Loja Aberta",
      pausedLabel: "Loja Pausada",
      reopenedToast: "Operação reativada! Novos pedidos ativos.",
      pausedToast: "Operação pausada por 60 min.",
      errorToast: "Erro ao alterar status operacional.",
    };
  })();

  // 2. Data Domain
  const dataDomain: NicheDashboardConfig["dataDomain"] = (() => {
    if (niche === "tourism" || unifiedNicheId === "tourism") return "tourism";
    if (niche === "gastronomy" || unifiedNicheId === "gastronomy") return "gastronomy";
    if (niche === "events" || unifiedNicheId === "events") return "events";
    if (SERVICE_ORDER_NICHES.has(unifiedNicheId) || SERVICE_ORDER_NICHES.has(niche)) {
      return "service_orders";
    }
    if (niche === "real_estate" || niche === "vehicles" || niche === "legal" || unifiedNicheId === "law_firm") {
      return "high_value";
    }
    if (APPOINTMENT_NICHES.has(unifiedNicheId) || APPOINTMENT_NICHES.has(niche)) {
      return "appointments";
    }
    return "commerce";
  })();

  // 3. KPI Labels
  const kpiLabels: NicheDashboardKpiLabels = (() => {
    switch (dataDomain) {
      case "tourism":
        return {
          grossRevenue: "Volume Vendido",
          netRevenue: "Receita Líquida",
          volume: "Reservas & Vendas",
          averageTicket: "Ticket Médio",
          cancellation: "Cancelamentos",
          cancellationLossSub: "Perda por cancelamento",
          slaLabel: "Tempo médio de emissão",
          summaryTitle: "Resumo de Cotações",
          chartTitle: "Evolução de Reservas",
          inProgressLabel: "Em negociação",
          catalogActiveLabel: "Roteiros ativos",
        };
      case "gastronomy":
        return {
          grossRevenue: "Ganhos de Vendas",
          netRevenue: "Ganhos da Loja",
          volume: "Pedidos Finalizados",
          averageTicket: "Ticket Médio",
          cancellation: "Cancelados pela Loja",
          cancellationLossSub: "Perda por cancelamentos",
          slaLabel: "Tempo médio de preparo",
          summaryTitle: "Resumo da Operação",
          chartTitle: "Evolução de Vendas",
          inProgressLabel: "Em preparo",
          catalogActiveLabel: "Cardápio ativo",
        };
      case "appointments":
        return {
          grossRevenue: "Faturamento",
          netRevenue: "Receita Líquida",
          volume: HEALTH_NICHES.has(unifiedNicheId) ? "Consultas Realizadas" : "Atendimentos",
          averageTicket: "Ticket Médio",
          cancellation: "Faltas / Cancelados",
          cancellationLossSub: "Receita não realizada",
          slaLabel: "Tempo médio de atendimento",
          summaryTitle: "Resumo da Agenda",
          chartTitle: HEALTH_NICHES.has(unifiedNicheId)
            ? "Evolução de Consultas"
            : "Evolução de Atendimentos",
          inProgressLabel: "Em atendimento",
          catalogActiveLabel: "Serviços ativos",
        };
      case "service_orders":
        return {
          grossRevenue: "Faturamento OS",
          netRevenue: "Receita Líquida",
          volume: "Ordens Concluídas",
          averageTicket: "Ticket Médio OS",
          cancellation: "OS Canceladas",
          cancellationLossSub: "Perda em cancelamentos",
          slaLabel: "Tempo médio de execução",
          summaryTitle: "Resumo das Ordens",
          chartTitle: "Evolução de Ordens",
          inProgressLabel: "Em execução",
          catalogActiveLabel: "Serviços e peças ativos",
        };
      case "high_value":
        return {
          grossRevenue: niche === "real_estate" ? "VGV Fechado" : "Volume Faturado",
          netRevenue: "Receita Líquida",
          volume: niche === "legal" || unifiedNicheId === "law_firm" ? "Casos & Contratos" : "Negócios Fechados",
          averageTicket: "Ticket Médio",
          cancellation: "Distratos / Perdas",
          cancellationLossSub: "Valor perdido",
          slaLabel: "Tempo médio de resposta",
          summaryTitle: "Resumo Comercial",
          chartTitle: "Evolução de Negócios",
          inProgressLabel: "Em negociação",
          catalogActiveLabel: "Carteira ativa",
        };
      case "events":
        return {
          grossRevenue: "Receita Ingressos",
          netRevenue: "Receita Líquida",
          volume: "Ingressos & Pedidos",
          averageTicket: "Ticket Médio",
          cancellation: "Estornos",
          cancellationLossSub: "Valor estornado",
          slaLabel: "Tempo médio de atendimento",
          summaryTitle: "Resumo de Ingressos",
          chartTitle: "Evolução de Ingressos",
          inProgressLabel: "Em validação",
          catalogActiveLabel: "Eventos ativos",
        };
      default:
        return {
          grossRevenue: "Faturamento Bruto",
          netRevenue: "Ganhos da Loja",
          volume: "Pedidos Finalizados",
          averageTicket: "Ticket Médio",
          cancellation: "Cancelamentos",
          cancellationLossSub: "Perda por cancelamentos",
          slaLabel: "Tempo médio de separação",
          summaryTitle: "Resumo de Pedidos",
          chartTitle: "Evolução de Vendas",
          inProgressLabel: "Em separação",
          catalogActiveLabel: "Produtos ativos",
        };
    }
  })();

  // 4. Primary Destinations
  const ordersDestination = (() => {
    if (dataDomain === "service_orders" || niche === "vehicles") return "/workspace/ordens-servico";
    if (dataDomain === "tourism") return "/workspace/turismo/cotacoes";
    if (niche === "legal" || unifiedNicheId === "law_firm") return "/workspace/advocacia";
    if (niche === "jobs") return "/workspace/empregos/candidatos";
    if (dataDomain === "appointments") return "/workspace/agenda";
    return "/workspace/pedidos";
  })();

  const catalogDestination = (() => {
    if (dataDomain === "tourism") return "/workspace/turismo/propostas";
    if (dataDomain === "appointments" && unifiedNicheId !== "vet_petshop") return "/workspace/agenda/servicos";
    if (niche === "legal" || unifiedNicheId === "law_firm") return "/workspace/advocacia";
    if (niche === "jobs") return "/workspace/empregos/candidatos";
    return "/workspace/catalogo/produtos";
  })();

  const catalogSubtitle = (criticalStockCount: number) => {
    if (dataDomain === "gastronomy") return criticalStockCount > 0 ? `${criticalStockCount} insumo(s) críticos` : "Cardápio Ativo";
    if (dataDomain === "tourism") return "Disponibilidade Ativa";
    if (dataDomain === "appointments") return "Grade Disponível";
    if (niche === "legal" || unifiedNicheId === "law_firm") return "Prazos em Dia";
    if (niche === "jobs") return "Vagas Publicadas";
    return criticalStockCount === 0 ? "Estoque Regular" : `${criticalStockCount} item(ns) críticos`;
  };

  // 5. Contextual Channel Links
  const channelLinks: NicheQuickLink[] = (() => {
    if (unifiedNicheId === "automotive" || niche === "tech_repair") {
      return [
        { label: "Ordens de Serviço", path: "/workspace/ordens-servico", icon: Wrench },
        { label: "Peças & Itens", path: "/workspace/catalogo/produtos", icon: Package },
        { label: "Orçamentos", path: "/workspace/orcamentos", icon: FileText },
        { label: "Clientes", path: "/workspace/clientes", icon: Users },
      ];
    }
    if (niche === "vehicles") {
      return [
        { label: "Veículos", path: "/workspace/catalogo/produtos", icon: CarFront },
        { label: "Propostas", path: "/workspace/orcamentos", icon: FileText },
        { label: "Funil CRM", path: "/workspace/crm", icon: Layers },
        { label: "Clientes", path: "/workspace/clientes", icon: Users },
      ];
    }
    if (unifiedNicheId === "accounting") {
      return [
        { label: "Ordens de Serviço", path: "/workspace/ordens-servico", icon: Wrench },
        { label: "Honorários", path: "/workspace/orcamentos", icon: FileText },
        { label: "Financeiro", path: "/workspace/financeiro/caixa", icon: DollarSign },
        { label: "Clientes", path: "/workspace/clientes", icon: Users },
      ];
    }
    if (unifiedNicheId === "beauty_salon" || unifiedNicheId === "barbershop" || unifiedNicheId === "aesthetics_clinic") {
      return [
        { label: "Agenda", path: "/workspace/agenda", icon: Calendar },
        { label: "Profissionais", path: "/workspace/agenda/recursos", icon: Users },
        { label: "Serviços", path: "/workspace/agenda/servicos", icon: Layers },
        { label: "Caixa PDV", path: "/workspace/pdv", icon: CreditCard },
        { label: "Pacotes", path: "/workspace/pacotes", icon: Ticket },
      ];
    }
    if (HEALTH_NICHES.has(unifiedNicheId)) {
      return [
        { label: "Agenda Clínica", path: "/workspace/agenda", icon: Calendar },
        { label: "Procedimentos", path: "/workspace/agenda/servicos", icon: Stethoscope },
        { label: "Pacientes", path: "/workspace/clientes", icon: Users },
        { label: "Financeiro", path: "/workspace/financeiro/caixa", icon: DollarSign },
      ];
    }
    switch (niche) {
      case "tourism":
        return [
          { label: "Excursões", path: "/workspace/turismo/grupos", icon: Bus },
          { label: "Frota", path: "/workspace/turismo/frota", icon: Bus },
          { label: "Cotações", path: "/workspace/turismo/cotacoes", icon: Plane },
          { label: "Propostas", path: "/workspace/turismo/propostas", icon: FileSpreadsheet },
          { label: "Contratos", path: "/workspace/turismo/contratos", icon: FileText },
        ];
      case "gastronomy":
        return [
          { label: "Cozinha KDS", path: "/workspace/pdv/cozinha", icon: ChefHat },
          { label: "Mesas e Comandas", path: "/workspace/pdv/comandas", icon: UtensilsCrossed },
          { label: "Caixa PDV", path: "/workspace/pdv", icon: CreditCard },
          { label: "Relatórios", path: "/workspace/relatorios/gastronomia", icon: BarChart3 },
          { label: "Delivery & Pedidos", path: "/workspace/pedidos", icon: Store },
        ];
      case "services":
        return [
          { label: "Agenda", path: "/workspace/agenda", icon: Calendar },
          { label: "Serviços", path: "/workspace/agenda/servicos", icon: Layers },
          { label: "Pacotes", path: "/workspace/pacotes", icon: Ticket },
          { label: "Promoções", path: "/workspace/marketing/promocoes", icon: Flame },
        ];
      case "legal":
      case "law_firm":
        return [
          { label: "Processos", path: "/workspace/advocacia", icon: Scale },
          { label: "Audiências", path: "/workspace/agenda", icon: Calendar },
          { label: "Honorários", path: "/workspace/orcamentos", icon: FileText },
        ];
      case "real_estate":
        return [
          { label: "Imóveis", path: "/workspace/catalogo/produtos", icon: Building2 },
          { label: "Vistorias", path: "/workspace/imoveis/manutencoes", icon: Wrench },
          { label: "Propostas", path: "/workspace/orcamentos", icon: FileText },
        ];
      case "jobs":
      case "organizations":
        return [
          { label: "Candidaturas", path: "/workspace/empregos/candidatos", icon: Briefcase },
          { label: "Talentos", path: "/workspace/clientes", icon: Users },
          { label: "Carreiras", path: "/workspace/marketing/vitrine", icon: Megaphone },
        ];
      case "education":
        return [
          { label: "Aulas", path: "/workspace/agenda", icon: Calendar },
          { label: "Cursos", path: "/workspace/agenda/servicos", icon: GraduationCap },
          { label: "Alunos", path: "/workspace/clientes", icon: Users },
        ];
      case "events":
        return [
          { label: "Eventos", path: "/workspace/eventos", icon: Ticket },
          { label: "Divulgação", path: "/workspace/marketing/banners", icon: Megaphone },
          { label: "Ingressos", path: "/workspace/financeiro/pagamentos", icon: DollarSign },
        ];
      case "pet":
      case "vet_petshop":
        return [
          { label: "Agenda Pet", path: "/workspace/agenda", icon: Calendar },
          { label: "Procedimentos", path: "/workspace/agenda/servicos", icon: Layers },
          { label: "Produtos", path: "/workspace/catalogo/produtos", icon: Package },
        ];
      case "pharmacy":
      case "market_perishables":
      case "supermarket":
        return [
          { label: "Caixa PDV", path: "/workspace/pdv", icon: CreditCard },
          { label: "Promoções", path: "/workspace/marketing/promocoes", icon: Flame },
          { label: "Catálogo", path: "/workspace/catalogo/produtos", icon: Package },
          { label: "Pedidos", path: "/workspace/pedidos", icon: ShoppingBag },
        ];
      default:
        return [
          { label: "Pedidos", path: "/workspace/pedidos", icon: ShoppingBag },
          { label: "Catálogo", path: "/workspace/catalogo/produtos", icon: Package },
          { label: "Promoções", path: "/workspace/marketing/promocoes", icon: Flame },
          { label: "Banners", path: "/workspace/marketing/banners", icon: Megaphone },
        ];
    }
  })();

  // 6. 100% Niche-Pure Departments (ZERO stock/logistics leaks in clinics, law, tourism, education, accounting)
  const fifthDepartment: NicheDepartmentTile = (() => {
    if (dataDomain === "tourism") {
      return {
        id: "vertical_ops",
        title: "Viagens",
        subtitle: "Embarques e Grupos",
        path: "/workspace/turismo/viagens",
        icon: Plane,
      };
    }
    if (HEALTH_NICHES.has(unifiedNicheId)) {
      return {
        id: "vertical_ops",
        title: "Agenda",
        subtitle: "Consultas e Salas",
        path: "/workspace/agenda",
        icon: Calendar,
      };
    }
    if (dataDomain === "appointments" && unifiedNicheId !== "vet_petshop") {
      return {
        id: "vertical_ops",
        title: unifiedNicheId === "education" ? "Turmas" : "Agenda",
        subtitle: unifiedNicheId === "education" ? "Aulas e Cursos" : "Horários e Serviços",
        path: "/workspace/agenda",
        icon: unifiedNicheId === "education" ? GraduationCap : Calendar,
      };
    }
    if (niche === "legal" || unifiedNicheId === "law_firm") {
      return {
        id: "vertical_ops",
        title: "Jurídico",
        subtitle: "Processos e Prazos",
        path: "/workspace/advocacia",
        icon: Scale,
      };
    }
    if (unifiedNicheId === "accounting") {
      return {
        id: "vertical_ops",
        title: "Contábil",
        subtitle: "Obrigações e OS",
        path: "/workspace/ordens-servico",
        icon: FileText,
      };
    }
    if (niche === "real_estate") {
      return {
        id: "vertical_ops",
        title: "Imóveis",
        subtitle: "Carteira e Vistorias",
        path: "/workspace/catalogo/produtos",
        icon: Building2,
      };
    }
    if (dataDomain === "events") {
      return {
        id: "vertical_ops",
        title: "Eventos",
        subtitle: "Lotes e Check-in",
        path: "/workspace/eventos",
        icon: Ticket,
      };
    }
    if (dataDomain === "gastronomy") {
      return {
        id: "vertical_ops",
        title: "Cozinha",
        subtitle: "KDS e Insumos",
        path: "/workspace/pdv/cozinha",
        icon: ChefHat,
      };
    }
    return {
      id: "vertical_ops",
      title: "Estoque",
      subtitle: "Unidades e Giro",
      path: "/workspace/estoque",
      icon: Package,
    };
  })();

  const secondDepartment: NicheDepartmentTile = (() => {
    if (dataDomain === "service_orders" || niche === "vehicles") {
      return {
        id: "commercial",
        title: "Operação",
        subtitle: "Ordens de Serviço",
        path: "/workspace/ordens-servico",
        icon: Wrench,
      };
    }
    if (dataDomain === "tourism") {
      return {
        id: "commercial",
        title: "Comercial",
        subtitle: "Funil e Cotações",
        path: "/workspace/turismo/cotacoes",
        icon: ShoppingBag,
      };
    }
    if (dataDomain === "appointments") {
      return {
        id: "commercial",
        title: "Clientes",
        subtitle: HEALTH_NICHES.has(unifiedNicheId) ? "Pacientes e CRM" : "CRM e Retorno",
        path: "/workspace/crm",
        icon: Users,
      };
    }
    if (niche === "legal" || unifiedNicheId === "law_firm") {
      return {
        id: "commercial",
        title: "Honorários",
        subtitle: "Propostas e CRM",
        path: "/workspace/orcamentos",
        icon: FileText,
      };
    }
    return {
      id: "commercial",
      title: "Pedidos",
      subtitle: "Painel e PDV",
      path: "/workspace/pedidos",
      icon: ShoppingBag,
    };
  })();

  const departments: NicheDepartmentTile[] = [
    {
      id: "branded_app",
      title: "App Oficial",
      subtitle: "Marca e Vitrine",
      path: "/workspace/configuracoes/pwa",
      search: { tab: undefined },
      icon: Megaphone,
    },
    secondDepartment,
    {
      id: "finance",
      title: "Financeiro",
      subtitle: "Caixa e Docs",
      path: "/workspace/financeiro/caixa",
      icon: DollarSign,
    },
    {
      id: "team",
      title: "Equipe",
      subtitle: "RH e Acessos",
      path: "/workspace/configuracoes/equipe",
      icon: Users,
    },
    fifthDepartment,
    {
      id: "stores_config",
      title: "Lojas",
      subtitle: "Unidades e Config",
      path: "/workspace/lojas",
      icon: Store,
    },
  ];

  return {
    statusCopy,
    kpiLabels,
    ordersDestination,
    catalogDestination,
    catalogSubtitle,
    channelLinks,
    departments,
    dataDomain,
  };
}
