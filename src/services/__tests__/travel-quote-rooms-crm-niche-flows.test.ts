import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addTravelRoom,
  removeTravelRoom,
  updateTravelRoomAdults,
  updateTravelRoomChildrenCount,
  updateTravelRoomChildAge,
  formatDetailedRoomsSummary,
  summarizeRoomOccupancies,
  isLargeTravelGroup,
  type GuestRoomOccupancy,
} from "@/components/tourism/tourism-multi-room-picker";
import {
  buildTravelQuoteSondagemChecklist,
  captureAppTravelQuoteToCrm,
} from "@/services/travel-quote-capture.functions";
import { evaluateSondagemChecklist } from "@/lib/ai/niche-agent-engine";
import {
  buildSdrKnownFacts,
  formatSdrKnownFactsBlock,
  hasRepeatedKnownQuestion,
} from "@/lib/atendimento/sdr-known-facts";

function createInMemoryCrmDb(storeId: string) {
  const leads: Array<Record<string, any>> = [];
  const customers: Array<Record<string, any>> = [];
  let seq = 1;

  const makeChain = (table: string) => {
    const state: {
      op: "select" | "insert" | "update";
      payload: any;
      eqFilters: Array<[string, any]>;
      isFilters: Array<[string, any]>;
      orExpr: string | null;
    } = {
      op: "select",
      payload: null,
      eqFilters: [],
      isFilters: [],
      orExpr: null,
    };

    const getTableRows = () => {
      if (table === "stores") return [{ id: storeId, settings: {} }];
      if (table === "leads_crm") return leads;
      if (table === "customers_crm") return customers;
      return [];
    };

    const matches = (row: Record<string, any>) => {
      for (const [k, v] of state.eqFilters) {
        if (row[k] !== v) return false;
      }
      for (const [k, v] of state.isFilters) {
        if (v === null) {
          if (row[k] !== null && row[k] !== undefined) return false;
        } else if (row[k] !== v) {
          return false;
        }
      }
      if (state.orExpr && table === "leads_crm") {
        const digits = String(row.phone_normalized_digits || row.phone || "").replace(/\D/g, "");
        return state.orExpr.includes(digits.slice(-8));
      }
      return true;
    };

    const execute = async (singleMode: "none" | "single" | "maybe") => {
      const rows = getTableRows();
      if (state.op === "insert") {
        const toInsert = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = toInsert.map((item) => {
          const rec = { id: `${table}-${seq++}`, ...item };
          rows.push(rec);
          return rec;
        });
        if (singleMode === "single" || singleMode === "maybe") {
          return { data: inserted[0] || null, error: null };
        }
        return { data: inserted, error: null };
      }

      if (state.op === "update") {
        const updated: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (matches(rows[i])) {
            rows[i] = { ...rows[i], ...state.payload };
            updated.push(rows[i]);
          }
        }
        if (singleMode === "single" || singleMode === "maybe") {
          return { data: updated[0] || null, error: null };
        }
        return { data: updated, error: null };
      }

      const found = rows.filter(matches);
      if (singleMode === "single" || singleMode === "maybe") {
        return { data: found[0] || null, error: null };
      }
      return { data: found, error: null };
    };

    const chain: any = {
      select: () => chain,
      insert: (payload: any) => {
        state.op = "insert";
        state.payload = payload;
        return chain;
      },
      update: (payload: any) => {
        state.op = "update";
        state.payload = payload;
        return chain;
      },
      eq: (k: string, v: any) => {
        state.eqFilters.push([k, v]);
        return chain;
      },
      is: (k: string, v: any) => {
        state.isFilters.push([k, v]);
        return chain;
      },
      not: () => chain,
      in: () => chain,
      ilike: () => chain,
      gte: () => chain,
      lte: () => chain,
      or: (expr: string) => {
        state.orExpr = expr;
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      single: () => execute("single"),
      maybeSingle: () => execute("maybe"),
      then: (resolve: any, reject: any) => execute("none").then(resolve, reject),
    };

    return chain;
  };

  return {
    leads,
    customers,
    db: {
      from: (table: string) => makeChain(table),
      rpc: async () => ({ data: null, error: null }),
    },
  };
}

