import { Package, PackageCheck, Tags, Tag, Store, LayoutDashboard, Settings, Calendar, Users, ShoppingBag, Truck, Boxes, Banknote, FileText, FileSignature, LayoutTemplate, Link2, Image as ImageIcon, ClipboardList, ShieldAlert, Megaphone, Share2, Star, Bell, Flame, Kanban, Newspaper, Plus, Sliders, DollarSign, Ticket, ArrowRightLeft, Building2, ShieldCheck, UtensilsCrossed, ChefHat, Coins, Zap, MessageSquare, Scale, Wrench, MapPin, Palette, Target, LayoutGrid, Navigation, Briefcase, Plane, ShoppingCart, Eye, Receipt, AlertTriangle, RefreshCw, ArrowDownUp, Clock, Car, Smartphone, Layers, HeartPulse, GraduationCap, Dog, CarFront, PenTool, Layers2, FileSpreadsheet, Gift, Globe, Bus, Award, Bot, LifeBuoy, Compass, UserCheck, Lock, HandHeart, Database, Calculator, Wallet, BarChart3, TrendingUp, ListChecks, Mail, CreditCard } from "lucide-react";
import { resolveUnifiedNicheId } from "./niches/niche-ssot";
import { resolveStoreWorkspaceCapabilities } from "./architecture/module-plan-governance";

export type NavItem = {
  path: string;
  label: string;
  icon?: any;
  badge?: string | number;
  externalNewTab?: boolean;
};

export type NavSection = "master" | "niche" | "corporate";

export type NavGroup = {
  id: string;
  label: string;
  icon: any;
  section?: NavSection;
  badge?: string | number;
  items: NavItem[];
};

/**
 * Determina se o supermódulo temporário de Ativação deve ser ocultado da rail principal.
 * Oculta automaticamente quando o onboarding atinge 100% ou foi concluído/arquivado pelo usuário.
 */
export function isStoreOnboardingHidden(storeDataOrNiche?: any): boolean {
  if (!storeDataOrNiche || typeof storeDataOrNiche !== "object") return false;
  return Boolean(
    storeDataOrNiche.onboardingCompleted === true ||
      storeDataOrNiche.onboarding_completed === true ||
      storeDataOrNiche.onboardingDismissed === true ||
      storeDataOrNiche.onboarding_dismissed === true ||
      storeDataOrNiche.settings?.onboarding_completed === true ||
      storeDataOrNiche.settings?.onboarding_dismissed === true ||
      Number(
        storeDataOrNiche.onboardingProgress ??
          storeDataOrNiche.onboarding_progress ??
          storeDataOrNiche.settings?.onboarding_progress ??
          0,
      ) >= 100,
  );
}

// ── DEFINIÇÃO DOS GRUPOS BASE DO SISTEMA ─────────────────────────────────────

// Módulos Mestres Universais (Linha Executiva Corporativa)
const GROUP_OVERVIEW: NavGroup = {
  id: "overview",
  label: "Início",
  icon: LayoutDashboard,
  section: "master",
  items: [
    { path: "/workspace", label: "Visão Geral", icon: LayoutDashboard },
    { path: "/workspace/metricas", label: "Métricas", icon: BarChart3 },
    { path: "/workspace/relatorios", label: "Relatórios", icon: FileSpreadsheet },
  ],
};

const GROUP_ACTIVATION: NavGroup = {
  id: "activation",
  label: "Ativação",
  icon: ListChecks,
  section: "master",
  items: [
    { path: "/workspace/onboarding", label: "Guia de Ativação", icon: ListChecks },
    { path: "/workspace/onboarding/revisao", label: "Revisão de Ativação", icon: ClipboardList },
  ],
};

const GROUP_MASTER_TASKS: NavGroup = {
  id: "master-tasks",
  label: "Projetos & Tarefas",
  icon: ClipboardList,
  section: "master",
  items: [
    { path: "/workspace/projetos", label: "Projetos", icon: Layers },
    { path: "/workspace/tarefas", label: "Tarefas", icon: ClipboardList },
    { path: "/workspace/metricas?module=projetos", label: "Métricas", icon: BarChart3 },
  ],
};

const GROUP_AGENTIC_INTELLIGENCE: NavGroup = {
  id: "intelligence-squads",
  label: "Agentes & IA",
  icon: Bot,
  section: "master",
  items: [
    { path: "/workspace/copilot", label: "Copilot", icon: Bot, externalNewTab: true },
    { path: "/workspace/squads", label: "Squads", icon: Bot },
    { path: "/workspace/skills", label: "Skills", icon: Zap },
    { path: "/workspace/tokens", label: "Créditos IA", icon: Coins },
  ],
};

const GROUP_MARKET_INTELLIGENCE: NavGroup = {
  id: "market-intelligence",
  label: "Inteligência de Mercado",
  icon: Target,
  section: "master",
  items: [
    { path: "/workspace/inteligencia/radar", label: "Radar", icon: Target },
    { path: "/workspace/viabilidade", label: "Viabilidade", icon: Target },
    { path: "/workspace/simlab/focus-group", label: "Grupo Focal IA", icon: Users },
    { path: "/workspace/simulacao", label: "Simulador de Mercado", icon: Sliders },
    { path: "/workspace/mining", label: "Mineração de Oportunidades", icon: Layers },
  ],
};

const GROUP_MASTER_INBOX: NavGroup = {
  id: "master-inbox",
  label: "Atendimento",
  icon: MessageSquare,
  section: "master",
  items: [
    { path: "/workspace/atendimento", label: "Visão Geral", icon: BarChart3 },
    { path: "/workspace/atendimento/chat", label: "Chat", icon: MessageSquare, externalNewTab: true },
    { path: "/workspace/atendimento/email", label: "E-mail", icon: Mail },
    { path: "/workspace/atendimento/whatsapp", label: "Canais", icon: Smartphone },
    { path: "/workspace/atendimento/grupos", label: "Grupos", icon: Users },
    { path: "/workspace/atendimento/filas", label: "Filas", icon: Layers },
    { path: "/workspace/atendimento/atendentes", label: "Atendentes", icon: Users },
    { path: "/workspace/atendimento/horarios", label: "Horários", icon: Clock },
    { path: "/workspace/notificacoes", label: "Notificações", icon: Bell },
  ],
};

const GROUP_TALK_CRM: NavGroup = {
  id: "crm-clients",
  label: "CRM & Contatos",
  icon: Users,
  section: "master",
  items: [
    { path: "/workspace/crm", label: "Funil & Negócios (CRM)", icon: Kanban },
    { path: "/workspace/clientes", label: "Carteira de Contatos", icon: Users },
    { path: "/workspace/avaliacoes", label: "Avaliações de Clientes", icon: Star },
  ],
};

const GROUP_CRM_CLIENTS: NavGroup = {
  id: "crm-clients",
  label: "Clientes",
  icon: Users,
  section: "master",
  items: [
    { path: "/workspace/clientes", label: "Clientes", icon: Users },
  ],
};

const GROUP_TURISMO_CRM: NavGroup = {
  id: "tourism-crm",
  label: "Carteira de Viajantes",
  icon: Users,
  section: "niche",
  items: [
    { path: "/workspace/clientes", label: "Carteira de Viajantes", icon: Users },
  ],
};

// 1. Gastronomia
const GROUP_GASTRO_CATALOG: NavGroup = {
  id: "gastro-catalog",
  label: "Cardápio",
  icon: UtensilsCrossed,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Cardápio", icon: Package },
    { path: "/workspace/catalogo/categorias", label: "Categorias", icon: Tags },
    { path: "/workspace/catalogo/atributos", label: "Complementos", icon: Boxes },
    { path: "/workspace/estoque", label: "Insumos", icon: Boxes },
    { path: "/workspace/conteudo/receitas", label: "Receitas", icon: ChefHat },
  ],
};

const GROUP_GASTRO_ORDERS: NavGroup = {
  id: "gastro-orders",
  label: "Pedidos",
  icon: ClipboardList,
  section: "niche",
  items: [
    { path: "/workspace/pedidos", label: "Gestor de Pedidos", icon: ClipboardList },
    { path: "/workspace/pdv/comandas", label: "Mesas e Reservas", icon: UtensilsCrossed },
    { path: "/workspace/pdv/cozinha", label: "Cozinha", icon: ChefHat },
    { path: "/workspace/pedidos/tempo-preparo", label: "Preparo", icon: Clock },
    { path: "/workspace/pedidos/frota", label: "Despacho", icon: Truck },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
    { path: "/workspace/relatorios/gastronomia", label: "Relatórios", icon: FileSpreadsheet },
  ],
};

// 2. Varejo
const GROUP_RETAIL_CATALOG: NavGroup = {
  id: "retail-catalog",
  label: "Catálogo",
  icon: Package,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Produtos", icon: Package },
    { path: "/workspace/catalogo/tipos", label: "Tipos", icon: Layers },
    { path: "/workspace/catalogo/categorias", label: "Categorias", icon: Tags },
    { path: "/workspace/catalogo/colecoes", label: "Coleções", icon: Sliders },
    { path: "/workspace/catalogo/atributos", label: "Grades", icon: Boxes },
    { path: "/workspace/estoque", label: "Estoque", icon: Boxes },
    { path: "/workspace/estoque/alertas", label: "Reposição", icon: AlertTriangle },
    { path: "/workspace/estoque/movimentos", label: "Movimentações", icon: ArrowDownUp },
  ],
};

const GROUP_RETAIL_SALES: NavGroup = {
  id: "retail-sales",
  label: "Vendas",
  icon: ShoppingBag,
  section: "niche",
  items: [
    { path: "/workspace/pedidos", label: "Lista de Vendas", icon: ShoppingBag },
    { path: "/workspace/pedidos/expedicao", label: "Separação", icon: PackageCheck },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
    { path: "/workspace/pedidos/trocas", label: "Devoluções", icon: ArrowRightLeft },
    { path: "/workspace/crm", label: "CRM", icon: Kanban },
    { path: "/workspace/comercial", label: "Funil", icon: Kanban },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
  ],
};

// 3. Serviços
const GROUP_SERVICES_AGENDA: NavGroup = {
  id: "services-agenda",
  label: "Agenda",
  icon: Calendar,
  section: "niche",
  items: [
    { path: "/workspace/agenda", label: "Horários", icon: Calendar },
    { path: "/workspace/agenda/recursos", label: "Profissionais", icon: Users },
    { path: "/workspace/pacotes", label: "Pacotes", icon: Ticket },
  ],
};

const GROUP_SERVICES_CATALOG: NavGroup = {
  id: "services-catalog",
  label: "Serviços",
  icon: Layers,
  section: "niche",
  items: [
    { path: "/workspace/agenda/servicos", label: "Serviços", icon: Layers },
    { path: "/workspace/catalogo/produtos", label: "Produtos", icon: Package },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
  ],
};

// 4. Locação
const GROUP_RENTAL_EVENTS: NavGroup = {
  id: "rental-events",
  label: "Locação",
  icon: Boxes,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Equipamentos", icon: Package },
    { path: "/workspace/agenda", label: "Disponibilidade", icon: Calendar },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
    { path: "/workspace/imoveis/manutencoes", label: "Vistorias", icon: Wrench },
    { path: "/workspace/pedidos/expedicao", label: "Retiradas", icon: PackageCheck },
  ],
};

// 5. Assistência Técnica
const GROUP_TECH_REPAIR: NavGroup = {
  id: "tech-repair",
  label: "Assistência",
  icon: Wrench,
  section: "niche",
  items: [
    { path: "/workspace/ordens-servico", label: "Ordens de Serviço", icon: ClipboardList },
    { path: "/workspace/agenda/servicos", label: "Mão de Obra", icon: Wrench },
    { path: "/workspace/catalogo/produtos", label: "Peças", icon: Package },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
  ],
};

// 5b. Oficina Mecânica
const GROUP_AUTOMOTIVE_WORKSHOP: NavGroup = {
  id: "automotive-workshop",
  label: "Oficina",
  icon: Wrench,
  section: "niche",
  items: [
    { path: "/workspace/ordens-servico", label: "Ordens de Serviço", icon: ClipboardList },
    { path: "/workspace/agenda", label: "Revisões", icon: Calendar },
    { path: "/workspace/catalogo/produtos", label: "Peças", icon: Package },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
  ],
};

// 5c. Contabilidade & BPO Financeiro
const GROUP_ACCOUNTING: NavGroup = {
  id: "accounting",
  label: "Contábil",
  icon: Calculator,
  section: "niche",
  items: [
    { path: "/workspace/contador", label: "Painel Contábil", icon: Calculator },
    { path: "/workspace/ordens-servico", label: "Solicitações", icon: ClipboardList },
    { path: "/workspace/fiscal/nfe", label: "Notas Fiscais", icon: Receipt },
    { path: "/workspace/financeiro/recebiveis", label: "Honorários a Receber", icon: FileText },
  ],
};

// 6. Advocacia
const GROUP_LEGAL: NavGroup = {
  id: "legal",
  label: "Jurídico",
  icon: Scale,
  section: "niche",
  items: [
    { path: "/workspace/advocacia", label: "Processos", icon: Scale },
    { path: "/workspace/agenda", label: "Audiências", icon: Calendar },
    { path: "/workspace/orcamentos", label: "Honorários", icon: FileText },
  ],
};

