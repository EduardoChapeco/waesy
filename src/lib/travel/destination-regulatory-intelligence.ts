/**
 * DESTINATION REGULATORY & TAX INTELLIGENCE ENGINE (Waesy Travel Engine)
 *
 * Mapeia, detecta e formata automaticamente taxas ambientais, vouchers governamentais
 * obrigatórios (ex: Bonito Voucher Digital, Noronha TPA/ICMBio, Jeri TTS, Cancún Visitax),
 * vistos, regras de validade de passaporte e exigências de seguro viagem conforme o destino.
 */

import { getEnrichedAirportProfile } from "@/lib/tourism/airport-intelligence";
import { getConnectionWarning, type FlightConnectionSegmentLike } from "@/lib/tourism/flight-connections";
import {
  auditHotelCancellationDeadlines,
  type HotelDeadlineAlert,
  type HotelReservationDeadlineInput,
} from "@/lib/travel/hotel-deadline-sentinel";

export type RegulatoryRequirementCategory =
  | "environmental_tax"
  | "beach_and_marine_tax"
  | "airport_tax"
  | "voucher_mandatory"
  | "visa_and_passport"
  | "resort_fee"
  | "health_and_insurance"
  | "health_vaccine"
  | "park_admission";

export type RegulatorySeverity = "mandatory" | "warning" | "advisory";

export type PaymentTiming =
  | "prior_online"
  | "agency_voucher"
  | "on_arrival"
  | "airport_departure"
  | "hotel_checkin"
  | "airline_checkin";

export interface DestinationRegulatoryRequirement {
  id: string;
  category: RegulatoryRequirementCategory;
  severity: RegulatorySeverity;
  title: string;
  summary: string;
  detailedNotice: string;
  approximateEstimateText: string;
  estimateCentsPerPaxDay?: number;
  estimateCentsFixedPerPax?: number;
  paymentTiming: PaymentTiming;
  officialSource: string;
  actionTip: string;
  externalUrl?: string;
  sourceContext?: "destination" | "layover";
  airportIata?: string;
  dueDaysBeforeDeparture?: number;
  suggestedDeadlineDate?: string | null;
  courtesyByAgency?: boolean;
}

export interface DestinationRegulatoryReport {
  matchedDestination: string | null;
  matchedLayoverAirports?: string[];
  hasMandatoryFees: boolean;
  hasPassportOrVisaAlerts: boolean;
  requirements: DestinationRegulatoryRequirement[];
  totalEstimatedFeesCents: number;
  disclaimerText: string;
}

interface DestinationRuleConfig {
  id: string;
  name: string;
  keywords: string[];
  requirements: DestinationRegulatoryRequirement[];
}

