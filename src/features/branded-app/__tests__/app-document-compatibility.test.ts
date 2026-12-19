import { describe, expect, it } from "vitest";
import {
  APP_DOCUMENT_SCHEMA_VERSION,
  AppActionSchema,
  AppDocumentSchema,
  VisualNodeSchema,
  validateAppDocumentIntegrity,
  type AppAction,
} from "../model/app-document.schema";
import { classifyAppAction } from "../runtime/AppDocumentRenderer";

describe("Onda 1 — Contratos Composicionais (21 VisualNodeTypes + 19 AppActions)", () => {
  it("valida todos os 9 novos VisualNodeTypes sem quebrar compatibilidade v2", () => {
    const newNodes = [
      { id: "n_rep", type: "repeater", props: { datasetRef: "products", layout: "grid" } },
      {
        id: "n_tabs",
        type: "tabs",
        props: { style: "underline", tabs: [{ id: "t1", label: "Visão geral", childNodeIds: [] }] },
      },
      {
        id: "n_acc",
        type: "accordion",
        props: { variant: "accordion", items: [{ id: "a1", title: "Pergunta", body: "Resposta" }] },
      },
      { id: "n_map", type: "map_split", props: { datasetRef: "classifieds", defaultView: "split" } },
      { id: "n_kpi", type: "kpi_card", props: { metricKey: "orders_count", label: "Pedidos" } },
      { id: "n_cpn", type: "coupon_box", props: { title: "Cupom", copyButtonLabel: "Copiar" } },
      { id: "n_tml", type: "timeline", props: { datasetRef: "tourismItems", orientation: "vertical" } },
      { id: "n_frm", type: "form_embed", props: { placement: "inline", formId: "form_1" } },
      { id: "n_cal", type: "calendar_picker", props: { sourceRef: "bookingResources", viewMode: "monthly" } },
    ];

    for (const raw of newNodes) {
      const parsed = VisualNodeSchema.safeParse(raw);
      expect(parsed.success, `Falhou em ${raw.type}`).toBe(true);
    }

    const doc = AppDocumentSchema.parse({
      schemaVersion: APP_DOCUMENT_SCHEMA_VERSION,
      appId: "store-compat-test",
      theme: {},
      chrome: {},
      navigation: { mode: "bottom", items: [] },
      screens: [
        {
          id: "home",
          slug: "home",
          title: "Início",
          rootNodeIds: newNodes.map((n) => n.id),
        },
      ],
      nodes: Object.fromEntries(newNodes.map((n) => [n.id, VisualNodeSchema.parse(n)])),
    });

    const integrity = validateAppDocumentIntegrity(doc);
    expect(integrity.valid).toBe(true);
    expect(integrity.nodeCount).toBe(9);
  });

  it("valida e classifica exaustivamente todas as 19 AppActions", () => {
    const actions: AppAction[] = [
      { type: "none" },
      { type: "navigate_screen", screenId: "home" },
      { type: "navigate_detail", entityKind: "product", entityId: "p1" },
      { type: "go_back" },
      { type: "open_sheet", sheetId: "search" },
      { type: "invoke_capability", capability: "share_app" },
      { type: "external_url", url: "https://waesy.com.br", openInNewTab: true },
      { type: "whatsapp", phone: "5549999999999" },
      { type: "tel", phone: "554936220000" },
      { type: "mailto", email: "contato@waesy.com.br" },
      { type: "copy", value: "CODIGO10" },
      { type: "share", title: "App" },
      { type: "filter_dataset", dataset: "products", filterKey: "category", filterValue: "geral" },
      // 6 novas
      { type: "open_form", formId: "f1", entityKind: "product", entityId: "p1" },
      { type: "add_to_cart", productId: "p1", quantity: 2 },
      { type: "open_qr_pass", passRef: "pass_abc" },
      { type: "toggle_privacy", scope: "financial" },
      { type: "open_cms_item", collectionId: "col_1", itemId: "item_1" },
      { type: "open_map_route", entityKind: "store", entityId: "s1" },
    ];

    expect(actions).toHaveLength(19);
    for (const action of actions) {
      expect(AppActionSchema.safeParse(action).success).toBe(true);
      expect(classifyAppAction(action)).toBeTruthy();
    }
  });

  it("rejeita add_to_cart com quantidade inválida e metricKey/fieldKey com caracteres inseguros", () => {
    expect(AppActionSchema.safeParse({ type: "add_to_cart", productId: "p1", quantity: 0 }).success).toBe(false);
    expect(AppActionSchema.safeParse({ type: "add_to_cart", productId: "p1", quantity: 500 }).success).toBe(false);
    expect(
      VisualNodeSchema.safeParse({
        id: "bad_kpi",
        type: "kpi_card",
        props: { metricKey: "orders; DROP TABLE stores", label: "KPI" },
      }).success,
    ).toBe(false);
  });
});
