import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (relPath: string) => fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

describe("Multi-tenant cross-store isolation — Zero-Trust OR guards & cache keys", () => {
  it("contracts.functions.ts nunca mistura creator_id entre tenants no listContracts, getContractById ou fallback travel_contracts", () => {
    const src = read("src/services/contracts.functions.ts");

    expect(src).not.toContain(
      "creator_id.eq.${identity.id},store_id.eq.${identity.store_id},metadata->>store_id.eq.${identity.store_id}",
    );
    expect(src).toContain(
      "store_id.eq.${identity.store_id},and(store_id.is.null,metadata->>store_id.eq.${identity.store_id})",
    );
    expect(src).toContain("and(store_id.is.null,creator_id.eq.${identity.id})");
    expect(src).toContain(
      "legacyTravelContract.store_id === identity.store_id",
    );
    expect(src).toContain("store_id.is.null,store_id.eq.${identity.store_id}");
  });

  it("studio, secret-vault, copilot-projects, builder-copilot-bridge, ai-memory-curation e classifieds não misturam registros com store_id de outro tenant", () => {
    const cases: Array<{ file: string; forbidden: RegExp[]; required: string }> = [
      {
        file: "src/services/studio.functions.ts",
        forbidden: [
          /store_id\.eq\.\$\{identity\.store_id\},user_id\.eq\.\$\{identity\.id\}/,
          /user_id\.eq\.\$\{identity\.id\}\$\{identity\.store_id \? `,store_id\.eq\.\$\{identity\.store_id\}`/,
        ],
        required: "and(store_id.is.null,user_id.eq.${identity.id})",
      },
      {
        file: "src/services/secret-vault.functions.ts",
        forbidden: [
          /owner_id\.eq\.\$\{identity\.id\},store_id\.eq\.\$\{storeId\}/,
          /store_id\.eq\.\$\{storeId\},owner_id\.eq\.\$\{ownerId\}/,
        ],
        required: "and(store_id.is.null,owner_id.eq.",
      },
      {
        file: "src/services/copilot-projects.functions.ts",
        forbidden: [/user_id\.eq\.\$\{identity\.id\},store_id\.eq\.\$\{targetStoreId\}/],
        required: "and(store_id.is.null,user_id.eq.${identity.id})",
      },
      {
        file: "src/services/builder-copilot-bridge.ts",
        forbidden: [/author_profile_id\.eq\.\$\{identity\.id\},store_id\.eq\.\$\{storeId\}/],
        required: "and(store_id.is.null,author_profile_id.eq.${identity.id})",
      },
      {
        file: "src/services/ai-memory-curation.functions.ts",
        forbidden: [/owner_user_id\.eq\.\$\{identity\.id\},owner_store_id\.eq\.\$\{identity\.store_id\}/],
        required: "and(owner_store_id.is.null,owner_user_id.eq.${identity.id})",
      },
      {
        file: "src/services/classifieds.functions.ts",
        forbidden: [/store_id\.eq\.\$\{identity\.store_id\},author_profile_id\.eq\.\$\{identity\.id\}/],
        required: "and(store_id.is.null,author_profile_id.eq.${identity.id})",
      },
      {
        file: "src/services/jus.functions.ts",
        forbidden: [/profile_id\.eq\.\$\{identity\.id\},store_id\.eq\.\$\{identity\.store_id\}/],
        required: "and(store_id.is.null,profile_id.eq.${identity.id})",
      },
    ];

    for (const c of cases) {
      const src = read(c.file);
      for (const re of c.forbidden) {
        expect(src, `${c.file} não deve conter padrão cross-tenant ${re}`).not.toMatch(re);
      }
      expect(src, `${c.file} deve exigir store_id.is.null no branch pessoal`).toContain(c.required);
    }
  });

  it("rotas workspace.contratos.index e workspace.captacao.ndas isolam queryKeys por storeId ativo", () => {
    const contratosSrc = read("src/routes/workspace.contratos.index.tsx");
    expect(contratosSrc).toContain('queryKey: ["contracts-list", scopedStoreId]');
    expect(contratosSrc).toContain('queryKey: ["contracts-vault-folders", scopedStoreId]');
    expect(contratosSrc).toContain('queryKey: ["team-signature-statuses", scopedStoreId]');
    expect(contratosSrc).toContain('queryKey: ["contract-user-signature-profile", scopedStoreId]');
    expect(contratosSrc).toContain('tourism: "Turismo & Viagens"');

    const ndasSrc = read("src/routes/workspace.captacao.ndas.tsx");
    expect(ndasSrc).toContain('queryKey: ["workspace", "nda-signatures-all", scopedStoreId]');
  });
});