const GROUP_LEGAL_CATALOG: NavGroup = {
  id: "legal-catalog",
  label: "Acervo",
  icon: FileText,
  section: "niche",
  items: [
    { path: "/workspace/agenda/servicos", label: "Áreas de Atuação", icon: Layers },
    { path: "/workspace/catalogo/produtos", label: "Serviços e Pacotes", icon: Package },
    { path: "/workspace/pacotes", label: "Planos Consultivos", icon: Ticket },
  ],
};

const GROUP_JOBS_CATALOG: NavGroup = {
  id: "jobs-catalog",
  label: "Carreiras",
  icon: Globe,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Planos de Divulgação", icon: Package },
    { path: "/workspace/pacotes", label: "Pacotes Empresariais", icon: Ticket },
    { path: "/workspace/agenda/servicos", label: "Serviços de Seleção", icon: Layers },
  ],
};

const GROUP_TECH_CATALOG: NavGroup = {
  id: "tech-catalog",
  label: "Peças",
  icon: Boxes,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Peças e Acessórios", icon: Package },
    { path: "/workspace/catalogo/categorias", label: "Categorias de Peças", icon: Tags },
    { path: "/workspace/agenda/servicos", label: "Mão de Obra", icon: Wrench },
  ],
};

const GROUP_EVENTS_CATALOG: NavGroup = {
  id: "events-catalog",
  label: "Atrações",
  icon: Calendar,
  section: "niche",
  items: [
    { path: "/workspace/agenda/servicos", label: "Programação", icon: Layers },
    { path: "/workspace/catalogo/produtos", label: "Combos e Itens", icon: Package },
    { path: "/workspace/pacotes", label: "Passaportes e Lotes", icon: Ticket },
  ],
};

// 7. Imóveis
const GROUP_REAL_ESTATE: NavGroup = {
  id: "real-estate",
  label: "Imóveis",
  icon: Building2,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Imóveis", icon: Building2 },
    { path: "/workspace/imoveis/manutencoes", label: "Vistorias", icon: Wrench },
    { path: "/workspace/orcamentos", label: "Propostas", icon: FileText },
  ],
};

// 8. Turismo Canônico (Domínios Coesos sem Vazamento e sem Emojis)
const GROUP_TURISMO_COMMERCIAL: NavGroup = {
  id: "tourism-commercial",
  label: "Comercial",
  icon: Kanban,
  section: "niche",
  items: [
    { path: "/workspace/turismo", label: "Funil CRM", icon: Kanban },
    { path: "/workspace/turismo/cotacoes", label: "Cotações", icon: Plane },
    { path: "/workspace/turismo/propostas", label: "Propostas", icon: FileText },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
    { path: "/workspace/turismo/oportunidades", label: "Oportunidades", icon: Target },
    { path: "/workspace/turismo/minhas-vendas", label: "Vendas & Premiações", icon: DollarSign },
    { path: "/workspace/relatorios/metas", label: "Metas & Projeção IA", icon: Target },
  ],
};

const GROUP_TURISMO_OPERATIONS: NavGroup = {
  id: "tourism-trips",
  label: "Viagens & Embarques",
  icon: Plane,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Pacotes & Roteiros", icon: Package },
    { path: "/workspace/catalogo/categorias", label: "Categorias", icon: Tags },
    { path: "/workspace/turismo/viagens", label: "Viagens & Reservas", icon: Compass },
    { path: "/workspace/turismo/grupos", label: "Grupos & Excursões", icon: Bus },
    { path: "/workspace/turismo/embarques", label: "Embarques", icon: Calendar },
    { path: "/workspace/turismo/vouchers", label: "Vouchers", icon: Ticket },
    { path: "/workspace/turismo/aereos", label: "Malha Aérea", icon: Plane },
    { path: "/workspace/turismo/frota", label: "Frota", icon: Bus },
    { path: "/workspace/turismo/reacomodacao", label: "Reacomodação", icon: RefreshCw },
    { path: "/workspace/turismo/corporativo", label: "Viagens Corporativas", icon: Building2 },
    { path: "/workspace/turismo/fornecedores", label: "Fornecedores", icon: Building2 },
    { path: "/workspace/extensoes", label: "Extensões", icon: Layers },
    { path: "/workspace/turismo/destinos", label: "Destinos", icon: MapPin },
    { path: "/workspace/turismo/hoteis", label: "Hotéis", icon: Building2 },
    { path: "/workspace/turismo/vistos", label: "Vistos", icon: Globe },
    { path: "/workspace/turismo/documentos-ocr", label: "Documentos", icon: FileText },
    { path: "/workspace/turismo/incidentes", label: "Incidentes", icon: AlertTriangle },
  ],
};

const GROUP_TURISMO_INTELLIGENCE: NavGroup = {
  id: "tourism-intelligence",
  label: "Radar Turístico",
  icon: Compass,
  section: "niche",
  items: [
    { path: "/workspace/turismo/radar", label: "Radar Turístico", icon: Compass },
  ],
};

const GROUP_TURISMO_CONTRACTS: NavGroup = {
  id: "tourism-contracts",
  label: "Contratos de Viagem",
  icon: FileSignature,
  section: "niche",
  items: [
    { path: "/workspace/turismo/contratos", label: "Contratos de Viagem", icon: FileSignature },
  ],
};

const GROUP_TURISMO_FINANCE: NavGroup = {
  id: "tourism-finance",
  label: "Comissões & Operadoras",
  icon: DollarSign,
  section: "niche",
  items: [
    { path: "/workspace/turismo/comissoes", label: "Comissões & Operadoras", icon: DollarSign },
    { path: "/workspace/turismo/minhas-vendas", label: "Vendas por Agente", icon: TrendingUp },
    { path: "/workspace/relatorios/metas", label: "Metas & Projeção IA", icon: Target },
  ],
};

const GROUP_WHATSAPP_AUTOMATIONS: NavGroup = {
  id: "whatsapp-automations",
  label: "Automações",
  icon: Zap,
  section: "corporate",
  items: [{ path: "/workspace/whatsapp/automacoes", label: "Automações & Campanhas", icon: Zap }],
};

const GROUP_TURISMO_STRATEGY: NavGroup = {
  id: "tourism-strategy",
  label: "Estratégia & Planejamento",
  icon: Target,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/canvas-bmc", label: "Plano de Negócio", icon: Layers },
    { path: "/workspace/marketing/canvas-pecados", label: "Argumentos de Venda", icon: Layers },
    { path: "/workspace/marketing/swot", label: "Matriz SWOT", icon: Target },
    { path: "/workspace/marketing/briefing", label: "Perfil da Marca", icon: Bot },
    { path: "/workspace/cms/calendario", label: "Calendário Editorial", icon: Calendar },
  ],
};

const GROUP_STRATEGY_PLANNING: NavGroup = {
  id: "marketing-strategy",
  label: "Estratégia & Planejamento",
  icon: Target,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/canvas-bmc", label: "Plano de Negócio", icon: Layers },
    { path: "/workspace/marketing/canvas-pecados", label: "Argumentos de Venda", icon: Layers },
    { path: "/workspace/marketing/swot", label: "Matriz SWOT", icon: Target },
    { path: "/workspace/marketing/briefing", label: "Perfil da Marca", icon: Bot },
    { path: "/workspace/cms/calendario", label: "Calendário Editorial", icon: Calendar },
  ],
};

const GROUP_TURISMO_MARKETING: NavGroup = {
  id: "tourism-marketing",
  label: "App & Páginas",
  icon: LayoutTemplate,
  section: "corporate",
  items: [
    { path: "/workspace/configuracoes/pwa", label: "App Oficial", icon: LayoutGrid },
    { path: "/workspace/builder", label: "Construtor de Páginas", icon: LayoutTemplate },
    { path: "/workspace/marketing/vitrine", label: "Páginas e Vitrines", icon: LayoutTemplate },
    { path: "/workspace/marketing/hotpages", label: "Páginas de Campanha", icon: LayoutTemplate },
    { path: "/workspace/cms/bio", label: "Link na Bio", icon: Link2 },
    { path: "/workspace/marketing/brand-kit", label: "Identidade Visual", icon: Palette },
    { path: "/workspace/cms/paginas", label: "Páginas do Site", icon: FileText },
    { path: "/workspace/cms/navegacao", label: "Navegação", icon: Navigation },
  ],
};

const GROUP_VITRINE_CONTENT: NavGroup = {
  id: "vitrine-content",
  label: "Conteúdo da Vitrine",
  icon: Newspaper,
  section: "corporate",
  items: [
    { path: "/workspace/cms/stories", label: "Stories", icon: Flame },
    { path: "/workspace/marketing/publicacoes", label: "Publicações", icon: Newspaper },
    { path: "/workspace/mural/novo", label: "Novo no Mural", icon: PenTool },
    { path: "/workspace/cms/avaliacoes", label: "Avaliações", icon: Star },
  ],
};

const GROUP_TURISMO_CAMPAIGNS: NavGroup = {
  id: "tourism-campaigns",
  label: "Campanhas & Aquisição",
  icon: Megaphone,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/anuncios", label: "Marketing & Anúncios", icon: Megaphone },
    { path: "/workspace/marketing/pixels", label: "Pixels", icon: Target },
    { path: "/workspace/marketing/telemetria", label: "Métricas de Anúncios", icon: Target },
    { path: "/workspace/marketing/formularios", label: "Formulários", icon: FileText },
    { path: "/workspace/marketing/social", label: "Social", icon: Share2 },
    { path: "/workspace/marketing/afiliados", label: "Afiliados", icon: Coins },
    { path: "/workspace/financeiro/afiliados", label: "Parceiros & Comissões", icon: Users },
    { path: "/workspace/afiliados/conciliacao", label: "Conciliação", icon: Receipt },
    { path: "/workspace/marketing/patrocinadores", label: "Patrocinadores", icon: Megaphone },
    { path: "/workspace/automacoes?contexto=turismo", label: "Automações", icon: Zap },
  ],
};

const GROUP_MARKETING_STUDIO: NavGroup = {
  id: "marketing-studio",
  label: "Estúdio & Criativos",
  icon: Palette,
  section: "corporate",
  items: [
    { path: "/workspace/estudio", label: "Estúdio Criativo", icon: Palette },
    { path: "/workspace/marketing/studio", label: "Studio de Artes", icon: Palette },
    { path: "/workspace/marketing/stories", label: "Stories de Marketing", icon: Flame },
    { path: "/workspace/marketing/banners", label: "Banners", icon: ImageIcon },
    { path: "/workspace/marketing/encartes", label: "Encartes", icon: Flame },
  ],
};

const GROUP_TURISMO_PROMOTIONS: NavGroup = {
  id: "tourism-promotions",
  label: "Promoções & Fidelidade",
  icon: Flame,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/promocoes", label: "Ofertas", icon: Flame },
    { path: "/workspace/marketing/concursos", label: "Sorteios", icon: Ticket },
    { path: "/workspace/match-time", label: "MatchTime", icon: Flame },
    { path: "/workspace/marketing/fidelidade", label: "Fidelidade", icon: Award },
    { path: "/workspace/marketing/gift-cards", label: "Gift Cards", icon: Gift },
    { path: "/workspace/marketing/brindes", label: "Brindes", icon: Gift },
  ],
};

// 9. Recrutamento
const GROUP_JOBS: NavGroup = {
  id: "jobs",
  label: "Recrutamento",
  icon: Briefcase,
  section: "niche",
  items: [
    { path: "/workspace/empregos", label: "Vagas", icon: Briefcase },
    { path: "/workspace/empregos/novo", label: "Nova Vaga", icon: Plus },
    { path: "/workspace/empregos/candidatos", label: "Candidaturas", icon: Users },
    { path: "/workspace/marketing/vitrine", label: "Carreiras", icon: Eye },
  ],
};

// 10. Eventos
const GROUP_EVENTS_TICKETS: NavGroup = {
  id: "events-tickets",
  label: "Eventos",
  icon: Ticket,
  section: "niche",
  items: [
    { path: "/workspace/eventos", label: "Ingressos", icon: Ticket },
    { path: "/workspace/marketing/banners", label: "Flyers", icon: ImageIcon },
    { path: "/workspace/financeiro/pagamentos", label: "Bilheteria", icon: DollarSign },
  ],
};

// 11. Veículos
const GROUP_VEHICLES: NavGroup = {
  id: "vehicles",
  label: "Veículos",
  icon: CarFront,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Veículos", icon: CarFront },
    { path: "/workspace/orcamentos", label: "Financiamentos", icon: FileText },
  ],
};

// 12. Pet
const GROUP_PET: NavGroup = {
  id: "pet",
  label: "Clínica Pet",
  icon: Dog,
  section: "niche",
  items: [
    { path: "/workspace/agenda", label: "Estética Pet", icon: Calendar },
    { path: "/workspace/agenda/servicos", label: "Vacinas", icon: HeartPulse },
    { path: "/workspace/catalogo/produtos", label: "Produtos Pet", icon: Package },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
  ],
};

