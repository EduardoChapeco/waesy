/**
 * Fonte Única da Verdade (SSOT) para prompts, placeholders, saudações SDR e chips rápidos de IA
 * derivados exclusivamente dos 21 `UnifiedNicheId` (`niche-ssot.ts` + `niche-semantics.ts`).
 * Módulo isomorfo puro: zero DOM, zero React, zero Supabase.
 */

import {
  resolveUnifiedNicheId,
  UNIFIED_NICHE_SPECS,
  type UnifiedNicheId,
} from "@/lib/niches/niche-ssot";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";

export interface NicheDirectivePresetItem {
  label: string;
  snippet: string;
}

export interface NicheChatProfile {
  nicheId: UnifiedNicheId;
  nicheName: string;
  sdrQuickChips: string[];
  buildSdrGreeting: (storeName: string, itemTitle: string) => string;
  simulatorPlaceholder: string;
  knowledgeDocTitlePlaceholder: string;
  knowledgeDirectivesPlaceholder: string;
  knowledgeDirectivePresets: NicheDirectivePresetItem[];
  copilotWorkspaceQuickPrompts: string[];
  showTourismSourceType: boolean;
}

interface RawNicheChatTemplate {
  sdrQuickChips: string[];
  greetingFocus: string;
  simulatorPlaceholder: string;
  knowledgeDocTitlePlaceholder: string;
  knowledgeDirectivesPlaceholder: string;
  knowledgeDirectivePresets: NicheDirectivePresetItem[];
  copilotWorkspaceQuickPrompts: string[];
}

