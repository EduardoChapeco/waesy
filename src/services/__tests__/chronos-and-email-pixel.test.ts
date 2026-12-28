import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      validator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
}));

import { isFactSafeForPublicAi } from "../customer-memory-chronos.functions";
import { buildEmailTrackingPixelTag } from "../email-tracking.functions";

describe("chronos memory safety & email tracking tag", () => {
  it("blocks internal margin/commission/over/secret leaks from public AI", () => {
    expect(isFactSafeForPublicAi("Prefere voo direto pela manhã")).toBe(true);
    expect(isFactSafeForPublicAi("Margem mínima negociada de 22%")).toBe(false);
    expect(isFactSafeForPublicAi("Over da operadora 5%")).toBe(false);
    expect(isFactSafeForPublicAi("Comissão do agente R$ 400")).toBe(false);
    expect(isFactSafeForPublicAi("custo net_cents 120000")).toBe(false);
  });

  it("builds valid 1x1 hidden email tracking pixel img tag and blocks untrusted origins", () => {
    const tag = buildEmailTrackingPixelTag("https://usewaesy.pages.dev/", "abcdef0123456789");
    expect(tag).toContain('src="https://usewaesy.pages.dev/api/t/e/abcdef0123456789.gif"');
    expect(tag).toContain('width="1" height="1"');
    const evilTag = buildEmailTrackingPixelTag('https://evil.example/" onload="alert(1)', "abcdef0123456789");
    expect(evilTag).not.toContain("evil.example");
    expect(evilTag).toContain('src="https://usewaesy.pages.dev/api/t/e/abcdef0123456789.gif"');
  });
});
