/**
 * @fileoverview Semântica verticalizada SSOT para Estoque de Insumos, Fichas Técnicas e Etiquetas.
 *
 * Reutiliza `resolveUnifiedNicheId` de `niche-ssot.ts` para garantir que nenhum
 * nicho não-gastronômico (beleza, barbearia, estética, saúde, automotivo, varejo,
 * serviços) receba jargão de cozinha ("Despensa", "Chilli", "Massa de Pizza", "Cozinha").
 */

import { resolveUnifiedNicheId, type UnifiedNicheId } from "./niche-ssot";

export type PantryTicketTemplate = "anvisa" | "service" | "kit";

export interface PantryNicheTerms {
  nicheId: string;
  unifiedNicheId: UnifiedNicheId;
  isGastronomy: boolean;
  sectionLabel: string;
  suppliesTab: string;
  recipesTab: string;
  subRecipeBadge: string;
  dishBadge: string;
  subRecipeOption: string;
  dishOption: string;
  produceAction: string;
  popLabel: string;
  guideTitle: string;
  guideDesc: string;
  defaultArea: string;
  defaultStorageTemp: string;
  defaultStorageInstructions: string;
  ticketTemplate: PantryTicketTemplate;
  supplySearchPlaceholder: string;
  supplyLoadingText: string;
  supplyCategoryPrimaryLabel: string;
  supplyCategoryChemicalLabel: string;
  supplyModalTitle: string;
  supplyModalDesc: string;
  supplyNamePlaceholder: string;
  supplyStoragePlaceholder: string;
  recipeEmptyTitle: string;
  recipeEmptyDesc: string;
  recipeNewButton: string;
  recipeModalCreateTitle: string;
  recipeModalEditTitle: string;
  recipeNameLabel: string;
  recipeNamePlaceholder: string;
  recipeTypeLabel: string;
  recipeTimeLabel: string;
  recipeYieldUnitLabel: string;
  recipeItemsLabel: string;
  recipeSelectSupplyLabel: string;
  recipeItemsEmptyHint: string;
  recipePopPlaceholder: string;
  recipeCardCompositionLabel: string;
  recipeCardPopLabel: string;
  recipeBadgeComposite: string;
  productionModalTitlePrefix: string;
  productionModalDesc: string;
  productionOperatorLabel: string;
  productionOperatorPlaceholder: string;
  productionNotesPlaceholder: string;
  wasteSpoiledLabel: string;
  wasteBurntLabel: string;
  wasteBurntShort: string;
  wasteDroppedLabel: string;
  wastePrepErrorLabel: string;
  wasteNotesPlaceholder: string;
  labelsEmptyDesc: string;
  saveRecipeSuccess: string;
  updateRecipeSuccess: string;
  saveRecipeError: string;
  wasteBadgeLabel: string;
}