export const CANONICAL_DESTINATION_RULES: DestinationRuleConfig[] = [
  {
    id: "bonito_ms",
    name: "Bonito (Mato Grosso do Sul)",
    keywords: ["bonito", "bodoquena", "jardim ms", "pantanal sul", "rio da prata", "gruta do lago azul"],
    requirements: [
      {
        id: "bonito-voucher-unico",
        category: "voucher_mandatory",
        severity: "mandatory",
        title: "Voucher Único Digital Obrigatório",
        summary: "Nenhum atrativo aceita pagamento ou entrada avulsa no local sem emissão prévia de voucher.",
        detailedNotice:
          "Todos os passeios de flutuação, grutas, cachoeiras e balneários em Bonito são tabelados e exigem emissão do Voucher Único Digital por agência de turismo credenciada pela Prefeitura de Bonito. A compra deve ser feita com antecedência para reserva de horários nos grupos.",
        approximateEstimateText: "Incluso nas diárias dos passeios tabelados",
        paymentTiming: "agency_voucher",
        officialSource: "Prefeitura Municipal de Bonito / SECTUR",
        actionTip: "Emita todos os vouchers dos atrativos no nome completo dos viajantes antes do embarque.",
      },
      {
        id: "bonito-taxa-ambiental",
        category: "environmental_tax",
        severity: "advisory",
        title: "Taxa de Conservação Ambiental (TCA)",
        summary: "Taxa municipal para preservação de mananciais e conservação de estradas ecológicas.",
        detailedNotice:
          "Instituída pelo município de Bonito para investimentos em saneamento e proteção das águas cristalinas dos rios Formoso, Sucuri e da Prata.",
        approximateEstimateText: "R$ 5,00 a R$ 10,00 por dia/atrativo (geralmente embutida no voucher)",
        paymentTiming: "agency_voucher",
        officialSource: "Prefeitura Municipal de Bonito - Lei Complementar",
        actionTip: "Informe aos clientes que a preservação de Bonito depende da estrita obediência aos limites de carga dos grupos.",
      },
    ],
  },
  {
    id: "noronha_pe",
    name: "Fernando de Noronha (Pernambuco)",
    keywords: ["noronha", "fernando de noronha", "baia do sancho", "ilha de noronha", "fen"],
    requirements: [
      {
        id: "noronha-tpa",
        category: "environmental_tax",
        severity: "mandatory",
        title: "TPA — Taxa de Preservação Ambiental",
        summary: "Tributo diário obrigatório recolhido pelo Governo de PE por dia de permanência na ilha.",
        detailedNotice:
          "A TPA é calculada progressivamente por dias de estada. Deve ser paga online preferencialmente antes do voo para evitar filas no desembarque no Aeroporto de Noronha.",
        approximateEstimateText: "Aprox. R$ 97,16 por dia/pessoa (tabela progressiva oficial)",
        estimateCentsPerPaxDay: 9716,
        paymentTiming: "prior_online",
        officialSource: "Administração do Distrito Estadual de Fernando de Noronha (noronha.pe.gov.br)",
        actionTip: "Oriente o cliente a pagar e emitir o comprovante da TPA online pelo site oficial pelo menos 48h antes do voo.",
        externalUrl: "https://www.noronha.pe.gov.br",
      },
      {
        id: "noronha-parnamar",
        category: "park_admission",
        severity: "mandatory",
        title: "Ingresso PARNAMAR / ICMBio",
        summary: "Cartão de acesso para as praias protegidas do Parque Nacional Marinho (Sancho, Sueste, Leão).",
        detailedNotice:
          "Válido por 10 dias consecutivos após a ativação. Obrigatório para visitar a Baía do Sancho (eleita melhor praia do mundo), Baía dos Porcos, Praia do Sueste e piscinas naturais.",
        approximateEstimateText: "R$ 186,00 (brasileiros) / R$ 373,00 (estrangeiros) por pessoa",
        estimateCentsFixedPerPax: 18600,
        paymentTiming: "prior_online",
        officialSource: "ICMBio / EcoNoronha",
        actionTip: "Agende as trilhas com antecedência (Atalaia, Capim-Açu) assim que o ingresso for emitido.",
        externalUrl: "https://www.parnanoronha.com.br",
      },
    ],
  },
  {
    id: "jericoacoara_ce",
    name: "Jericoacoara (Ceará)",
    keywords: ["jericoacoara", "jeri", "jijoca de jericoacoara", "vila de jeri", "jjd"],
    requirements: [
      {
        id: "jeri-tts",
        category: "environmental_tax",
        severity: "mandatory",
        title: "TTS — Taxa de Turismo Sustentável",
        summary: "Taxa municipal recolhida na entrada da Vila de Jericoacoara.",
        detailedNotice:
          "Cobrada pela Prefeitura de Jijoca de Jericoacoara por cada dia de permanência de cada hóspede. Isenção para menores de 12 anos e idosos acima de 60 anos.",
        approximateEstimateText: "R$ 41,50 por pessoa (para até 10 dias) + R$ 4,15 por dia excedente",
        estimateCentsFixedPerPax: 4150,
        paymentTiming: "prior_online",
        officialSource: "Prefeitura de Jijoca de Jericoacoara (jijocadejericoacoara.ce.gov.br)",
        actionTip: "Gere a taxa e efetue o pagamento online antes do transfer 4x4 sair de Fortaleza ou Cruz/JJD.",
        externalUrl: "https://speedgov.com.br/satjij/servlet/hauthvoucher",
      },
    ],
  },
  {
    id: "cancun_mexico",
    name: "Cancún & Riviera Maya (México)",
    keywords: ["cancun", "cancún", "riviera maya", "playa del carmen", "tulum", "cozumel", "cun"],
    requirements: [
      {
        id: "cancun-visitax",
        category: "environmental_tax",
        severity: "mandatory",
        title: "Visitax — Imposto de Turismo de Quintana Roo",
        summary: "Taxa governamental obrigatória para todo visitante estrangeiro no estado de Quintana Roo.",
        detailedNotice:
          "O Visitax deve ser pago online antes do embarque ou na saída do Aeroporto de Cancún (CUN). É necessário guardar o código de barras/QR Code no celular.",
        approximateEstimateText: "Aprox. USD 17 a 19 por passageiro (cerca de R$ 95 a R$ 110)",
        estimateCentsFixedPerPax: 10500,
        paymentTiming: "prior_online",
        officialSource: "SATQ - Servicio de Administración Tributaria de Quintana Roo",
        actionTip: "Gere o pagamento apenas pelo portal oficial do governo estadual (evite sites terceiros não autorizados).",
        externalUrl: "https://www.visitax.gob.mx",
      },
      {
        id: "cancun-sanitation-tax",
        category: "environmental_tax",
        severity: "mandatory",
        title: "Derecho de Saneamiento Ambiental (Hotéis)",
        summary: "Taxa municipal cobrada diretamente na recepção dos resorts por quarto/noite.",
        detailedNotice:
          "Cobrada pelos municípios de Benito Juárez (Cancún) e Solidaridad (Playa del Carmen). Não pode ser incluída na diária pré-paga por determinação fiscal mexicana.",
        approximateEstimateText: "Aprox. USD 3 a 5 (70 a 80 pesos mexicanos) por quarto/noite",
        paymentTiming: "hotel_checkin",
        officialSource: "Município de Benito Juárez / Playa del Carmen",
        actionTip: "Avise o hóspede para deixar saldo em cartão ou pesos mexicanos para o check-in.",
      },
      {
        id: "cancun-passport-validity",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "Passaporte com Validade Mínima",
        summary: "Passaporte brasileiro válido para todo o período da estadia no México.",
        detailedNotice:
          "Brasileiros necessitam de visto consular mexicano OU visto americano físico válido no passaporte para entrada a turismo.",
        approximateEstimateText: "Visto mexicano ou Visto Americano válido obrigatório",
        paymentTiming: "prior_online",
        officialSource: "Instituto Nacional de Migración (INM - México)",
        actionTip: "Verifique se o cliente possui Visto Americano no passaporte (isenta visto mexicano).",
      },
    ],
  },
  {
    id: "punta_cana",
    name: "Punta Cana (República Dominicana)",
    keywords: ["punta cana", "república dominicana", "republica dominicana", "puj", "bavaro"],
    requirements: [
      {
        id: "punta-cana-eticket",
        category: "voucher_mandatory",
        severity: "mandatory",
        title: "E-Ticket Eletrônico de Imigração e Alfândega",
        summary: "Formulário digital unificado com QR Code obrigatório para entrada e saída.",
        detailedNotice:
          "O e-Ticket substitui os formulários de papel. Deve ser preenchido nas 72h antes do voo de ida e novamente antes do voo de volta.",
        approximateEstimateText: "Gratuito (formulário oficial da Direção Geral de Migração)",
        paymentTiming: "prior_online",
        officialSource: "Dirección General de Migración (República Dominicana)",
        actionTip: "O e-Ticket é 100% gratuito no portal oficial. Nunca pague em sites fraudulentos.",
        externalUrl: "https://eticket.migracion.gob.do",
      },
      {
        id: "punta-cana-passport",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "Passaporte com Validade Mínima de 6 Meses",
        summary: "Exigência de validade mínima na data de entrada no país.",
        detailedNotice: "Brasileiros a turismo não necessitam de visto prévio para até 30 dias.",
        approximateEstimateText: "Validade mínima de 6 meses exigida pelas companhias aéreas",
        paymentTiming: "airline_checkin",
        officialSource: "Consulado Geral da República Dominicana",
        actionTip: "Confira a validade de todos os passaportes dos viajantes.",
      },
    ],
  },
  {
    id: "usa_destinations",
    name: "Estados Unidos (Orlando, Miami, Nova York, Las Vegas)",
    keywords: ["orlando", "miami", "nova york", "new york", "las vegas", "los angeles", "disney", "universal", "eua", "estados unidos", "usa", "mco", "mia", "jfk"],
    requirements: [
      {
        id: "usa-b1b2-visa",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "Visto Americano (B1/B2) ou Autorização ESTA",
        summary: "Visto consular válido ou autorização eletrônica ESTA para portadores de passaporte europeu.",
        detailedNotice:
          "O visto deve ser emitido com antecedência junto à embaixada/consulados americanos no Brasil. Passageiros com passaporte europeu/elegível devem emitir o ESTA com pelo menos 72h de antecedência.",
        approximateEstimateText: "Taxa MRV USD 185 (B1/B2) ou USD 21 (ESTA)",
        paymentTiming: "prior_online",
        officialSource: "U.S. Department of State / U.S. CBP",
        actionTip: "Verifique se a data de expiração do visto cobre todo o período da viagem.",
      },
      {
        id: "usa-resort-fee",
        category: "resort_fee",
        severity: "warning",
        title: "Resort Fee / Facility Fee (Hotéis)",
        summary: "Taxa de lazer e comodidades cobrada diretamente no cartão de crédito no check-in.",
        detailedNotice:
          "A grande maioria dos hotéis em Orlando, Miami e Las Vegas cobra taxas de conveniência/resort de USD 20 a USD 50 por noite, além de caução reembolsável.",
        approximateEstimateText: "USD 20 a 50 por noite/quarto + depósito caução",
        paymentTiming: "hotel_checkin",
        officialSource: "Regulamento Hoteleiro dos EUA",
        actionTip: "Destaque no orçamento que a taxa de resort é paga localmente no check-in com cartão de crédito internacional desbloqueado.",
      },
    ],
  },
  {
    id: "europe_schengen",
    name: "Europa (Espaço Schengen)",
    keywords: ["paris", "roma", "madrid", "lisboa", "porto", "barcelona", "florenca", "florença", "milao", "milão", "italia", "itália", "frança", "franca", "espanha", "portugal", "alemanha", "amsterdam", "suíça", "suica", "europa", "grecia", "grécia", "atenas", "santorini", "cdg", "fco", "mad", "lis"],
    requirements: [
      {
        id: "europe-etias-advisory",
        category: "visa_and_passport",
        severity: "warning",
        title: "Autorização Eletrônica ETIAS (Espaço Schengen)",
        summary: "Autorização prévia online para viajantes isentos de visto na União Europeia (implementação prevista pela UE).",
        detailedNotice:
          "Verifique antes do embarque se o sistema ETIAS já entrou em vigência operacional na data da viagem (€ 7 por adulto entre 18 e 70 anos, gratuito para menores e idosos).",
        approximateEstimateText: "€ 7 (aprox. R$ 45) quando exigível pela UE",
        paymentTiming: "prior_online",
        officialSource: "União Europeia — ETIAS (travel-europe.europa.eu)",
        actionTip: "Confirme o status oficial de vigência do ETIAS 60 dias antes da viagem.",
        externalUrl: "https://travel-europe.europa.eu/etias_en",
      },
      {
        id: "europe-travel-insurance",
        category: "health_and_insurance",
        severity: "mandatory",
        title: "Seguro Viagem Obrigatório (EUR 30.000)",
        summary: "Tratado de Schengen exige apólice médica com cobertura mínima de 30 mil euros.",
        detailedNotice:
          "A imigração europeia exige comprovante de seguro viagem internacional com cobertura mínima de € 30.000 para acidentes, emergências e repatriação médica.",
        approximateEstimateText: "Incluso no pacote ou contratado via apólice internacional",
        paymentTiming: "agency_voucher",
        officialSource: "Comissão Europeia / Tratado de Schengen",
        actionTip: "Inclua a apólice de seguro viagem com assistência médica completa na cotação.",
      },
      {
        id: "europe-passport-validity",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "Passaporte Válido por 3 Meses pós-Retorno",
        summary: "Validade mínima de 90 dias após a data planejada de saída da Europa.",
        detailedNotice: "Passaporte deve ter sido emitido nos últimos 10 anos e conter pelo menos 2 páginas em branco.",
        approximateEstimateText: "Validade de 3 meses pós-volta",
        paymentTiming: "airline_checkin",
        officialSource: "União Europeia - Frontex",
        actionTip: "Exija foto nítida do passaporte do passageiro para validar a validade antes da emissão dos bilhetes.",
      },
      {
        id: "europe-city-tax",
        category: "environmental_tax",
        severity: "advisory",
        title: "City Tax / Tassa di Soggiorno (Taxa Turística Urbana)",
        summary: "Cobrada por pessoa por noite em cidades como Paris, Roma, Florença, Lisboa e Barcelona.",
        detailedNotice:
          "Varia de € 2 a € 10 por hóspede/noite dependendo da categoria da hospedagem (estrelas). Recolhida no check-out.",
        approximateEstimateText: "€ 3 a € 8 por pessoa/noite",
        paymentTiming: "hotel_checkin",
        officialSource: "Prefeituras Municipais Europeias",
        actionTip: "Avise o cliente sobre a City Tax municipal europeia para evitar surpresas no check-in.",
      },
    ],
  },
  {
    id: "gramado_canela",
    name: "Gramado & Canela (Rio Grande do Sul)",
    keywords: ["gramado", "canela", "serra gaucha", "serra gaúcha", "caxias do sul", "bento gonçalves"],
    requirements: [
      {
        id: "gramado-taxa-turismo",
        category: "environmental_tax",
        severity: "advisory",
        title: "Taxa de Turismo Sustentável (TTS Gramado)",
        summary: "Taxa de conservação urbana recolhida nas diárias hoteleiras.",
        detailedNotice:
          "Cobrada pela rede hoteleira de Gramado e Canela por quarto/noite, revertida para infraestrutura e eventos turísticos.",
        approximateEstimateText: "R$ 3,00 a R$ 5,00 por diária de hospedagem",
        paymentTiming: "hotel_checkin",
        officialSource: "Prefeitura Municipal de Gramado",
        actionTip: "Geralmente é adicionada na conta final do hotel.",
      },
    ],
  },
  {
    id: "jalapao_to",
    name: "Jalapão (Tocantins)",
    keywords: ["jalapao", "jalapão", "mateiros", "ponte alta", "fervedouros", "palmas to"],
    requirements: [
      {
        id: "jalapao-guia-credenciado",
        category: "voucher_mandatory",
        severity: "mandatory",
        title: "Expedição com Veículo 4x4 e Guia Credenciado",
        summary: "Acesso aos atrativos e dunas exige condutor credenciado e capacidade off-road.",
        detailedNotice:
          "As estradas de areia fofa e fervedouros possuem controle rígido de visitação do Naturatins. É vedada a entrada de veículos comuns.",
        approximateEstimateText: "Incluso nas expedições autorizadas",
        paymentTiming: "agency_voucher",
        officialSource: "Naturatins / Governo do Tocantins",
        actionTip: "Garanta que a expedição comercializada inclua guia local cadastrado no CADASTUR e Naturatins.",
      },
    ],
  },
  {
    id: "chile_argentina",
    name: "Chile & Argentina (Mercosul)",
    keywords: ["santiago", "chile", "atacama", "buenos aires", "bariloche", "mendoza", "argentina", "patagonia", "patagônia", "ushuaia", "scl", "eze", "aep"],
    requirements: [
      {
        id: "mercosul-rg-recent",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "RG com menos de 10 anos de emissão ou Passaporte",
        summary: "CNH NÃO é aceita para imigração aérea internacional no Mercosul.",
        detailedNotice:
          "A Polícia Federal e os agentes de imigração do Chile/Argentina exigem Passaporte válido OU Cédula de Identidade civil (RG) em perfeito estado de conservação emitida há menos de 10 anos.",
        approximateEstimateText: "Apresentação obrigatória no check-in",
        paymentTiming: "airline_checkin",
        officialSource: "Acordo sobre Documentos de Viagem dos Estados Partes do Mercosul",
        actionTip: "ALERTA CRÍTICO: CNH não vale para entrar no Chile ou Argentina. Exija conferência do RG ou Passaporte do cliente.",
      },
    ],
  },
  // ── PRAIAS, LITORAL & ECOTURISMO BRASIL ────────────────────────────────────
  {
    id: "morro_sao_paulo_ba",
    name: "Morro de São Paulo & Boipeba (Bahia)",
    keywords: ["morro de sao paulo", "morro de são paulo", "cairu", "boipeba", "gamboa do morro"],
    requirements: [
      {
        id: "morro-tupa",
        category: "beach_and_marine_tax",
        severity: "mandatory",
        title: "TUPA — Tarifa por Uso do Patrimônio do Arquipélago",
        summary: "Taxa ambiental obrigatória cobrada na chegada ao píer de Morro de São Paulo.",
        detailedNotice:
          "Cobrada pela Prefeitura de Cairu de todos os visitantes que desembarcam em Morro de São Paulo. Pode ser paga antecipadamente online ou no guichê do terminal marítimo na chegada.",
        approximateEstimateText: "R$ 50,00 por pessoa (pagamento único por estada)",
        estimateCentsFixedPerPax: 5000,
        paymentTiming: "on_arrival",
        officialSource: "Prefeitura Municipal de Cairu (BA)",
        actionTip: "Avise o passageiro para separar R$ 50 por pessoa ou gerar o QR Code da TUPA antes do catamarã.",
      },
    ],
  },
  {
    id: "bombinhas_sc",
    name: "Bombinhas (Santa Catarina)",
    keywords: ["bombinhas", "quatro ilhas", "mariscal", "zimbros", "bombas sc"],
    requirements: [
      {
        id: "bombinhas-tpa",
        category: "beach_and_marine_tax",
        severity: "mandatory",
        title: "TPA — Taxa de Preservação Ambiental de Bombinhas",
        summary: "Pedágio ambiental por veículo cobrado sazonalmente (15/nov a 15/abr).",
        detailedNotice:
          "Veículos que entram em Bombinhas durante a temporada de verão são registrados por leitura de placa. O pagamento pode ser feito online, no app ou em pontos de atendimento.",
        approximateEstimateText: "Aprox. R$ 36,50 a R$ 183,00 por veículo (conforme porte)",
        paymentTiming: "prior_online",
        officialSource: "Prefeitura Municipal de Bombinhas (SC)",
        actionTip: "Para clientes viajando de carro, oriente pagar a TPA online para evitar multa de trânsito.",
        externalUrl: "https://tpa.bombinhas.sc.gov.br",
      },
    ],
  },
  {
    id: "ubatuba_sp",
    name: "Ubatuba (Litoral Norte — SP)",
    keywords: ["ubatuba", "itamambuca", "toninhas", "maranduba", "praia grande ubatuba"],
    requirements: [
      {
        id: "ubatuba-tpa",
        category: "beach_and_marine_tax",
        severity: "mandatory",
        title: "TPA — Taxa de Preservação Ambiental de Ubatuba",
        summary: "Taxa ambiental municipal cobrada por veículo na entrada da cidade.",
        detailedNotice:
          "Monitorada por radares eletrônicos nas rodovias de acesso (Rio-Santos e Oswaldo Cruz). Cobrança diária por veículo de passeio (isenção para permanência abaixo de 4h).",
        approximateEstimateText: "Aprox. R$ 13,73 por dia (carro de passeio)",
        paymentTiming: "prior_online",
        officialSource: "Prefeitura de Ubatuba / EcoUbatuba",
        actionTip: "Informe clientes que vão de carro próprio ou alugado para consultar a placa no portal EcoUbatuba.",
        externalUrl: "https://www.ecoubatuba.com.br",
      },
    ],
  },
  {
    id: "ilhabela_sp",
    name: "Ilhabela (Litoral Norte — SP)",
    keywords: ["ilhabela", "ilha bela", "sao sebastiao balsa", "castelhanos"],
    requirements: [
      {
        id: "ilhabela-tpa",
        category: "beach_and_marine_tax",
        severity: "mandatory",
        title: "TPA — Taxa de Preservação Ambiental (Balsa)",
        summary: "Taxa ambiental cobrada na travessia da balsa de São Sebastião para Ilhabela.",
        detailedNotice:
          "Cobrada por veículo na travessia marítima de acesso à ilha, além da tarifa da balsa (Dersa/Semil).",
        approximateEstimateText: "Taxa ambiental + tarifa de balsa por veículo",
        paymentTiming: "on_arrival",
        officialSource: "Prefeitura Municipal de Ilhabela",
        actionTip: "Recomende agendamento prévio de horário da balsa em feriados e alta temporada + uso de repelente.",
      },
    ],
  },
  {
    id: "arraial_cabo_rj",
    name: "Arraial do Cabo & Região dos Lagos (RJ)",
    keywords: ["arraial do cabo", "prainhas do pontal", "cabo frio", "buzios", "búzios"],
    requirements: [
      {
        id: "arraial-embarque-maritimo",
        category: "beach_and_marine_tax",
        severity: "mandatory",
        title: "Taxa de Embarque Marítimo (Marina dos Anjos / Píer)",
        summary: "Taxa municipal obrigatória para embarque em passeios de barco e escuna.",
        detailedNotice:
          "Não costuma estar inclusa no valor básico do passeio de barco em Arraial do Cabo e Búzios; é paga em dinheiro ou Pix no guichê antes do embarque. Acesso terrestre às Prainhas do Pontal também possui taxa por veículo.",
        approximateEstimateText: "R$ 10,00 a R$ 20,00 por pessoa (embarque) / R$ 20,00 carro",
        estimateCentsFixedPerPax: 1500,
        paymentTiming: "on_arrival",
        officialSource: "FIPAC / Prefeitura de Arraial do Cabo",
        actionTip: "Avise o cliente para levar dinheiro/Pix para a taxa da marina no dia do passeio de barco.",
      },
    ],
  },
  {
    id: "ilha_grande_paraty_rj",
    name: "Ilha Grande, Angra dos Reis & Paraty (RJ)",
    keywords: ["ilha grande", "angra dos reis", "paraty", "abraao", "abraão", "lopes mendes"],
    requirements: [
      {
        id: "ilha-grande-embarque",
        category: "beach_and_marine_tax",
        severity: "advisory",
        title: "Taxa de Embarque Turístico / Preservação",
        summary: "Tarifa de uso de cais e manutenção ambiental em travessias e passeios.",
        detailedNotice:
          "Cobrada nos cais de embarque de Angra dos Reis (Estação Santa Luzia), Conceição de Jacareí e Paraty para manutenção portuária e áreas de proteção.",
        approximateEstimateText: "R$ 5,00 a R$ 15,00 por embarque/pessoa",
        paymentTiming: "on_arrival",
        officialSource: "TurisAngra / Prefeitura de Paraty",
        actionTip: "Confirme no voucher se o transfer marítimo (flexboat/barca) já inclui a taxa de embarque.",
      },
    ],
  },
  {
    id: "porto_galinhas_maragogi_ne",
    name: "Porto de Galinhas, Maragogi & Praias de Piscinas Naturais (PE/AL)",
    keywords: ["porto de galinhas", "maragogi", "carneiros", "praia dos carneiros", "maceio", "maceió", "sao miguel dos milagres", "são miguel dos milagres", "piscinas naturais"],
    requirements: [
      {
        id: "piscinas-naturais-mare",
        category: "beach_and_marine_tax",
        severity: "advisory",
        title: "Taxa Ambiental APA Costa dos Corais & Passeio de Jangada/Catamarã",
        summary: "Visitação às piscinas naturais depende estritamente da tábua de marés (maré baixa) e limite diário.",
        detailedNotice:
          "Os passeios às galés de Maragogi, piscinas de Porto de Galinhas e São Miguel dos Milagres têm controle de capacidade de carga ambiental e exigem compra antecipada ou taxa local de preservação.",
        approximateEstimateText: "R$ 60,00 a R$ 140,00 por pessoa (jangada/catamarã + taxa ambiental)",
        paymentTiming: "on_arrival",
        officialSource: "ICMBio (APA Costa dos Corais) / Prefeituras Locais",
        actionTip: "Consulte a Tábua de Marés antes de fechar as datas da viagem para garantir maré baixa (< 0.5m) na janela do cliente.",
      },
    ],
  },
  {
    id: "lencois_maranhenses_ma",
    name: "Lençóis Maranhenses (Barreirinhas, Atins & Santo Amaro - MA)",
    keywords: ["lencois maranhenses", "lençóis maranhenses", "barreirinhas", "atins", "santo amaro ma", "slz"],
    requirements: [
      {
        id: "lencois-icmbio-turismo",
        category: "park_admission",
        severity: "mandatory",
        title: "Taxa de Turismo Sustentável & Acesso 4x4 Credenciado",
        summary: "Acesso às lagoas do Parque Nacional exige veículo 4x4 autorizado e taxa municipal em Santo Amaro/Barreirinhas.",
        detailedNotice:
          "Veículos comuns não trafegam nas dunas. Santo Amaro e Barreirinhas possuem voucher/taxa de turismo por visitante para controle de preservação do Parque Nacional.",
        approximateEstimateText: "Aprox. R$ 20,00 a R$ 40,00 (taxa) + passeios 4x4 credenciados",
        estimateCentsFixedPerPax: 3000,
        paymentTiming: "agency_voucher",
        officialSource: "ICMBio / Prefeituras de Barreirinhas e Santo Amaro",
        actionTip: "Emita os passeios 4x4 com operadora local credenciada (Lagoa Azul, Lagoa Bonita, Betânia).",
      },
    ],
  },
  {
    id: "chapadas_br",
    name: "Chapadas (Diamantina, Veadeiros, Guimarães)",
    keywords: ["chapada diamantina", "lencois ba", "lençóis ba", "chapada dos veadeiros", "alto paraiso", "alto paraíso", "chapada dos guimaraes", "chapada dos guimarães"],
    requirements: [
      {
        id: "chapadas-parque-guias",
        category: "park_admission",
        severity: "mandatory",
        title: "Ingressos de Atrativos Particulares & Guia Credenciado",
        summary: "Grande parte das cachoeiras e grutas fica em propriedades privadas com cobrança de entrada por pessoa.",
        detailedNotice:
          "Na Chapada Diamantina e nos Veadeiros, atrativos exigem taxa de acesso local (geralmente paga em dinheiro na portaria) e acompanhamento de guia credenciado.",
        approximateEstimateText: "R$ 30,00 a R$ 100,00 por atrativo/dia",
        paymentTiming: "on_arrival",
        officialSource: "ICMBio / Associações de Guias Locais",
        actionTip: "Oriente o cliente a levar dinheiro em espécie para portarias rurais sem sinal de celular/máquina.",
      },
    ],
  },
  {
    id: "foz_iguacu_br",
    name: "Foz do Iguaçu & Tríplice Fronteira (PR / Argentina / Paraguai)",
    keywords: ["foz do iguacu", "foz do iguaçu", "cataratas", "igu", "ciudad del este", "puerto iguazu"],
    requirements: [
      {
        id: "foz-parque-nacional",
        category: "park_admission",
        severity: "mandatory",
        title: "Ingresso Parque Nacional do Iguaçu (BR e AR)",
        summary: "Compra online com agendamento de horário recomendada; lado argentino cobra entrada separada.",
        detailedNotice:
          "O ingresso das Cataratas Brasileiras não dá acesso ao lado argentino (Puerto Iguazú), que exige pagamento separado em pesos argentinos ou cartão internacional.",
        approximateEstimateText: "Aprox. R$ 105,00 (lado BR) + ARS/USD equivalente (lado AR)",
        estimateCentsFixedPerPax: 10500,
        paymentTiming: "prior_online",
        officialSource: "Urbia Cataratas / Parques Nacionales Argentina",
        actionTip: "Para cruzar ao lado argentino ou Paraguai, lembre o cliente: RG emitido há menos de 10 anos ou Passaporte (CNH não vale para entrar na Argentina).",
      },
    ],
  },
  {
    id: "amazonia_alter",
    name: "Amazônia & Alter do Chão (AM / PA)",
    keywords: ["manaus", "amazonia", "amazônia", "alter do chao", "alter do chão", "santarem", "santarém", "mao"],
    requirements: [
      {
        id: "amazonia-febre-amarela",
        category: "health_vaccine",
        severity: "warning",
        title: "Vacina contra Febre Amarela (Recomendada / CIVP)",
        summary: "Imunização recomendada com pelo menos 10 dias de antecedência da viagem.",
        detailedNotice:
          "Além da proteção sanitária para áreas de floresta e rios, viajantes que seguirem para países vizinhos (Colômbia, Peru, Panamá) precisarão do CIVP emitido pela ANVISA.",
        approximateEstimateText: "Gratuito (SUS + emissão digital no Meu SUS Digital)",
        paymentTiming: "prior_online",
        officialSource: "Ministério da Saúde / ANVISA",
        actionTip: "Verifique a carteira de vacinação com mínimo de 10 dias antes do embarque.",
      },
    ],
  },
  // ── INTERNACIONAL: VISTOS, E-TICKETS, AEROPORTO & VACINAS ──────────────────
  {
    id: "uk_londres",
    name: "Reino Unido (Londres, Escócia, Inglaterra)",
    keywords: ["londres", "london", "reino unido", "inglaterra", "escocia", "escócia", "edimburgo", "manchester", "lhr", "lgw"],
    requirements: [
      {
        id: "uk-eta",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "ETA UK — Autorização Eletrônica de Viagem (Reino Unido)",
        summary: "Obrigatória para brasileiros desde 2025 para entrada ou conexão no Reino Unido.",
        detailedNotice:
          "O Reino Unido não faz parte do Espaço Schengen. Brasileiros precisam solicitar a ETA UK antecipadamente pelo aplicativo oficial UK ETA ou gov.uk antes do embarque (mesmo em trânsito aéreo que passe por controle de fronteira).",
        approximateEstimateText: "£ 16 por passageiro (aprox. R$ 115 — validade 2 anos)",
        estimateCentsFixedPerPax: 11500,
        paymentTiming: "prior_online",
        officialSource: "UK Home Office (gov.uk/electronic-travel-authorisation)",
        actionTip: "Emita a ETA UK pelo menos 72h antes do voo — companhias aéreas barram o embarque no Brasil sem a autorização aprovada.",
        externalUrl: "https://www.gov.uk/guidance/apply-for-an-electronic-travel-authorisation-eta",
      },
    ],
  },
  {
    id: "canada_destinations",
    name: "Canadá (Toronto, Vancouver, Montreal)",
    keywords: ["canada", "canadá", "toronto", "vancouver", "montreal", "quebec", "banff", "yyz", "yvr", "yul"],
    requirements: [
      {
        id: "canada-eta-or-visa",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "eTA Canadense ou Visto Consular",
        summary: "Via aérea exige eTA (para quem teve visto canadense nos últimos 10 anos ou possui visto americano válido) ou Visto Canadense.",
        detailedNotice:
          "Entrada por via terrestre ou marítima exige visto consular físico mesmo para portadores de visto americano. A eTA só é válida para chegada por via aérea.",
        approximateEstimateText: "eTA CAD 7 (aprox. R$ 30) ou Visto Consular CAD 100 + biometria",
        paymentTiming: "prior_online",
        officialSource: "IRCC — Government of Canada",
        actionTip: "Confirme se o cliente possui Visto Americano válido e vai chegar de avião (eTA) antes de emitir a passagem.",
        externalUrl: "https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/eta.html",
      },
    ],
  },
  {
    id: "colombia_san_andres",
    name: "Colômbia (Cartagena, San Andrés, Bogotá, Medellín)",
    keywords: ["colombia", "colômbia", "cartagena", "san andres", "san andrés", "bogota", "bogotá", "medellin", "medellín", "adz", "ctg", "bog"],
    requirements: [
      {
        id: "colombia-check-mig",
        category: "voucher_mandatory",
        severity: "mandatory",
        title: "Check-Mig Obrigatório (Imigração Colômbia)",
        summary: "Formulário eletrônico obrigatório preenchido entre 72h e 1h antes do voo de ida e volta.",
        detailedNotice:
          "Exigido no balcão da companhia aérea para embarque rumo à Colômbia e na imigração de saída. Totalmente gratuito no portal oficial.",
        approximateEstimateText: "Gratuito (portal Migración Colombia)",
        paymentTiming: "prior_online",
        officialSource: "Migración Colombia",
        actionTip: "Envie o link oficial ao cliente 48h antes do voo e peça o PDF de confirmação.",
        externalUrl: "https://apps.migracioncolombia.gov.co/pre-registro/en",
      },
      {
        id: "san-andres-tarjeta-turismo",
        category: "airport_tax",
        severity: "mandatory",
        title: "Tarjeta de Turismo (Ilha de San Andrés)",
        summary: "Taxa aeroportuária obrigatória paga no aeroporto antes do embarque para San Andrés (ADZ).",
        detailedNotice:
          "Qualquer passageiro com destino a San Andrés deve comprar a Tarjeta de Turismo no balcão da companhia aérea ou guichê no aeroporto de conexão (ex: Bogotá/Panamá) antes de embarcar.",
        approximateEstimateText: "Aprox. COP 137.000 (cerca de USD 35 / R$ 195) por pessoa",
        estimateCentsFixedPerPax: 19500,
        paymentTiming: "airport_departure",
        officialSource: "Gobernación del Archipiélago de San Andrés",
        actionTip: "ALERTA DE AEROPORTO: Avise o cliente para chegar cedo à conexão e separar cartão/dólares para pagar a Tarjeta antes do portão de embarque.",
      },
      {
        id: "colombia-civp-febre-amarela",
        category: "health_vaccine",
        severity: "mandatory",
        title: "CIVP — Certificado Internacional de Vacina (Febre Amarela)",
        summary: "Exigido para viajantes saindo do Brasil rumo à Colômbia (especialmente Caribe/San Andrés/parques).",
        detailedNotice:
          "A vacina deve ter sido aplicada há pelo menos 10 dias antes do embarque, com certificado emitido em inglês/espanhol via Meu SUS Digital.",
        approximateEstimateText: "Gratuito (Meu SUS Digital / ANVISA)",
        paymentTiming: "airline_checkin",
        officialSource: "Ministerio de Salud de Colombia / ANVISA",
        actionTip: "Solicite o PDF do CIVP do cliente antes da emissão final.",
      },
    ],
  },
  {
    id: "peru_machu_picchu",
    name: "Peru (Lima, Cusco, Machu Picchu)",
    keywords: ["peru", "lima", "cusco", "machu picchu", "vale sagrado", "lim", "cuz"],
    requirements: [
      {
        id: "peru-machu-picchu-ingressos",
        category: "park_admission",
        severity: "mandatory",
        title: "Ingresso Nominal Antecipado de Machu Picchu & Boleto Turístico",
        summary: "Ingressos com circuito e horário fixo são nominais, intransferíveis e esgotam com meses de antecedência.",
        detailedNotice:
          "Não há venda na portaria de Machu Picchu. A emissão exige número exato de Passaporte ou RG (< 10 anos) e escolha do Circuito (1, 2 ou 3).",
        approximateEstimateText: "Aprox. PEN 152 a 200 (R$ 230 a R$ 310) + trem/ônibus",
        paymentTiming: "agency_voucher",
        officialSource: "Ministerio de Cultura del Perú (tuboleto.cultura.pe)",
        actionTip: "Bloqueie o ingresso de Machu Picchu imediatamente após a confirmação do pacote — Circuito 2 esgota primeiro.",
      },
      {
        id: "peru-mercosul-doc",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "Passaporte ou RG (< 10 anos) + Proibição de CNH",
        summary: "CNH não é aceita na imigração peruana; menores desacompanhados exigem autorização judicial.",
        detailedNotice:
          "Aceito RG em perfeito estado emitido há menos de 10 anos ou Passaporte válido.",
        approximateEstimateText: "Documentação obrigatória no check-in",
        paymentTiming: "airline_checkin",
        officialSource: "Migraciones Perú",
        actionTip: "Confirme o documento exato que o passageiro usará para coincidir com o bilhete de Machu Picchu.",
      },
    ],
  },
  {
    id: "cuba_destinations",
    name: "Cuba (Havana, Varadero, Cayos)",
    keywords: ["cuba", "havana", "varadero", "cayo coco", "cayo santa maria", "hav", "vra"],
    requirements: [
      {
        id: "cuba-evisa-seguro",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "e-Visa Cuba (Tarjeta de Turista) + D'Viajeros + Seguro Saúde",
        summary: "Visto eletrônico prévio, formulário D'Viajeros (72h antes) e apólice de seguro saúde são obrigatórios.",
        detailedNotice:
          "Sem o código do e-Visa e o QR Code do formulário D'Viajeros, a companhia aérea impede o embarque.",
        approximateEstimateText: "e-Visa aprox. USD 22 a 50 + Seguro Viagem obrigatório",
        paymentTiming: "prior_online",
        officialSource: "Ministerio de Relaciones Exteriores de Cuba (evisacuba.cu)",
        actionTip: "Emita o e-Visa e preencha o portal D'Viajeros (dviajeros.mitrans.gob.cu) antes do check-in.",
      },
    ],
  },
  {
    id: "dubai_uae",
    name: "Emirados Árabes (Dubai & Abu Dhabi)",
    keywords: ["dubai", "abu dhabi", "emirados arabes", "emirados árabes", "dxb", "auh"],
    requirements: [
      {
        id: "dubai-tourism-dirham",
        category: "resort_fee",
        severity: "mandatory",
        title: "Tourism Dirham Fee (Taxa Hoteleira Local)",
        summary: "Taxa governamental cobrada por quarto/noite diretamente na recepção do hotel.",
        detailedNotice:
          "Varia de AED 10 a AED 20 por quarto/noite em Dubai conforme a classificação do hotel (3 a 5 estrelas), paga no check-in/check-out.",
        approximateEstimateText: "AED 10 a 20 por noite/quarto (aprox. R$ 15 a R$ 32/noite)",
        paymentTiming: "hotel_checkin",
        officialSource: "Dubai Department of Economy and Tourism",
        actionTip: "Brasileiros têm isenção de visto até 90 dias, mas o passaporte precisa de validade mínima de 6 meses.",
      },
    ],
  },
  {
    id: "egito_cairo",
    name: "Egito (Cairo, Luxor, Assuã, Sharm El Sheikh)",
    keywords: ["egito", "cairo", "luxor", "piramides", "pirâmides", "sharm el sheikh", "hurghada", "cai"],
    requirements: [
      {
        id: "egito-visa-on-arrival",
        category: "airport_tax",
        severity: "mandatory",
        title: "Visto na Chegada (Visa on Arrival — Aeroporto do Cairo)",
        summary: "Selo de visto adquirido nos guichês bancários do aeroporto do Cairo antes da imigração.",
        detailedNotice:
          "Cidadãos brasileiros podem emitir o visto na chegada ao aeroporto do Cairo pagando em espécie (dólares americanos em notas novas) ou solicitar o e-Visa previamente.",
        approximateEstimateText: "USD 25 por pessoa (em espécie USD no aeroporto ou e-Visa)",
        estimateCentsFixedPerPax: 14500,
        paymentTiming: "on_arrival",
        officialSource: "Ministry of Foreign Affairs — Egypt (visa2egypt.gov.eg)",
        actionTip: "Oriente o cliente a levar notas de dólar americano novas/limpas (USD 25 por pessoa) + CIVP de Febre Amarela.",
      },
    ],
  },
  {
    id: "japao_destinations",
    name: "Japão (Tóquio, Quioto, Osaka)",
    keywords: ["japao", "japão", "toquio", "tóquio", "tokyo", "quioto", "kyoto", "osaka", "nrt", "hnd", "kix"],
    requirements: [
      {
        id: "japao-visit-japan-web",
        category: "voucher_mandatory",
        severity: "mandatory",
        title: "Visit Japan Web (QR Code Imigração/Alfândega) + Passaporte Chip",
        summary: "Isenção de visto até 90 dias para passaporte eletrônico brasileiro + cadastro digital recomendado.",
        detailedNotice:
          "O Japão isenta brasileiros portadores de passaporte eletrônico (com chip biométrico) para turismo até 90 dias. O preenchimento do Visit Japan Web gera QR Code único que agiliza imigração e alfândega.",
        approximateEstimateText: "Gratuito (isenção de visto até 90 dias)",
        paymentTiming: "prior_online",
        officialSource: "Digital Agency / Immigration Services Agency of Japan",
        actionTip: "Confira se o passaporte do cliente tem o símbolo de chip biométrico na capa.",
        externalUrl: "https://services.digital.go.jp/en/visit-japan-web/",
      },
    ],
  },
  {
    id: "australia_nz",
    name: "Austrália & Nova Zelândia",
    keywords: ["australia", "austrália", "sydney", "melbourne", "nova zelandia", "nova zelândia", "auckland", "queenstown", "syd", "akl"],
    requirements: [
      {
        id: "aus-nz-evisa-ivl",
        category: "visa_and_passport",
        severity: "mandatory",
        title: "Visto Australiano (Subclass 600) ou NZeTA + Taxa IVL",
        summary: "Exigem autorização prévia obrigatória; Nova Zelândia cobra taxa ambiental IVL junto com o NZeTA.",
        detailedNotice:
          "Austrália exige visto prévio online (ImmiAccount). Nova Zelândia exige NZeTA pelo app oficial + International Visitor Conservation and Tourism Levy (IVL de NZD 100).",
        approximateEstimateText: "Austrália AUD 195 | Nova Zelândia NZeTA NZD 17 + IVL NZD 100",
        paymentTiming: "prior_online",
        officialSource: "Department of Home Affairs (AU) / Immigration New Zealand",
        actionTip: "Inicie o processo de visto com pelo menos 45 dias de antecedência da viagem.",
      },
    ],
  },
  {
    id: "sudeste_asiatico_ilhas",
    name: "Sudeste Asiático & Ilhas (Tailândia, Bali, Maldivas)",
    keywords: ["tailandia", "tailândia", "bangkok", "phuket", "bali", "indonesia", "indonésia", "maldivas", "male", "dps", "bkk", "mle"],
    requirements: [
      {
        id: "asia-civp-febre-amarela",
        category: "health_vaccine",
        severity: "mandatory",
        title: "CIVP — Certificado Internacional de Vacina (Febre Amarela)",
        summary: "Exigido rigorosamente na imigração da Tailândia, Indonésia e Maldivas para viajantes do Brasil.",
        detailedNotice:
          "Sem o CIVP válido (vacina tomada >= 10 dias antes), o embarque no Brasil ou a entrada no destino é recusada imediatamente.",
        approximateEstimateText: "Gratuito (Meu SUS Digital / ANVISA)",
        paymentTiming: "airline_checkin",
        officialSource: "ANVISA / Ministérios da Saúde Locais",
        actionTip: "Item bloqueante nº 1 para Ásia/Maldivas: valide o CIVP antes de emitir os voos.",
      },
      {
        id: "bali-maldivas-taxas-locais",
        category: "beach_and_marine_tax",
        severity: "mandatory",
        title: "Taxas Turísticas Locais (Bali Levy / e-VOA / Maldivas Green Tax & IMUGA)",
        summary: "Bali cobra taxa ambiental (IDR 150.000) + e-VOA; Maldivas exigem formulário IMUGA + Green Tax no resort.",
        detailedNotice:
          "Na Indonésia (Bali) há taxa turística de IDR 150.000 (Love Bali) e visto e-VOA (IDR 500.000). Nas Maldivas há o formulário gratuito IMUGA (96h antes) e Green Tax (USD 6 a 12 por pessoa/noite) na hospedagem.",
        approximateEstimateText: "Bali ~USD 42 total | Maldivas Green Tax USD 6–12/noite",
        paymentTiming: "prior_online",
        officialSource: "Love Bali / Immigration Indonesia / Maldives Immigration",
        actionTip: "Inclua no briefing pré-embarque os links oficiais do IMUGA (Maldivas) ou Love Bali + e-VOA (Indonésia).",
      },
    ],
  },
  {
    id: "africa_do_sul_dest",
    name: "África do Sul (Cidade do Cabo, Joanesburgo, Kruger)",
    keywords: ["africa do sul", "áfrica do sul", "cidade do cabo", "cape town", "joanesburgo", "johannesburg", "kruger", "cpt", "jnb"],
    requirements: [
      {
        id: "za-civp-passaporte",
        category: "health_vaccine",
        severity: "mandatory",
        title: "CIVP Febre Amarela + Passaporte com 2 Páginas em Branco",
        summary: "Certificado Internacional de Febre Amarela obrigatório e passaporte válido por 30 dias após o retorno.",
        detailedNotice:
          "A companhia aérea exige o CIVP ainda no check-in no Brasil. O passaporte precisa obrigatoriamente ter no mínimo 2 páginas em branco frente e verso para carimbos.",
        approximateEstimateText: "Gratuito (CIVP via Meu SUS Digital)",
        paymentTiming: "airline_checkin",
        officialSource: "Department of Home Affairs (South Africa)",
        actionTip: "Confira se há 2 páginas totalmente em branco no passaporte e o CIVP emitido.",
      },
    ],
  },
  {
    id: "america_central_hub",
    name: "Panamá & Costa Rica (Conexões e Ecoturismo)",
    keywords: ["panama", "panamá", "cidade do panama", "costa rica", "san jose costa rica", "pty", "sjo"],
    requirements: [
      {
        id: "centroamerica-civp",
        category: "health_vaccine",
        severity: "mandatory",
        title: "CIVP — Certificado Internacional de Vacina (Febre Amarela)",
        summary: "Exigido para entrada na Costa Rica e Panamá para viajantes procedentes do Brasil.",
        detailedNotice:
          "Passageiros em conexão curta no Aeroporto de Tocumen (PTY) normalmente não passam na imigração, mas se saírem do aeroporto (stopover) ou seguirem para Costa Rica, o CIVP é obrigatório.",
        approximateEstimateText: "Gratuito (Meu SUS Digital / ANVISA)",
        paymentTiming: "airline_checkin",
        officialSource: "Ministerio de Salud de Panamá / Costa Rica",
        actionTip: "Se o pacote tiver stopover no Panamá ou destino Costa Rica, exija o CIVP com 10 dias de antecedência.",
      },
    ],
  },
  {
    id: "cruzeiros_maritimos",
    name: "Cruzeiros Marítimos (Costa, MSC, Royal Caribbean)",
    keywords: ["cruzeiro", "msc", "costa cruzeiros", "royal caribbean", "navio", "transatlantico", "transatlântico"],
    requirements: [
      {
        id: "cruzeiro-taxas-gorjetas",
        category: "airport_tax",
        severity: "mandatory",
        title: "Taxas Portuárias & Quota de Serviço (Gorjetas a Bordo)",
        summary: "Além da tarifa da cabine, há taxas portuárias obrigatórias e taxa de serviço diária por hóspede.",
        detailedNotice:
          "A Quota de Serviço (Service Charge / Gorjeta) costuma ser lançada automaticamente na conta da cabine em USD ou EUR por pessoa/dia (caso não tenha sido pré-paga no pacote).",
        approximateEstimateText: "Aprox. USD 14 a 18 ou EUR 12 por hóspede/dia (se não pré-paga)",
        paymentTiming: "hotel_checkin",
        officialSource: "Armadoras Marítimas (MSC / Costa / Royal)",
        actionTip: "Deixe explícito na proposta se a Quota de Serviço/Gorjeta já está inclusa ou será debitada a bordo, e lembre que cruzeiros para Buenos Aires/Montevidéu exigem RG < 10 anos ou Passaporte.",
      },
    ],
  },
];

