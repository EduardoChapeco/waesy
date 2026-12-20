import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  convertMarketplaceSurfaceToVitrineTemplate,
  materializeTemplateSectionsForApp,
} from "@/lib/branded-app-templates-library";

describe("Fase 2 (O16–O29) — Regressão dos achados V04, V05, V06, V07 e V08", () => {
  it("V04/V05: preserva items_limit, source_type estendido e remapeia source_id somente via sourceIdMap", () => {
    const tpl = convertMarketplaceSurfaceToVitrineTemplate({
      id: "surf_1",
      slug: "vitrine-servicos",
      title: "Vitrine Serviços",
      sections: [
        {
          id: "s1",
          type: "services_rail",
          title: "Serviços",
          data_source: "cms_collection",
          layout_variant: "grid",
          item_limit: 8,
          sort_order: 0,
          is_active: true,
        },
      ],
    });
    expect(tpl.sections[0].source_type).toBe("cms_collection");
    expect(tpl.sections[0].items_limit).toBe(8);

    const bpWithSource = {
      ...tpl,
      sections: [{ ...tpl.sections[0], source_id: "origin-col-1", items_limit: 7 }],
    };

    const withoutMap = materializeTemplateSectionsForApp(bpWithSource, {
      storeId: "tenant-dest",
      tabId: "home",
    });
    expect(withoutMap[0].source_id).toBeNull();
    expect(withoutMap[0].items_limit).toBe(7);

    const withMap = materializeTemplateSectionsForApp(bpWithSource, {
      storeId: "tenant-dest",
      tabId: "home",
      sourceIdMap: { "origin-col-1": "dest-col-9" },
    });
    expect(withMap[0].source_id).toBe("dest-col-9");
    expect(withMap[0].items_limit).toBe(7);
  });

  it("V06: CmsCollectionGridBlock não faz fallback implícito para cmsCollections[0]", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/builder/blocks/CmsCollectionGridBlock.tsx"),
      "utf8",
    );
    expect(src).not.toContain(": cmsCollections?.[0]");
    expect(src).toContain('it.status === "published"');
  });

  it("V07: app-ai-architect não pede nem projeta priceLabel e rejeita section_type desconhecido", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/services/branded-app/app-ai-architect.functions.ts"),
      "utf8",
    );
    expect(src).not.toContain('"priceLabel":"opcional"');
    expect(src).not.toContain("priceLabel: c?.priceLabel");
    expect(src).toContain("if (!allowedSet.has(rawType))");
  });

  it("V08: saveBrandedAppConfigAndSectionsFn possui guarda expectedCacheVersion e RPC CAS existe", () => {
    const fnSrc = fs.readFileSync(
      path.join(process.cwd(), "src/services/branded-app.functions.ts"),
      "utf8",
    );
    expect(fnSrc).toContain("expectedCacheVersion");
    expect(fnSrc).toContain("Conflito de revisão");

    const rpcSql = fs.readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/20270909000000_branded_app_atomic_publish_rpc.sql",
      ),
      "utf8",
    );
    expect(rpcSql).toContain("bump_branded_app_cache_version_cas");
    expect(rpcSql).toContain("FOR UPDATE");
    expect(rpcSql).toContain("REVOKE ALL ON FUNCTION public.bump_branded_app_cache_version_cas(UUID, INT) FROM PUBLIC, anon;");
  });
});