const GASTRONOMY_TERMS: Omit<PantryNicheTerms, "nicheId" | "unifiedNicheId"> = {
  isGastronomy: true,
  sectionLabel: "Despensa & Insumos",
  suppliesTab: "Insumos & Despensa",
  recipesTab: "Fichas Técnicas & POP",
  subRecipeBadge: "Sub-Receita (Base/Molho/Massa)",
  dishBadge: "Prato Final do Cardápio",
  subRecipeOption: "Sub-Receita (Ingrediente Composto)",
  dishOption: "Prato Final do Cardápio",
  produceAction: "Produzir Lote na Cozinha",
  popLabel: "POP (Modo de Preparo Passo a Passo)",
  guideTitle: "Arquitetura Recursiva: Insumos -> Sub-Receitas -> Pratos & Sabores",
  guideDesc: "Produza lotes de sub-receitas (que entram no estoque como insumos compostos) e vincule-os ao produto principal ou a sabores/adicionais.",
  defaultArea: "Cozinha",
  defaultStorageTemp: "Refrigerado 0°C a 4°C",
  defaultStorageInstructions: "Etiquetar e refrigerar entre 0°C e 4°C",
  ticketTemplate: "anvisa",
  supplySearchPlaceholder: "Buscar farinha, queijo, embalagem, tempero...",
  supplyLoadingText: "Carregando catálogo de insumos da despensa...",
  supplyCategoryPrimaryLabel: "Ingredientes",
  supplyCategoryChemicalLabel: "Limpeza / Químicos",
  supplyModalTitle: "Cadastrar Novo Insumo na Despensa",
  supplyModalDesc: "Cadastre a matéria-prima ou embalagem para compor fichas técnicas e controlar estoque.",
  supplyNamePlaceholder: "Ex: Queijo Mussarela Ralado, Farinha de Trigo",
  supplyStoragePlaceholder: "Ex: Refrigerado 0°C a 4°C",
  recipeEmptyTitle: "Nenhuma ficha técnica cadastrada",
  recipeEmptyDesc: "Cadastre sub-receitas (bases, molhos, massas) e fichas de pratos com tempo de preparo e modo de fazer.",
  recipeNewButton: "Criar Nova Ficha Técnica",
  recipeModalCreateTitle: "Cadastrar Ficha Técnica / Receita",
  recipeModalEditTitle: "Editar Ficha Técnica / Receita",
  recipeNameLabel: "Nome da Receita",
  recipeNamePlaceholder: "Ex: Molho Especial, Massa Artesanal, Maionese Temperada",
  recipeTypeLabel: "Tipo de Ficha",
  recipeTimeLabel: "Tempo de Preparo (Min)",
  recipeYieldUnitLabel: "Unidades (Discos, Pães, Un)",
  recipeItemsLabel: "Ingredientes / Insumos da Receita",
  recipeSelectSupplyLabel: "Selecionar Insumo da Despensa",
  recipeItemsEmptyHint: "Adicione os insumos consumidos por lote (ex: molho base, farinha, temperos).",
  recipePopPlaceholder: "1. Pesar os ingredientes. 2. Seguir tempo e temperatura padrão...",
  recipeCardCompositionLabel: "Ingredientes / Composição:",
  recipeCardPopLabel: "POP (Modo de Preparo):",
  recipeBadgeComposite: "Sub-Receita",
  productionModalTitlePrefix: "Ordem de Produção:",
  productionModalDesc: "Abate automaticamente os ingredientes do estoque e gera etiqueta de validade sanitária.",
  productionOperatorLabel: "Cozinheiro / Responsável",
  productionOperatorPlaceholder: "Ex: Equipe Manhã, Responsável KDS",
  productionNotesPlaceholder: "Ex: Temperatura 22°C, lote extra para final de semana",
  wasteSpoiledLabel: "Estragou / Deteriorou",
  wasteBurntLabel: "Queimou no Fogo / Forno",
  wasteBurntShort: "Queimou",
  wasteDroppedLabel: "Caiu no Chão / Contaminação",
  wastePrepErrorLabel: "Erro no Preparo / Montagem",
  wasteNotesPlaceholder: "Ex: Lote perdido por falha de temperatura na câmara fria",
  labelsEmptyDesc: "Ao produzir lotes ou abrir embalagens de insumos, emita etiquetas térmicas para garantir o padrão sanitário.",
  saveRecipeSuccess: "Ficha técnica cadastrada com sucesso!",
  updateRecipeSuccess: "Ficha técnica atualizada com sucesso!",
  saveRecipeError: "Erro ao salvar ficha técnica.",
  wasteBadgeLabel: "Desperdício & Perdas",
};