const NICHE_CHAT_TEMPLATES: Record<UnifiedNicheId, RawNicheChatTemplate> = {
  beauty_salon: {
    sdrQuickChips: [
      "Quais horários livres esta semana?",
      "Qual a duração do atendimento?",
      "Quais cuidados após o procedimento?",
      "Formas de pagamento?",
    ],
    greetingFocus: "horários disponíveis, duração do atendimento e cuidados recomendados",
    simulatorPlaceholder: "Ex: Tem horário livre para corte e escova na sexta à tarde?",
    knowledgeDocTitlePlaceholder: "Ex: Tabela de Serviços e Política de Remarcação",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar política de remarcação com 12h de antecedência, duração média por serviço e sinais aceitos na reserva.",
    knowledgeDirectivePresets: [
      {
        label: "+ Remarcação e Atraso",
        snippet: "Remarcações sem taxa devem ser solicitadas com no mínimo 12 horas de antecedência.",
      },
      {
        label: "+ Preparo do Atendimento",
        snippet: "Para procedimentos químicos, realizamos avaliação prévia de mecha no início do horário.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Agenda e horários livres de hoje",
      "Quais clientes aguardam confirmação?",
      "Resumo de faturamento do salão",
    ],
  },
  barbershop: {
    sdrQuickChips: [
      "Quais horários livres hoje?",
      "Tem combo corte e barba?",
      "Posso escolher o barbeiro?",
      "Formas de pagamento?",
    ],
    greetingFocus: "horários livres com os profissionais, combos e assinatura mensal",
    simulatorPlaceholder: "Ex: Qual horário tem disponível para corte + barba hoje após as 18h?",
    knowledgeDocTitlePlaceholder: "Ex: Combos, Planos Mensais e Horários",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar barbeiros disponíveis, tolerância de atraso (10 min), combos ativos e benefícios do plano recorrente.",
    knowledgeDirectivePresets: [
      {
        label: "+ Tolerância e Agenda",
        snippet: "Tolerância máxima de 10 minutos para manter a pontualidade dos demais atendimentos.",
      },
      {
        label: "+ Club / Assinatura",
        snippet: "Planos mensais cobrem cortes ilimitados de segunda a quinta mediante agendamento prévio.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Horários vagos na agenda de hoje",
      "Clientes recorrentes sem retorno este mês",
      "Faturamento da barbearia na semana",
    ],
  },
  aesthetics_clinic: {
    sdrQuickChips: [
      "Como funciona a avaliação inicial?",
      "Quantas sessões são recomendadas?",
      "Quais cuidados pré e pós-procedimento?",
      "Formas de pagamento?",
    ],
    greetingFocus: "avaliação personalizada, protocolos disponíveis e contraindicações gerais",
    simulatorPlaceholder: "Ex: Como funciona a avaliação para limpeza de pele e qual o valor?",
    knowledgeDocTitlePlaceholder: "Ex: Protocolos de Atendimento e Cuidados Pós-Procedimento",
    knowledgeDirectivesPlaceholder:
      "Ex: Explicar avaliação inicial obrigatória, cuidados antes das sessões, política de pacotes e orientações sem promessas médicas.",
    knowledgeDirectivePresets: [
      {
        label: "+ Avaliação Prévia",
        snippet: "Todos os protocolos estéticos passam por avaliação presencial individual antes da primeira sessão.",
      },
      {
        label: "+ Remarcação Clínica",
        snippet: "Cancelamentos ou remarcações devem ser avisados com 24h de antecedência.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Sessões e avaliações agendadas hoje",
      "Pacotes com retorno pendente",
      "Resumo operacional da clínica",
    ],
  },
  healthcare: {
    sdrQuickChips: [
      "Quais horários e especialidades?",
      "Atende qual convênio?",
      "Precisa de preparo prévio?",
      "Como confirmar a consulta?",
    ],
    greetingFocus: "horários de consulta, convênios aceitos e orientações de agendamento",
    simulatorPlaceholder: "Ex: Quais horários têm disponíveis para consulta esta semana e aceita Unimed?",
    knowledgeDocTitlePlaceholder: "Ex: Convênios Aceitos, Preparos e Política de Consultas",
    knowledgeDirectivesPlaceholder:
      "Ex: Listar convênios atendidos, emissão de recibo para reembolso, política de retorno e regras de remarcação com 24h.",
    knowledgeDirectivePresets: [
      {
        label: "+ Convênios e Recibos",
        snippet: "Emitimos nota fiscal e recibo detalhado para solicitação de reembolso junto ao convênio.",
      },
      {
        label: "+ Remarcação 24h",
        snippet: "Alterações de horário devem ser informadas com pelo menos 24 horas de antecedência.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Consultas confirmadas e pendentes hoje",
      "Pacientes em fila de espera",
      "Indicadores de atendimento da clínica",
    ],
  },
  dental: {
    sdrQuickChips: [
      "Como agendar avaliação odontológica?",
      "Quais especialidades atendem?",
      "Atende urgência hoje?",
      "Formas de pagamento?",
    ],
    greetingFocus: "agendamento de avaliação, procedimentos odontológicos e formas de pagamento",
    simulatorPlaceholder: "Ex: Preciso de uma avaliação para clareamento, quais horários têm livres?",
    knowledgeDocTitlePlaceholder: "Ex: Guia de Convênios e Fluxo de Avaliação",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar necessidade de avaliação clínica antes de orçamentos definitivos, atendimento de urgência e convênios aceitos.",
    knowledgeDirectivePresets: [
      {
        label: "+ Avaliação Odontológica",
        snippet: "O plano de tratamento exato é definido após exame clínico presencial com o cirurgião-dentista.",
      },
      {
        label: "+ Urgências",
        snippet: "Encaixes de dor aguda ou urgência são priorizados no mesmo dia conforme disponibilidade.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Agenda odontológica do dia",
      "Orçamentos aguardando retorno",
      "Resumo financeiro da clínica",
    ],
  },
  psychology: {
    sdrQuickChips: [
      "Atende online ou presencial?",
      "Qual a duração da sessão?",
      "Como funciona a primeira consulta?",
      "Horários e valores?",
    ],
    greetingFocus: "modalidade de atendimento (online/presencial), duração da sessão e agenda",
    simulatorPlaceholder: "Ex: Você realiza atendimento online à noite e qual a duração da sessão?",
    knowledgeDocTitlePlaceholder: "Ex: Contrato Terapêutico e Orientações de Sessão",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar duração média das sessões (50 min), modalidades online/presencial, política de faltas e sigilo profissional.",
    knowledgeDirectivePresets: [
      {
        label: "+ Modalidade e Sigilo",
        snippet: "Sessões presenciais ou por videochamada segura com sigilo profissional garantido pelo CRP.",
      },
      {
        label: "+ Política de Faltas",
        snippet: "Cancelamentos sem aviso prévio de 24h podem ser contabilizados conforme contrato terapêutico.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Sessões programadas para hoje",
      "Lembretes de confirmação de consulta",
      "Resumo de atendimentos do mês",
    ],
  },
  vet_petshop: {
    sdrQuickChips: [
      "Horários para banho e tosa?",
      "Tem atendimento veterinário hoje?",
      "Faz busca e entrega (táxi dog)?",
      "Quais rações disponíveis?",
    ],
    greetingFocus: "banho e tosa, consultas veterinárias, vacinas, táxi dog e produtos pet",
    simulatorPlaceholder: "Ex: Quanto custa banho e tosa para Shih-tzu e tem horário amanhã?",
    knowledgeDocTitlePlaceholder: "Ex: Tabela Banho & Tosa, Carteira de Vacinas e Táxi Dog",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar exigência de carteira de vacinação em dia para creche/banho, regras do táxi dog e horários veterinários.",
    knowledgeDirectivePresets: [
      {
        label: "+ Vacinas Obrigatórias",
        snippet: "Para banho, hotel ou creche é obrigatória a carteira de vacinação atualizada (V8/V10 e antirrábica).",
      },
      {
        label: "+ Táxi Dog",
        snippet: "Busca e entrega agendada conforme bairro e disponibilidade de rota.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Agenda de banho, tosa e clínica hoje",
      "Clientes com vacina próxima do vencimento",
      "Produtos pet com estoque baixo",
    ],
  },
  gastronomy: {
    sdrQuickChips: [
      "Faz entrega no meu bairro?",
      "Posso retirar no local?",
      "Qual o tempo médio de preparo?",
      "Quais as formas de pagamento?",
    ],
    greetingFocus: "ingredientes, opções do cardápio, entrega ou retirada e formas de pagamento",
    simulatorPlaceholder: "Ex: Qual o tempo de entrega agora e esse prato serve quantas pessoas?",
    knowledgeDocTitlePlaceholder: "Ex: Cardápio, Bairros de Entrega e Taxas",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar horário da cozinha, bairros atendidos pelo delivery, opções sem glúten/lactose e tempo médio de preparo.",
    knowledgeDirectivePresets: [
      {
        label: "+ Delivery e Retirada",
        snippet: "Entregas nos bairros centrais entre 35 e 50 min. Retirada no balcão sem taxa de entrega.",
      },
      {
        label: "+ Restrições Alimentares",
        snippet: "Cozinha compartilha utensílios; informe alergias severas nas observações antes de fechar o pedido.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Pedidos em preparo e fila de entrega",
      "Resumo de vendas e ticket médio hoje",
      "Itens mais pedidos no cardápio",
    ],
  },
  market_perishables: {
    sdrQuickChips: [
      "Tem pronta entrega hoje?",
      "Quais os horários de entrega?",
      "Valor mínimo para delivery?",
      "Aceita vale-alimentação / Pix?",
    ],
    greetingFocus: "disponibilidade em estoque, horários de entrega e opções de pagamento",
    simulatorPlaceholder: "Ex: Tem entrega hoje no centro e aceita vale-alimentação na maquininha?",
    knowledgeDocTitlePlaceholder: "Ex: Janelas de Entrega, Perecíveis e Vales Aceitos",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar janelas de entrega refrigerada, pedido mínimo, cartões benefício aceitos e política de substituição.",
    knowledgeDirectivePresets: [
      {
        label: "+ Janela de Entrega",
        snippet: "Pedidos recebidos até 17h são entregues no mesmo dia em janelas programadas.",
      },
      {
        label: "+ Substituição de Hortifrúti",
        snippet: "Caso algum item perecível acabe antes da separação, confirmamos a troca via WhatsApp antes do envio.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Pedidos para separação e rota hoje",
      "Produtos com estoque crítico",
      "Faturamento diário do mercado",
    ],
  },
  pharmacy: {
    sdrQuickChips: [
      "Precisa de receita médica?",
      "Faz tele-entrega rápida?",
      "Qual o horário da farmácia?",
      "Formas de pagamento / Pix?",
    ],
    greetingFocus: "disponibilidade em estoque, exigência de receita e tele-entrega",
    simulatorPlaceholder: "Ex: Vocês entregam ainda hoje no bairro Centro e precisa enviar foto da receita?",
    knowledgeDocTitlePlaceholder: "Ex: Política de Receitas, Manipulação e Tele-Entrega",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar regras de retenção de receita para antimicrobianos/controlados, prazo de entrega e contato com farmacêutico.",
    knowledgeDirectivePresets: [
      {
        label: "+ Retenção de Receita",
        snippet: "Medicamentos controlados ou antibióticos exigem receita válida original no ato da dispensação.",
      },
      {
        label: "+ Orientação Farmacêutica",
        snippet: "Dúvidas clínicas sobre posologia devem ser encaminhadas diretamente ao farmacêutico responsável.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Pedidos de tele-entrega em aberto",
      "Conversas aguardando farmacêutico",
      "Resumo de vendas do dia",
    ],
  },
  automotive: {
    sdrQuickChips: [
      "Como agendar visita ou avaliação?",
      "Aceita veículo na troca?",
      "Garantia / revisão em dia?",
      "Condições de pagamento / financiamento?",
    ],
    greetingFocus: "opcionais, histórico/revisões, troca, financiamento e agendamento presencial",
    simulatorPlaceholder: "Ex: Aceita carro usado na troca e qual a quilometragem real / garantia?",
    knowledgeDocTitlePlaceholder: "Ex: Regras de Troca, Financiamento e Garantia Automotiva",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar política de garantia de motor/câmbio, documentação necessária para financiamento e horários de oficina/visita.",
    knowledgeDirectivePresets: [
      {
        label: "+ Avaliação e Troca",
        snippet: "Avaliamos veículos usados presencialmente mediante inspeção técnica e vistoria cautelar.",
      },
      {
        label: "+ Orçamento de Oficina (OS)",
        snippet: "Nenhuma peça é substituída sem aprovação prévia do orçamento pelo proprietário via WhatsApp.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Leads de veículos e ordens de serviço",
      "Atendimentos sem retorno hoje",
      "Comparativo de estoque da loja",
    ],
  },
  tourism: {
    sdrQuickChips: [
      "Quais datas e saídas disponíveis?",
      "O que está incluso no pacote?",
      "Quais os locais de embarque?",
      "Formas de pagamento e Pix?",
    ],
    greetingFocus: "datas de saída, embarques, inclusões, hospedagem e formas de pagamento",
    simulatorPlaceholder: "Ex: Quero pacote para Gramado em julho para 2 adultos, o que inclui?",
    knowledgeDocTitlePlaceholder: "Ex: Manual de Bagagem, Documentação e Embarques",
    knowledgeDirectivesPlaceholder:
      "Ex: Embarques saem com 30 min de antecedência. Informar política de bagagem, documentos obrigatórios (RG/passaporte) e parcelamento em até 12x ou Pix.",
    knowledgeDirectivePresets: [
      {
        label: "+ Embarques e Bagagem",
        snippet: "Embarques exigem documento oficial com foto. Bagagem padrão: 1 mala despachada + 1 volume de mão.",
      },
      {
        label: "+ Crianças e Autorizações",
        snippet: "Menores desacompanhados precisam de autorização judicial ou dos pais conforme normas da ANTT/ECA.",
      },
      {
        label: "+ Reservas e Cancelamento",
        snippet: "Vouchers são 100% digitais sem frete. Consulte prazos de cancelamento e multas de cia aérea/hotel antes da emissão.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Viagens com embarque próximo e pendências",
      "Orçamentos aguardando resposta",
      "Resumo financeiro de vendas e operadoras",
    ],
  },
  retail: {
    sdrQuickChips: [
      "Tem pronta entrega?",
      "Quais tamanhos / variações disponíveis?",
      "Qual o prazo de envio ou retirada?",
      "Tem desconto no Pix?",
    ],
    greetingFocus: "variações em estoque, prazo de envio ou retirada e garantia",
    simulatorPlaceholder: "Ex: Tem disponível no tamanho M e qual o prazo de entrega para o meu CEP?",
    knowledgeDocTitlePlaceholder: "Ex: Guia de Tamanhos, Trocas e Envios",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar política de trocas em até 7 dias, prazos de envio/retirada e descontos válidos no Pix ou parcelamento.",
    knowledgeDirectivePresets: [
      {
        label: "+ Política de Trocas",
        snippet: "Trocas com etiqueta intacta em até 7 dias corridos após o recebimento ou retirada na loja.",
      },
      {
        label: "+ Envio no Mesmo Dia",
        snippet: "Pedidos aprovados até 15h seguem para despacho no mesmo dia útil.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Pedidos aguardando envio ou retirada",
      "Produtos com estoque baixo",
      "Resumo de vendas da loja hoje",
    ],
  },
  real_estate: {
    sdrQuickChips: [
      "Como agendar uma visita?",
      "Qual o valor de condomínio e IPTU?",
      "Aceita financiamento ou permuta?",
      "O imóvel está disponível?",
    ],
    greetingFocus: "localização, metragem, taxas mensais, financiamento e agendamento de visita",
    simulatorPlaceholder: "Ex: Esse imóvel aceita financiamento bancário e quando posso agendar uma visita?",
    knowledgeDocTitlePlaceholder: "Ex: Documentação para Locação, Financiamento e Visitas",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar documentos para locação/compra, modalidades de garantia (caução, fiador, seguro-fiança) e agendamento com corretor.",
    knowledgeDirectivePresets: [
      {
        label: "+ Garantias Locatícias",
        snippet: "Trabalhamos com seguro-fiança, título de capitalização ou fiador mediante análise cadastral.",
      },
      {
        label: "+ Agendamento de Visitas",
        snippet: "Visitas acompanhadas por corretor credenciado mediante confirmação prévia de horário e documento.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Leads aguardando agendamento de visita",
      "Imóveis e propostas em negociação",
      "Resumo da carteira imobiliária",
    ],
  },
  services: {
    sdrQuickChips: [
      "Como funciona o serviço?",
      "Quais horários / prazos disponíveis?",
      "Como solicitar orçamento?",
      "Formas de pagamento?",
    ],
    greetingFocus: "escopo técnico do serviço, prazo de execução e condições de atendimento",
    simulatorPlaceholder: "Ex: Vocês atendem na região central e qual o prazo médio para concluir o serviço?",
    knowledgeDocTitlePlaceholder: "Ex: Escopo Técnico, Garantia de Serviço e Prazos",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar área de atendimento, taxa de visita técnica (se aplicável), garantia de mão de obra e prazos.",
    knowledgeDirectivePresets: [
      {
        label: "+ Visita e Orçamento",
        snippet: "Orçamento detalhado com lista de materiais e prazo antes de iniciar qualquer execução.",
      },
      {
        label: "+ Garantia de Serviço",
        snippet: "Garantia legal de 90 dias sobre a mão de obra realizada conforme ordem de serviço.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Ordens de serviço e agenda da equipe",
      "Orçamentos pendentes de aprovação",
      "Resumo operacional e caixa do dia",
    ],
  },
  law_firm: {
    sdrQuickChips: [
      "Como agendar consulta jurídica?",
      "Quais documentos iniciais enviar?",
      "Atende online ou presencial?",
      "Quais áreas o escritório atua?",
    ],
    greetingFocus: "triagem inicial, área de atuação, agendamento de consulta e documentação",
    simulatorPlaceholder: "Ex: Como agendar uma consulta inicial para análise trabalhista e quais documentos levar?",
    knowledgeDocTitlePlaceholder: "Ex: Áreas de Atuação, Fluxo de Consulta e LGPD",
    knowledgeDirectivesPlaceholder:
      "Ex: Esclarecer áreas atendidas, triagem informativa respeitando o Código de Ética da OAB e agendamento sem parecer definitivo em chat.",
    knowledgeDirectivePresets: [
      {
        label: "+ Conformidade Ética (OAB)",
        snippet: "Atendimento informativo inicial. Análises jurídicas e pareceres são feitos em consulta reservada.",
      },
      {
        label: "+ Documentação Básica",
        snippet: "Traga documentos pessoais, contratos relacionados e notificações recebidas na primeira reunião.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Atendimentos e triagens abertas hoje",
      "Contratos e consultas agendadas",
      "Pendências de retorno a clientes",
    ],
  },
  accounting: {
    sdrQuickChips: [
      "Qual plano ideal para MEI / Simples?",
      "Como funciona abertura de CNPJ?",
      "Quais obrigações estão inclusas?",
      "Formas de pagamento mensal?",
    ],
    greetingFocus: "regimes tributários (MEI, Simples, Lucro Presumido), abertura de empresa e planos",
    simulatorPlaceholder: "Ex: Quanto custa a contabilidade mensal para Simples Nacional e quanto tempo leva abrir CNPJ?",
    knowledgeDocTitlePlaceholder: "Ex: Planos Contábeis, Tributação e Prazos Fiscais",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar regimes atendidos, prazos de abertura de CNPJ, necessidade de certificado digital A1 e escopo dos planos mensais.",
    knowledgeDirectivePresets: [
      {
        label: "+ Certificado Digital e CNPJ",
        snippet: "Orientamos todo o processo na Junta Comercial e emissão do certificado digital A1.",
      },
      {
        label: "+ Escopo Mensal",
        snippet: "Inclui apuração de guias fiscais, folha pró-labore e envio obrigatório de declarações.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Demandas fiscais e dúvidas pendentes",
      "Leads interessados em abertura de empresa",
      "Resumo de carteira mensal",
    ],
  },
  education: {
    sdrQuickChips: [
      "Qual a carga horária e formato?",
      "Emite certificado reconhecido?",
      "Quando iniciam as próximas turmas?",
      "Formas de pagamento / bolsa?",
    ],
    greetingFocus: "grade curricular, carga horária, formato das aulas, certificado e matrícula",
    simulatorPlaceholder: "Ex: As aulas ficam gravadas para assistir depois e tem certificado ao concluir?",
    knowledgeDocTitlePlaceholder: "Ex: Projeto Pedagógico, Certificação e Matrículas",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar modalidade (EAD/presencial/híbrido), requisitos de conclusão para certificado e política de cancelamento de matrícula.",
    knowledgeDirectivePresets: [
      {
        label: "+ Certificação e Acesso",
        snippet: "Certificado digital liberado após conclusão de 75% das atividades e avaliação final.",
      },
      {
        label: "+ Garantia de Matrícula",
        snippet: "Reembolso integral em até 7 dias após a compra para cursos digitais conforme CDC.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Dúvidas de matrículas pendentes",
      "Turmas e cursos com maior procura",
      "Resumo de inscrições da semana",
    ],
  },
  events: {
    sdrQuickChips: [
      "Qual a data, local e horários?",
      "O que inclui o ingresso / lote?",
      "Classificação etária / acessibilidade?",
      "Formas de pagamento e transferência?",
    ],
    greetingFocus: "programação, lotes de ingressos, setorização, acessibilidade e credenciamento",
    simulatorPlaceholder: "Ex: O ingresso do segundo lote inclui entrada inteira e como recebo o QR Code?",
    knowledgeDocTitlePlaceholder: "Ex: Regras de Acesso, Meia-Entrada e Lotes",
    knowledgeDirectivesPlaceholder:
      "Ex: Informar documentação de meia-entrada, funcionamento do QR Code na portaria, política de transferência de titularidade e itens proibidos.",
    knowledgeDirectivePresets: [
      {
        label: "+ QR Code e Portaria",
        snippet: "O ingresso digital com QR Code fica disponível imediatamente após confirmação e vale para leitura única na portaria.",
      },
      {
        label: "+ Meia-Entrada",
        snippet: "Benefício concedido mediante apresentação do documento comprobatório na entrada do evento.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Ingressos vendidos e check-ins previstos",
      "Lotes próximos do esgotamento",
      "Dúvidas abertas de participantes",
    ],
  },
  organizations: {
    sdrQuickChips: [
      "Como se associar ou participar?",
      "Quais benefícios para associados?",
      "Horários de atendimento e eventos?",
      "Como emitir declaração ou boleto?",
    ],
    greetingFocus: "associação, benefícios ativos, calendário de assembleias e atendimento ao associado",
    simulatorPlaceholder: "Ex: Quais documentos preciso enviar para filiar minha empresa à associação?",
    knowledgeDocTitlePlaceholder: "Ex: Estatuto, Benefícios de Associados e Calendário",
    knowledgeDirectivesPlaceholder:
      "Ex: Explicar critérios de filiação, benefícios conveniados, canais para segunda via de anuidade e agenda institucional.",
    knowledgeDirectivePresets: [
      {
        label: "+ Processo de Filiação",
        snippet: "Envie ficha cadastral e documento/CNPJ para aprovação da diretoria em até 48 horas úteis.",
      },
      {
        label: "+ Rede de Convênios",
        snippet: "Associados em dia têm acesso aos convênios de capacitação, eventos e salas de reunião.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Solicitações de filiação pendentes",
      "Resumo de eventos e comunicados",
      "Pendências de atendimento aos associados",
    ],
  },
  generic: {
    sdrQuickChips: [
      "Ainda está disponível?",
      "Quais as formas de pagamento?",
      "Como funciona entrega ou retirada?",
      "Horário de atendimento?",
    ],
    greetingFocus: "disponibilidade, condições comerciais, entrega ou retirada e especificações",
    simulatorPlaceholder: "Ex: Está disponível para entrega hoje e quais as formas de pagamento?",
    knowledgeDocTitlePlaceholder: "Ex: Políticas Comerciais, Entregas e Garantias",
    knowledgeDirectivesPlaceholder:
      "Ex: Descreva regras de negociação, prazos de entrega ou retirada, garantias, política de trocas e diferenciais da empresa.",
    knowledgeDirectivePresets: [
      {
        label: "+ Garantia e Trocas",
        snippet: "Trocas e devoluções seguem o Código de Defesa do Consumidor com prazo de 7 dias para compras online.",
      },
      {
        label: "+ Prazo e Retirada",
        snippet: "Pedidos confirmados seguem o prazo informado na oferta ou podem ser retirados na loja física.",
      },
    ],
    copilotWorkspaceQuickPrompts: [
      "Resumo de vendas e atendimentos hoje",
      "Quais clientes aguardam resposta?",
      "Montar tabela comparativa do catálogo",
    ],
  },
};

export function getNicheChatProfile(nicheOrStore: unknown): NicheChatProfile {
  let rawNiche = "generic";
  if (typeof nicheOrStore === "string") {
    rawNiche = nicheOrStore;
  } else if (nicheOrStore && typeof nicheOrStore === "object") {
    const obj = nicheOrStore as Record<string, any>;
    rawNiche = String(
      obj.primary_niche_id ||
        obj.niche ||
        obj.settings?.niche ||
        obj.settings?.segment ||
        "generic",
    );
  }

  const nicheId = resolveUnifiedNicheId(rawNiche);
  const template = NICHE_CHAT_TEMPLATES[nicheId] || NICHE_CHAT_TEMPLATES.generic;
  const spec = UNIFIED_NICHE_SPECS[nicheId] || UNIFIED_NICHE_SPECS.generic;
  const semantics = getNicheSemantics(nicheId);
  const nicheName = spec?.label || semantics?.name || "Atendimento Local";

  return {
    nicheId,
    nicheName,
    sdrQuickChips: [...template.sdrQuickChips],
    buildSdrGreeting: (storeName = "Empresa", itemTitle = "este item") =>
      `Olá! Sou o especialista virtual da ${storeName} (${nicheName}). Posso esclarecer ${template.greetingFocus} sobre ${itemTitle}. Como posso ajudar?`,
    simulatorPlaceholder: template.simulatorPlaceholder,
    knowledgeDocTitlePlaceholder: template.knowledgeDocTitlePlaceholder,
    knowledgeDirectivesPlaceholder: template.knowledgeDirectivesPlaceholder,
    knowledgeDirectivePresets: template.knowledgeDirectivePresets,
    copilotWorkspaceQuickPrompts: [...template.copilotWorkspaceQuickPrompts],
    showTourismSourceType: nicheId === "tourism",
  };
}