// 13. Supermercado
const GROUP_SUPERMARKET: NavGroup = {
  id: "supermarket",
  label: "Mercado",
  icon: ShoppingCart,
  section: "niche",
  items: [
    { path: "/workspace/marketing/encartes", label: "Encartes", icon: Flame },
    { path: "/workspace/catalogo/produtos", label: "Gôndolas", icon: Package },
    { path: "/workspace/catalogo/categorias", label: "Sessões", icon: Tags },
    { path: "/workspace/estoque/alertas", label: "Validades", icon: AlertTriangle },
    { path: "/workspace/pedidos/expedicao", label: "Separação", icon: PackageCheck },
    { path: "/workspace/pedidos/frota", label: "Entregas", icon: Truck },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
  ],
};

// 14. Farmácia
const GROUP_PHARMACY: NavGroup = {
  id: "pharmacy",
  label: "Farmácia",
  icon: HeartPulse,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Medicamentos", icon: Package },
    { path: "/workspace/pedidos", label: "Receituários", icon: ClipboardList },
    { path: "/workspace/pedidos/frota", label: "Tele-Entrega", icon: Truck },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
  ],
};

// 15. Redação
const GROUP_NEWS: NavGroup = {
  id: "news",
  label: "Redação",
  icon: Newspaper,
  section: "niche",
  items: [
    { path: "/workspace/noticias", label: "Matérias", icon: Newspaper },
    { path: "/workspace/noticias/novo", label: "Nova Matéria", icon: PenTool },
    { path: "/workspace/marketing/banners", label: "Publicidade", icon: ImageIcon },
    { path: "/workspace/marketing/vitrine", label: "Capa", icon: Eye },
  ],
};

// 16. Educação
const GROUP_EDUCATION: NavGroup = {
  id: "education",
  label: "Cursos",
  icon: GraduationCap,
  section: "niche",
  items: [
    { path: "/workspace/agenda", label: "Turmas", icon: Calendar },
    { path: "/workspace/agenda/servicos", label: "Cursos", icon: GraduationCap },
    { path: "/workspace/orcamentos", label: "Matrículas", icon: FileText },
  ],
};

// 17. Atacado
const GROUP_WHOLESALE: NavGroup = {
  id: "wholesale",
  label: "Atacado",
  icon: Layers2,
  section: "niche",
  items: [
    { path: "/workspace/catalogo/produtos", label: "Atacado", icon: Package },
    { path: "/workspace/catalogo/tabelas", label: "Tabelas PJ", icon: FileSpreadsheet },
    { path: "/workspace/b2b", label: "Empresas B2B", icon: Building2 },
    { path: "/workspace/orcamentos", label: "Cotações", icon: FileText },
    { path: "/workspace/pedidos", label: "Faturamento", icon: ShoppingBag },
  ],
};

// Grupos Universais Corporativos
const GROUP_COMMERCIAL_SALES: NavGroup = {
  id: "commercial",
  label: "Comercial",
  icon: Users,
  section: "corporate",
  items: [
    { path: "/workspace/crm", label: "CRM", icon: Kanban },
    { path: "/workspace/comercial", label: "Funil", icon: Kanban },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
    { path: "/workspace/pdv", label: "Caixa PDV", icon: Store },
    { path: "/workspace/pedidos", label: "Vendas", icon: ShoppingBag },
  ],
};

const GROUP_BEAUTY_COMMERCIAL: NavGroup = {
  id: "commercial-sales",
  label: "Comercial",
  icon: Users,
  section: "corporate",
  items: [
    { path: "/workspace/crm", label: "CRM", icon: Kanban },
    { path: "/workspace/comercial", label: "Funil", icon: Kanban },
    { path: "/workspace/orcamentos", label: "Orçamentos", icon: FileText },
    { path: "/workspace/pedidos", label: "Vendas de Produtos", icon: ShoppingBag },
  ],
};

const GROUP_HIGH_VALUE_COMMERCIAL: NavGroup = {
  id: "commercial-sales",
  label: "Comercial",
  icon: Users,
  section: "corporate",
  items: [
    { path: "/workspace/crm", label: "CRM", icon: Kanban },
    { path: "/workspace/comercial", label: "Funil", icon: Kanban },
    { path: "/workspace/orcamentos", label: "Propostas & Orçamentos", icon: FileText },
    { path: "/workspace/pedidos", label: "Negócios Fechados", icon: ShoppingBag },
  ],
};

const GROUP_PROFESSIONAL_COMMERCIAL: NavGroup = {
  id: "commercial-sales",
  label: "Comercial",
  icon: Users,
  section: "corporate",
  items: [
    { path: "/workspace/crm", label: "CRM", icon: Kanban },
    { path: "/workspace/comercial", label: "Funil", icon: Kanban },
    { path: "/workspace/orcamentos", label: "Honorários & Propostas", icon: FileText },
  ],
};

const GROUP_MARKETING_VITRINE: NavGroup = {
  id: "marketing",
  label: "App & Páginas",
  icon: LayoutTemplate,
  section: "corporate",
  items: [
    { path: "/workspace/configuracoes/pwa", label: "App Oficial & Catálogo", icon: LayoutGrid },
    { path: "/workspace/marketing/vitrine", label: "Páginas & Vitrines", icon: LayoutTemplate },
    { path: "/workspace/builder", label: "Construtor de Páginas", icon: LayoutTemplate },
    { path: "/workspace/marketing/brand-kit", label: "Identidade Visual", icon: Palette },
    { path: "/workspace/cms/paginas", label: "Páginas", icon: FileText },
    { path: "/workspace/cms/navegacao", label: "Navegação", icon: Navigation },
    { path: "/workspace/marketing/hotpages", label: "Páginas de Campanha", icon: LayoutTemplate },
    { path: "/workspace/cms/bio", label: "Link na Bio", icon: Link2 },
  ],
};

const GROUP_MARKETING_CAMPAIGNS: NavGroup = {
  id: "marketing-campaigns",
  label: "Campanhas & Aquisição",
  icon: Megaphone,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/anuncios", label: "Anúncios", icon: Megaphone },
    { path: "/workspace/marketing/pixels", label: "Pixels", icon: Target },
    { path: "/workspace/marketing/telemetria", label: "Métricas de Anúncios", icon: Target },
    { path: "/workspace/marketing/formularios", label: "Formulários", icon: FileText },
    { path: "/workspace/marketing/social", label: "Social", icon: Share2 },
    { path: "/workspace/marketing/afiliados", label: "Afiliados", icon: Coins },
    { path: "/workspace/financeiro/afiliados", label: "Parceiros & Comissões", icon: Users },
    { path: "/workspace/afiliados/conciliacao", label: "Conciliação", icon: Receipt },
    { path: "/workspace/marketing/patrocinadores", label: "Patrocinadores", icon: Megaphone },
    { path: "/workspace/automacoes?contexto=marketing", label: "Automações", icon: Zap },
    { path: "/workspace/integracoes/marketplaces", label: "Canais de Venda Externos", icon: Globe },
  ],
};

const GROUP_BEAUTY_MARKETING_CAMPAIGNS: NavGroup = {
  id: "marketing-campaigns",
  label: "Campanhas & Aquisição",
  icon: Megaphone,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/anuncios", label: "Anúncios", icon: Megaphone },
    { path: "/workspace/marketing/pixels", label: "Pixels", icon: Target },
    { path: "/workspace/marketing/telemetria", label: "Métricas de Anúncios", icon: Target },
    { path: "/workspace/marketing/formularios", label: "Formulários", icon: FileText },
    { path: "/workspace/marketing/social", label: "Social", icon: Share2 },
    { path: "/workspace/marketing/afiliados", label: "Indicações", icon: Coins },
    { path: "/workspace/financeiro/afiliados", label: "Parceiros & Comissões", icon: Users },
    { path: "/workspace/automacoes?contexto=marketing", label: "Automações", icon: Zap },
  ],
};

const GROUP_MARKETING_PROMOTIONS: NavGroup = {
  id: "marketing-promotions",
  label: "Promoções & Fidelidade",
  icon: Flame,
  section: "corporate",
  items: [
    { path: "/workspace/marketing/promocoes", label: "Promoções", icon: Flame },
    { path: "/workspace/marketing/concursos", label: "Sorteios", icon: Ticket },
    { path: "/workspace/match-time", label: "MatchTime", icon: Flame },
    { path: "/workspace/marketing/fidelidade", label: "Fidelidade", icon: Award },
    { path: "/workspace/marketing/gift-cards", label: "Gift Cards", icon: Gift },
    { path: "/workspace/marketing/brindes", label: "Brindes", icon: Gift },
    { path: "/workspace/marketing/carrinhos", label: "Abandonos", icon: ShoppingCart },
  ],
};

const GROUP_LOGISTICS_EXPEDITION: NavGroup = {
  id: "logistics-expedition",
  label: "Logística",
  icon: Truck,
  section: "corporate",
  items: [
    { path: "/workspace/pedidos/expedicao", label: "Separação e Envio", icon: Package },
    { path: "/workspace/pedidos/frota", label: "Despacho Local", icon: Truck },
    { path: "/workspace/pedidos/entregadores", label: "Entregadores", icon: Users },
    { path: "/workspace/pedidos/trocas", label: "Trocas e Devoluções", icon: ArrowRightLeft },
    { path: "/workspace/logistica/pudo", label: "Pontos de Coleta", icon: MapPin },
    { path: "/workspace/logistica/tabelas", label: "Tabelas de Frete", icon: Navigation },
    { path: "/workspace/logistica/faturas", label: "Faturas de Frete", icon: Receipt },
    { path: "/workspace/configuracoes/fretes/cotacoes", label: "Cotações de Frete", icon: Calculator },
  ],
};

const GROUP_LOCAL_DELIVERY: NavGroup = {
  id: "logistics-local-delivery",
  label: "Entregas",
  icon: Truck,
  section: "corporate",
  items: [
    { path: "/workspace/pedidos/frota", label: "Despacho Local", icon: Truck },
    { path: "/workspace/pedidos/entregadores", label: "Entregadores", icon: Users },
    { path: "/workspace/pedidos/tempo-preparo", label: "Tempo de Preparo", icon: Clock },
    { path: "/workspace/logistica/tabelas", label: "Taxas de Entrega", icon: MapPin },
  ],
};

const GROUP_SUPERMARKET_DELIVERY: NavGroup = {
  id: "logistics-supermarket",
  label: "Entregas",
  icon: Truck,
  section: "corporate",
  items: [
    { path: "/workspace/pedidos/expedicao", label: "Separação de Pedidos", icon: Package },
    { path: "/workspace/pedidos/frota", label: "Despacho Local", icon: Truck },
    { path: "/workspace/pedidos/entregadores", label: "Entregadores", icon: Users },
    { path: "/workspace/logistica/tabelas", label: "Taxas por Bairro", icon: Navigation },
    { path: "/workspace/estoque/alertas", label: "Reposição de Gôndola", icon: AlertTriangle },
  ],
};

const GROUP_SERVICES_SUPPLIES: NavGroup = {
  id: "logistics-services",
  label: "Insumos",
  icon: Boxes,
  section: "corporate",
  items: [
    { path: "/workspace/estoque", label: "Materiais e Insumos", icon: Boxes },
    { path: "/workspace/estoque/alertas", label: "Reposição", icon: AlertTriangle },
    { path: "/workspace/estoque/movimentos", label: "Movimentações", icon: ArrowDownUp },
  ],
};

const GROUP_PROPERTY_INSPECTIONS: NavGroup = {
  id: "logistics-properties",
  label: "Vistorias",
  icon: Wrench,
  section: "corporate",
  items: [
    { path: "/workspace/imoveis/manutencoes", label: "Vistorias e Reparos", icon: Wrench },
    { path: "/workspace/ordens-servico", label: "Ordens de Serviço", icon: ClipboardList },
    { path: "/workspace/agenda", label: "Agenda de Visitas", icon: Calendar },
  ],
};

const GROUP_LEGAL_DEADLINES: NavGroup = {
  id: "logistics-legal",
  label: "Prazos",
  icon: Calendar,
  section: "corporate",
  items: [
    { path: "/workspace/agenda", label: "Audiências e Prazos", icon: Calendar },
    { path: "/workspace/tarefas", label: "Diligências", icon: ClipboardList },
    { path: "/workspace/notificacoes", label: "Intimações", icon: Bell },
  ],
};

const GROUP_FLEET_OPERATIONS: NavGroup = {
  id: "logistics-fleet",
  label: "Operação de Pátio",
  icon: Wrench,
  section: "corporate",
  items: [
    { path: "/workspace/ordens-servico", label: "Ordens de Serviço", icon: Wrench },
    { path: "/workspace/agenda", label: "Agendamentos", icon: Calendar },
    { path: "/workspace/estoque", label: "Peças e Insumos", icon: Boxes },
  ],
};

const GROUP_EVENTS_OPERATIONS: NavGroup = {
  id: "logistics-events",
  label: "Portaria",
  icon: UserCheck,
  section: "corporate",
  items: [
    { path: "/workspace/eventos", label: "Portaria e Check-in", icon: Ticket },
    { path: "/workspace/estoque", label: "Insumos de Bar", icon: Boxes },
  ],
};

const GROUP_OPERATIONS_SUPPORT: NavGroup = {
  id: "logistics-operations",
  label: "Operação",
  icon: Calendar,
  section: "corporate",
  items: [
    { path: "/workspace/agenda", label: "Cronograma e Agenda", icon: Calendar },
    { path: "/workspace/tarefas", label: "Demandas", icon: ClipboardList },
    { path: "/workspace/financeiro/afiliados", label: "Parceiros & Comissões", icon: Users },
  ],
};

