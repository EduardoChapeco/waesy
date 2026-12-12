import { describe, expect, it } from "vitest";
import { parseTravelIntentDeterministically, resolveBrDateRange } from "./travel-intent-parser";

const TODAY = new Date("2026-11-23T12:00:00Z");

describe("travel intent: datas e criancas", () => {
  it("datas sem ano viram proximo ano e volta nunca antes da ida", () => {
    const r = resolveBrDateRange(
      [{ day: "18", month: "04" }, { day: "26", month: "04" }],
      2026,
      TODAY,
    );
    expect(r.startDate).toBe("2027-04-18");
    expect(r.endDate).toBe("2027-04-26");
  });

  it("volta com mes anterior avanca 1 ano", () => {
    const r = resolveBrDateRange([{ day: "20", month: "12" }, { day: "05", month: "01" }], 2026, TODAY);
    expect(r.startDate).toBe("2026-12-20");
    expect(r.endDate).toBe("2027-01-05");
  });

  it("volta explicita anterior a ida e descartada com flag", () => {
    const r = resolveBrDateRange(
      [{ day: "28", month: "04", year: "2027" }, { day: "20", month: "04", year: "2026" }],
      2026,
      TODAY,
    );
    expect(r.endDate).toBeNull();
    expect(r.flag).toBe("period_end_before_start");
  });

  it("caso real: 2 adultos e 1 crianca 13 anos", () => {
    const p = parseTravelIntentDeterministically(
      "Quero cotação para 2 adultos e 1 criança 13 anos, para cancun período de 18/04 a 26/04",
      { today: TODAY, referenceYear: 2026 },
    );
    expect(p.adultsCount).toBe(2);
    expect(p.childrenCount).toBe(1);
    expect(p.childrenAges).toEqual([13]);
    expect(p.period.startDate).toBe("2027-04-18");
    expect(p.period.endDate).toBe("2027-04-26");
  });
});