/**
 * Detecta regras regulatórias, taxas e exigências aplicáveis para uma string de destino ou lista de tags.
 */
export function detectDestinationRegulatoryRequirements(
  destinationOrTags: string | string[] | Array<{ label?: string; [key: string]: unknown }> | null | undefined,
  stayDays: number = 7,
  paxCount: number = 2
): DestinationRegulatoryReport {
  if (!destinationOrTags) {
    return {
      matchedDestination: null,
      hasMandatoryFees: false,
      hasPassportOrVisaAlerts: false,
      requirements: [],
      totalEstimatedFeesCents: 0,
      disclaimerText: "",
    };
  }

  // Normaliza texto para busca
  let textToScan = "";
  if (typeof destinationOrTags === "string") {
    textToScan = destinationOrTags;
  } else if (Array.isArray(destinationOrTags)) {
    textToScan = destinationOrTags
      .map((item) => (typeof item === "string" ? item : String(item?.label || "")))
      .join(" ");
  }

  const normalized = textToScan
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const matchedRules: DestinationRuleConfig[] = [];

  for (const rule of CANONICAL_DESTINATION_RULES) {
    const isHit = rule.keywords.some((kw) => {
      const normKw = kw
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
      if (!normKw) return false;
      // Códigos IATA/curtos (<= 4 chars) exigem fronteira de palavra para evitar falsos positivos (ex: "fen" em "fenômeno")
      if (normKw.length <= 4 && !normKw.includes(" ")) {
        const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalized);
      }
      return normalized.includes(normKw);
    });

    if (isHit) {
      matchedRules.push(rule);
    }
  }

  if (matchedRules.length === 0) {
    return {
      matchedDestination: null,
      hasMandatoryFees: false,
      hasPassportOrVisaAlerts: false,
      requirements: [],
      totalEstimatedFeesCents: 0,
      disclaimerText: "",
    };
  }

  const primaryRule = matchedRules[0];
  const seenReqIds = new Set<string>();
  const allRequirements: DestinationRegulatoryRequirement[] = [];
  for (const req of matchedRules.flatMap((r) => r.requirements)) {
    if (!seenReqIds.has(req.id)) {
      seenReqIds.add(req.id);
      allRequirements.push(req);
    }
  }

  const hasMandatoryFees = allRequirements.some(
    (req) => req.severity === "mandatory" && req.category !== "visa_and_passport"
  );
  const hasPassportOrVisaAlerts = allRequirements.some(
    (req) => req.category === "visa_and_passport"
  );

  let totalEstimatedFeesCents = 0;
  for (const req of allRequirements) {
    if (req.estimateCentsPerPaxDay) {
      totalEstimatedFeesCents += req.estimateCentsPerPaxDay * paxCount * Math.max(1, stayDays);
    }
    if (req.estimateCentsFixedPerPax) {
      totalEstimatedFeesCents += req.estimateCentsFixedPerPax * paxCount;
    }
  }

  const disclaimerText = formatDestinationTaxesDisclaimer(allRequirements);

  return {
    matchedDestination: primaryRule.name,
    hasMandatoryFees,
    hasPassportOrVisaAlerts,
    requirements: allRequirements,
    totalEstimatedFeesCents,
    disclaimerText,
  };
}

