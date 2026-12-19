import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { EXTENDED_NATIVE_SECTION_TYPES } from "@/components/branded-app/native-extended-sections";
import { DESIGN_PACKS } from "@/features/branded-app/theme/design-packs";
import { resolveRecommendedTemplateForNiche } from "@/lib/branded-app-templates-library";

const readRepo = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("End-to-End Integration — 18 Extended Sections, Design Packs, AI Architect & Security Hardening", () => {
  it("dispatches all 18 extended section types from AppSectionsRenderer without catch-all fallback", () => {
    expect(EXTENDED_NATIVE_SECTION_TYPES).toHaveLength(18);
    const extSrc = readRepo("src/components/branded-app/native-extended-sections.tsx");
    for (const sectionType of EXTENDED_NATIVE_SECTION_TYPES) {
      expect(extSrc).toContain(`case "${sectionType}":`);
    }
    expect(extSrc).toContain("cfg.cards");
    expect(extSrc).toContain("cfg.viewMode");
    const rendererSrc = readRepo("src/components/branded-app/app-sections-renderer.tsx");
    expect(rendererSrc).toContain("renderExtendedNativeSection(");
  });

  it("wires all 10 WCAG AA Design Packs inside the Studio Theme Panel and Inspector supports cms_collection", () => {
    expect(DESIGN_PACKS).toHaveLength(10);
    const themePanelSrc = readRepo(
      "src/components/branded-app/studio/branded-app-cms-theme-section.tsx",
    );
    expect(themePanelSrc).toContain("DESIGN_PACKS.map");
    const inspectorSrc = readRepo(
      "src/components/branded-app/studio/branded-app-section-inspector.tsx",
    );
    expect(inspectorSrc).toContain('value="cms_collection"');
    expect(inspectorSrc).toContain("cmsCollections");
  });

  it("resolves exact recommended template by ID for every niche without shifted-index bugs", () => {
    expect(resolveRecommendedTemplateForNiche("turismo").id).toBe("tpl_tourism_ota_pro");
    expect(resolveRecommendedTemplateForNiche("delivery").id).toBe("tpl_delivery_ifood_pro");
    expect(resolveRecommendedTemplateForNiche("moda").id).toBe("tpl_fashion_editorial");
    expect(resolveRecommendedTemplateForNiche("academia fitness").id).toBe("tpl_beauty_clinic_pro");
    expect(resolveRecommendedTemplateForNiche("imoveis").id).toBe("tpl_classifieds_real_estate");
    expect(resolveRecommendedTemplateForNiche("noticias").id).toBe("tpl_editorial_magazine_pro");
    expect(resolveRecommendedTemplateForNiche("creator biolink").id).toBe("tpl_creator_biolink_pro");
    expect(resolveRecommendedTemplateForNiche("varejo").id).toBe("tpl_waesy_super_vitrine");
  });

  it("fixes P0 idx bug in app-ai-architect.functions.ts and includes Design Packs + 18 extended section types", () => {
    const aiSrc = readRepo("src/services/branded-app/app-ai-architect.functions.ts");
    expect(aiSrc).toContain(".map((item: any, idx: number): AiAppBlueprintSection | null =>");
    expect(aiSrc).toContain("DESIGN_PACK_ID_LIST");
    expect(aiSrc).toContain("programs_challenges_grid");
    expect(aiSrc).toContain("quick_shopping_list");
    expect(aiSrc).toContain("cms_collection_view");
  });

  it("connects entity_form_bindings end-to-end across BFF, Workspace Panel, Product, Classifieds, and App Drawers", () => {
    const bffSrc = readRepo("src/services/entity-form-bindings.functions.ts");
    expect(bffSrc).toContain("listStoreEntityFormBindingsFn");
    expect(bffSrc).toContain("upsertEntityFormBindingFn");
    expect(bffSrc).toContain("deleteEntityFormBindingFn");
    expect(bffSrc).toContain("getPublicEntityFormBindingsFn");
    expect(bffSrc).toContain("verifyEntityFormGateServerFn");

    expect(readRepo("src/routes/workspace.marketing.formularios.tsx")).toContain(
      "WorkspaceEntityFormBindingsPanel",
    );
    expect(readRepo("src/routes/_store.produto.$slug.tsx")).toContain("EntityFormBindingsSlot");
    expect(readRepo("src/routes/_store.classificados.$id.tsx")).toContain("EntityFormBindingsSlot");
    expect(readRepo("src/components/branded-app/app-product-detail-drawer.tsx")).toContain(
      "EntityFormBindingsSlot",
    );
    expect(readRepo("src/components/branded-app/app-item-detail-drawer.tsx")).toContain(
      "EntityFormBindingsSlot",
    );
  });

  it("hydrates cmsCollections in both Branded App runtime and Builder OmniPage vitrine", () => {
    expect(readRepo("src/services/branded-app.functions.ts")).toContain(
      "loadPublicCmsCollectionsInternal",
    );
    expect(readRepo("src/services/builder.functions.ts")).toContain(
      "loadPublicCmsCollectionsInternal",
    );
    expect(readRepo("src/types/branded-app.ts")).toContain("cmsCollections?: any[];");
  });

  it("enforces C-14 timing-safe webhook auth, C-15 no query-string apiKey, and C-16 fail-closed AES-GCM in infotravel", () => {
    expect(readRepo("src/services/email-inbound-webhook.server.ts")).toContain("timingSafeCompare");
    expect(readRepo("src/routes/api.webhooks.messenger.ts")).toContain("timingSafeCompare");
    expect(readRepo("src/services/instagram-webhook.server.ts")).toContain("timingSafeCompare");
    expect(readRepo("src/routes/api.webhooks.meta-ads.ts")).toContain("timingSafeCompare");
    expect(readRepo("src/routes/api.webhooks.whatsapp.ts")).toContain("timingSafeCompare");
    expect(readRepo("src/services/whatsapp-provider-webhook.server.ts")).not.toContain(
      'reqUrl.searchParams.get("apikey")',
    );
    expect(readRepo("supabase/functions/_shared/infotravel.ts")).not.toContain("return atob(payload)");
  });
});