describe("OTA Multi-Room Distribution, Per-Child Age Binding & Group Mode", () => {
  it("adiciona quartos (+ 1 Quarto), remove a partir do Quarto 2 e vincula idade exata a cada criança do respectivo quarto", () => {
    let rooms: GuestRoomOccupancy[] = [{ adults: 2, childrenAges: [] }];

    // Adiciona 2 quartos extras (Quarto 2 e Quarto 3)
    rooms = addTravelRoom(rooms);
    rooms = addTravelRoom(rooms);
    expect(rooms).toHaveLength(3);

    // Quarto 1: 2 crianças com idades 6 e 2
    rooms = updateTravelRoomChildrenCount(rooms, 0, 1);
    rooms = updateTravelRoomChildrenCount(rooms, 0, 1);
    rooms = updateTravelRoomChildAge(rooms, 0, 0, 6);
    rooms = updateTravelRoomChildAge(rooms, 0, 1, 2);

    // Quarto 2: 1 criança com idade 11 (sem interferir no Quarto 1)
    rooms = updateTravelRoomChildrenCount(rooms, 1, 1);
    rooms = updateTravelRoomChildAge(rooms, 1, 0, 11);

    expect(rooms[0]).toEqual({ adults: 2, childrenAges: [6, 2] });
    expect(rooms[1]).toEqual({ adults: 2, childrenAges: [11] });
    expect(rooms[2]).toEqual({ adults: 2, childrenAges: [] });

    // Remove Quarto 3, mas impede remover Quarto 1 (índice 0)
    rooms = removeTravelRoom(rooms, 2);
    expect(rooms).toHaveLength(2);
    rooms = removeTravelRoom(rooms, 0);
    expect(rooms).toHaveLength(2);

    // Resumo detalhado preserva idades exatas por criança
    const twoRoomFamily: GuestRoomOccupancy[] = [
      { adults: 2, childrenAges: [6, 2] },
      { adults: 2, childrenAges: [] },
    ];
    expect(formatDetailedRoomsSummary(twoRoomFamily)).toBe(
      "2 Quartos · 4 Adultos · 2 Crianças (6, 2 anos)",
    );
    expect(summarizeRoomOccupancies(twoRoomFamily)).toBe(
      "4 adultos, 2 crianças · 2 quartos",
    );
    expect(isLargeTravelGroup(twoRoomFamily)).toBe(false);
  });

  it("ativa automaticamente o modo Grupo / Excursão quando total de viajantes >= 10", () => {
    let rooms: GuestRoomOccupancy[] = [{ adults: 4, childrenAges: [8] }];
    rooms = addTravelRoom(rooms);
    rooms = updateTravelRoomAdults(rooms, 1, 2); // 4 adultos no Quarto 2
    rooms = updateTravelRoomChildrenCount(rooms, 1, 1);
    rooms = updateTravelRoomChildAge(rooms, 1, 0, 5); // total = 4+1+4+1 = 10

    expect(isLargeTravelGroup(rooms)).toBe(true);
    expect(formatDetailedRoomsSummary(rooms)).toContain("2 Quartos · 8 Adultos · 2 Crianças (8, 5 anos)");
  });
});