const BEAUTY_TERMS: Omit<PantryNicheTerms, "nicheId" | "unifiedNicheId"> = {
  isGastronomy: false,
  sectionLabel: "Insumos & Homecare",
  suppliesTab: "Insumos & Químicos",
  recipesTab: "Protocolos & POP",
  subRecipeBadge: "Mistura / Base Técnica",
  dishBadge: "Protocolo de Serviço",
  subRecipeOption: "Mistura / Kit Técnico (Composto)",
  dishOption: "Protocolo de Serviço / Procedimento",
  produceAction: "Preparar Kit / Mistura",
  popLabel: "POP (Protocolo de Aplicação Passo a Passo)",
  guideTitle: "Arquitetura Recursiva: Insumos -> Misturas/Kits -> Procedimentos & Agenda",
  guideDesc: "Cadastre frascos e químicos no estoque, monte misturas ou kits de atendimento e vincule aos serviços para baixa automática e margem real.",
  defaultArea: "Cabine",
  defaultStorageTemp: "Local fresco e ao abrigo da luz",
  defaultStorageInstructions: "Etiquetar lote aberto e armazenar ao abrigo da luz",
  ticketTemplate: "service",
  supplySearchPlaceholder: "Buscar coloração, ampola, sérum, embalagem...",
  supplyLoadingText: "Carregando catálogo de insumos e químicos...",
  supplyCategoryPrimaryLabel: "Cosméticos / Uso Técnico",
  supplyCategoryChemicalLabel: "Químicos / Higienização",
  supplyModalTitle: "Cadastrar Novo Insumo",
  supplyModalDesc: "Cadastre produtos de uso em cabine, químicos ou embalagens para compor protocolos e controlar consumo.",
  supplyNamePlaceholder: "Ex: Coloração 7.1, Oxidante 20vol, Sérum Hidratante",
  supplyStoragePlaceholder: "Ex: Local fresco e ao abrigo da luz",
  recipeEmptyTitle: "Nenhum protocolo cadastrado",
  recipeEmptyDesc: "Cadastre misturas, kits e protocolos de atendimento com duração, insumos consumidos e passo a passo técnico.",
  recipeNewButton: "Criar Novo Protocolo",
  recipeModalCreateTitle: "Cadastrar Protocolo / Ficha Técnica",
  recipeModalEditTitle: "Editar Protocolo / Ficha Técnica",
  recipeNameLabel: "Nome do Protocolo / Mistura",
  recipeNamePlaceholder: "Ex: Hidratação Profunda, Mistura Tonalizante 1:1, Protocolo Facial",
  recipeTypeLabel: "Tipo de Ficha",
  recipeTimeLabel: "Tempo de Execução (Min)",
  recipeYieldUnitLabel: "Unidades (Doses, Aplicações, Un)",
  recipeItemsLabel: "Insumos / Produtos do Protocolo",
  recipeSelectSupplyLabel: "Selecionar Insumo do Estoque",
  recipeItemsEmptyHint: "Adicione os insumos consumidos por atendimento (ex: coloração, oxidante, descartáveis).",
  recipePopPlaceholder: "1. Higienizar a área. 2. Dosar e aplicar conforme tempo de pausa...",
  recipeCardCompositionLabel: "Insumos / Composição:",
  recipeCardPopLabel: "POP (Protocolo Técnico):",
  recipeBadgeComposite: "Kit / Mistura",
  productionModalTitlePrefix: "Ordem de Preparo:",
  productionModalDesc: "Abate automaticamente os insumos do estoque e gera etiqueta de abertura e validade do lote.",
  productionOperatorLabel: "Profissional / Responsável",
  productionOperatorPlaceholder: "Ex: Equipe Cabine, Profissional Responsável",
  productionNotesPlaceholder: "Ex: Lote aberto para agenda da semana",
  wasteSpoiledLabel: "Oxidado / Alterado",
  wasteBurntLabel: "Dano Térmico / Inutilizado",
  wasteBurntShort: "Dano Técnico",
  wasteDroppedLabel: "Queda / Contaminação",
  wastePrepErrorLabel: "Erro de Dosagem / Aplicação",
  wasteNotesPlaceholder: "Ex: Frasco oxidado após abertura ou queda durante atendimento",
  labelsEmptyDesc: "Ao preparar misturas ou abrir frascos de uso profissional, emita etiquetas térmicas com data de abertura e validade.",
  saveRecipeSuccess: "Protocolo cadastrado com sucesso!",
  updateRecipeSuccess: "Protocolo atualizado com sucesso!",
  saveRecipeError: "Erro ao salvar protocolo.",
  wasteBadgeLabel: "Perdas & Descarte",
};

