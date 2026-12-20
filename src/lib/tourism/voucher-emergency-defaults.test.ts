import { describe, expect, it } from "vitest";
import {
  buildUnifiedEmergencyGroups,
  classifyVoucherFlights,
  DEFAULT_LOCAL_EMERGENCY_NUMBERS,
} from "./voucher-emergency-defaults";
import { calculateTripCancellationPenalties } from "@/lib/travel/cancellation-penalty-calculator";

describe("classifyVoucherFlights", () => {
  it("classifica voos de ida e volta separadamente", () => {
    const res = classifyVoucherFlights([
      { origin: "GRU", destination: "SSA", airline: "LATAM", flight_number: "LA3000", direction: "ida" },
      { origin: "SSA", destination: "GRU", airline: "LATAM", flight_number: "LA3001", direction: "volta" },
    ]);

    expect(res.outbound).toHaveLength(1);
    expect(res.inbound).toHaveLength(1);
    expect(res.outbound[0].directionLabel).toBe("Voo de Ida");
    expect(res.inbound[0].directionLabel).toBe("Voo de Volta");
  });

  it("infere ida e volta automaticamente quando direction não vem preenchido", () => {
    const res = classifyVoucherFlights([
      { origin: "XAP", destination: "GRU", airline: "GOL" },
      { origin: "GRU", destination: "XAP", airline: "GOL" },
    ]);

    expect(res.items[0].direction).toBe("ida");
    expect(res.items[1].direction).toBe("volta");
  });

  it("classifica conexões na mesma jornada como Ida/Volta · Conexão (nunca Voo de Volta no 2º trecho da ida)", () => {
    const res = classifyVoucherFlights([
      { origin: "XAP", destination: "GRU", date: "2027-06-07", departure_time: "13:05", arrival_time: "14:45", airline: "Latam", flight_number: "3719" },
      { origin: "GRU", destination: "SSA", date: "2027-06-07", departure_time: "16:30", arrival_time: "18:50", airline: "Latam", flight_number: "3346" },
      { origin: "SSA", destination: "GRU", date: "2027-06-14", departure_time: "10:00", arrival_time: "12:20", airline: "Latam", flight_number: "3355" },
      { origin: "GRU", destination: "XAP", date: "2027-06-14", departure_time: "14:00", arrival_time: "15:30", airline: "Latam", flight_number: "3720" },
    ]);

    expect(res.items.map((i) => i.direction)).toEqual(["ida", "ida", "volta", "volta"]);
    expect(res.items.map((i) => i.directionLabel)).toEqual([
      "Voo de Ida",
      "Voo de Ida · Conexão",
      "Voo de Volta",
      "Voo de Volta · Conexão",
    ]);
    expect(res.outbound).toHaveLength(2);
    expect(res.inbound).toHaveLength(2);
    expect(res.other).toHaveLength(0);
  });
});

describe("buildUnifiedEmergencyGroups", () => {
  it("sempre inclui nossos contatos (agência/seguro) e números locais de emergência", () => {
    const groups = buildUnifiedEmergencyGroups({
      agencyName: "Excelência Tour",
      agencyPhone: "(49) 99999-0000",
      insuranceProvider: "Assist Card",
      insurancePhone: "0800 123 4567",
      portalLocalContacts: [
        { name: "Receptivo Salvador", role: "Guia Local", phone: "(71) 98888-1111" },
      ],
    });

    expect(groups.agencyContacts).toHaveLength(2);
    expect(groups.agencyContacts[0].name).toBe("Excelência Tour");
    expect(groups.agencyContacts[1].name).toBe("Assist Card");

    const localPhones = groups.localContacts.map((c) => c.phone);
    expect(localPhones).toContain("(71) 98888-1111");
    for (const preset of DEFAULT_LOCAL_EMERGENCY_NUMBERS) {
      expect(localPhones).toContain(preset.phone);
    }
  });

  it("deduplica contatos locais repetidos", () => {
    const groups = buildUnifiedEmergencyGroups({
      studioLocalContacts: [{ name: "SAMU Local", phone: "192", category: "Saúde" }],
    });

    const samuEntries = groups.localContacts.filter((c) => c.phone === "192");
    expect(samuEntries).toHaveLength(1);
  });
});

describe("calculateTripCancellationPenalties", () => {
  it("aceita timestamps timestamptz do Supabase com offset +00:00 e microssegundos em issuedAt", () => {
    const res = calculateTripCancellationPenalties({
      totalPackageCents: 2264963,
      issuedAt: "2026-12-13T18:10:25.123456+00:00",
      requestedAt: "2026-12-13T19:00:00.000Z",
      departureDate: "2027-06-06",
    });

    expect(res.totalPackageCents).toBe(2264963);
  });
});