describe("Bilateral Sync App Oficial -> Kanban (leads_crm + customers_crm) + Sondagem 4 As + WhatsApp AI", () => {
  const storeId = "11111111-1111-4111-8111-111111111111";

  it("salva rooms_distribution, sondagem_checklist, orçamento, regime, motivo e canal App Oficial em leads_crm na criação e atualização", async () => {
    const { db, leads, customers } = createInMemoryCrmDb(storeId);

    const firstCapture = await captureAppTravelQuoteToCrm(db, {
      storeId,
      protocol: "COT-2026-55412",
      originCity: "Chapecó (XAP)",
      destinationCity: "Maceió (MCZ)",
      departureDate: "2026-12-10",
      returnDate: "2026-12-17",
      flexibleDates: true,
      flexibleDuration: "5_7_noites",
      roomOccupancies: [
        { adults: 2, childrenAges: [6, 2] },
        { adults: 2, childrenAges: [] },
      ],
      mealPlan: "All-Inclusive",
      tripReason: "Família",
      estimatedBudgetCents: 1200000,
      contactName: "Eduardo Ramos",
      contactWhatsapp: "(49) 99884-1629",
      originChannel: "App Oficial",
    });

    expect(firstCapture.success).toBe(true);
    expect(firstCapture.createdNewLead).toBe(true);
    expect(leads).toHaveLength(1);
    expect(customers).toHaveLength(1);

    const savedLead = leads[0];
    expect(savedLead.source).toBe("App Oficial");
    expect(savedLead.destination).toBe("Maceió (MCZ)");
    expect(savedLead.pax_adults).toBe(4);
    expect(savedLead.pax_children).toBe(2);
    expect(savedLead.children_ages).toEqual([6, 2]);
    expect(savedLead.estimated_value_cents).toBe(1200000);
    expect(savedLead.room_occupancies).toHaveLength(2);
    expect(savedLead.room_occupancies[0].childrenAges).toEqual([6, 2]);
    expect(savedLead.custom_fields.rooms_distribution).toHaveLength(2);
    expect(savedLead.custom_fields.rooms_distribution[0].childrenAges).toEqual([6, 2]);
    expect(savedLead.custom_fields.meal_plan).toBe("All-Inclusive");
    expect(savedLead.custom_fields.trip_reason).toBe("Família");
    expect(savedLead.sondagem_checklist.aonde.completed).toBe(true);
    expect(savedLead.sondagem_checklist.agenda.completed).toBe(true);
    expect(savedLead.sondagem_checklist.acompanhantes.completed).toBe(true);
    expect(savedLead.sondagem_checklist.alvo.completed).toBe(true);
    expect(savedLead.sondagem_checklist.ambiente.completed).toBe(true);
    expect(savedLead.sondagem_checklist.prazo.completed).toBe(true);
    expect(savedLead.sondagem_checklist.composicao.completed).toBe(true);
    expect(savedLead.sondagem_checklist.orcamento.completed).toBe(true);
    expect(savedLead.sondagem_checklist.canal).toBe("App Oficial");

    // Segunda cotação do mesmo cliente atualiza o card existente preservando rooms_distribution e sondagem_checklist
    const secondCapture = await captureAppTravelQuoteToCrm(db, {
      storeId,
      protocol: "COT-2026-55999",
      originCity: "Chapecó (XAP)",
      destinationCity: "Cancún (CUN)",
      departureDate: "2027-01-15",
      returnDate: "2027-01-22",
      roomOccupancies: [
        { adults: 3, childrenAges: [9] },
        { adults: 2, childrenAges: [4] },
      ],
      mealPlan: "All-Inclusive",
      tripReason: "Família",
      estimatedBudgetCents: 2400000,
      contactName: "Eduardo Ramos",
      contactWhatsapp: "49998841629",
      originChannel: "App Oficial",
    });

    expect(secondCapture.createdNewLead).toBe(false);
    expect(leads).toHaveLength(1);
    expect(leads[0].destination).toBe("Cancún (CUN)");
    expect(leads[0].pax_adults).toBe(5);
    expect(leads[0].children_ages).toEqual([9, 4]);
    expect(leads[0].room_occupancies[0].childrenAges).toEqual([9]);
    expect(leads[0].room_occupancies[1].childrenAges).toEqual([4]);
    expect(leads[0].custom_fields.rooms_distribution[1].childrenAges).toEqual([4]);
  });

  it("Agente IA no WhatsApp lê sondagem_checklist e rooms_distribution sem repetir perguntas já respondidas na cotação", () => {
    const checklist = buildTravelQuoteSondagemChecklist({
      originCity: "Chapecó (XAP)",
      destinationCity: "Maceió (MCZ)",
      departureDate: "2026-12-10",
      returnDate: "2026-12-17",
      roomsDistribution: [
        { roomNumber: 1, roomLabel: "Quarto 1", adults: 2, adultsCount: 2, childrenCount: 2, childrenAges: [6, 2] },
        { roomNumber: 2, roomLabel: "Quarto 2", adults: 2, adultsCount: 2, childrenCount: 0, childrenAges: [] },
      ],
      estimatedBudgetCents: 1200000,
      mealPlan: "All-Inclusive",
      tripReason: "Família",
      originChannel: "App Oficial",
    });

    const sondagem = evaluateSondagemChecklist({
      nicheId: "tourism",
      transcriptText: "Oi, acabei de pedir minha cotação no app!",
      existingChecklist: checklist as any,
    });
    expect(sondagem.completedCount).toBe(4);
    expect(sondagem.completionPct).toBe(100);
    expect(sondagem.nextMissingPillar).toBeNull();

    const facts = buildSdrKnownFacts(
      "Oi, quero ver a proposta!",
      {
        destination: "Maceió (MCZ)",
        travel_start: "2026-12-10",
        travel_end: "2026-12-17",
        estimated_value_cents: 1200000,
        room_occupancies: [
          { adults: 2, childrenAges: [6, 2], roomLabel: "Quarto 1" },
          { adults: 2, childrenAges: [], roomLabel: "Quarto 2" },
        ],
        custom_fields: {
          origin_city: "Chapecó (XAP)",
          rooms_distribution: [
            { adults: 2, childrenAges: [6, 2], roomLabel: "Quarto 1" },
            { adults: 2, childrenAges: [], roomLabel: "Quarto 2" },
          ],
        },
      },
      "tourism",
    );

    expect(facts.adults).toBe(4);
    expect(facts.children).toBe(2);
    expect(facts.childrenAges).toEqual([6, 2]);
    expect(facts.missingFields).toEqual([]);
    const block = formatSdrKnownFactsBlock(facts);
    expect(block).toContain("Quarto 1: 2 adulto(s), 2 criança(s) (6, 2 anos)");
    expect(block).toContain("Quarto 2: 2 adulto(s)");
    expect(block).toContain("Orçamento estimado");

    expect(hasRepeatedKnownQuestion("Quantos adultos e qual a idade das crianças?", facts)).toBe(true);
    expect(hasRepeatedKnownQuestion("Qual o destino da viagem?", facts)).toBe(true);
    expect(hasRepeatedKnownQuestion("Qual o orçamento que vocês pretendem investir?", facts)).toBe(true);
    expect(hasRepeatedKnownQuestion("Prefere hotel pé na areia em Pajuçara ou Ponta Verde?", facts)).toBe(false);
  });
});