const HEALTH_TERMS: Omit<PantryNicheTerms, "nicheId" | "unifiedNicheId"> = {
  isGastronomy: false,
  sectionLabel: "Materiais & Insumos",
  suppliesTab: "Materiais & Insumos",
  recipesTab: "Protocolos Clínicos & POP",
  subRecipeBadge: "Kit Clínico / Base",
  dishBadge: "Protocolo de Atendimento",
  subRecipeOption: "Kit Clínico / Conjunto Composto",
  dishOption: "Protocolo Clínico / Procedimento",
  produceAction: "Separar Lote / Kit",
  popLabel: "POP (Protocolo Clínico Passo a Passo)",
  guideTitle: "Arquitetura Recursiva: Materiais -> Kits Clínicos -> Procedimentos",
  guideDesc: "Controle lotes, descartáveis e medicamentos com validade rastreável, monte kits por atendimento e automatize a baixa de estoque.",
  defaultArea: "Consultório",
  defaultStorageTemp: "Temperatura controlada 15°C a 25°C",
  defaultStorageInstructions: "Etiquetar lote, respeitar biossegurança e armazenar em local controlado",
  ticketTemplate: "service",
  supplySearchPlaceholder: "Buscar luva, soro, resina, descartável...",
  supplyLoadingText: "Carregando catálogo de materiais e insumos...",
  supplyCategoryPrimaryLabel: "Materiais / Clínicos",
  supplyCategoryChemicalLabel: "Esterilização / Químicos",
  supplyModalTitle: "Cadastrar Novo Material",
  supplyModalDesc: "Cadastre materiais, descartáveis ou itens de uso clínico para compor protocolos e controlar validade.",
  supplyNamePlaceholder: "Ex: Luva Nitrílica M, Seringa 5ml, Soro Fisiológico",
  supplyStoragePlaceholder: "Ex: Temperatura controlada 15°C a 25°C",
  recipeEmptyTitle: "Nenhum protocolo clínico cadastrado",
  recipeEmptyDesc: "Cadastre kits e protocolos de procedimento com lista de materiais, tempo estimado e instruções técnicas.",
  recipeNewButton: "Criar Novo Protocolo",
  recipeModalCreateTitle: "Cadastrar Protocolo / Kit Clínico",
  recipeModalEditTitle: "Editar Protocolo / Kit Clínico",
  recipeNameLabel: "Nome do Protocolo / Kit",
  recipeNamePlaceholder: "Ex: Kit Curativo Padrão, Protocolo Avaliação Inicial",
  recipeTypeLabel: "Tipo de Ficha",
  recipeTimeLabel: "Tempo Estimado (Min)",
  recipeYieldUnitLabel: "Unidades (Kits, Sessões, Un)",
  recipeItemsLabel: "Materiais / Insumos do Protocolo",
  recipeSelectSupplyLabel: "Selecionar Material do Estoque",
  recipeItemsEmptyHint: "Adicione os materiais consumidos por atendimento (ex: luvas, gazes, soluções).",
  recipePopPlaceholder: "1. Conferir integridade dos lacres. 2. Seguir protocolo de biossegurança...",
  recipeCardCompositionLabel: "Materiais / Composição:",
  recipeCardPopLabel: "POP (Protocolo Clínico):",
  recipeBadgeComposite: "Kit Clínico",
  productionModalTitlePrefix: "Montagem de Lote:",
  productionModalDesc: "Abate automaticamente os materiais do estoque e gera etiqueta de rastreabilidade do lote.",
  productionOperatorLabel: "Profissional / Responsável",
  productionOperatorPlaceholder: "Ex: Equipe Técnica, Enfermagem",
  productionNotesPlaceholder: "Ex: Lote conferido para rotina do turno",
  wasteSpoiledLabel: "Avariado / Contaminado",
  wasteBurntLabel: "Falha de Esterilização",
  wasteBurntShort: "Falha Técnica",
  wasteDroppedLabel: "Queda / Ruptura de Lacre",
  wastePrepErrorLabel: "Erro de Separação / Uso",
  wasteNotesPlaceholder: "Ex: Embalagem violada ou lote vencido no inventário",
  labelsEmptyDesc: "Ao montar kits ou abrir materiais estéreis, emita etiquetas térmicas de lote e validade.",
  saveRecipeSuccess: "Protocolo cadastrado com sucesso!",
  updateRecipeSuccess: "Protocolo atualizado com sucesso!",
  saveRecipeError: "Erro ao salvar protocolo.",
  wasteBadgeLabel: "Perdas & Descarte",
};

