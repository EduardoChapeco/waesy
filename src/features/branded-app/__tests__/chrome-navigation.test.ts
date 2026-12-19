import { describe, expect, it } from "vitest";
import {
  APP_CHROME_VARIANT_LIST,
  AppChromeConfigSchema,
  AppNavigationConfigSchema,
} from "../model/app-document.schema";

describe("Onda 6 — Chrome & Navegação (Novas Variantes)", () => {
  it("suporta as 8 variantes de header incluindo social_cover_actions e search_vertical_tabs", () => {
    expect(APP_CHROME_VARIANT_LIST).toHaveLength(8);
    expect(AppChromeConfigSchema.safeParse({ variant: "social_cover_actions" }).success).toBe(true);
    expect(AppChromeConfigSchema.safeParse({ variant: "search_vertical_tabs" }).success).toBe(true);
  });

  it("suporta split_pill_with_fab e novos badgeSources (unread, reservations)", () => {
    const parsed = AppNavigationConfigSchema.safeParse({
      mode: "bottom",
      bottomStyle: "split_pill_with_fab",
      items: [
        { id: "i1", label: "Início", screenId: "home", badgeSource: "unread" },
        { id: "i2", label: "Agenda", screenId: "agenda", badgeSource: "reservations" },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});