/**
 * Formata um parágrafo claro e acolhedor para proposta, e-mail ou WhatsApp com todas as exigências do destino e escalas.
 */
export function formatDestinationTaxesDisclaimer(requirements: DestinationRegulatoryRequirement[]): string {
  if (requirements.length === 0) return "";

  const lines = [
    "Preparação da Viagem — Documentação e Taxas Locais:",
    ...requirements.map((r) => {
      const originLabel = r.airportIata ? ` (Escala ${r.airportIata})` : "";
      const prefix = r.severity === "mandatory" ? "• Obrigatório" : "• Informativo";
      return `${prefix} — ${r.title}${originLabel}: ${r.summary} (${r.approximateEstimateText}).`;
    }),
    "Nossa equipe acompanha cada prazo com você para que sua viagem seja tranquila do início ao fim.",
  ];

  return lines.join("\n");
}

function normalizeIata(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(clean) ? clean : null;
}

/**
 * Extrai códigos IATA únicos de aeroportos de conexão/escala a partir dos trechos aéreos.
 */
export function extractLayoverAirportsFromFlights(flights?: Array<Record<string, any>> | null): string[] {
  if (!Array.isArray(flights) || flights.length === 0) return [];
  const codes = new Set<string>();

  for (const seg of flights) {
    if (!seg || typeof seg !== "object") continue;

    if (Array.isArray(seg.connection_airports)) {
      for (const c of seg.connection_airports) {
        const iata = normalizeIata(c);
        if (iata) codes.add(iata);
      }
    }

    if (Array.isArray(seg.connections)) {
      for (const c of seg.connections) {
        const iata = normalizeIata(c);
        if (iata) codes.add(iata);
      }
    } else if (typeof seg.connections === "string") {
      for (const part of seg.connections.split(/[\s,;/|]+/)) {
        const iata = normalizeIata(part);
        if (iata) codes.add(iata);
      }
    }

    if (Array.isArray(seg.connection_details)) {
      for (const detail of seg.connection_details) {
        const iata = normalizeIata(detail?.iata);
        if (iata) codes.add(iata);
      }
    }

    if (Array.isArray(seg.legs) && seg.legs.length > 1) {
      for (let i = 0; i < seg.legs.length - 1; i++) {
        const legDest = normalizeIata(seg.legs[i]?.destination_iata || seg.legs[i]?.destination);
        if (legDest) codes.add(legDest);
      }
    }
  }

  return Array.from(codes);
}