const AUTOMOTIVE_TERMS: Omit<PantryNicheTerms, "nicheId" | "unifiedNicheId"> = {
  isGastronomy: false,
  sectionLabel: "Fluidos & Peças",
  suppliesTab: "Fluidos, Peças & Insumos",
  recipesTab: "Kits de Revisão & POP",
  subRecipeBadge: "Kit de Bancada",
  dishBadge: "Ordem de Serviço",
  subRecipeOption: "Kit de Bancada (Composto)",
  dishOption: "Pacote de Serviço / Revisão",
  produceAction: "Montar Kit na Bancada",
  popLabel: "POP (Checklist Técnico de Bancada)",
  guideTitle: "Arquitetura Recursiva: Fluidos/Peças -> Kits de Revisão -> Serviços/OS",
  guideDesc: "Controle tambores por litro/ml com fator de conversão na compra, monte kits de revisão e vincule às Ordens de Serviço.",
  defaultArea: "Bancada",
  defaultStorageTemp: "Local seco e ventilado",
  defaultStorageInstructions: "Identificar lote e manter vedado em local seco",
  ticketTemplate: "kit",
  supplySearchPlaceholder: "Buscar óleo, filtro, fluido, pastilha...",
  supplyLoadingText: "Carregando catálogo de fluidos, peças e insumos...",
  supplyCategoryPrimaryLabel: "Peças / Fluidos",
  supplyCategoryChemicalLabel: "Químicos / Lubrificantes",
  supplyModalTitle: "Cadastrar Novo Insumo / Peça",
  supplyModalDesc: "Cadastre fluidos, peças ou consumíveis para compor kits de revisão e controlar custo real.",
  supplyNamePlaceholder: "Ex: Óleo 5W30 Sintético, Filtro de Óleo, Aditivo",
  supplyStoragePlaceholder: "Ex: Local seco e ventilado",
  recipeEmptyTitle: "Nenhum kit de revisão cadastrado",
  recipeEmptyDesc: "Cadastre kits de manutenção e checklists de bancada com tempo estimado e peças consumidas.",
  recipeNewButton: "Criar Novo Kit",
  recipeModalCreateTitle: "Cadastrar Kit / Ficha Técnica",
  recipeModalEditTitle: "Editar Kit / Ficha Técnica",
  recipeNameLabel: "Nome do Kit / Revisão",
  recipeNamePlaceholder: "Ex: Troca de Óleo Completa, Revisão 40.000 km",
  recipeTypeLabel: "Tipo de Ficha",
  recipeTimeLabel: "Tempo Estimado (Min)",
  recipeYieldUnitLabel: "Unidades (Kits, Aplicações, Un)",
  recipeItemsLabel: "Peças / Fluidos do Kit",
  recipeSelectSupplyLabel: "Selecionar Item do Estoque",
  recipeItemsEmptyHint: "Adicione as peças e fluidos consumidos por ordem de serviço.",
  recipePopPlaceholder: "1. Conferir especificações do fabricante. 2. Executar checklist de torque...",
  recipeCardCompositionLabel: "Peças / Composição:",
  recipeCardPopLabel: "POP (Checklist Técnico):",
  recipeBadgeComposite: "Kit Composto",
  productionModalTitlePrefix: "Montagem de Kit:",
  productionModalDesc: "Abate automaticamente peças e fluidos do estoque e gera etiqueta de rastreabilidade do lote.",
  productionOperatorLabel: "Técnico / Responsável",
  productionOperatorPlaceholder: "Ex: Box 1, Equipe Oficina",
  productionNotesPlaceholder: "Ex: Kit separado para agendamento da tarde",
  wasteSpoiledLabel: "Avariado / Vazamento",
  wasteBurntLabel: "Dano em Teste / Bancada",
  wasteBurntShort: "Dano Técnico",
  wasteDroppedLabel: "Queda / Peça Danificada",
  wastePrepErrorLabel: "Erro de Montagem",
  wasteNotesPlaceholder: "Ex: Embalagem violada ou vazamento no armazenamento",
  labelsEmptyDesc: "Ao montar kits ou abrir tambores de fluido, emita etiquetas térmicas de rastreabilidade.",
  saveRecipeSuccess: "Kit cadastrado com sucesso!",
  updateRecipeSuccess: "Kit atualizado com sucesso!",
  saveRecipeError: "Erro ao salvar kit.",
  wasteBadgeLabel: "Perdas & Descarte",
};

