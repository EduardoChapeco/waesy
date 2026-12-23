import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calculateCost } from "@/services/ai-core-gateway.functions";

const GEMINI_SERVER_FILES = [
  "src/services/api-orchestrator.functions.ts",
  "src/services/ai-core-gateway.functions.ts",
  "src/services/ai-embedding-client.ts",
  "src/services/whatsapp-media-intelligence.server.ts",
  "src/services/ai-providers.functions.ts",
  "src/services/secret-vault.functions.ts",
];

describe("Gemini models, pricing & key safety regression", () => {
  it("prices gemini-2.5-flash at auto-routed gemini-3.5-flash-lite rate ($0.30/$2.50 per 1M)", () => {
    expect(calculateCost("gemini", "gemini-3.5-flash-lite", 1_000_000, 1_000_000)).toBeCloseTo(2.8, 6);
    expect(calculateCost("gemini", "gemini-2.5-flash", 1_000_000, 1_000_000)).toBeCloseTo(2.8, 6);
  });

  it("prices gemini-embedding-001 explicitly instead of falling back to default rate", () => {
    expect(calculateCost("gemini", "gemini-embedding-001", 1_000_000, 0)).toBeCloseTo(0.02, 6);
  });

  it("never reads VITE_GEMINI_API_KEY and removes shut-down gemini-2.0-flash fallback", () => {
    const root = process.cwd();
    const orch = fs.readFileSync(path.resolve(root, "src/services/api-orchestrator.functions.ts"), "utf8");
    expect(orch).not.toContain("process.env.VITE_GEMINI_API_KEY");
    expect(orch).not.toContain('"gemini-2.0-flash"');
  });

  it("sends Gemini API keys via x-goog-api-key header instead of URL query string", () => {
    const root = process.cwd();
    for (const relPath of GEMINI_SERVER_FILES) {
      const content = fs.readFileSync(path.resolve(root, relPath), "utf8");
      expect(content, relPath).not.toMatch(/generativelanguage\.googleapis\.com\/[^`"'\n]*\?[^`"'\n]*key=/);
      expect(content, relPath).toContain('"x-goog-api-key"');
    }
  });
});
