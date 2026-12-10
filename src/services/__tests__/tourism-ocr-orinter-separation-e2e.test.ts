import { describe, expect, it } from "vitest";
import { extractOperatorQuoteDeterministically } from "@/lib/tourism/quote-ocr-normalizer";
import { buildDefaultWebPageConfig } from "@/lib/tourism/proposal-normalization";
import { reconcileFlightDates } from "@/lib/travel/trip-dates";

const ORINTER_SAMPLE_TEXT = `
RESUMO DA VIAGEM
Orçamento: Reservas ainda não efetivadas**
ID:14454850
AGÊNCIA: EXCELÊNCIA TOUR - CHAPECÓ
EVELLYN DOS SANTOS
Tarifa R$ 31.157,67
Taxas R$ 1.849,35
Impostos R$ 558,84
Total com taxas e imp. R$ 33.565,86 *

HOTEL
LIVE AQUA PUNTA CANA
Endereço: Carretera Uvero Alto 23000 Uvero Alto - 23000, Uvero Alto DO - Cep: 23000 - Uvero Alto DO
CHECK-IN: 13/02/2027
CHECK-OUT: 18/02/2027
ADULTOS: 2
CRIANÇAS: 0
Nº NOITES: 5
Nº REGIME: All Inclusive
CATEGORIA: Junior Suite Pool View

AÉREO
IDA 2 Adultos sem bagagem Sex 12/02/2027 17:45
Chapeco (XAP) 12/02/27 17:45 São Paulo (GRU) 12/02/27 19:20 ECONÔMICA Cia Aérea: - Latam Voo: 3823
São Paulo (GRU) 13/02/27 03:35 Lima (LIM) 13/02/27 06:45 ECONÔMICA Cia Aérea: - Latam Voo: 8004
Lima (LIM) 13/02/27 08:05 Punta Cana (PUJ) 13/02/27 14:15 ECONÔMICA Cia Aérea: - Latam Voo: 2950
VOLTA 2 Adultos sem bagagem Qui 18/02/2027 18:30
Punta Cana (PUJ) 18/02/27 18:30 Lima (LIM) 18/02/27 22:40 ECONÔMICA Cia Aérea: - Latam Voo: 2461
Lima (LIM) 19/02/27 00:30 São Paulo (GRU) 19/02/27 07:35 ECONÔMICA Cia Aérea: - Latam Voo: 8041
São Paulo (GRU) 19/02/27 15:25 Chapeco (XAP) 19/02/27 17:00 ECONÔMICA Cia Aérea: - Latam Voo: 3822

SERVIÇOS
TRASLADO AEROPORTO PUNTA CANA / HOTEL EM UVERO ALTO / AEROPORTO PUNTA CANA
Não definido - REGULAR
13/02/2027 à 18/02/2027
Idioma do Motorista: espanhol
Permitido 01 mala + 01 bagagem de mão por pessoa.
Observação: Para o traslado de saída, o fornecedor irá informar o horário de pick up somente no local, 24hs após sua chegada. Em caso de qualquer alteração de voo ou de hotel, você deverá informar à Otium através do telefone emergencial WhatsApp +1 809 696-9397 com antecedência mínima de 48h da data do serviço.
AO CHEGAR NO AEROPORTO
O fornecedor Otium International está presente no aeroporto de destino. O tempo de espera no aeroporto é de 40 minutos.
Não inclui: Não inclui o manejo de malas e gorjeta ao motorista.
Duração: Aproximadamente 01 hora cada trecho

INFORMAÇÕES GERAIS
* cambio R$ 5,82 para pagamento da reserva no dia 09/12/2026
Forma de Pagamento:
Cartão de Crédito: Em até 15 parcelas sem juros (Parcela mínima de R$ 80,00)
Boleto Bancário: Em até 15 parcelas sem juros(**)
`;