const GROUP_FINANCE_CLEAN: NavGroup = {
  id: "finance",
  label: "Financeiro",
  icon: Banknote,
  section: "corporate",
  items: [
    { path: "/workspace/financeiro/caixa", label: "Caixa e Visão Financeira", icon: Banknote },
    { path: "/workspace/financeiro/caixa/lancamentos", label: "Lançamentos", icon: Receipt },
    { path: "/workspace/financeiro/caixa/turnos", label: "Turnos", icon: Clock },
    { path: "/workspace/relatorios/metas", label: "Metas", icon: Target },
    { path: "/workspace/financeiro/pagamentos", label: "Repasses", icon: DollarSign },
    { path: "/workspace/financeiro/pagamentos?tab=methods", label: "Formas de Recebimento", icon: CreditCard },
    { path: "/workspace/financeiro/contas-pagar", label: "Contas a Pagar", icon: Receipt },
    { path: "/workspace/financeiro/recebiveis", label: "Recebíveis", icon: Receipt },
    { path: "/workspace/financeiro/comprovantes", label: "Comprovantes", icon: ShieldCheck },
    { path: "/workspace/financeiro/relatorios-canal", label: "DRE", icon: FileSpreadsheet },
  ],
};


const GROUP_FISCAL_ACCOUNTING: NavGroup = {
  id: "fiscal-accounting",
  label: "Fiscal",
  icon: FileText,
  section: "corporate",
  items: [
    { path: "/workspace/fiscal/nfe", label: "Notas Fiscais", icon: Receipt },
    { path: "/workspace/contador", label: "Contabilidade", icon: FileSpreadsheet },
  ],
};

const GROUP_CONTRACTS_GLOBAL: NavGroup = {
  id: "contracts-global",
  label: "Contratos",
  icon: FileSignature,
  section: "corporate",
  items: [
    { path: "/workspace/contratos", label: "Contratos", icon: FileSignature },
    { path: "/workspace/contratos/novo", label: "Novo Contrato", icon: Plus },
    { path: "/workspace/captacao/ndas", label: "NDAs e Sigilo", icon: Lock },
  ],
};

const GROUP_B2B_PROCUREMENT: NavGroup = {
  id: "b2b-procurement",
  label: "Licitações e B2B",
  icon: Scale,
  section: "corporate",
  items: [
    { path: "/workspace/b2b", label: "Compras B2B", icon: Briefcase },
    { path: "/workspace/licitacoes", label: "Licitações", icon: Scale },
    { path: "/workspace/empresa/viagens", label: "Viagens da Empresa", icon: Building2 },
  ],
};

const GROUP_TEAM_RH: NavGroup = {
  id: "team-rh",
  label: "Equipe & RH",
  icon: Users,
  section: "corporate",
  items: [
    { path: "/workspace/rh", label: "Colaboradores", icon: Users },
    { path: "/workspace/rh/ponto", label: "Ponto Eletrônico", icon: Clock },
    { path: "/workspace/rh/folha", label: "Folha & Benefícios", icon: Wallet },
    { path: "/workspace/rh/compliance", label: "Conformidade", icon: FileText },
    { path: "/workspace/configuracoes/equipe", label: "Acessos & Permissões", icon: ShieldCheck },
    { path: "/workspace/financeiro/funcionarios", label: "Salários & Pagamentos", icon: Users },
    { path: "/workspace/financeiro/comissoes", label: "Comissões", icon: Target },
  ],
};

const GROUP_DONATIONS_CAPTACAO: NavGroup = {
  id: "donations-captacao",
  label: "Captação",
  icon: Coins,
  section: "corporate",
  items: [
    { path: "/workspace/doacoes", label: "Doações", icon: Gift },
    { path: "/workspace/associacao", label: "Associação", icon: HandHeart },
    { path: "/workspace/captacao", label: "Investidores", icon: Coins },
    { path: "/workspace/captacao/ndas", label: "NDAs", icon: Lock },
  ],
};

import { getNicheSemantics } from "./niches/niche-semantics";


const GROUP_SUPPORT_DESK: NavGroup = {
  id: "support-desk",
  label: "Suporte",
  icon: LifeBuoy,
  section: "corporate",
  items: [
    { path: "/workspace/suporte", label: "Suporte (Tickets)", icon: LifeBuoy },
    { path: "/workspace/avaliacoes", label: "Avaliações", icon: Star },
    { path: "/workspace/qualidade", label: "Qualidade", icon: Award },
    { path: "/workspace/notificacoes", label: "Alertas", icon: Bell },
  ],
};

const GROUP_GOVERNANCE_AUDIT: NavGroup = {
  id: "governance-audit",
  label: "Conformidade",
  icon: ShieldCheck,
  section: "corporate",
  items: [
    { path: "/workspace/configuracoes/conformidade", label: "Conformidade Fiscal", icon: ShieldCheck },
    { path: "/workspace/qualidade", label: "Qualidade", icon: Award },
  ],
};

/**
 * Rotas isoladas exclusivamente para o Painel Admin Master (/admin-master/*).
 * Jamais devem ser renderizadas na barra lateral operacional do lojista (/workspace/*).
 */
export const ADMIN_MASTER_ISOLATED_ROUTES = [
  { path: "/workspace/design-system", redirectTo: "/admin-master/marca" },
  { path: "/workspace/moderacao", redirectTo: "/admin-master/denuncias" },
  { path: "/workspace/moderacao/kyc", redirectTo: "/admin-master/kyc" },
  { path: "/workspace/master/influencers", redirectTo: "/admin-master/curadoria" },
] as const;

/**
 * Rotas legadas de compatibilidade mantidas apenas para redirect de URLs antigas;
 * menus e catálogos de ferramentas apontam diretamente para os destinos canônicos.
 */
export const WORKSPACE_REDIRECT_COMPAT_ROUTES = [
  { path: "/workspace/catalogo", redirectTo: "/workspace/catalogo/produtos" },
  { path: "/workspace/turismo/propostas/novo", redirectTo: "/workspace/turismo/propostas" },
  { path: "/workspace/pedidos/gestor", redirectTo: "/workspace/pedidos" },
  { path: "/workspace/reservas", redirectTo: "/workspace/pdv/comandas" },
  { path: "/workspace/curriculo/editor", redirectTo: "/workspace/empregos" },
  { path: "/workspace/financeiro", redirectTo: "/workspace/financeiro/caixa" },
  { path: "/workspace/configuracoes/loja", redirectTo: "/workspace/configuracoes" },
] as const;

const GROUP_MY_PLAN: NavGroup = {
  id: "my-plan",
  label: "Meu Plano",
  icon: Layers,
  section: "corporate",
  items: [
    { path: "/workspace/configuracoes/planos", label: "Visão Geral", icon: Layers },
    { path: "/workspace/configuracoes/planos/escolher", label: "Escolher Plano", icon: CreditCard },
    { path: "/workspace/configuracoes/planos/modulos", label: "Módulos & Add-ons", icon: ShieldCheck },
    { path: "/workspace/financeiro/faturas", label: "Faturas & Cobrança", icon: Receipt },
  ],
};

const GROUP_SETTINGS: NavGroup = {
  id: "settings",
  label: "Configurações",
  icon: Settings,
  section: "corporate",
  items: [
    { path: "/workspace/configuracoes", label: "Dados da Empresa", icon: Settings },
    { path: "/workspace/lojas", label: "Lojas e Unidades", icon: Store },
    { path: "/workspace/franquia", label: "Franqueadora", icon: Building2 },
    { path: "/workspace/configuracoes/integracoes", label: "Integrações", icon: Link2 },
    { path: "/workspace/extensoes", label: "Extensões", icon: Layers },
    { path: "/workspace/configuracoes/pwa", label: "Domínios & App", icon: Smartphone },
    { path: "/workspace/configuracoes/privacidade-loja", label: "Privacidade", icon: Lock },
    { path: "/workspace/configuracoes/conformidade", label: "Conformidade Fiscal", icon: ShieldCheck },
    { path: "/workspace/configuracoes/ai", label: "Chaves de IA", icon: Zap },
    { path: "/workspace/configuracoes/inteligencia-artificial", label: "Agentes de IA", icon: Bot },
    { path: "/workspace/configuracoes/sessoes", label: "Sessões e Acessos", icon: ShieldCheck },
    { path: "/workspace/automacoes", label: "Automações", icon: Zap },
    { path: "/workspace/configuracoes/parceiros", label: "Contabilidade", icon: Building2 },
    { path: "/workspace/onboarding", label: "Ativação", icon: ListChecks },
  ],
};

// ── RESOLVER INTELIGENTE DE NAVEGAÇÃO POR NICHO ──────────────────────────────

