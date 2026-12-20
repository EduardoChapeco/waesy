import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  filterScopedTravelServices,
  groupTravelersByFamilyOrRoom,
  resolveViewerFamilyScope,
} from "./traveler-family-scoping";
import { VoucherWebShowcase } from "@/components/tourism/vouchers/VoucherWebShowcase";

describe("Traveler Family/Room Grouping, Child/Pet Linking & Service Scoping", () => {
  const samplePassengers = [
    { name: "JOCIANE ANGÉLICA DE LASARI", document: "061.645.059-17", is_lead: true, room_number: 1, email: "jociane@teste.com" },
    { name: "GELSON BAZZO", document: "029.308.619-24", is_lead: true, room_number: 1 },
    { name: "MATTEO DE LASARI BAZZO", document: "167.579.539-86", is_lead: true, age: 7, age_category: "Criança" },
    { name: "JURANDIR CARLOS BISON", document: "048.611.269-16", is_lead: true, room_number: 2, email: "jurandir@teste.com" },
    { name: "MARLENE INES DUMMEL BISON", document: "082.228.119-83", is_lead: true, room_number: 2 },
    { name: "SANTO DE LASARI", document: "346.357.269-91", is_lead: true, room_number: 3 },
    { name: "IRENE BATISTEL MARCON DE LASARI", document: "987.502.919-04", is_lead: true, room_number: 3 },
  ];

  it("garante apenas 1 titular por quarto/família e vincula criança ao responsável e quarto correto", () => {
    const groups = groupTravelersByFamilyOrRoom(samplePassengers);
    expect(groups.length).toBe(3);

    // Quarto 1 (Bazzo): Jociane Titular, Gelson Acompanhante, Matteo Criança com Responsável Jociane
    const q1 = groups.find((g) => g.roomNumber === 1)!;
    expect(q1.members.filter((m) => m.isLead)).toHaveLength(1);
    expect(q1.members[0].role).toBe("titular");
    expect(q1.members[1].role).toBe("acompanhante");
    const matteo = q1.members.find((m) => m.name.includes("MATTEO"))!;
    expect(matteo.role).toBe("crianca");
    expect(matteo.guardianName).toBe("JOCIANE ANGÉLICA DE LASARI");

    // Quarto 2 (Bison): exatamente 1 Titular
    const q2 = groups.find((g) => g.roomNumber === 2)!;
    expect(q2.members.filter((m) => m.isLead)).toHaveLength(1);
  });

  it("filtra passeios e traslados exclusivos de outro quarto para o viajante logado", () => {
    const scope = resolveViewerFamilyScope({
      passengers: samplePassengers,
      viewerEmail: "jurandir@teste.com",
    });
    expect(scope?.roomNumber).toBe(2);

    const tours = [
      { title: "City Tour Coletivo" },
      { title: "Jantar Romântico Casal Qto 1", assigned_room_numbers: [1] },
      { title: "Passeio Exclusivo Bison", assigned_passenger_names: ["JURANDIR CARLOS BISON"] },
    ];
    const visibleForJurandir = filterScopedTravelServices(tours, scope);
    expect(visibleForJurandir.map((t) => t.title)).toEqual([
      "City Tour Coletivo",
      "Passeio Exclusivo Bison",
    ]);
  });

  it("renderiza VoucherWebShowcase sem 'Viajantes Titulares', com grupos familiares e alternador Cards/Lista", () => {
    const html = renderToStaticMarkup(
      createElement(VoucherWebShowcase, {
        voucher: {
          voucher_code: "VCH-001",
          passengers: samplePassengers,
          flights: [],
          hotels: [],
          transfers: [],
          tours: [],
        },
        trip: { id: "trip-1", destination_city: "Maceió" },
      }),
    );

    expect(html).not.toContain("Viajantes Titulares");
    expect(html).toContain("Viajantes &amp; Grupos Familiares");
    expect(html).toContain("Visualizar em cards");
    expect(html).toContain("Visualizar em lista");
    expect(html).toContain("Criança");
    expect(html).toContain("Resp.: JOCIANE ANGÉLICA DE LASARI");
  });
});