describe("Zero Emojis, Zero AI Smell e Fluxos Principais dos 5 Nichos no App Oficial", () => {
  const EMOJI_RX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

  it("erradica emojis, pills decorativos e textos AI-smell no Cotador e no App Oficial", () => {
    const files = [
      "src/components/tourism/travel-quote-modal.tsx",
      "src/components/commerce/dynamic-sections/tourism-quote-hero.tsx",
      "src/components/tourism/tourism-multi-room-picker.tsx",
      "src/components/branded-app/app-sections-renderer.tsx",
      "src/components/branded-app/branded-app-shell.tsx",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(EMOJI_RX.test(content), `Emoji detectado em ${rel}`).toBe(false);
    }

    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/travel-quote-modal.tsx"),
      "utf8",
    );
    const heroSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/commerce/dynamic-sections/tourism-quote-hero.tsx"),
      "utf8",
    );

    expect(modalSrc).not.toContain("Transparência tarifária");
    expect(modalSrc).not.toContain("dos sonhos");
    expect(modalSrc).toContain("estimated_budget_cents");
    expect(modalSrc).toContain("Café da Manhã");
    expect(modalSrc).toContain("Meia Pensão");
    expect(modalSrc).toContain("All-Inclusive");
    expect(modalSrc).toContain("Lua de Mel");
    expect(modalSrc).toContain('origin_channel: "App Oficial"');

    expect(heroSrc).toContain("TourismMultiRoomPicker");
    expect(heroSrc).toContain("estimated_budget_cents");
    expect(heroSrc).toContain("All-Inclusive");
    expect(heroSrc).toContain('origin_channel: "App Oficial"');
  });

  it("valida os fluxos principais dos 5 templates (tourism_cvc, delivery_ifood, events_sympla, services_agenda, ecommerce_retail)", () => {
    const rendererSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/app-sections-renderer.tsx"),
      "utf8",
    );
    const shellSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-shell.tsx"),
      "utf8",
    );

    // tourism_cvc
    expect(rendererSrc).toContain("TourismDynamicSearchPanel");
    expect(rendererSrc).toContain("TourismNavigationDock");
    expect(rendererSrc).toContain("TourismPackageCard");

    // delivery_ifood
    expect(rendererSrc).toContain("DeliveryMenuSection");
    expect(rendererSrc).toContain("Buscar no cardápio...");
    expect(rendererSrc).toContain("forceModifiersModal");
    expect(shellSrc).toContain("ProductModifiersModal");
    expect(shellSrc).toContain("CartSheet");

    // events_sympla
    expect(rendererSrc).toContain("EventsSymplaSection");
    expect(rendererSrc).toContain("Todos os locais");
    expect(rendererSrc).toContain("Todas as datas");
    expect(rendererSrc).toContain("Meus Ingressos QR");

    // services_agenda
    expect(rendererSrc).toContain("ServiceBookingCard");
    expect(shellSrc).toContain("AppServiceBookingSheet");

    // ecommerce_retail
    expect(rendererSrc).toContain("BrandedProductItemCard");
    expect(shellSrc).toContain("AppProductDetailDrawer");
  });

  it("valida fechamento bilateral: LEAD_SOURCES='App Oficial', Dossiê Kanban (quartos + Sondagem 4 As), Copilot select, Agenda->CRM e Top Bar matte", () => {
    const travelDossierTypes = fs.readFileSync(
      path.resolve(process.cwd(), "src/types/travel-dossier.ts"),
      "utf8",
    );
    const comercialSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.comercial.tsx"),
      "utf8",
    );
    const dossierSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/tourism/crm/TourismPipeCardDossier.tsx"),
      "utf8",
    );
    const copilotSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/omnichannel-ai-copilot.server.ts"),
      "utf8",
    );
    const bookingSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/booking.functions.ts"),
      "utf8",
    );
    const editorSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-workspace-editor.tsx"),
      "utf8",
    );

    expect(travelDossierTypes).toContain('"App Oficial"');
    expect(comercialSrc).toContain('"App Oficial"');
    expect(dossierSrc).toContain("Sondagem 4 As");
    expect(dossierSrc).toContain("rooms_distribution");
    expect(dossierSrc).toContain("Grupo / Excursão");
    expect(copilotSrc).toContain("room_occupancies, sondagem_checklist");
    expect(bookingSrc).toContain("ingestOmnichannelLead");
    expect(bookingSrc).toContain('source: "App Oficial"');
    expect(editorSrc).not.toContain("backdrop-blur");
    expect(editorSrc).toContain("beforeunload");
    expect(editorSrc).toContain("Alterações não salvas");
  });
});
