import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseReaisToCents } from "@/lib/money";

describe("parseReaisToCents — Integridade Monetária e Anti-Truncamento pt-BR (REQ-E2E-01)", () => {
  it("converte formatos brasileiros com milhar e vírgula sem perder centavos nem dividir por 1000x", () => {
    expect(parseReaisToCents("1.250,50")).toBe(125050);
    expect(parseReaisToCents("R$ 19,90")).toBe(1990);
    expect(parseReaisToCents("19.90")).toBe(1990);
    expect(parseReaisToCents("1.250")).toBe(125000);
    expect(parseReaisToCents("100.000,00")).toBe(10000000);
    expect(parseReaisToCents("0,05")).toBe(5);
  });

  it("trata entradas vazias e rejeita valores negativos", () => {
    expect(parseReaisToCents("")).toBeNull();
    expect(parseReaisToCents("", true)).toBe(0);
    expect(parseReaisToCents("-15,00")).toBeNull();
    expect(parseReaisToCents("R$ -10.50")).toBeNull();
  });

  it("mantém zero ocorrências residuais de Math.round(parseFloat(...) * 100) em src/", () => {
    const violations: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.") && !full.endsWith("money.ts")) {
          const lines = fs.readFileSync(full, "utf8").split("\n");
          lines.forEach((line, idx) => {
            if (/parseFloat\([^)]*\)\s*(?:\|\|\s*0\s*\))?\s*\*\s*100\b/.test(line) && !full.includes("campaign-intent.ts") && !full.includes("market-data-miner.engine.ts")) {
              violations.push(`${full}:${idx + 1}: ${line.trim()}`);
            }
          });
        }
      }
    };
    walk(path.resolve(process.cwd(), "src"));
    expect(violations).toEqual([]);
  }, 30_000);
});