function resolveDueDaysBefore(req: DestinationRegulatoryRequirement): number {
  if (typeof req.dueDaysBeforeDeparture === "number") return req.dueDaysBeforeDeparture;
  if (req.category === "health_vaccine") return 10;
  if (req.category === "visa_and_passport") return 30;
  if (req.paymentTiming === "prior_online") return 3;
  if (req.paymentTiming === "agency_voucher") return 5;
  return 0;
}

function computeDeadlineIsoDate(departureDate: string | null | undefined, daysBefore: number): string | null {
  if (!departureDate) return null;
  const clean = String(departureDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const dt = new Date(`${clean}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  dt.setUTCDate(dt.getUTCDate() - Math.max(0, daysBefore));
  return dt.toISOString().slice(0, 10);
}

export interface RegulatoryPassengerProfile {
  birth_date?: string | null;
  nationality?: string | null;
  document_type?: string | null;
}

function computePassengerAgeAtDate(birthDate?: string | null, refDate?: string | null): number | null {
  if (!birthDate) return null;
  const cleanBirth = String(birthDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanBirth)) return null;
  const b = new Date(`${cleanBirth}T12:00:00Z`);
  if (Number.isNaN(b.getTime())) return null;
  const ref = refDate && /^\d{4}-\d{2}-\d{2}$/.test(String(refDate).slice(0, 10))
    ? new Date(`${String(refDate).slice(0, 10)}T12:00:00Z`)
    : new Date();
  let age = ref.getUTCFullYear() - b.getUTCFullYear();
  const m = ref.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getUTCDate() < b.getUTCDate())) {
    age--;
  }
  return age;
}

/**
 * Detecta requisitos regulatórios do destino E taxas/avisos de trânsito dos aeroportos de escala (ex: Lima LIM TUUA)
 * e perfil dos passageiros (menores de 18 anos, estrangeiros, isenções por idade),
 * calculando prazos sugeridos a partir da data de embarque.
 */
export function detectTripRegulatoryRequirements(params: {
  destination: string | string[] | Array<{ label?: string; [key: string]: unknown }> | null | undefined;
  destinationCountry?: string | null;
  flights?: Array<Record<string, any>> | null;
  stayDays?: number;
  paxCount?: number;
  departureDate?: string | null;
  passengers?: RegulatoryPassengerProfile[] | null;
  hasMinor?: boolean;
  hasForeigner?: boolean;
}): DestinationRegulatoryReport {
  const stayDays = params.stayDays ?? 7;
  const paxCount = params.paxCount ?? 2;
  let baseReport = detectDestinationRegulatoryRequirements(params.destination, stayDays, paxCount);
  const destinationCountry = String(params.destinationCountry || "").trim();
  if (!baseReport.matchedDestination && destinationCountry) {
    const countryReport = detectDestinationRegulatoryRequirements(destinationCountry, stayDays, paxCount);
    if (countryReport.matchedDestination) baseReport = countryReport;
  }

  const layoverIatas = extractLayoverAirportsFromFlights(params.flights);
  const layoverRequirements: DestinationRegulatoryRequirement[] = [];
  const matchedLayovers: string[] = [];

  for (const iata of layoverIatas) {
    const profile = getEnrichedAirportProfile(iata);
    if (!profile) continue;

    const relevantFees = (profile.fees_and_taxes || []).filter(
      (f) => f.type === "international_transit" || f.mandatory === true,
    );
    const relevantNotices = (profile.notices || []).filter(
      (n) => n.severity === "warning" && /tuua|taxa|conex|visto|imigra/i.test(`${n.title} ${n.summary}`),
    );

    if (relevantFees.length === 0 && relevantNotices.length === 0) continue;
    matchedLayovers.push(iata);

    relevantFees.forEach((fee, idx) => {
      layoverRequirements.push({
        id: `layover-${iata.toLowerCase()}-fee-${idx + 1}`,
        category: "airport_tax",
        severity: fee.mandatory ? "mandatory" : "warning",
        title: `${fee.title} (${iata})`,
        summary: fee.explanation,
        detailedNotice: `${fee.explanation}${fee.exemptions ? ` Isenções: ${fee.exemptions}` : ""}`,
        approximateEstimateText: fee.amount_description,
        paymentTiming: "airport_departure",
        officialSource: `${profile.name} (${iata})`,
        actionTip: `Conexão via ${profile.city || iata} (${iata}): verifique se a taxa já consta no bilhete aéreo ou oriente o pagamento no aeroporto de conexão.`,
        sourceContext: "layover",
        airportIata: iata,
        dueDaysBeforeDeparture: 0,
      });
    });

    if (relevantFees.length === 0) {
      relevantNotices.forEach((notice, idx) => {
        layoverRequirements.push({
          id: `layover-${iata.toLowerCase()}-notice-${idx + 1}`,
          category: "airport_tax",
          severity: "warning",
          title: `${notice.title} (${iata})`,
          summary: notice.summary,
          detailedNotice: notice.summary,
          approximateEstimateText: "Verificar no bilhete / balcão da conexão",
          paymentTiming: "airport_departure",
          officialSource: `${profile.name} (${iata})`,
          actionTip: `Escala em ${iata}: confirme com o cliente antes do embarque.`,
          sourceContext: "layover",
          airportIata: iata,
          dueDaysBeforeDeparture: 0,
        });
      });
    }
  }

  const paxList = Array.isArray(params.passengers) ? params.passengers : [];
  let hasMinor = Boolean(params.hasMinor);
  let hasForeigner = Boolean(params.hasForeigner);
  let hasAgeExemptionJeri = false;

  for (const pax of paxList) {
    const age = computePassengerAgeAtDate(pax?.birth_date, params.departureDate);
    if (age !== null) {
      if (age < 18) hasMinor = true;
      if (age < 12 || age >= 60) hasAgeExemptionJeri = true;
    }
    const nat = (pax?.nationality || "").trim().toLowerCase();
    if (nat && !["br", "bra", "brasil", "brazil", "brasileira", "brasileiro"].includes(nat)) {
      hasForeigner = true;
    }
  }

  const passengerRequirements: DestinationRegulatoryRequirement[] = [];
  if (hasMinor) {
    passengerRequirements.push({
      id: "passenger-minor-authorization",
      category: "visa_and_passport",
      severity: "mandatory",
      title: "Autorização de Viagem para Menor de 18 Anos",
      summary: "Menores desacompanhados ou viajando com apenas um dos responsáveis precisam de autorização formal (CNJ 131 / ECA).",
      detailedNotice:
        "Caso o menor de 18 anos viaje sem ambos os pais/responsáveis legais, é obrigatória autorização com firma reconhecida em cartório (ou via passaporte com autorização expressa para viagens internacionais).",
      approximateEstimateText: "Cartório / Passaporte (sem taxa adicional se constar no passaporte)",
      paymentTiming: "prior_online",
      officialSource: "Conselho Nacional de Justiça (CNJ) / Polícia Federal",
      actionTip: "Confirme se ambos os pais embarcam juntos; caso contrário, solicite a autorização com 15 dias de antecedência.",
      dueDaysBeforeDeparture: 15,
    });
  }
  if (hasForeigner) {
    passengerRequirements.push({
      id: "passenger-foreign-reciprocity",
      category: "visa_and_passport",
      severity: "warning",
      title: "Conferência Consular para Passaporte Estrangeiro",
      summary: "Regras de visto e isenção variam conforme a nacionalidade do passaporte utilizado no embarque.",
      detailedNotice:
        "Verifique previamente junto ao consulado ou TIMATIC se a nacionalidade do viajante exige visto prévio para o destino ou para os países de conexão.",
      approximateEstimateText: "Conforme tabela consular da nacionalidade",
      paymentTiming: "prior_online",
      officialSource: "Embaixada / Consulado / IATA Timatic",
      actionTip: "Solicite foto da página de identificação do passaporte estrangeiro para validação antecipada.",
      dueDaysBeforeDeparture: 20,
    });
  }

  const seenIds = new Set<string>();
  const combined: DestinationRegulatoryRequirement[] = [];
  for (const r of [...baseReport.requirements, ...layoverRequirements, ...passengerRequirements]) {
    if (seenIds.has(r.id)) continue;
    seenIds.add(r.id);
    const dueDays = resolveDueDaysBefore(r);
    const enrichedSummary =
      r.id === "jeri-tts" && hasAgeExemptionJeri
        ? `${r.summary} (Observação: há viajante com isenção legal por faixa etária <12 ou >=60 anos).`
        : r.summary;
    combined.push({
      ...r,
      summary: enrichedSummary,
      sourceContext: r.sourceContext || "destination",
      dueDaysBeforeDeparture: dueDays,
      suggestedDeadlineDate: computeDeadlineIsoDate(params.departureDate, dueDays),
    });
  }

  const hasMandatoryFees = combined.some(
    (req) => req.severity === "mandatory" && req.category !== "visa_and_passport",
  );
  const hasPassportOrVisaAlerts = combined.some(
    (req) => req.category === "visa_and_passport",
  );

  return {
    matchedDestination:
      baseReport.matchedDestination ||
      (matchedLayovers.length > 0 ? `Conexão via ${matchedLayovers.join(", ")}` : null),
    matchedLayoverAirports: matchedLayovers,
    hasMandatoryFees,
    hasPassportOrVisaAlerts,
    requirements: combined,
    totalEstimatedFeesCents: baseReport.totalEstimatedFeesCents,
    disclaimerText: formatDestinationTaxesDisclaimer(combined),
  };
}

export interface PropagatedExtraFeeItem {
  id: string;
  title: string;
  amount_cents: number;
  approximate_text: string;
  due_date: string | null;
  payer: "client" | "agency";
  status: "pending" | "paid";
  category: RegulatoryRequirementCategory;
  payment_timing: PaymentTiming;
  official_url: string | null;
  source_context: "destination" | "layover";
  airport_iata: string | null;
  instructions: string;
}

export interface PropagatedProcedureItem {
  id: string;
  title: string;
  deadline: string | null;
  official_url: string | null;
  instructions: string;
  status: "pendente" | "em_analise" | "concluido";
  proof_url: string | null;
  source_context: "destination" | "layover";
  airport_iata: string | null;
}

export interface PropagatedChecklistItem {
  id: string;
  text: string;
  done: boolean;
  category: "taxa" | "documento" | "escala";
  due_days_before: number;
  suggested_deadline: string | null;
  official_url: string | null;
}

export interface RegulatoryItemOverride {
  courtesyByAgency?: boolean;
  hidden?: boolean;
  customNote?: string;
}

export type RegulatoryOverrideMap = Record<string, RegulatoryItemOverride>;

export interface UnifiedTripRequirement extends DestinationRegulatoryRequirement {
  courtesyByAgency?: boolean;
  customNote?: string;
}

export interface TripConnectionAlert {
  severity: "critical" | "warning";
  message: string;
}

export interface UnifiedTripIntelligenceResult {
  report: DestinationRegulatoryReport;
  requirements: UnifiedTripRequirement[];
  flightConnectionAlerts: TripConnectionAlert[];
  hotelDeadlineAlerts: HotelDeadlineAlert[];
  whatsappSummary: string;
  contractClauseText: string;
}

/**
 * Converte um relatório regulatório em estruturas prontas para:
 * - portal_content.extra_fees (App / Minha Viagem)
 * - portal_content.required_procedures (App / Minha Viagem)
 * - checklistItems (CRM Lead Dossier & Embarque)
 */
export function buildRegulatoryPropagationPayload(
  report: DestinationRegulatoryReport,
  options?: {
    paxCount?: number;
    stayDays?: number;
    departureDate?: string | null;
    overrides?: RegulatoryOverrideMap | null;
  },
): {
  extraFees: PropagatedExtraFeeItem[];
  requiredProcedures: PropagatedProcedureItem[];
  checklistItems: PropagatedChecklistItem[];
} {
  const paxCount = Math.max(1, options?.paxCount ?? 2);
  const stayDays = Math.max(1, options?.stayDays ?? 7);
  const overrides = options?.overrides || {};
  const extraFees: PropagatedExtraFeeItem[] = [];
  const requiredProcedures: PropagatedProcedureItem[] = [];
  const checklistItems: PropagatedChecklistItem[] = [];

  for (const req of report.requirements) {
    const ov = overrides[req.id];
    if (ov?.hidden) continue;

    const dueDays = resolveDueDaysBefore(req);
    const deadline = req.suggestedDeadlineDate ?? computeDeadlineIsoDate(options?.departureDate, dueDays);
    const isCourtesy = Boolean(ov?.courtesyByAgency);

    const isFeeCategory =
      req.category === "environmental_tax" ||
      req.category === "beach_and_marine_tax" ||
      req.category === "airport_tax" ||
      req.category === "resort_fee" ||
      req.category === "park_admission";

    if (isFeeCategory) {
      const computedCents = req.estimateCentsPerPaxDay
        ? req.estimateCentsPerPaxDay * paxCount * stayDays
        : req.estimateCentsFixedPerPax
          ? req.estimateCentsFixedPerPax * paxCount
          : 0;

      extraFees.push({
        id: `reg-fee-${req.id}`,
        title: req.title,
        amount_cents: computedCents,
        approximate_text: isCourtesy ? "Cortesia / Incluso pela Agência" : req.approximateEstimateText,
        due_date: deadline,
        payer: isCourtesy || req.paymentTiming === "agency_voucher" ? "agency" : "client",
        status: isCourtesy ? "paid" : "pending",
        category: req.category,
        payment_timing: req.paymentTiming,
        official_url: req.externalUrl || null,
        source_context: req.sourceContext || "destination",
        airport_iata: req.airportIata || null,
        instructions: ov?.customNote ? `${req.detailedNotice}\nObs: ${ov.customNote}` : req.detailedNotice,
      });
    }

    const isProcedure =
      req.category === "voucher_mandatory" ||
      req.category === "visa_and_passport" ||
      req.category === "health_and_insurance" ||
      req.category === "health_vaccine" ||
      req.paymentTiming === "prior_online";

    if (isProcedure) {
      requiredProcedures.push({
        id: `reg-proc-${req.id}`,
        title: req.title,
        deadline,
        official_url: req.externalUrl || null,
        instructions: ov?.customNote
          ? `${req.summary} (${req.approximateEstimateText}) — Obs: ${ov.customNote}`
          : `${req.summary} (${req.approximateEstimateText})`,
        status: isCourtesy ? "concluido" : "pendente",
        proof_url: null,
        source_context: req.sourceContext || "destination",
        airport_iata: req.airportIata || null,
      });
    }

    const deadlineSuffix = deadline ? ` (Prazo: ${deadline})` : "";
    const airportPrefix = req.airportIata ? `[Escala ${req.airportIata}] ` : "";
    const courtesyTag = isCourtesy ? " [Cortesia Agência]" : "";
    checklistItems.push({
      id: `reg-chk-${req.id}`,
      text: `${airportPrefix}${req.title} — ${req.approximateEstimateText}${deadlineSuffix}${courtesyTag}`,
      done: isCourtesy,
      category: req.sourceContext === "layover" ? "escala" : isFeeCategory ? "taxa" : "documento",
      due_days_before: dueDays,
      suggested_deadline: deadline,
      official_url: req.externalUrl || null,
    });
  }

  return { extraFees, requiredProcedures, checklistItems };
}

/**
 * Cérebro Único de Viagens (SSOT): consolida requisitos do destino, escalas,
 * perfil de passageiros, alertas de conexão aérea e prazos de cancelamento hoteleiro.
 */
export function buildUnifiedTripIntelligence(params: {
  destination: string | string[] | Array<{ label?: string; [key: string]: unknown }> | null | undefined;
  flights?: Array<Record<string, any>> | null;
  hotels?: Array<Record<string, any>> | null;
  stayDays?: number;
  paxCount?: number;
  departureDate?: string | null;
  returnDate?: string | null;
  passengers?: RegulatoryPassengerProfile[] | null;
  hasMinor?: boolean;
  hasForeigner?: boolean;
  overrides?: RegulatoryOverrideMap | null;
  customNote?: string | null;
}): UnifiedTripIntelligenceResult {
  const stayDays =
    params.stayDays ??
    (params.departureDate && params.returnDate
      ? Math.max(
          1,
          Math.round(
            (new Date(params.returnDate).getTime() - new Date(params.departureDate).getTime()) /
              (1000 * 60 * 60 * 24),
          ),
        )
      : 7);

  const rawReport = detectTripRegulatoryRequirements({
    destination: params.destination,
    flights: params.flights,
    stayDays,
    paxCount: params.paxCount ?? 2,
    departureDate: params.departureDate,
    passengers: params.passengers,
    hasMinor: params.hasMinor,
    hasForeigner: params.hasForeigner,
  });

  const overrides = params.overrides || {};
  const requirements: UnifiedTripRequirement[] = rawReport.requirements
    .filter((r) => !overrides[r.id]?.hidden)
    .map((r) => ({
      ...r,
      courtesyByAgency: Boolean(overrides[r.id]?.courtesyByAgency),
      customNote: overrides[r.id]?.customNote,
      ...(overrides[r.id]?.courtesyByAgency
        ? { approximateEstimateText: "Cortesia / Incluso pela Agência" }
        : {}),
    }));

  // Alertas de conexão aérea (flight-connections.ts)
  const flightConnectionAlerts: TripConnectionAlert[] = [];
  if (Array.isArray(params.flights) && params.flights.length > 1) {
    const normalizedSegments: FlightConnectionSegmentLike[] = params.flights
      .filter((f) => f && (f.origin_iata || f.origin) && (f.destination_iata || f.destination) && f.departure_time && f.arrival_time)
      .map((f) => ({
        origin: String(f.origin_iata || f.origin).slice(0, 3).toUpperCase(),
        destination: String(f.destination_iata || f.destination).slice(0, 3).toUpperCase(),
        departure_time: String(f.departure_time),
        arrival_time: String(f.arrival_time),
        departure_date: f.departure_date ? String(f.departure_date) : undefined,
        arrival_date: f.arrival_date ? String(f.arrival_date) : undefined,
      }));
    for (let i = 0; i < normalizedSegments.length - 1; i++) {
      const warn = getConnectionWarning(normalizedSegments[i], normalizedSegments[i + 1]);
      if (warn) {
        flightConnectionAlerts.push({
          severity: warn.type === "negative" ? "critical" : "warning",
          message: warn.message,
        });
      }
    }
  }

  // Sentinela de cancelamento de hotel (hotel-deadline-sentinel.ts)
  const hotelDeadlineInputs: HotelReservationDeadlineInput[] = (Array.isArray(params.hotels) ? params.hotels : [])
    .filter((h) => h && h.free_cancellation_until)
    .map((h, idx) => ({
      reservationId: String(h.id || `hotel-${idx + 1}`),
      hotelName: String(h.name || h.hotel_name || "Hospedagem"),
      locatorOrBookingRef: String(h.locator || h.booking_ref || "N/D"),
      guestName: String(h.guest_name || "Titular"),
      checkInDate: String(h.check_in || params.departureDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
      freeCancellationUntil: String(h.free_cancellation_until),
      totalAmountCents: Number(h.total_cents || 0),
    }));
  const hotelDeadlineAlerts =
    hotelDeadlineInputs.length > 0 ? auditHotelCancellationDeadlines(hotelDeadlineInputs).alerts : [];

  const whatsappLines: string[] = [];
  if (requirements.length > 0) {
    whatsappLines.push("Documentos, Vistos e Taxas Locais (não inclusos no pacote):");
    for (const req of requirements) {
      const escala = req.airportIata ? ` (Escala ${req.airportIata})` : "";
      const prazo = req.suggestedDeadlineDate ? ` · Prazo: ${req.suggestedDeadlineDate}` : "";
      whatsappLines.push(`• ${req.title}${escala}: ${req.approximateEstimateText}${prazo}`);
    }
    if (params.customNote?.trim()) {
      whatsappLines.push(`Obs. do Consultor: ${params.customNote.trim()}`);
    }
  }

  const contractLines: string[] = [];
  if (requirements.length > 0) {
    contractLines.push(
      "O CONTRATANTE declara ciência prévia quanto às taxas governamentais/aeroportuárias locais e exigências documentais aplicáveis ao roteiro, as quais não compõem o preço do pacote salvo indicação expressa de cortesia:",
    );
    for (const req of requirements) {
      const escala = req.airportIata ? ` [Conexão ${req.airportIata}]` : "";
      const prazo = req.suggestedDeadlineDate ? ` (Prazo sugerido: ${req.suggestedDeadlineDate})` : "";
      contractLines.push(`- ${req.title}${escala}: ${req.summary} Estimativa: ${req.approximateEstimateText}${prazo}.`);
    }
  }

  return {
    report: {
      ...rawReport,
      requirements,
    },
    requirements,
    flightConnectionAlerts,
    hotelDeadlineAlerts,
    whatsappSummary: whatsappLines.join("\n"),
    contractClauseText: contractLines.join("\n"),
  };
}
