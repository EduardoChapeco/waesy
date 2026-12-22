import { describe, it, expect } from "vitest";
import {
  authorizeChatGptTool,
  effectiveMcpLevel,
  getChatGptToolPolicy,
  prepareChatGptArguments,
  resolveMcpPlanLevel,
  sanitizeChatGptOutput,
} from "./mcp-chatgpt-policy";
const active = (plan_tier: string, subscription_tier = plan_tier) => ({
  plan_tier,
  subscription_tier,
  subscription_status: "active",
});
describe("Waesy external MCP plan limits", () => {
  it.each([
    ["free", "none"],
    ["basic", "read"],
    ["ultra_basic", "read"],
    ["starter", "read"],
    ["professional", "operations"],
    ["enterprise", "full"],
    ["master_full", "full"],
    ["UNKNOWN", "none"],
  ])("maps %s to %s", (tier, expected) => expect(resolveMcpPlanLevel(active(tier))).toBe(expected));
  it("fails closed for expired trials, contradictory billing, suspended and unknown grants", () => {
    expect(resolveMcpPlanLevel({ ...active("enterprise"), subscription_status: "past_due" })).toBe(
      "none",
    );
    expect(
      resolveMcpPlanLevel({
        ...active("enterprise"),
        subscription_status: "trialing",
        trial_ends_at: "2020-01-01",
      }),
    ).toBe("none");
    expect(resolveMcpPlanLevel(active("enterprise", "basic"))).toBe("read");
    expect(effectiveMcpLevel("read", "full")).toBe("read");
    expect(effectiveMcpLevel("full", "read")).toBe("read");
    expect(effectiveMcpLevel("full", "constructor")).toBe("none");
  });
  it("checks plan, grant, role and module independently", () => {
    const policy = getChatGptToolPolicy("tourism_duplicate_itinerary")!;
    const context = {
      plan: "full" as const,
      grant: "full",
      role: "owner",
      capabilities: ["tourism_ops"],
    };
    expect(authorizeChatGptTool(policy, context)).toBe(true);
    expect(authorizeChatGptTool(policy, { ...context, plan: "operations" })).toBe(false);
    expect(authorizeChatGptTool(policy, { ...context, grant: "read" })).toBe(false);
    expect(authorizeChatGptTool(policy, { ...context, role: "seller" })).toBe(false);
    expect(authorizeChatGptTool(policy, { ...context, role: "platform_admin" })).toBe(false);
    expect(authorizeChatGptTool(policy, { ...context, capabilities: [] })).toBe(false);
  });
  it("does not infer readonly from mixed handlers and rejects inherited properties", () => {
    expect(getChatGptToolPolicy("catalog_manage_products")).toBeUndefined();
    expect(getChatGptToolPolicy("connector_github_ops")).toBeUndefined();
    expect(getChatGptToolPolicy("ads_mcp_sync_insights_and_gaql")).toBeUndefined();
    expect(getChatGptToolPolicy("constructor")).toBeUndefined();
    const policy = getChatGptToolPolicy("catalog_list_store_products")!;
    expect(prepareChatGptArguments(policy, { storeId: "store", search: "abc" }, {})).toEqual({
      storeId: "store",
      search: "abc",
      action: "list",
    });
    expect(() =>
      prepareChatGptArguments(
        policy,
        { storeId: "store", action: "update_stock", newStock: 1 },
        {},
      ),
    ).toThrow();
    expect(() =>
      prepareChatGptArguments(policy, { storeId: "store", authToken: "fake" }, {}),
    ).toThrow();
  });
  it("redacts private document and bearer access fields recursively", () => {
    expect(
      sanitizeChatGptOutput({
        publicToken: "secret",
        nested: [{ document: "123", locators: ["code"], name: "Cliente" }],
      }),
    ).toEqual({ nested: [{ name: "Cliente" }] });
  });
  it("permits read only on a read plan and never lets grant upgrade", () => {
    const ctx = { plan: "read" as const, grant: "full", role: "owner", capabilities: [] };
    expect(authorizeChatGptTool(getChatGptToolPolicy("tasks_list")!, ctx)).toBe(true);
    expect(authorizeChatGptTool(getChatGptToolPolicy("tasks_create")!, ctx)).toBe(false);
  });
});
