import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolvePantryNicheTerms } from "@/lib/niches/pantry-niche-semantics";

const FORBIDDEN_GASTRO_TERMS = [
  "Despensa",
  "Chilli",
  "massa de pizza",
  "Massa de Pizza",
  "Pratos & Sabores",
  "Sub-Receita",
  "Cozinha",
  "Cozinheiro",
  "Carne Moída",
  "Feijão",
  "Peneirar a farinha",
  "Discos, Pães",
  "Queimou no Fogo",
  "Forno",
  "farinha",
  "queijo",
];

function collectAllStringValues(obj: Record<string, unknown>): string[] {
  return Object.values(obj).filter((v): v is string => typeof v === "string");
}

describe("resolvePantryNicheTerms (SSOT verticalizada de Estoque/Insumos)", () => {
  const nonGastronomyCases: Array<{ label: string; input: unknown }> = [
    { label: "beauty_salon", input: "beauty_salon" },
    { label: "barbershop", input: "barbershop" },
    { label: "aesthetics_clinic", input: "aesthetics_clinic" },
    { label: "health_beauty legacy alias", input: "health_beauty" },
    { label: "store object Salão de Beleza", input: { name: "Rafaella Beauty Studio", settings: { niche: "beauty_salon" } } },
    { label: "healthcare", input: "healthcare" },
    { label: "dental", input: "dental" },
    { label: "psychology", input: "psychology" },
    { label: "vet_petshop", input: "vet_petshop" },
    { label: "pharmacy", input: "pharmacy" },
    { label: "automotive", input: "automotive" },
    { label: "retail", input: "retail" },
    { label: "services", input: "services" },
    { label: "tourism", input: "tourism" },
    { label: "education", input: "education" },
    { label: "undefined fallback", input: undefined },
    { label: "null fallback", input: null },
  ];

  for (const tc of nonGastronomyCases) {
    it(`never leaks gastronomy copy for ${tc.label}`, () => {
      const terms = resolvePantryNicheTerms(tc.input);
      expect(terms.isGastronomy).toBe(false);
      expect(terms.ticketTemplate).not.toBe("anvisa");
      const values = collectAllStringValues(terms as unknown as Record<string, unknown>);
      for (const forbidden of FORBIDDEN_GASTRO_TERMS) {
        const hit = values.find((v) => v.toLowerCase().includes(forbidden.toLowerCase()));
        expect(hit, `Termo gastronômico "${forbidden}" vazou em ${tc.label}: ${hit}`).toBeUndefined();
      }
    });
  }

  it("maps beauty_salon / barbershop / aesthetics_clinic to cabine/protocolos semantics", () => {
    const terms = resolvePantryNicheTerms("beauty_salon");
    expect(terms.sectionLabel).toBe("Insumos & Homecare");
    expect(terms.recipesTab).toBe("Protocolos & POP");
    expect(terms.defaultArea).toBe("Cabine");
    expect(terms.ticketTemplate).toBe("service");
  });

  it("maps gastronomy and market_perishables explicitly to gastronomy semantics", () => {
    for (const id of ["gastronomy", "restaurant", "pizzeria", "market_perishables"]) {
      const terms = resolvePantryNicheTerms(id);
      expect(terms.isGastronomy).toBe(true);
      expect(terms.sectionLabel).toBe("Despensa & Insumos");
      expect(terms.ticketTemplate).toBe("anvisa");
      expect(terms.defaultArea).toBe("Cozinha");
    }
  });
});

describe("Wiring e regressão estática contra vazamentos hardcoded", () => {
  const root = process.cwd();
  const stockRoute = readFileSync(resolve(root, "src/routes/workspace.estoque.index.tsx"), "utf8");
  const pantryHub = readFileSync(resolve(root, "src/components/kitchen/gastronomy-pantry-hub.tsx"), "utf8");
  const bomCard = readFileSync(resolve(root, "src/components/admin/catalog/product-bom-card.tsx"), "utf8");
  const optionDialog = readFileSync(resolve(root, "src/components/admin/catalog/quick-option-group-dialog.tsx"), "utf8");

  it("workspace.estoque.index.tsx resolves niche via SSOT and passes nicheId to GastronomyPantryHub", () => {
    expect(stockRoute).toContain("resolvePantryNicheTerms");
    expect(stockRoute).toContain("useNicheTranslation(store)");
    expect(stockRoute).toContain("nicheId={pantryTerms.nicheId}");
    expect(stockRoute).not.toContain('"Despensa & Insumos"');
  });

  it("gastronomy-pantry-hub.tsx does not default to gastronomy or hardcode chilli/pizza/farinha", () => {
    expect(pantryHub).toContain('nicheId = "generic"');
    expect(pantryHub).toContain("resolvePantryNicheTerms(nicheId)");
    expect(pantryHub).not.toMatch(/chilli/i);
    expect(pantryHub).not.toMatch(/massa de pizza/i);
    expect(pantryHub).not.toMatch(/carne moída/i);
    expect(pantryHub).not.toMatch(/peneirar a farinha/i);
    expect(pantryHub).not.toMatch(/queimou no fogo/i);
    expect(pantryHub).not.toMatch(/cadastrar novo insumo na despensa/i);
  });

  it("product-bom-card.tsx and quick-option-group-dialog.tsx use neutral cross-niche labels", () => {
    expect(bomCard).not.toMatch(/despensa/i);
    expect(bomCard).not.toMatch(/sub-receitas da cozinha/i);
    expect(bomCard).not.toMatch(/pão australiano/i);
    expect(bomCard).not.toMatch(/unidades deste prato/i);
    expect(optionDialog).not.toMatch(/sub-receitas \/ pré-preparo/i);
  });
});