export function resolveWorkspaceNavigation(
  storeData: any,
  options?: { isMasterMode?: boolean; additionalModules?: string[]; userRole?: string }
): NavGroup[] {
  // Se estiver no modo master/desenvolvedor, entrega todos os grupos organizados
  if (options?.isMasterMode) {
    return [
      GROUP_OVERVIEW,
      GROUP_ACTIVATION,
      GROUP_MASTER_TASKS,
      GROUP_CRM_CLIENTS,
      GROUP_MASTER_INBOX,
      GROUP_WHATSAPP_AUTOMATIONS,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_MARKET_INTELLIGENCE,
      GROUP_TURISMO_INTELLIGENCE,
      GROUP_COMMERCIAL_SALES,
      GROUP_B2B_PROCUREMENT,
      GROUP_CONTRACTS_GLOBAL,
      GROUP_TURISMO_COMMERCIAL,
      GROUP_TURISMO_CONTRACTS,
      GROUP_TURISMO_OPERATIONS,
      GROUP_TURISMO_FINANCE,
      GROUP_GASTRO_CATALOG,
      GROUP_GASTRO_ORDERS,
      GROUP_RETAIL_CATALOG,
      GROUP_RETAIL_SALES,
      GROUP_SERVICES_AGENDA,
      GROUP_SERVICES_CATALOG,
      GROUP_RENTAL_EVENTS,
      GROUP_TECH_REPAIR,
      GROUP_AUTOMOTIVE_WORKSHOP,
      GROUP_ACCOUNTING,
      GROUP_LEGAL,
      GROUP_LEGAL_CATALOG,
      GROUP_REAL_ESTATE,
      GROUP_JOBS,
      GROUP_JOBS_CATALOG,
      GROUP_EVENTS_TICKETS,
      GROUP_EVENTS_CATALOG,
      GROUP_TECH_CATALOG,
      GROUP_VEHICLES,
      GROUP_PET,
      GROUP_SUPERMARKET,
      GROUP_PHARMACY,
      GROUP_NEWS,
      GROUP_EDUCATION,
      GROUP_WHOLESALE,
      GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
      GROUP_LOGISTICS_EXPEDITION,
      GROUP_LOCAL_DELIVERY,
      GROUP_SUPERMARKET_DELIVERY,
      GROUP_SERVICES_SUPPLIES,
      GROUP_PROPERTY_INSPECTIONS,
      GROUP_LEGAL_DEADLINES,
      GROUP_FLEET_OPERATIONS,
      GROUP_EVENTS_OPERATIONS,
      GROUP_OPERATIONS_SUPPORT,
      GROUP_SUPPORT_DESK,
      GROUP_GOVERNANCE_AUDIT,
      GROUP_FINANCE_CLEAN,
      GROUP_FISCAL_ACCOUNTING,
      GROUP_TEAM_RH,
      GROUP_DONATIONS_CAPTACAO,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  }

  const brandOrigin = String(
    storeData?.brand_origin || storeData?.settings?.brand_origin || "",
  )
    .trim()
    .toLowerCase();

  const effectiveStoreForNiche =
    brandOrigin &&
    brandOrigin !== "waesy" &&
    brandOrigin !== "waesy_studio" &&
    !storeData?.primary_niche_id &&
    !storeData?.segment
      ? {
          ...(storeData || {}),
          segment:
            brandOrigin === "turis"
              ? "tourism"
              : brandOrigin === "wider" || brandOrigin === "tableway"
                ? "gastronomy"
                : brandOrigin === "wowbook"
                  ? "beauty_salon"
                  : brandOrigin === "juris" || brandOrigin === "lexcloud"
                    ? "law_firm"
                    : brandOrigin === "eventio" || brandOrigin === "passhub"
                      ? "events"
                      : brandOrigin === "talentlink"
                        ? "jobs"
                        : brandOrigin === "waesy_news"
                          ? "news"
                          : brandOrigin === "autocenter"
                            ? "automotive"
                            : brandOrigin === "imobiliaria"
                              ? "real_estate"
                              : brandOrigin === "store" || brandOrigin === "varejo" || brandOrigin === "mercado"
                                ? "retail"
                                : "services",
        }
      : storeData;

  const semantics = getNicheSemantics(effectiveStoreForNiche);
  const unifiedNicheId = resolveUnifiedNicheId(effectiveStoreForNiche);
  const storeCaps =
    storeData &&
    typeof storeData === "object" &&
    (storeData.vertical_sku || storeData.subscription_status || storeData.quota_overrides)
      ? resolveStoreWorkspaceCapabilities(storeData)
      : null;
  let rawGroups: NavGroup[] = [];

  if (brandOrigin === "signflow") {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_MASTER_TASKS,
      GROUP_CRM_CLIENTS,
      GROUP_CONTRACTS_GLOBAL,
      GROUP_B2B_PROCUREMENT,
      GROUP_MASTER_INBOX,
      GROUP_FINANCE_CLEAN,
      GROUP_TEAM_RH,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  } else if (brandOrigin === "omnipage") {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_MASTER_TASKS,
      GROUP_CRM_CLIENTS,
      GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
      GROUP_COMMERCIAL_SALES,
      GROUP_MASTER_INBOX,
      GROUP_FINANCE_CLEAN,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  } else if (brandOrigin === "talk") {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_MASTER_INBOX,
      GROUP_TALK_CRM,
      GROUP_WHATSAPP_AUTOMATIONS,
      GROUP_COMMERCIAL_SALES,
      GROUP_CONTRACTS_GLOBAL,
      GROUP_MASTER_TASKS,
      GROUP_SUPPORT_DESK,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  } else if (brandOrigin === "waesy_copilot" || brandOrigin === "copilot") {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_MASTER_TASKS,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_CRM_CLIENTS,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  } else if ((unifiedNicheId === "automotive" && semantics.nicheId !== "vehicles") || brandOrigin === "autocenter") {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_MASTER_TASKS,
      GROUP_CRM_CLIENTS,
      GROUP_MASTER_INBOX,
      GROUP_WHATSAPP_AUTOMATIONS,
      GROUP_AUTOMOTIVE_WORKSHOP,
      GROUP_VEHICLES,
      GROUP_COMMERCIAL_SALES,
      GROUP_B2B_PROCUREMENT,
      GROUP_CONTRACTS_GLOBAL,
      GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_BEAUTY_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
      GROUP_FLEET_OPERATIONS,
      GROUP_SUPPORT_DESK,
      GROUP_FINANCE_CLEAN,
      GROUP_FISCAL_ACCOUNTING,
      GROUP_TEAM_RH,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  } else if (unifiedNicheId === "accounting") {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_MASTER_TASKS,
      GROUP_CRM_CLIENTS,
      GROUP_MASTER_INBOX,
      GROUP_WHATSAPP_AUTOMATIONS,
      GROUP_ACCOUNTING,
      GROUP_PROFESSIONAL_COMMERCIAL,
      GROUP_B2B_PROCUREMENT,
      GROUP_CONTRACTS_GLOBAL,
      GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_BEAUTY_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
      GROUP_SUPPORT_DESK,
      GROUP_FINANCE_CLEAN,
      GROUP_FISCAL_ACCOUNTING,
      GROUP_TEAM_RH,
      GROUP_AGENTIC_INTELLIGENCE,
      GROUP_MY_PLAN,
      GROUP_SETTINGS,
    ];
  } else switch (semantics.nicheId) {
    case "tourism":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_TURISMO_COMMERCIAL,
        GROUP_TURISMO_OPERATIONS,
        GROUP_TURISMO_CRM,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_TURISMO_FINANCE,
        GROUP_FINANCE_CLEAN,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_TURISMO_CONTRACTS,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TURISMO_STRATEGY,
        GROUP_TURISMO_MARKETING,
        GROUP_VITRINE_CONTENT,
        GROUP_TURISMO_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_TURISMO_PROMOTIONS,
        GROUP_SUPPORT_DESK,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_TURISMO_INTELLIGENCE,
        GROUP_TEAM_RH,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "gastronomy":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_GASTRO_CATALOG,
        GROUP_GASTRO_ORDERS,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_LOCAL_DELIVERY,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "beauty_salon":
    case "barbershop":
    case "aesthetics_clinic":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_SERVICES_AGENDA,
        GROUP_SERVICES_CATALOG,
        GROUP_BEAUTY_COMMERCIAL,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_SERVICES_SUPPLIES,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "healthcare":
    case "dental":
    case "psychology":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_SERVICES_AGENDA,
        GROUP_SERVICES_CATALOG,
        GROUP_BEAUTY_COMMERCIAL,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_SERVICES_SUPPLIES,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "services":
    case "organizations":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_SERVICES_AGENDA,
        GROUP_SERVICES_CATALOG,
        GROUP_COMMERCIAL_SALES,
        GROUP_B2B_PROCUREMENT,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_SERVICES_SUPPLIES,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "legal":
    case "law_firm":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_LEGAL,
        GROUP_LEGAL_CATALOG,
        GROUP_PROFESSIONAL_COMMERCIAL,
        GROUP_B2B_PROCUREMENT,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_LEGAL_DEADLINES,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "jobs":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_JOBS,
        GROUP_JOBS_CATALOG,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_OPERATIONS_SUPPORT,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "pharmacy":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_PHARMACY,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_LOCAL_DELIVERY,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "wholesale":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_WHOLESALE,
        GROUP_HIGH_VALUE_COMMERCIAL,
        GROUP_B2B_PROCUREMENT,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_LOGISTICS_EXPEDITION,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "rental":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_RENTAL_EVENTS,
        GROUP_HIGH_VALUE_COMMERCIAL,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_PROPERTY_INSPECTIONS,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "tech_repair":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_TECH_REPAIR,
        GROUP_TECH_CATALOG,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_SERVICES_SUPPLIES,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "pet":
    case "vet_petshop":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_PET,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_LOCAL_DELIVERY,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "supermarket":
    case "market_perishables":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_SUPERMARKET,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_SUPERMARKET_DELIVERY,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "events":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_EVENTS_TICKETS,
        GROUP_EVENTS_CATALOG,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_EVENTS_OPERATIONS,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "vehicles":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_VEHICLES,
        GROUP_HIGH_VALUE_COMMERCIAL,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_FLEET_OPERATIONS,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "real_estate":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_REAL_ESTATE,
        GROUP_HIGH_VALUE_COMMERCIAL,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
        GROUP_VITRINE_CONTENT,
        GROUP_STRATEGY_PLANNING,
        GROUP_BEAUTY_MARKETING_CAMPAIGNS,
        GROUP_MARKETING_STUDIO,
        GROUP_MARKETING_PROMOTIONS,
        GROUP_PROPERTY_INSPECTIONS,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "education":
    case "creator":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_EDUCATION,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_OPERATIONS_SUPPORT,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "news":
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_NEWS,
        GROUP_COMMERCIAL_SALES,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_OPERATIONS_SUPPORT,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;

    case "retail":
    default:
      rawGroups = [
        GROUP_OVERVIEW,
        GROUP_MASTER_TASKS,
        GROUP_CRM_CLIENTS,
        GROUP_MASTER_INBOX,
        GROUP_WHATSAPP_AUTOMATIONS,
        GROUP_RETAIL_CATALOG,
        GROUP_RETAIL_SALES,
        GROUP_B2B_PROCUREMENT,
        GROUP_CONTRACTS_GLOBAL,
        GROUP_MARKETING_VITRINE,
      GROUP_VITRINE_CONTENT,
      GROUP_STRATEGY_PLANNING,
      GROUP_MARKETING_CAMPAIGNS,
      GROUP_MARKETING_STUDIO,
      GROUP_MARKETING_PROMOTIONS,
        GROUP_LOGISTICS_EXPEDITION,
        GROUP_SUPPORT_DESK,
        GROUP_FINANCE_CLEAN,
        GROUP_FISCAL_ACCOUNTING,
        GROUP_TEAM_RH,
        GROUP_DONATIONS_CAPTACAO,
        GROUP_AGENTIC_INTELLIGENCE,
        GROUP_MY_PLAN,
      GROUP_SETTINGS,
      ];
      break;
  }

  // Injeta supermódulo temporário de Ativação (auto-ocultado em getMasterSidebarPillars ao concluir/dispensar)
  if (!rawGroups.some((g) => g.id === "activation")) {
    rawGroups = [
      GROUP_OVERVIEW,
      GROUP_ACTIVATION,
      ...rawGroups.filter((g) => g.id !== "overview"),
    ];
  }

  // Expande grupos legados de Marketing em subgrupos semânticos ordenados
  rawGroups = rawGroups.flatMap((g) => {
    if (g.id === "tourism-growth") {
      return [GROUP_TURISMO_CAMPAIGNS, GROUP_MARKETING_STUDIO, GROUP_TURISMO_PROMOTIONS];
    }
    if (g.id === "marketing-growth") {
      return [GROUP_MARKETING_CAMPAIGNS, GROUP_MARKETING_STUDIO, GROUP_MARKETING_PROMOTIONS];
    }
    return [g];
  });

  // Garante existência global dos setores Conteúdo da Vitrine, Marketing & Campanhas, Estratégia (BMC/SWOT) e Inteligência de Mercado
  if (
    (rawGroups.some((g) => g.id === "marketing") || rawGroups.some((g) => g.id === "tourism-marketing")) &&
    !rawGroups.some((g) => g.id === "vitrine-content")
  ) {
    rawGroups = [...rawGroups, GROUP_VITRINE_CONTENT];
  }
  if (
    rawGroups.some((g) => g.id === "marketing") &&
    !rawGroups.some((g) => g.id === "marketing-campaigns" || g.id === "tourism-campaigns")
  ) {
    rawGroups = [...rawGroups, GROUP_MARKETING_CAMPAIGNS, GROUP_MARKETING_STUDIO, GROUP_MARKETING_PROMOTIONS];
  }
  if (
    (rawGroups.some((g) => g.id === "marketing") || rawGroups.some((g) => g.id === "tourism-marketing")) &&
    !rawGroups.some((g) => g.id === "tourism-strategy" || g.id === "marketing-strategy")
  ) {
    rawGroups = [
      ...rawGroups,
      rawGroups.some((g) => g.id === "tourism-marketing")
        ? GROUP_TURISMO_STRATEGY
        : GROUP_STRATEGY_PLANNING,
    ];
  }
  if (
    rawGroups.some((g) => g.id === "intelligence-squads") &&
    !rawGroups.some((g) => g.id === "market-intelligence")
  ) {
    rawGroups = [...rawGroups, GROUP_MARKET_INTELLIGENCE];
  }

  // ── ENRIQUECIMENTO E FILTRAGEM MODULAR DINÂMICA ─────────────────────────────
  let resolvedGroups = rawGroups;
  const enabledModules: string[] | undefined =
    storeData?.settings?.enabled_modules ||
    storeData?.enabled_modules;

  if (enabledModules && Array.isArray(enabledModules) && enabledModules.length > 0) {
    const finalGroups: NavGroup[] = [];

    for (const group of rawGroups) {
      // Sempre preserva Overview, Ativação, Master Tasks/Inbox, Financeiro, Fiscal, Logística, Suporte, Configurações e Grupos Primários do Nicho Ativo
      if (
        group.id === "overview" ||
        group.id === "activation" ||
        group.id === "master-tasks" ||
        group.id === "crm-clients" ||
        group.id === "tourism-crm" ||
        group.id === "tourism-intelligence" ||
        group.id === "events-tickets" ||
        group.id === "master-inbox" ||
        group.id === "whatsapp-automations" ||
        group.id === "intelligence-squads" ||
        group.id === "market-intelligence" ||
        group.id === "contracts-global" ||
        group.id === "tourism-contracts" ||
        group.id === "tourism-finance" ||
        group.id === "support-desk" ||
        group.id === "governance-audit" ||
        group.id === "finance" ||
        group.id === "fiscal-accounting" ||
        group.id.startsWith("logistics") ||
        group.id === "settings" ||
        group.id === "team-rh" ||
        group.id === "vitrine-content" ||
        group.id === "tourism-strategy" ||
        group.id === "tourism-campaigns" ||
        group.id === "marketing-campaigns" ||
        group.id === "marketing-studio" ||
        group.id === "tourism-promotions" ||
        group.id === "marketing-promotions" ||
        group.id === "tourism-growth" ||
        group.id === "marketing-growth" ||
        group.id.startsWith(semantics.nicheId)
      ) {
        finalGroups.push(group);
        continue;
      }

      // Grupo de Marketing / Vitrine: filtra ou adiciona itens específicos
      if (group.id === "marketing") {
        const filteredItems = group.items.filter((item) => {
          if (item.path.includes("/workspace/estudio") && !enabledModules.includes("studio")) return false;
          if (item.path.includes("/workspace/cms/bio") && !enabledModules.includes("biolink")) return false;
          if (item.path.includes("/workspace/cms/paginas") && !enabledModules.includes("pages")) return false;
          return true;
        });

        // Adiciona Catálogo & Classificados caso habilitado
        if (enabledModules.includes("classifieds")) {
          const hasCatalog = filteredItems.some((i) => i.path.includes("catalogo") || i.path.includes("anuncios"));
          if (!hasCatalog) {
            filteredItems.push({
              path: "/workspace/catalogo/produtos",
              label: "Catálogo & Classificados",
              icon: Megaphone,
            });
          }
        }

        finalGroups.push({ ...group, items: filteredItems });
        continue;
      }

      // Demais grupos operacionais: filtra itens como PDV, Frota e Estoque se desabilitados
      const filteredItems = group.items.filter((item) => {
        if (item.path === "/workspace/pdv" && !enabledModules.includes("pos")) return false;
        if (item.path.includes("/workspace/pedidos/frota") && !enabledModules.includes("delivery")) return false;
        if (item.path.includes("/workspace/estoque") && !enabledModules.includes("stock")) return false;
        if (item.path === "/workspace/pedidos/gestor" && !enabledModules.includes("orders")) return false;
        return true;
      });

      if (filteredItems.length > 0) {
        finalGroups.push({ ...group, items: filteredItems });
      }
    }

    // Inclusão de grupos complementares ativados pelo usuário
    if (enabledModules.includes("jobs") && !finalGroups.some((g) => g.id === "jobs")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_JOBS);
    }
    if (enabledModules.includes("events") && !finalGroups.some((g) => g.id === "events-tickets")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_EVENTS_TICKETS);
    }
    if (enabledModules.includes("news") && !finalGroups.some((g) => g.id === "news")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_NEWS);
    }
    if (enabledModules.includes("vehicles") && !finalGroups.some((g) => g.id === "vehicles")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_VEHICLES);
    }
    if (enabledModules.includes("real_estate") && !finalGroups.some((g) => g.id === "real-estate")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_REAL_ESTATE);
    }
    if (enabledModules.includes("tourism") && semantics.nicheId === "tourism" && !finalGroups.some((g) => g.id.startsWith("tourism"))) {
      finalGroups.splice(
        finalGroups.length - 2,
        0,
        GROUP_TURISMO_COMMERCIAL,
        GROUP_TURISMO_OPERATIONS,
        GROUP_TURISMO_INTELLIGENCE
      );
    }
    if (enabledModules.includes("education") && !finalGroups.some((g) => g.id === "education")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_EDUCATION);
    }
    if ((enabledModules.includes("mining") || enabledModules.includes("intelligence")) && !finalGroups.some((g) => g.id === "intelligence-squads")) {
      finalGroups.splice(finalGroups.length - 2, 0, GROUP_AGENTIC_INTELLIGENCE, GROUP_MARKET_INTELLIGENCE);
    }

    resolvedGroups = finalGroups;
  }

  if (storeCaps && !storeCaps.exempt) {
    const capSet = new Set(storeCaps.capabilities);
    const hasErpModule = storeCaps.activeModules.includes("module_financial_erp");
    resolvedGroups = resolvedGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (
            !capSet.has("delivery_logistics") &&
            (item.path.includes("/workspace/pedidos/frota") ||
              item.path.includes("/workspace/pedidos/entregadores"))
          ) {
            return false;
          }
          if (
            !hasErpModule &&
            !capSet.has("financial_ledger") &&
            item.path.startsWith("/workspace/fiscal/")
          ) {
            return false;
          }
          if (!capSet.has("service_orders") && item.path.startsWith("/workspace/ordens-servico")) {
            return false;
          }
          if (!capSet.has("agenda_services") && item.path === "/workspace/agenda") {
            return false;
          }
          return true;
        }),
      }))
      .filter((group) => group.items.length > 0);
  }

  // Centraliza o módulo "Meu Plano" (planos, upgrades, add-ons e faturas SaaS) uma única vez
  if (!resolvedGroups.some((g) => g.id === "my-plan") && resolvedGroups.some((g) => g.id === "settings")) {
    const settingsIdx = resolvedGroups.findIndex((g) => g.id === "settings");
    resolvedGroups = [
      ...resolvedGroups.slice(0, settingsIdx),
      GROUP_MY_PLAN,
      ...resolvedGroups.slice(settingsIdx),
    ];
  }

  // ── GOVERNANÇA GRANULAR DE RBAC POR CARGO / FUNÇÃO ───────────────────────────
  const userRole = (options?.userRole || "owner").toLowerCase();

  // Proprietário(a) e Administrador Geral possuem acesso irrestrito
  if (userRole === "owner" || userRole === "admin" || userRole === "proprietario") {
    return resolvedGroups;
  }

  // Gerente / Manager: acesso operacional completo, exceto configurações societárias/bancárias de titularidade
  if (userRole === "manager" || userRole === "gerente") {
    const OWNER_ONLY_PREFIXES = [
      "/workspace/configuracoes/seguranca",
      "/workspace/configuracoes/excluir",
      "/workspace/settings/danger-zone",
      "/workspace/assinatura",
      "/workspace/faturamento",
      "/workspace/financeiro/faturas",
      "/workspace/financeiro/dados-bancarios",
      "/workspace/financeiro/saques",
      "/workspace/financeiro/configuracao",
      "/workspace/configuracoes/integracoes",
      "/workspace/configuracoes/planos",
      "/workspace/configuracoes/ai",
      "/workspace/configuracoes/inteligencia-artificial",
      "/workspace/configuracoes/sessoes",
      "/workspace/configuracoes/privacidade-loja",
      "/workspace/configuracoes/parceiros",
      "/workspace/configuracoes/tokens",
      "/workspace/faturamento/tokens",
      "/workspace/tokens",
      "/workspace/financeiro/dre",
      "/workspace/financeiro/fechamento",
      "/workspace/configuracoes/fiscal",
      "/workspace/configuracoes/pagamentos",
    ];

    return resolvedGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            !OWNER_ONLY_PREFIXES.some(
              (prefix) => item.path === prefix || item.path.startsWith(prefix + "/")
            )
        ),
      }))
      .filter((group) => group.items.length > 0);
  }

  // Operador de Caixa / Cashier: apenas PDV, Abertura/Fechamento de Caixa
  if (userRole === "cashier" || userRole === "caixa") {
    return [
      GROUP_OVERVIEW,
      {
        id: "pos-cashier",
        label: "Frente de Caixa",
        icon: ShoppingBag,
        items: [
          { path: "/workspace/pdv", label: "Frente de Caixa", icon: ShoppingBag },
          { path: "/workspace/pedidos", label: "Pedidos do Dia", icon: ShoppingCart },
          { path: "/workspace/financeiro/caixa", label: "Caixa do Turno", icon: Banknote },
        ],
      },
    ];
  }

  // Vendedor(a) / Atendente / Seller: Catálogo, Pedidos, Orçamentos, PDV, Clientes, Minhas Vendas e Metas pessoais
  if (userRole === "seller" || userRole === "vendedor" || userRole === "atendente") {
    const blockedGroups = new Set([
      "activation",
      "settings",
      "marketing",
      "vitrine-content",
      "tourism-strategy",
      "tourism-campaigns",
      "marketing-campaigns",
      "marketing-studio",
      "tourism-promotions",
      "marketing-promotions",
      "tourism-finance",
      "tourism-marketing",
      "fiscal-accounting",
      "accounting",
      "intelligence-squads",
      "market-intelligence",
      "tourism-intelligence",
      "hr",
      "team-rh",
      "team-admin",
    ]);
    return resolvedGroups
      .filter((g) => !blockedGroups.has(g.id))
      .map((g) => {
        if (g.id === "finance") {
          return {
            ...g,
            items: g.items.filter(
              (i) =>
                i.path.includes("caixa") ||
                i.path.includes("pagamentos") ||
                i.path.includes("/relatorios/metas"),
            ),
          };
        }
        if (g.id === "tourism-trips") {
          return {
            ...g,
            items: g.items.filter((i) => !i.path.includes("/fornecedores")),
          };
        }
        return g;
      })
      .filter((g) => g.items.length > 0);
  }

  // Cozinha / Operador / Estoquista: KDS / Separação de Pedidos e Estoque
  if (userRole === "kitchen" || userRole === "operator" || userRole === "cozinha" || userRole === "estoquista") {
    return [
      GROUP_OVERVIEW,
      {
        id: "operations",
        label: "Expedição",
        icon: Boxes,
        items: [
          { path: "/workspace/pdv/cozinha", label: "Monitor KDS", icon: Clock },
          { path: "/workspace/pedidos", label: "Separação", icon: Package },
          { path: "/workspace/estoque", label: "Estoque", icon: Boxes },
        ],
      },
    ];
  }

  // Especialista / Profissional: Agenda, Meus Clientes e Comandas
  if (userRole === "specialist" || userRole === "profissional") {
    return [
      GROUP_OVERVIEW,
      {
        id: "specialist-agenda",
        label: "Minha Agenda",
        icon: Calendar,
        items: [
          { path: "/workspace/agenda", label: "Grade de Horários", icon: Calendar },
          { path: "/workspace/clientes", label: "Meus Clientes", icon: Users },
          { path: "/workspace/pdv", label: "Lançar Comanda", icon: ShoppingBag },
        ],
      },
    ];
  }

  // Financeiro / Contador / Faturamento: acesso focado em Finanças, Comissões, Contratos e Clientes
  if (userRole === "finance" || userRole === "financeiro" || userRole === "contador" || userRole === "billing") {
    return resolvedGroups
      .filter(
        (g) =>
          g.id === "overview" ||
          g.id === "finance" ||
          g.id === "fiscal-accounting" ||
          g.id === "billing" ||
          g.id === "my-plan" ||
          g.id === "crm-clients" ||
          g.id === "tourism-crm" ||
          g.id === "customers" ||
          g.id === "contracts-global" ||
          g.id === "tourism-contracts" ||
          g.id === "tourism-finance" ||
          g.id === "tourism-trips"
      )
      .map((g) => {
        if (g.id === "tourism-trips") {
          return {
            ...g,
            items: g.items.filter(
              (i) =>
                i.path.includes("viagens") ||
                i.path.includes("vouchers") ||
                i.path.includes("fornecedores")
            ),
          };
        }
        return g;
      })
      .filter((g) => g.items.length > 0);
  }

  // Operacional de Turismo / Embarques / Suporte Pós-Venda: foco em Viagens, Embarques, Vouchers, Reacomodação e Clientes
  if (
    userRole === "operations" ||
    userRole === "operacional" ||
    userRole === "embarques" ||
    userRole === "suporte" ||
    userRole === "support"
  ) {
    return resolvedGroups
      .filter(
        (g) =>
          g.id === "overview" ||
          g.id === "tourism-trips" ||
          g.id === "tourism-contracts" ||
          g.id === "crm-clients" ||
          g.id === "tourism-crm" ||
          g.id === "support-desk" ||
          g.id === "customers" ||
          g.id === "orders"
      )
      .filter((g) => g.items.length > 0);
  }

  // RH / Recrutador: Gente & Gestão (RH/DP) completo + Recrutamento
  if (userRole === "rh" || userRole === "recruiter") {
    return [
      GROUP_OVERVIEW,
      GROUP_TEAM_RH,
      {
        id: "rh-module",
        label: "Recrutamento",
        icon: Briefcase,
        items: [
          { path: "/workspace/empregos/candidatos", label: "Candidaturas", icon: Briefcase },
          { path: "/workspace/clientes", label: "Banco de Talentos", icon: Users },
        ],
      },
    ];
  }

  return resolvedGroups;
}