describe("Orinter OCR & CMS Hydration E2E (ID 14454850)", () => {
  it("extrai as 6 pernas de voo agrupadas em ida e volta sem colapsar conexões", () => {
    const parsed = extractOperatorQuoteDeterministically(ORINTER_SAMPLE_TEXT);
    expect(parsed.flights).toHaveLength(2);

    const ida = parsed.flights?.[0];
    const volta = parsed.flights?.[1];

    expect(ida?.origin_iata).toBe("XAP");
    expect(ida?.destination_iata).toBe("PUJ");
    expect(ida?.departure_date).toBe("2027-02-12");
    expect(ida?.arrival_date).toBe("2027-02-13");
    expect(ida?.legs).toHaveLength(3);
    expect(ida?.connection_airports).toEqual(["GRU", "LIM"]);

    expect(volta?.origin_iata).toBe("PUJ");
    expect(volta?.destination_iata).toBe("XAP");
    expect(volta?.departure_date).toBe("2027-02-18");
    expect(volta?.arrival_date).toBe("2027-02-19");
    expect(volta?.legs).toHaveLength(3);
    expect(volta?.connection_airports).toEqual(["LIM", "GRU"]);

    const reconciled = reconcileFlightDates(parsed.flights || [], {
      start: parsed.travel_start,
      end: parsed.travel_end,
    });
    expect(reconciled.flights[0].arrival_date).toBe("2027-02-13");
    expect(reconciled.flights[1].arrival_date).toBe("2027-02-19");
  });

  it("extrai tarifa, taxas, impostos, câmbio, cartão 15x e observações completas de transfer", () => {
    const parsed = extractOperatorQuoteDeterministically(ORINTER_SAMPLE_TEXT);
    expect(parsed.products_subtotal_cents).toBe(3115767);
    expect(parsed.taxes_cents).toBe(184935);
    expect(parsed.fees_cents).toBe(55884);
    expect(parsed.gross_price_cents).toBe(3356586);
    expect(parsed.exchange_rate).toBe(5.82);
    expect(parsed.exchange_rate_date).toBe("2026-12-09");
    expect(parsed.card_installments).toBe(15);
    expect(parsed.boleto_installments).toBe(15);

    const tr = parsed.transfers?.[0] as any;
    expect(tr).toBeDefined();
    expect(tr.emergency_phone).toContain("809 696-9397");
    expect(tr.duration).toContain("01 hora");
    expect(tr.exclusions).toContain("manejo de malas");
    expect(tr.notes).toContain("Otium");
  });

  it("hidrata buildDefaultWebPageConfig com serviços separados, políticas e pagamento", () => {
    const webPage = buildDefaultWebPageConfig({
      id: "prop-1",
      title: "Punta Cana — Live Aqua",
      destination_city: "Punta Cana",
      tickets: [{ id: "t1", title: "Coco Bongo" }],
      insurances: [{ id: "i1", provider: "Assist Card", plan_name: "AC 60" }],
      car_rentals: [{ id: "c1", company: "Alamo", category: "SUV" }],
      bus_segments: [{ id: "b1", company: "Viação", origin: "A", destination: "B" }],
      policies_config: { hotel_policies: "Check-in 15h", air_policies: "Sem bagagem despachada" },
      faq_items: [{ question: "Inclui transfer?", answer: "Sim, regular." }],
      pricing: {
        currency: "BRL",
        installments_options: [
          { method: "credit_card", installments_count: 15, installment_value_cents: 223772 },
        ],
      },
    });

    const blockTypes = webPage.blocks.map((b) => b.type);
    expect(blockTypes).toContain("tickets");
    expect(blockTypes).toContain("insurances");
    expect(blockTypes).toContain("car_rentals");
    expect(blockTypes).toContain("bus_segments");
    expect(blockTypes).toContain("policies");
    expect(blockTypes).toContain("faq");
    expect(webPage.policies_config?.hotel_policies).toBe("Check-in 15h");
    expect(webPage.payment_display_config?.show_card).toBe(true);
    expect(webPage.payment_display_config?.show_boleto).toBe(false);
  });
});