const RETAIL_TERMS: Omit<PantryNicheTerms, "nicheId" | "unifiedNicheId"> = {
  isGastronomy: false,
  sectionLabel: "Insumos & Embalagens",
  suppliesTab: "Insumos & Embalagens",
  recipesTab: "Kits & Montagem",
  subRecipeBadge: "Sub-Kit / Base",
  dishBadge: "Kit / Cesta Final",
  subRecipeOption: "Sub-Kit / Conjunto Base",
  dishOption: "Kit / Produto Composto",
  produceAction: "Montar Lote de Kits",
  popLabel: "POP (Padrão de Montagem e Embalagem)",
  guideTitle: "Arquitetura Recursiva: Itens Base -> Sub-Kits -> Kits & Variações",
  guideDesc: "Vincule itens e embalagens a kits compostos ou variações de produtos. Ao esgotar um item gargalo, o kit é pausado automaticamente.",
  defaultArea: "Expedição",
  defaultStorageTemp: "Local seco e arejado",
  defaultStorageInstructions: "Identificar lote e armazenar em local seco",
  ticketTemplate: "kit",
  supplySearchPlaceholder: "Buscar embalagem, caixa, etiqueta, item base...",
  supplyLoadingText: "Carregando catálogo de insumos e embalagens...",
  supplyCategoryPrimaryLabel: "Matéria-Prima / Item Base",
  supplyCategoryChemicalLabel: "Limpeza / Conservação",
  supplyModalTitle: "Cadastrar Novo Insumo / Embalagem",
  supplyModalDesc: "Cadastre itens base ou embalagens para compor kits e controlar custos de montagem.",
  supplyNamePlaceholder: "Ex: Caixa Kraft 20x20, Fita Adesiva, Papel de Seda",
  supplyStoragePlaceholder: "Ex: Local seco e arejado",
  recipeEmptyTitle: "Nenhum kit de montagem cadastrado",
  recipeEmptyDesc: "Cadastre kits e fichas de embalagem com tempo de montagem, componentes e instruções padrão.",
  recipeNewButton: "Criar Novo Kit",
  recipeModalCreateTitle: "Cadastrar Kit / Ficha Técnica",
  recipeModalEditTitle: "Editar Kit / Ficha Técnica",
  recipeNameLabel: "Nome do Kit / Composição",
  recipeNamePlaceholder: "Ex: Kit Presente Padrão, Embalagem Premium",
  recipeTypeLabel: "Tipo de Ficha",
  recipeTimeLabel: "Tempo de Montagem (Min)",
  recipeYieldUnitLabel: "Unidades (Kits, Pacotes, Un)",
  recipeItemsLabel: "Itens / Embalagens do Kit",
  recipeSelectSupplyLabel: "Selecionar Item do Estoque",
  recipeItemsEmptyHint: "Adicione os itens e embalagens consumidos por lote montado.",
  recipePopPlaceholder: "1. Separar itens conferindo SKU. 2. Acondicionar e lacrar embalagem...",
  recipeCardCompositionLabel: "Itens / Composição:",
  recipeCardPopLabel: "POP (Padrão de Montagem):",
  recipeBadgeComposite: "Sub-Kit",
  productionModalTitlePrefix: "Ordem de Montagem:",
  productionModalDesc: "Abate automaticamente os componentes do estoque e gera etiqueta de rastreabilidade do lote.",
  productionOperatorLabel: "Operador / Responsável",
  productionOperatorPlaceholder: "Ex: Equipe Expedição",
  productionNotesPlaceholder: "Ex: Lote separado para campanha promocional",
  wasteSpoiledLabel: "Avariado / Molhado",
  wasteBurntLabel: "Defeito de Fabricação",
  wasteBurntShort: "Defeito",
  wasteDroppedLabel: "Queda / Embalagem Rasgada",
  wastePrepErrorLabel: "Erro de Montagem",
  wasteNotesPlaceholder: "Ex: Caixa danificada no recebimento ou separação",
  labelsEmptyDesc: "Ao montar lotes de kits ou receber remessas, emita etiquetas térmicas de identificação interna.",
  saveRecipeSuccess: "Kit cadastrado com sucesso!",
  updateRecipeSuccess: "Kit atualizado com sucesso!",
  saveRecipeError: "Erro ao salvar kit.",
  wasteBadgeLabel: "Perdas & Avarias",
};