import { getNicheTranslation } from "./niches/niche-dictionary";
import { getNicheManifest, type NicheModuleKey } from "./niches/niche-manifest";

const PATH_TO_NICHE_MODULE: Record<string, NicheModuleKey> = {
  "/workspace/pedidos/gestor": "kds",
  "/workspace/pdv/cozinha": "kds",
  "/workspace/pedidos/kds": "kds",
  "/workspace/pedidos/tempo-preparo": "kds",
  "/workspace/pedidos/mesas": "tables",
  "/workspace/pdv/comandas": "tables",
  "/workspace/reservas": "tables",
  "/workspace/pedidos/frota": "couriers",
  "/workspace/pedidos/entregadores": "couriers",
  "/workspace/entregadores": "couriers",
  "/workspace/logistica": "couriers",
  "/workspace/configuracoes/fretes": "couriers",
  "/workspace/relatorios/gastronomia": "kds",
  "/workspace/conteudo/receitas": "kds",
  "/workspace/turismo/embarque": "boarding",
  "/workspace/turismo/embarques": "boarding",
  "/workspace/turismo/frota": "fleet",
  "/workspace/turismo/propostas": "proposals",
  "/workspace/turismo/minhas-vendas": "proposals",
  "/workspace/turismo/cotacoes": "quotes",
  "/workspace/turismo/contratos": "contracts",
  "/workspace/turismo/aereos": "proposals",
  "/workspace/turismo/hoteis": "proposals",
  "/workspace/turismo/roteiros": "proposals",
  "/workspace/turismo/passageiros": "proposals",
  "/workspace/turismo": "proposals",
  "/workspace/simlab": "simlab",
  "/workspace/estoque": "inventory",
  "/workspace/projetos": "tasks",
  "/workspace/tarefas": "tasks",
};

/**
 * The Semantic Sidebar Engine (Waesy Omni-Niche)
 *
 * Transforma dinamicamente o sidebar de navegação de acordo com o Nicho Ativo.
 * Se um módulo não pertence ao nicho da empresa, ele DESAPARECE completamente.
 * Adapta os rótulos de menu usando o Dicionário Universal de Nichos.
 */
