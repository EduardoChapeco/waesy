import { describe, it, expect } from "vitest";
import { CHATGPT_MCP_TOOLS } from "@/lib/ai/mcp-chatgpt-policy";
import { getMcpToolByName } from "./mcp-tool-registry";

describe("ChatGPT external allowlist against canonical Waesy registry", () => {
  it("all allowed tools resolve to store-scoped handlers with valid fields and fixed actions", () => {
    for (const [name, policy] of Object.entries(CHATGPT_MCP_TOOLS)) {
      const tool = getMcpToolByName(policy.handler);
      expect(tool, name).toBeDefined();
      expect(tool?.tier, name).toBe("store_staff");
      expect(tool?.inputSchema.properties.storeId, name).toBeDefined();
      for (const field of policy.fields || [])
        expect(tool?.inputSchema.properties[field], `${name}:${field}`).toBeDefined();
      for (const key of Object.keys(policy.fixed || {}))
        expect(tool?.inputSchema.properties[key], `${name}:${key}`).toBeDefined();
    }
  });
});