const SERVICES_TERMS: Omit<PantryNicheTerms, "nicheId" | "unifiedNicheId"> = {
  isGastronomy: false,
  sectionLabel: "Materiais & Insumos",
  suppliesTab: "Materiais & Insumos",
  recipesTab: "Fichas de Execução & POP",
  subRecipeBadge: "Kit Base / Módulo",
  dishBadge: "Ficha de Serviço",
  subRecipeOption: "Sub-Kit / Material Composto",
  dishOption: "Ficha de Serviço / Execução",
  produceAction: "Montar Lote / Kit",
  popLabel: "POP (Procedimento de Execução Passo a Passo)",
  guideTitle: "Arquitetura Recursiva: Materiais -> Kits Base -> Serviços & Agenda",
  guideDesc: "Cadastre materiais e embalagens operacionais, monte kits compostos e vincule aos serviços para baixa automática e margem real.",
  defaultArea: "Operação",
  defaultStorageTemp: "Ambiente seco e protegido",
  defaultStorageInstructions: "Identificar lote e manter armazenado em local protegido",
  ticketTemplate: "kit",
  supplySearchPlaceholder: "Buscar material, embalagem, kit, insumo...",
  supplyLoadingText: "Carregando catálogo de materiais e insumos...",
  supplyCategoryPrimaryLabel: "Materiais / Insumos",
  supplyCategoryChemicalLabel: "Limpeza / Químicos",
  supplyModalTitle: "Cadastrar Novo Material",
  supplyModalDesc: "Cadastre materiais ou embalagens para compor fichas de execução e controlar estoque.",
  supplyNamePlaceholder: "Ex: Material de Apoio, Embalagem Padrão, Kit Operacional",
  supplyStoragePlaceholder: "Ex: Ambiente seco e protegido",
  recipeEmptyTitle: "Nenhuma ficha de execução cadastrada",
  recipeEmptyDesc: "Cadastre kits e fichas de serviço com materiais consumidos, tempo estimado e instruções passo a passo.",
  recipeNewButton: "Criar Nova Ficha",
  recipeModalCreateTitle: "Cadastrar Ficha de Execução",
  recipeModalEditTitle: "Editar Ficha de Execução",
  recipeNameLabel: "Nome da Ficha / Kit",
  recipeNamePlaceholder: "Ex: Kit Atendimento Padrão, Embalagem de Entrega",
  recipeTypeLabel: "Tipo de Ficha",
  recipeTimeLabel: "Tempo Estimado (Min)",
  recipeYieldUnitLabel: "Unidades (Kits, Sessões, Un)",
  recipeItemsLabel: "Materiais / Insumos da Ficha",
  recipeSelectSupplyLabel: "Selecionar Material do Estoque",
  recipeItemsEmptyHint: "Adicione os materiais consumidos por execução ou atendimento.",
  recipePopPlaceholder: "1. Conferir lista de materiais. 2. Executar etapas conforme padrão operacional...",
  recipeCardCompositionLabel: "Materiais / Composição:",
  recipeCardPopLabel: "POP (Procedimento Técnico):",
  recipeBadgeComposite: "Kit Composto",
  productionModalTitlePrefix: "Ordem de Montagem:",
  productionModalDesc: "Abate automaticamente os materiais do estoque e gera etiqueta de identificação do lote.",
  productionOperatorLabel: "Responsável",
  productionOperatorPlaceholder: "Ex: Equipe Operacional",
  productionNotesPlaceholder: "Ex: Lote preparado para atendimentos da semana",
  wasteSpoiledLabel: "Avariado / Inutilizado",
  wasteBurntLabel: "Dano Técnico",
  wasteBurntShort: "Dano Técnico",
  wasteDroppedLabel: "Queda / Extravio",
  wastePrepErrorLabel: "Erro de Execução / Montagem",
  wasteNotesPlaceholder: "Ex: Material danificado durante operação ou transporte",
  labelsEmptyDesc: "Ao montar lotes ou abrir embalagens de uso operacional, emita etiquetas térmicas de rastreabilidade.",
  saveRecipeSuccess: "Ficha cadastrada com sucesso!",
  updateRecipeSuccess: "Ficha atualizada com sucesso!",
  saveRecipeError: "Erro ao salvar ficha.",
  wasteBadgeLabel: "Perdas & Avarias",
};