export function getSidebarConfig(
  nicheIdOrStoreData: string | any,
  options?: { isMasterMode?: boolean; additionalModules?: string[]; userRole?: string }
): NavGroup[] {
  let storeContext = typeof nicheIdOrStoreData === "string"
    ? { segment: nicheIdOrStoreData, settings: { segment: nicheIdOrStoreData } }
    : nicheIdOrStoreData;

  const explicitBrand = String(
    storeContext?.brand_origin || storeContext?.settings?.brand_origin || "",
  )
    .trim()
    .toLowerCase();
  if (
    explicitBrand &&
    explicitBrand !== "waesy" &&
    explicitBrand !== "waesy_studio" &&
    !storeContext?.primary_niche_id &&
    !storeContext?.segment &&
    !storeContext?.settings?.segment
  ) {
    const inferredSegment =
      explicitBrand === "turis"
        ? "tourism"
        : explicitBrand === "wider" || explicitBrand === "tableway"
          ? "gastronomy"
          : explicitBrand === "wowbook"
            ? "beauty_salon"
            : explicitBrand === "juris" || explicitBrand === "lexcloud"
              ? "law_firm"
              : explicitBrand === "eventio" || explicitBrand === "passhub"
                ? "events"
                : explicitBrand === "talentlink"
                  ? "jobs"
                  : explicitBrand === "waesy_news"
                    ? "news"
                    : explicitBrand === "autocenter"
                      ? "automotive"
                      : explicitBrand === "imobiliaria"
                        ? "real_estate"
                        : explicitBrand === "store" || explicitBrand === "varejo" || explicitBrand === "mercado"
                          ? "retail"
                          : "services";
    storeContext = { ...(storeContext || {}), segment: inferredSegment };
  }

  const semantics = getNicheSemantics(storeContext);
  const manifest = getNicheManifest(semantics.nicheId || storeContext?.segment || storeContext?.niche_id);
  const groups = resolveWorkspaceNavigation(storeContext, options);
  const { t } = getNicheTranslation(storeContext);

  if (options?.isMasterMode) {
    return groups;
  }

  // Aplica metamorfose semântica nos rótulos de navegação e filtragem estrita pelo manifesto do nicho
  return groups
    .map((group) => {
      // Traduz o título do grupo se for catálogo, vendas ou operações
      let groupLabel = group.label;
      if (group.id.includes("catalog")) groupLabel = t("catalog");
      if (group.id === "crm-clients" || group.id === "tourism-crm") groupLabel = t("clients");
      if (group.id.includes("sales") || group.id.includes("orders")) {
        groupLabel = group.label || "Vendas";
      }

      const items = group.items
        .filter((item) => {
          if (options?.additionalModules?.includes(item.path)) return true;
          const matchedModule = Object.entries(PATH_TO_NICHE_MODULE).find(([prefix]) =>
            item.path.startsWith(prefix)
          )?.[1];
          if (matchedModule && manifest.activeModules && !manifest.activeModules.includes(matchedModule)) {
            return false;
          }
          return true;
        })
        .map((item) => {
          let label = item.label;
          if (item.path === "/workspace/catalogo/produtos") label = t("items");
          if (item.path === "/workspace/catalogo/categorias") label = t("categories");
          if (item.path === "/workspace/catalogo/atributos") label = t("modifiers");
          if (item.path === "/workspace/pedidos/gestor") label = t("kds");
          if (item.path === "/workspace/pedidos") {
            label = group.id.includes("retail") || group.id.includes("commercial")
              ? "Lista de Vendas"
              : t("orders");
          }
          if (item.path === "/workspace/clientes") label = t("clients");
          if (item.path === "/workspace/estoque") label = t("stock");
          return { ...item, label };
        });

      return { ...group, label: groupLabel, items };
    })
    .filter((group) => group.items.length > 0);
}

export interface MasterPillar {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: any;
  badge?: string | number;
  defaultPath: string;
  groups: NavGroup[];
  items: NavItem[];
}

interface MasterPillarDefinition {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: any;
  groupIds: string[];
  preferredDefaultPath?: string;
}

export const CANONICAL_SUPERMODULE_IDS = [
  "overview",
  "tarefas",
  "comercial",
  "operacao",
  "clientes",
  "atendimento",
  "financeiro",
  "rh",
  "vitrine",
  "marketing",
  "inteligencia",
  "configuracoes",
] as const;

const MASTER_PILLAR_DEFINITIONS: MasterPillarDefinition[] = [
  {
    id: "overview",
    label: "Início",
    shortLabel: "Início",
    description: "Visão Geral e Relatórios da operação",
    icon: LayoutDashboard,
    groupIds: ["overview"],
  },
  {
    id: "ativacao",
    label: "Ativação",
    shortLabel: "Ativação",
    description: "Guia temporário de ativação inicial (oculta ao concluir)",
    icon: ListChecks,
    groupIds: ["activation"],
  },
  {
    id: "tarefas",
    label: "Tarefas",
    shortLabel: "Tarefas",
    description: "Pipe operacional, Meu Dia, checklists, prazos e produtividade",
    icon: ClipboardList,
    groupIds: ["master-tasks"],
  },
  {
    id: "comercial",
    label: "Comercial",
    shortLabel: "Comercial",
    description: "Funil CRM, cotações, propostas, orçamentos, vendas e metas",
    icon: Kanban,
    groupIds: [
      "tourism-commercial",
      "commercial",
      "commercial-sales",
      "retail-sales",
      "gastro-orders",
      "events-tickets",
      "b2b-procurement",
      "donations-captacao",
    ],
  },
  {
    id: "operacao",
    label: "Operação",
    shortLabel: "Operação",
    description: "Operação vertical do nicho, catálogo operacional e entregas",
    icon: Layers,
    groupIds: [
      "tourism-trips",
      "retail-catalog",
      "gastro-catalog",
      "services-agenda",
      "services-catalog",
      "rental-events",
      "tech-repair",
      "tech-catalog",
      "automotive-workshop",
      "accounting",
      "legal",
      "legal-catalog",
      "real-estate",
      "jobs",
      "jobs-catalog",
      "events-catalog",
      "vehicles",
      "pet",
      "supermarket",
      "pharmacy",
      "news",
      "education",
      "wholesale",
      "logistics-expedition",
      "logistics-local-delivery",
      "logistics-supermarket",
      "logistics-services",
      "logistics-properties",
      "logistics-legal",
      "logistics-fleet",
      "logistics-events",
      "logistics-operations",
    ],
  },
  {
    id: "clientes",
    label: "Clientes & Suporte",
    shortLabel: "Clientes",
    description: "Carteira de clientes, chamados de suporte, avaliações e qualidade",
    icon: Users,
    groupIds: ["crm-clients", "tourism-crm", "support-desk", "governance-audit"],
  },
  {
    id: "atendimento",
    label: "Atendimento",
    shortLabel: "Chat",
    description: "Chat isolado, WhatsApp, grupos, filas, atendentes e automações",
    icon: MessageSquare,
    groupIds: ["master-inbox", "whatsapp-automations"],
  },
  {
    id: "financeiro",
    label: "Financeiro & Docs",
    shortLabel: "Financeiro",
    description: "Caixa, contratos digitais, faturas, comissões e fiscal",
    icon: Banknote,
    groupIds: [
      "finance",
      "tourism-finance",
      "contracts-global",
      "tourism-contracts",
      "fiscal-accounting",
    ],
  },
  {
    id: "rh",
    label: "Gente & RH",
    shortLabel: "RH/DP",
    description: "Colaboradores, ponto eletrônico, folha, compliance, acessos e comissões",
    icon: UserCheck,
    groupIds: ["team-rh", "rh-module"],
  },
  {
    id: "vitrine",
    label: "Vitrine & Marca",
    shortLabel: "Vitrine",
    description: "App Oficial, Construtor de Páginas, Link na Bio, Identidade Visual e anúncios",
    icon: LayoutTemplate,
    groupIds: ["tourism-marketing", "marketing", "vitrine-content"],
    preferredDefaultPath: "/workspace/marketing/vitrine",
  },
  {
    id: "marketing",
    label: "Marketing",
    shortLabel: "Marketing",
    description: "Planejamento, Campanhas, Estúdio, Ofertas, Fidelidade e Pixels",
    icon: TrendingUp,
    groupIds: [
      "tourism-strategy",
      "marketing-strategy",
      "tourism-campaigns",
      "marketing-campaigns",
      "marketing-studio",
      "tourism-promotions",
      "marketing-promotions",
      "tourism-growth",
      "marketing-growth",
    ],
  },
  {
    id: "inteligencia",
    label: "Assistente IA",
    shortLabel: "IA",
    description: "Assistente IA, Equipes IA, Radar, Viabilidade, Simulador e Créditos",
    icon: Bot,
    groupIds: ["intelligence-squads", "market-intelligence", "tourism-intelligence"],
  },
  {
    id: "configuracoes",
    label: "Configurações",
    shortLabel: "Ajustes",
    description: "Meu Plano, Faturas, Empresa, Integrações, Domínios, Privacidade e Sessões",
    icon: Settings,
    groupIds: ["my-plan", "settings"],
    preferredDefaultPath: "/workspace/configuracoes",
  },
];

type PillarOverride = Partial<Pick<MasterPillarDefinition, "label" | "shortLabel" | "description" | "icon">>;

const DEFAULT_SUPERMODULE_ORDER = [
  "overview",
  "ativacao",
  "tarefas",
  "comercial",
  "operacao",
  "clientes",
  "atendimento",
  "financeiro",
  "rh",
  "vitrine",
  "marketing",
  "inteligencia",
  "configuracoes",
];

const NICHE_MASTER_PILLAR_CONFIG: Record<
  string,
  {
    order?: string[];
    overrides: Record<string, PillarOverride>;
  }
