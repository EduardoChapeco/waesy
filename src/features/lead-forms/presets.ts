/**
 * presets.ts — Modelos canônicos de formulários por nicho com etapas (step_index) e chaves estáveis
 */

import {
  createClientId,
  type BuilderFieldDraft,
  type LeadFormAfterSubmitAction,
  type LeadFormRoutingTarget,
} from "./types";

export interface LeadFormPreset {
  niche: string;
  label: string;
  title: string;
  headline: string;
  subheadline: string;
  submitButtonText: string;
  afterSubmitAction: LeadFormAfterSubmitAction;
  routingTarget: LeadFormRoutingTarget;
  whatsappTemplate: string;
  successMessage: string;
  buildFields: () => BuilderFieldDraft[];
}

export const LEAD_FORM_PRESETS: LeadFormPreset[] = [
  {
    niche: "turismo",
    label: "Viagens",
    title: "Cotação de Pacote de Viagem",
    headline: "Solicite uma Cotação Personalizada",
    subheadline: "Montamos seu pacote com aéreos, hotel e passeios exclusivos.",
    submitButtonText: "Receber Roteiro Personalizado",
    afterSubmitAction: "start_sdr_chat",
    routingTarget: "crm_lead",
    whatsappTemplate: "Olá! Gostaria de receber a cotação da viagem {formulario}.",
    successMessage: "Recebemos sua solicitação! Entraremos em contato via WhatsApp.",
    buildFields: () => [
      {
        clientId: createClientId("fld"),
        field_key: "destino",
        field_type: "text",
        label: "Destino Desejado",
        placeholder: "Ex: Gramado, Maceió, Cancun",
        is_required: true,
        step_index: 1,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "data_embarque",
        field_type: "date",
        label: "Data Prevista de Embarque",
        is_required: true,
        step_index: 1,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "num_viajantes",
        field_type: "select",
        label: "Número de Passageiros",
        is_required: true,
        step_index: 2,
        options: [
          { clientId: createClientId("opt"), label: "1 Pessoa (Individual)", value: "1" },
          { clientId: createClientId("opt"), label: "2 Pessoas (Casal)", value: "2" },
          { clientId: createClientId("opt"), label: "Família (3 a 5 pessoas)", value: "3_5" },
          { clientId: createClientId("opt"), label: "Grupo (6 ou mais pessoas)", value: "6_plus" },
        ],
      },
      {
        clientId: createClientId("fld"),
        field_key: "orcamento_estimado",
        field_type: "currency",
        label: "Orçamento Pretendido (por pessoa)",
        placeholder: "R$ 0,00",
        is_required: false,
        step_index: 2,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "observacoes",
        field_type: "textarea",
        label: "Preferências Especiais / Observações",
        placeholder: "Ex: Resort all inclusive, voo saindo de Chapecó...",
        is_required: false,
        step_index: 2,
        options: [],
      },
    ],
  },
  {
    niche: "imoveis",
    label: "Imóveis",
    title: "Interesse em Imóvel",
    headline: "Agende uma Visita ao Imóvel",
    subheadline: "Tire dúvidas diretamente com o corretor responsável.",
    submitButtonText: "Solicitar Contato do Corretor",
    afterSubmitAction: "start_sdr_chat",
    routingTarget: "crm_lead",
    whatsappTemplate: "Olá! Tenho interesse no imóvel do formulário {formulario}.",
    successMessage: "Recebemos seu interesse! Um corretor entrará em contato em breve.",
    buildFields: () => [
      {
        clientId: createClientId("fld"),
        field_key: "tipo_negocio",
        field_type: "select",
        label: "Finalidade",
        is_required: true,
        step_index: 1,
        options: [
          { clientId: createClientId("opt"), label: "Comprar Imóvel", value: "compra" },
          { clientId: createClientId("opt"), label: "Alugar Imóvel", value: "locacao" },
          { clientId: createClientId("opt"), label: "Avaliação / Financiamento", value: "financiamento" },
        ],
      },
      {
        clientId: createClientId("fld"),
        field_key: "faixa_valor",
        field_type: "currency",
        label: "Faixa de Valor Pretendida",
        placeholder: "R$ 0,00",
        is_required: false,
        step_index: 1,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "bairro_preferencia",
        field_type: "text",
        label: "Bairro de Preferência",
        placeholder: "Ex: Centro, Universitário",
        is_required: false,
        step_index: 2,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "mensagem",
        field_type: "textarea",
        label: "Dúvidas ou Horário Preferencial",
        is_required: false,
        step_index: 2,
        options: [],
      },
    ],
  },
  {
    niche: "veiculos",
    label: "Veículos",
    title: "Proposta de Veículo / Test Drive",
    headline: "Tenho Interesse neste Veículo",
    subheadline: "Simule financiamento ou agende seu test drive sem compromisso.",
    submitButtonText: "Simular Financiamento",
    afterSubmitAction: "start_sdr_chat",
    routingTarget: "crm_lead",
    whatsappTemplate: "Olá! Quero simular proposta para {formulario}.",
    successMessage: "Proposta recebida! Nossa equipe comercial retornará rapidamente.",
    buildFields: () => [
      {
        clientId: createClientId("fld"),
        field_key: "interesse",
        field_type: "select",
        label: "Tipo de Interesse",
        is_required: true,
        step_index: 1,
        options: [
          { clientId: createClientId("opt"), label: "Comprar à vista / Financiado", value: "compra" },
          { clientId: createClientId("opt"), label: "Dar veículo na troca", value: "troca" },
          { clientId: createClientId("opt"), label: "Agendar Test Drive", value: "test_drive" },
        ],
      },
      {
        clientId: createClientId("fld"),
        field_key: "veiculo_troca",
        field_type: "text",
        label: "Qual seu veículo na troca? (se houver)",
        placeholder: "Ex: Onix 2020 1.0",
        is_required: false,
        step_index: 2,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "valor_entrada",
        field_type: "currency",
        label: "Valor de Entrada Previsto",
        placeholder: "R$ 0,00",
        is_required: false,
        step_index: 2,
        options: [],
      },
    ],
  },
  {
    niche: "geral",
    label: "Geral",
    title: "Contato e Atendimento Comercial",
    headline: "Fale Conosco",
    subheadline: "Deixe sua mensagem para receber uma resposta personalizada.",
    submitButtonText: "Enviar Mensagem",
    afterSubmitAction: "whatsapp_redirect",
    routingTarget: "crm_lead",
    whatsappTemplate: "Olá! Enviei meus dados pelo formulário {formulario}.",
    successMessage: "Recebemos sua mensagem! Entraremos em contato em instantes.",
    buildFields: () => [
      {
        clientId: createClientId("fld"),
        field_key: "assunto",
        field_type: "text",
        label: "Assunto Principal",
        placeholder: "Sobre o que deseja falar?",
        is_required: true,
        step_index: 1,
        options: [],
      },
      {
        clientId: createClientId("fld"),
        field_key: "mensagem",
        field_type: "textarea",
        label: "Mensagem ou Dúvida",
        is_required: true,
        step_index: 1,
        options: [],
      },
    ],
  },
];

export function getPresetByNiche(niche: string): LeadFormPreset {
  return LEAD_FORM_PRESETS.find((p) => p.niche === niche) || LEAD_FORM_PRESETS[0];
}
