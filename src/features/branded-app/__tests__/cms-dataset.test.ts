import { describe, expect, it } from "vitest";
import {
  CMS_VIEW_MODE_LIST,
  CmsDatasetRefSchema,
  filterPublicCmsItems,
  validateCmsFieldMappings,
  type CmsCollectionItemDTO,
} from "../model/cms-dataset.schema";
import { APP_DATASET_LIST } from "../model/app-document.schema";

describe("Onda 2 — CMS Dinâmico como Dataset Nativo do AppDocument", () => {
  it("inclui cmsCollections em APP_DATASET_LIST (16 datasets)", () => {
    expect(APP_DATASET_LIST).toContain("cmsCollections");
    expect(APP_DATASET_LIST).toHaveLength(16);
  });

  it("suporta os 7 viewModes e valida collectionId UUID", () => {
    expect(CMS_VIEW_MODE_LIST).toEqual([
      "cards_grid",
      "carousel",
      "list",
      "table",
      "calendar",
      "timeline",
      "kanban",
    ]);

    const ok = CmsDatasetRefSchema.safeParse({
      dataset: "cmsCollections",
      collectionId: "11111111-1111-4111-8111-111111111111",
      viewMode: "timeline",
      fieldMappings: [{ slot: "title", fieldKey: "nome_treino" }],
    });
    expect(ok.success).toBe(true);

    const bad = CmsDatasetRefSchema.safeParse({
      dataset: "cmsCollections",
      collectionId: "not-a-uuid",
    });
    expect(bad.success).toBe(false);
  });

  it("filtra rigorosamente itens draft, archived, futuros e expirados no runtime público", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    const items: CmsCollectionItemDTO[] = [
      {
        id: "11111111-1111-4111-8111-000000000001",
        collection_id: "22222222-2222-4222-8222-000000000001",
        slug: "ativo",
        title: "Treino A",
        data: {},
        status: "published",
        city_filter: "São Miguel do Oeste",
        starts_at: "2026-12-01T00:00:00Z",
        ends_at: "2026-12-31T23:59:59Z",
        sort_order: 0,
      },
      {
        id: "11111111-1111-4111-8111-000000000002",
        collection_id: "22222222-2222-4222-8222-000000000001",
        slug: "draft",
        title: "Rascunho",
        data: {},
        status: "draft",
        city_filter: null,
        starts_at: null,
        ends_at: null,
        sort_order: 1,
      },
      {
        id: "11111111-1111-4111-8111-000000000003",
        collection_id: "22222222-2222-4222-8222-000000000001",
        slug: "futuro",
        title: "Futuro",
        data: {},
        status: "published",
        city_filter: null,
        starts_at: "2027-01-01T00:00:00Z",
        ends_at: null,
        sort_order: 2,
      },
      {
        id: "11111111-1111-4111-8111-000000000004",
        collection_id: "22222222-2222-4222-8222-000000000001",
        slug: "expirado",
        title: "Expirado",
        data: {},
        status: "published",
        city_filter: null,
        starts_at: null,
        ends_at: "2026-12-10T00:00:00Z",
        sort_order: 3,
      },
    ];

    const visible = filterPublicCmsItems(items, now);
    expect(visible.map((i) => i.slug)).toEqual(["ativo"]);
  });

  it("diagnostica bindings com campo removido sem perder o documento", () => {
    const res = validateCmsFieldMappings(
      [
        { slot: "title", fieldKey: "title" },
        { slot: "subtitle", fieldKey: "campo_removido" },
      ],
      ["grupo_muscular", "duracao"],
    );
    expect(res.valid).toBe(false);
    expect(res.missingKeys).toEqual(["campo_removido"]);
  });
});