> = {
  // Turismo, Agências e Operadoras
  tourism: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      overview: { label: "Início", shortLabel: "Início", description: "Visão geral da agência, relatórios e tarefas" },
      comercial: { label: "Comercial", shortLabel: "Comercial", description: "Funil CRM, cotações, propostas, orçamentos, metas e comissões", icon: Kanban },
      operacao: { label: "Viagens & Embarques", shortLabel: "Viagens", description: "Viagens, grupos, embarques, vouchers, malha aérea, frota e operadoras", icon: Plane },
      clientes: { label: "Viajantes & Suporte", shortLabel: "Viajantes", description: "Carteira de viajantes, chamados, avaliações e qualidade", icon: Users },
      atendimento: { label: "Atendimento", shortLabel: "Chat", description: "Chat, WhatsApp, grupos, filas, atendentes e automações", icon: MessageSquare },
      financeiro: { label: "Financeiro & Docs", shortLabel: "Financeiro", description: "Caixa, contratos de viagem, comissões, faturas e fiscal", icon: DollarSign },
      vitrine: { label: "Vitrine & Marca", shortLabel: "Vitrine", description: "App Oficial, Construtor de Páginas, Link na Bio, Identidade Visual e pacotes", icon: LayoutTemplate },
      inteligencia: { label: "Assistente IA", shortLabel: "IA", description: "Assistente IA, Equipes IA, Radar Turístico, Simulador e Créditos IA", icon: Bot },
      configuracoes: { label: "Configurações", shortLabel: "Ajustes", description: "Dados da agência, planos, integrações, domínio e sessões", icon: Settings },
    },
  },

  // Varejo e E-commerce
  retail: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      comercial: { label: "Vendas", shortLabel: "Vendas", description: "Lista de vendas, PDV, funil CRM, orçamentos e devoluções", icon: ShoppingBag },
      operacao: { label: "Catálogo & Logística", shortLabel: "Catálogo", description: "Produtos, grades, estoque, separação, despacho e fretes", icon: Package },
    },
  },

  // Gastronomia e Delivery
  gastronomy: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      overview: { label: "Turno", shortLabel: "Início", description: "Visão do turno, relatórios e tarefas da operação" },
      comercial: { label: "Pedidos & PDV", shortLabel: "Pedidos", description: "Gestor de pedidos, mesas, cozinha, despacho e caixa PDV", icon: UtensilsCrossed },
      operacao: { label: "Cardápio & Entregas", shortLabel: "Cardápio", description: "Cardápio, complementos, ficha técnica, receitas e entregadores", icon: ChefHat },
    },
  },

  // Serviços, Beleza, Bem-Estar e Clínicas
  services: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      overview: { label: "Recepção", shortLabel: "Início", description: "Indicadores diários, relatórios e tarefas" },
      operacao: { label: "Agenda & Serviços", shortLabel: "Agenda", description: "Horários, profissionais, serviços, pacotes e insumos", icon: Calendar },
    },
  },
  beauty_salon: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      overview: { label: "Recepção", shortLabel: "Início", description: "Ocupação dos profissionais, relatórios e tarefas" },
      operacao: { label: "Agenda & Serviços", shortLabel: "Agenda", description: "Agendamentos, profissionais, procedimentos e insumos", icon: Calendar },
    },
  },
  barbershop: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      overview: { label: "Cadeira", shortLabel: "Início", description: "Ocupação dos barbeiros, relatórios e tarefas" },
      operacao: { label: "Agenda & Serviços", shortLabel: "Agenda", description: "Horários por barbeiro, combos, assinaturas e insumos", icon: Calendar },
    },
  },
  aesthetics_clinic: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Agenda & Protocolos", shortLabel: "Agenda", description: "Sessões, cabines, protocolos clínicos e insumos", icon: HeartPulse },
      clientes: { label: "Pacientes & Suporte", shortLabel: "Pacientes", description: "Prontuários, tickets, avaliações e termos", icon: Users },
    },
  },
  healthcare: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Agenda & Procedimentos", shortLabel: "Agenda", description: "Consultas, especialistas, procedimentos e insumos", icon: HeartPulse },
      clientes: { label: "Pacientes & Suporte", shortLabel: "Pacientes", description: "Prontuário clínico, atendimento e avaliações", icon: Users },
    },
  },
  dental: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Agenda & Tratamentos", shortLabel: "Agenda", description: "Cadeiras odontológicas, retornos, tratamentos e insumos", icon: HeartPulse },
      clientes: { label: "Pacientes & Suporte", shortLabel: "Pacientes", description: "Histórico clínico, retornos e suporte", icon: Users },
    },
  },
  psychology: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Agenda & Terapias", shortLabel: "Agenda", description: "Sessões recorrentes, teleconsulta e terapias", icon: HeartPulse },
      clientes: { label: "Pacientes & Suporte", shortLabel: "Pacientes", description: "Carteira de pacientes, frequência e suporte", icon: Users },
    },
  },

  // Jurídico e Advocacia
  legal: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      overview: { label: "Pauta", shortLabel: "Início", description: "Visão da banca, prazos críticos e tarefas" },
      operacao: { label: "Processos & Prazos", shortLabel: "Processos", description: "Processos, audiências, áreas de atuação e diligências", icon: Scale },
      financeiro: { label: "Honorários & Contratos", shortLabel: "Honorários", description: "Honorários, minutas jurídicas, contratos e fiscal", icon: Banknote },
    },
  },

  // Imobiliário
  real_estate: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      comercial: { label: "Propostas & Funil", shortLabel: "Comercial", description: "Funil de visitas, propostas e captação", icon: Kanban },
      operacao: { label: "Imóveis & Vistorias", shortLabel: "Imóveis", description: "Carteira de imóveis, vistorias, reparos e agenda", icon: Building2 },
    },
  },

  // Locação de Bens, Espaços e Temporada
  rental: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Locação & Vistorias", shortLabel: "Locação", description: "Equipamentos, disponibilidade, retiradas e vistorias", icon: Boxes },
    },
  },

  // Supermercado e Hortifruti
  supermarket: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Gôndolas & Entregas", shortLabel: "Mercado", description: "Encartes, gôndolas, validades, separação e entregas", icon: ShoppingCart },
    },
  },

  // Farmácia e Drogaria
  pharmacy: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Farmácia & Entregas", shortLabel: "Farmácia", description: "Medicamentos, receituários e tele-entrega", icon: HeartPulse },
      clientes: { label: "Pacientes & Suporte", shortLabel: "Pacientes", description: "Carteira de pacientes, suporte e qualidade", icon: Users },
    },
  },

  // Atacado e Distribuidora
  wholesale: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Atacado & Cargas", shortLabel: "Atacado", description: "Tabelas PJ, empresas B2B, separação e fretes", icon: Layers2 },
    },
  },

  // Veículos e Concessionárias
  vehicles: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Veículos & Pátio", shortLabel: "Veículos", description: "Estoque de veículos, pátio, revisões e ordens de serviço", icon: CarFront },
    },
  },

  // Oficina Mecânica Especializada
  automotive: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Oficina & OS", shortLabel: "Oficina", description: "Ordens de serviço, revisões, peças e operação de pátio", icon: Wrench },
    },
  },

  // Assistência Técnica
  tech_repair: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Bancada & OS", shortLabel: "Ordens", description: "Ordens de serviço, mão de obra, peças e insumos", icon: Wrench },
    },
  },

  // Pet Shop e Clínica Veterinária
  pet: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Clínica Pet & Entregas", shortLabel: "Pet", description: "Estética pet, vacinas, produtos pet e despacho", icon: Dog },
      clientes: { label: "Tutores & Suporte", shortLabel: "Tutores", description: "Carteira de tutores, tickets e avaliações", icon: Users },
    },
  },

  // Eventos, Ingressos e Produções
  events: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      comercial: { label: "Bilheteria & Vendas", shortLabel: "Bilheteria", description: "Ingressos, bilheteria, flyers e vendas", icon: Ticket },
      operacao: { label: "Eventos & Portaria", shortLabel: "Eventos", description: "Programação, lotes, portaria, check-in e fornecedores", icon: Calendar },
    },
  },

  // Contabilidade
  accounting: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Contábil & OS", shortLabel: "Contábil", description: "Painel contábil, solicitações, notas fiscais e honorários", icon: Calculator },
    },
  },

  // Educação, Cursos e Treinamentos
  education: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Cursos & Turmas", shortLabel: "Cursos", description: "Turmas, cursos, matrículas e cronograma", icon: GraduationCap },
      clientes: { label: "Alunos & Suporte", shortLabel: "Alunos", description: "Carteira de alunos, secretaria e avaliações", icon: Users },
    },
  },

  // Portal de Notícias e Mídia
  news: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Redação & Pauta", shortLabel: "Redação", description: "Matérias, nova matéria, publicidade e agenda editorial", icon: Newspaper },
    },
  },

  // Recrutamento e Empregos
  jobs: {
    order: DEFAULT_SUPERMODULE_ORDER,
    overrides: {
      operacao: { label: "Vagas & Carreiras", shortLabel: "Vagas", description: "Vagas, candidaturas, talentos e planos de divulgação", icon: Briefcase },
    },
  },
};

function inferNicheForPillars(groups: NavGroup[], storeDataOrNiche?: any): string {
  const SPECIALIZED_PILLAR_KEYS = new Set([
    "automotive",
    "accounting",
    "beauty_salon",
    "barbershop",
    "aesthetics_clinic",
    "healthcare",
    "dental",
    "psychology",
  ]);
  if (storeDataOrNiche) {
    const rawObj =
      typeof storeDataOrNiche === "string"
        ? { niche: storeDataOrNiche, segment: storeDataOrNiche }
        : storeDataOrNiche;
    const unified = resolveUnifiedNicheId(rawObj);
    if (SPECIALIZED_PILLAR_KEYS.has(unified) && NICHE_MASTER_PILLAR_CONFIG[unified]) {
      return unified;
    }
    return getNicheSemantics(rawObj).nicheId;
  }

  const groupIds = new Set(groups.map((g) => g.id));
  if (groupIds.has("automotive-workshop")) return "automotive";
  if (groupIds.has("accounting")) return "accounting";
  if (groupIds.has("gastro-orders") || groupIds.has("gastro-catalog")) return "gastronomy";
  if (groupIds.has("tourism-commercial") || groupIds.has("tourism-trips")) return "tourism";
  if (groupIds.has("services-agenda") || groupIds.has("services-catalog")) return "services";
  if (groupIds.has("legal")) return "legal";
  if (groupIds.has("real-estate")) return "real_estate";
  if (groupIds.has("rental-events")) return "rental";
  if (groupIds.has("supermarket")) return "supermarket";
  if (groupIds.has("pharmacy")) return "pharmacy";
  if (groupIds.has("wholesale")) return "wholesale";
  if (groupIds.has("vehicles")) return "vehicles";
  if (groupIds.has("tech-repair")) return "tech_repair";
  if (groupIds.has("pet")) return "pet";
  if (groupIds.has("events-tickets")) return "events";
  if (groupIds.has("education")) return "education";
  if (groupIds.has("news")) return "news";
  if (groupIds.has("jobs") && !groupIds.has("retail-catalog")) return "jobs";
  return "retail";
}

export function getMasterSidebarPillars(
  groups: NavGroup[],
  storeDataOrNiche?: any
): MasterPillar[] {
  if (!groups || groups.length === 0) return [];

  const nicheId = inferNicheForPillars(groups, storeDataOrNiche);
  const nicheConfig = NICHE_MASTER_PILLAR_CONFIG[nicheId];
  const manifest = getNicheManifest(nicheId);
  const isMasterMode =
    storeDataOrNiche?.isMasterMode === true ||
    (groups.some((g) => g.id.startsWith("tourism-")) &&
      groups.some((g) => g.id === "gastro-orders" || g.id === "gastro-catalog"));

  const hideActivationPillar = isStoreOnboardingHidden(storeDataOrNiche);
  const rawOnboardingProgress =
    storeDataOrNiche && typeof storeDataOrNiche === "object"
      ? (storeDataOrNiche.onboardingProgress ??
        storeDataOrNiche.onboarding_progress ??
        storeDataOrNiche.settings?.onboarding_progress)
      : undefined;
  const activationProgressBadge =
    !hideActivationPillar &&
    rawOnboardingProgress !== undefined &&
    rawOnboardingProgress !== null &&
    Number.isFinite(Number(rawOnboardingProgress))
      ? `${Math.max(0, Math.min(99, Math.round(Number(rawOnboardingProgress))))}%`
      : undefined;

  const filteredInputGroups = isMasterMode
    ? groups
        .filter((g) => !(hideActivationPillar && g.id === "activation"))
        .filter((g) => g.items.length > 0)
    : groups
        .filter((g) => {
          if (hideActivationPillar && g.id === "activation") return false;
          if ((g.id === "gastro-orders" || g.id === "gastro-catalog") && nicheId !== "gastronomy") return false;
          if (g.id.startsWith("tourism-") && g.id !== "tourism-strategy" && nicheId !== "tourism") return false;
          return true;
        })
        .map((g) => ({
          ...g,
          items: g.items.filter((item) => {
            const matchedModule = Object.entries(PATH_TO_NICHE_MODULE).find(([prefix]) =>
              item.path.startsWith(prefix)
            )?.[1];
            if (matchedModule && manifest.activeModules && !manifest.activeModules.includes(matchedModule)) {
              return false;
            }
            return true;
          }),
        }))
        .filter((g) => g.items.length > 0);

  const orderedDefinitions: MasterPillarDefinition[] = (() => {
    const baseWithOverrides = MASTER_PILLAR_DEFINITIONS.map((def) => {
      const ov = nicheConfig?.overrides?.[def.id];
      return ov ? { ...def, ...ov } : def;
    });

    const targetOrder = nicheConfig?.order && nicheConfig.order.length > 0
      ? nicheConfig.order
      : DEFAULT_SUPERMODULE_ORDER;

    const orderMap = new Map(targetOrder.map((id, idx) => [id, idx]));
    return [...baseWithOverrides].sort((a, b) => {
      const idxA = orderMap.get(a.id) ?? 999;
      const idxB = orderMap.get(b.id) ?? 999;
      return idxA - idxB;
    });
  })();

  const assignedGroupIds = new Set<string>();
  const pillars: MasterPillar[] = [];

  for (const def of orderedDefinitions) {
    const matchedGroups = filteredInputGroups
      .filter((g) => def.groupIds.includes(g.id))
      .sort((a, b) => def.groupIds.indexOf(a.id) - def.groupIds.indexOf(b.id));
    for (const mg of matchedGroups) {
      assignedGroupIds.add(mg.id);
    }

    const dedupedItems: NavItem[] = [];
    const seenPaths = new Set<string>();
    for (const mg of matchedGroups) {
      for (const item of mg.items) {
        if (!seenPaths.has(item.path)) {
          seenPaths.add(item.path);
          dedupedItems.push(item);
        }
      }
    }

    if (dedupedItems.length > 0) {
      const preferredItem = def.preferredDefaultPath
        ? dedupedItems.find((i) => i.path === def.preferredDefaultPath && !i.externalNewTab)
        : undefined;
      const firstInternalItem = preferredItem || dedupedItems.find((i) => !i.externalNewTab);
      const pillarBadge = def.id === "ativacao" ? activationProgressBadge : undefined;
      const enrichedItems =
        def.id === "ativacao" && pillarBadge
          ? dedupedItems.map((i) =>
              i.path === "/workspace/onboarding" ? { ...i, badge: pillarBadge } : i,
            )
          : dedupedItems;
      const enrichedGroups =
        def.id === "ativacao" && pillarBadge
          ? matchedGroups.map((mg) => ({
              ...mg,
              badge: pillarBadge,
              items: mg.items.map((i) =>
                i.path === "/workspace/onboarding" ? { ...i, badge: pillarBadge } : i,
              ),
            }))
          : matchedGroups;
      pillars.push({
        id: def.id,
        label: def.label,
        shortLabel: def.shortLabel,
        description: def.description,
        icon: def.icon,
        ...(pillarBadge ? { badge: pillarBadge } : {}),
        defaultPath: firstInternalItem?.path || enrichedItems[0].path,
        groups: enrichedGroups,
        items: enrichedItems,
      });
    }
  }

  // Caso algum grupo dinâmico não esteja mapeado, anexa no pilar Operação/Comercial para nunca ocultar submódulos
  const leftoverGroups = filteredInputGroups.filter((g) => !assignedGroupIds.has(g.id) && g.items.length > 0);
  if (leftoverGroups.length > 0) {
    const targetPillar =
      pillars.find((p) => p.id === "operacao") ||
      pillars.find((p) => p.id === "comercial") ||
      pillars[0];
    if (targetPillar) {
      targetPillar.groups.push(...leftoverGroups);
      const seenPaths = new Set(targetPillar.items.map((i) => i.path));
      for (const lg of leftoverGroups) {
        for (const item of lg.items) {
          if (!seenPaths.has(item.path)) {
            seenPaths.add(item.path);
            targetPillar.items.push(item);
          }
        }
      }
    }
  }

  return pillars;
}


