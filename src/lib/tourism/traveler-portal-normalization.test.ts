import { describe, expect, it } from "vitest";
import {
  calculateNightsCount,
  computeTripCountdown,
  formatPortalDateBr,
  normalizePortalFlights,
  normalizePortalHotels,
  normalizePortalTips,
  resolveRealTripHeroCover,
  resolveTripTravelScope,
} from "./traveler-portal-normalization";

describe("traveler-portal-normalization", () => {
  it("formats civil ISO dates without timezone off-by-one shift", () => {
    expect(formatPortalDateBr("2027-06-07")).toBe("07/06/2027");
    expect(formatPortalDateBr("2027-06-12")).toBe("12/06/2027");
    expect(calculateNightsCount("2027-06-07", "2027-06-12")).toBe(5);
  });

  it("classifies outbound/inbound flights and resolves origin/destination from all field schemas", () => {
    const rawFlights = [
      {
        airline: "Latam",
        flight_number: "3718",
        origin: "GRU",
        destination: "SSA",
        departure_time: "13:05",
        arrival_time: "16:45",
        baggage: "1x 10kg mão + 1x 23kg despachada",
      },
      {
        airline: "Latam",
        flight_number: "3418",
        origin: "SSA",
        destination: "GRU",
        departure_time: "21:20",
        arrival_time: "22:55",
        handBaggageKg: 10,
        checkedBaggageCount: 1,
      },
    ];

    const normalized = normalizePortalFlights(rawFlights, [
      { item_type: "flight", locator_code: "XYZ789" },
    ]);

    expect(normalized.outbound).toHaveLength(1);
    expect(normalized.inbound).toHaveLength(1);
    expect(normalized.outbound[0].originCode).toBe("GRU");
    expect(normalized.outbound[0].destinationCode).toBe("SSA");
    expect(normalized.outbound[0].baggageSummary).toBe("1x 10kg mão + 1x 23kg despachada");
    expect(normalized.inbound[0].direction).toBe("volta");
    expect(normalized.inbound[0].directionLabel).toBe("Voo de Volta");
    expect(normalized.inbound[0].baggageSummary).toBe("Mão (10kg) + 1x despachada (23kg)");
    expect(normalized.primaryPnr).toBe("XYZ789");
  });

  it("avoids broken '(kg)' baggage strings when baggage fields are null", () => {
    const normalized = normalizePortalFlights([
      {
        airline: "Latam",
        flightNumber: "3346",
        departure_airport: "CGH",
        arrival_airport: "SSA",
        handBaggageKg: null,
        checkedBaggageCount: null,
      },
    ]);

    expect(normalized.items[0].originCode).toBe("CGH");
    expect(normalized.items[0].baggageSummary).toBe("Franquia conforme bilhete aéreo");
    expect(normalized.items[0].baggageSummary).not.toContain("(kg)");
  });

  it("normalizes hotels with formatted BR dates, nights count, and real photos", () => {
    const hotels = normalizePortalHotels(
      [
        {
          hotel_name: "Gran Hotel Stella Maris",
          city: "Salvador",
          check_in: "2027-06-07",
          check_out: "2027-06-12",
          room_type: "Standard Nacional",
          meal_plan: "Pensão Completa",
          featured_image_url: "https://cdn.waesy.com.br/stella-maris.jpg",
        },
      ],
      "2027-06-07",
      "2027-06-12",
      [{ item_type: "hotel", locator_code: "14499882" }],
    );

    expect(hotels).toHaveLength(1);
    expect(hotels[0].checkInBr).toBe("07/06/2027");
    expect(hotels[0].checkOutBr).toBe("12/06/2027");
    expect(hotels[0].nights).toBe(5);
    expect(hotels[0].confirmationId).toBe("14499882");
    expect(hotels[0].images).toEqual(["https://cdn.waesy.com.br/stella-maris.jpg"]);
  });

  it("normalizes both string and object portal_tips safely", () => {
    const tips = normalizePortalTips([
      "Leve protetor solar e roupas leves",
      { id: "t2", title: "Pelourinho", description: "Visite no final da tarde", category: "cultura" },
    ]);

    expect(tips).toHaveLength(2);
    expect(tips[0].description).toBe("Leve protetor solar e roupas leves");
    expect(tips[1].title).toBe("Pelourinho");
    expect(tips[1].category).toBe("cultura");
  });

  it("resolves real hero cover without fake stock fallback and computes countdown", () => {
    const cover = resolveRealTripHeroCover(
      { cover_image_url: null },
      [
        {
          id: "h1",
          name: "Hotel",
          city: "Salvador",
          address: "",
          confirmationId: "",
          checkInRaw: null,
          checkOutRaw: null,
          checkInBr: "A definir",
          checkOutBr: "A definir",
          nights: null,
          roomType: null,
          mealPlan: null,
          checkInTime: null,
          checkOutTime: null,
          phone: null,
          images: ["https://cdn.waesy.com.br/hotel.jpg"],
          media: [],
          raw: {},
        },
      ],
      [],
    );
    expect(cover).toBe("https://cdn.waesy.com.br/hotel.jpg");
    expect(resolveRealTripHeroCover({ cover_image_url: null }, [], [])).toBeNull();

    const upcoming = computeTripCountdown("2027-06-07", "2027-06-12", new Date("2027-06-02T15:00:00Z"));
    expect(upcoming.status).toBe("upcoming");
    expect(upcoming.daysUntilDeparture).toBe(5);
    expect(upcoming.shortLabel).toBe("Em 5 dias");
  });

  it("detects national vs international travel scope accurately", () => {
    expect(
      resolveTripTravelScope({
        destinationCity: "Salvador",
        title: "Salvador · Gran Hotel Stella Maris",
      }),
    ).toBe("national");

    expect(
      resolveTripTravelScope({
        destinationCity: "Orlando",
        title: "Disney Orlando",
      }),
    ).toBe("international");

    expect(
      resolveTripTravelScope({
        destinationCity: "Lisboa",
        destinationCountry: "Portugal",
      }),
    ).toBe("international");

    expect(
      resolveTripTravelScope({
        destinationCity: "Foz do Iguaçu",
        destinationCountry: "Brasil",
      }),
    ).toBe("national");
  });
});