const BEAUTY_NICHES = new Set<UnifiedNicheId>(["beauty_salon", "barbershop", "aesthetics_clinic"]);
const HEALTH_NICHES = new Set<UnifiedNicheId>(["healthcare", "dental", "psychology", "vet_petshop", "pharmacy"]);
const GASTRONOMY_NICHES = new Set<UnifiedNicheId>(["gastronomy", "market_perishables"]);

export function resolvePantryNicheTerms(nicheInput?: unknown): PantryNicheTerms {
  const rawStr = typeof nicheInput === "string" ? nicheInput.trim().toLowerCase() : "";
  if (rawStr === "health_beauty") {
    return { nicheId: "beauty_salon", unifiedNicheId: "beauty_salon", ...BEAUTY_TERMS };
  }

  const unifiedNicheId: UnifiedNicheId = nicheInput ? resolveUnifiedNicheId(nicheInput) : "generic";

  if (GASTRONOMY_NICHES.has(unifiedNicheId)) {
    return { nicheId: unifiedNicheId, unifiedNicheId, ...GASTRONOMY_TERMS };
  }
  if (BEAUTY_NICHES.has(unifiedNicheId)) {
    return { nicheId: unifiedNicheId, unifiedNicheId, ...BEAUTY_TERMS };
  }
  if (HEALTH_NICHES.has(unifiedNicheId)) {
    return { nicheId: unifiedNicheId, unifiedNicheId, ...HEALTH_TERMS };
  }
  if (unifiedNicheId === "automotive") {
    return { nicheId: unifiedNicheId, unifiedNicheId, ...AUTOMOTIVE_TERMS };
  }
  if (unifiedNicheId === "retail") {
    return { nicheId: unifiedNicheId, unifiedNicheId, ...RETAIL_TERMS };
  }
  return { nicheId: unifiedNicheId, unifiedNicheId, ...SERVICES_TERMS };
}
