import { describe, expect, it } from "vitest";
import {
  resolveAirlineCheckinInfo,
  resolveFlightLocator,
} from "./voucher-airline-checkin";

describe("voucher-airline-checkin", () => {
  it("resolve check-in URL pela sigla IATA no número do voo", () => {
    const res = resolveAirlineCheckinInfo(null, "LA 3412");
    expect(res).not.toBeNull();
    expect(res?.iataCode).toBe("LA");
    expect(res?.checkinUrl).toContain("latamairlines.com");
  });

  it("resolve check-in URL pelo nome da companhia aérea (GOL / Azul / TAP)", () => {
    expect(resolveAirlineCheckinInfo("GOL Linhas Aéreas")?.iataCode).toBe("G3");
    expect(resolveAirlineCheckinInfo("Azul")?.checkinUrl).toContain("voeazul.com.br");
    expect(resolveAirlineCheckinInfo("TAP Air Portugal")?.iataCode).toBe("TP");
  });

  it("retorna null para companhia não informada ou desconhecida", () => {
    expect(resolveAirlineCheckinInfo("", "")).toBeNull();
    expect(resolveAirlineCheckinInfo("Companhia Ficticia XYZ", "9999")).toBeNull();
  });

  it("extrai e sanitiza localizador ignorando placeholders", () => {
    expect(resolveFlightLocator({ airline_locator: "MCFBRFQ" })).toBe("MCFBRFQ");
    expect(resolveFlightLocator({ locator: "A DEFINIR", pnr: "K9X2PQ" })).toBe("K9X2PQ");
    expect(resolveFlightLocator({ locator: "N/A", pnr: "—" })).toBeNull();
  });
});
