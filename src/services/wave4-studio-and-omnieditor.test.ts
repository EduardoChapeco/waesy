import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      inputValidator: () => chain,
      validator: () => chain,
      middleware: () => chain,
      handler: (fn: any) => fn,
    };
    return chain;
  },
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => null,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: any) => children,
  useNavigate: () => () => {},
  useRouter: () => ({ invalidate: async () => {} }),
}));

import { normalizeInitialDocumentContent } from "@/components/studio/WaesyDocumentEditor";
import { sanitizeRichDocumentHtml } from "@/lib/sanitize";
import {
  SITE_BUILDER_BLOCKS,
  CANONICAL_BLOCK_ALIAS_MAP,
  blockSupportsDataBinding,
  getVisibleBuilderBlocks,
} from "@/components/builder/registry";
import { OmniBlockStylingSchema, OmniPageDocumentSchema } from "@/types/omni-builder";

const ROOT = process.cwd();

describe("Wave 4 — WaesyStudioShell, WaesyDocumentEditor (TipTap) & OmniEditor 100% Editável", () => {
  describe("1. WaesyDocumentEditor & Sanitizador Anti-XSS", () => {
    it("converte Markdown legado para HTML estruturado preservando HTML existente", () => {
      const md = "# Contrato\n## Cláusula 1\nTexto em **negrito** e *itálico*.\n---\n### Anexo";
      const html = normalizeInitialDocumentContent(md);
      expect(html).toContain("<h1>Contrato</h1>");
      expect(html).toContain("<h2>Cláusula 1</h2>");
      expect(html).toContain("<strong>negrito</strong>");
      expect(html).toContain("<em>itálico</em>");
      expect(html).toContain("<hr />");
      expect(html).toContain("<h3>Anexo</h3>");

      const alreadyHtml = "<table><tbody><tr><th>Item</th></tr><tr><td>Pacote</td></tr></tbody></table>";
      expect(normalizeInitialDocumentContent(alreadyHtml)).toBe(alreadyHtml);
    });

    it("remove vetores XSS (script, iframe, onerror, javascript:) preservando tabelas e mídia segura", () => {
      const dirty = `
        <h2 style="text-align: center; color: red">Proposta</h2>
        <script>alert('xss')</script>
        <iframe src="https://evil.com"></iframe>
        <p onclick="steal()">Texto seguro <a href="javascript:alert(1)">mau</a> <a href="https://waesy.com.br">bom</a></p>
        <table><thead><tr><th colspan="2">Itens</th></tr></thead><tbody><tr><td>Hotel</td><td>R$ 1.200</td></tr></tbody></table>
        <img src="https://cdn.waesy.com.br/a.png" alt="Capa" onerror="evil()" />
      `;
      const clean = sanitizeRichDocumentHtml(dirty);
      expect(clean).not.toMatch(/<script/i);
      expect(clean).not.toMatch(/<iframe/i);
      expect(clean).not.toMatch(/onclick|onerror|javascript:/i);
      expect(clean).toContain('style="text-align:center"');
      expect(clean).toContain('href="https://waesy.com.br"');
      expect(clean).toContain("<table");
      expect(clean).toContain('colspan="2"');
      expect(clean).toContain('src="https://cdn.waesy.com.br/a.png"');
    });

    it("todos os 4 módulos documentais (Contratos, Orçamentos, Faturas, Propostas) consomem WaesyDocumentEditor", () => {
      const files = [
        "src/components/contracts/contract-workspace-studio.tsx",
        "src/routes/workspace.orcamentos.novo.tsx",
        "src/routes/workspace.orcamentos.$id.editor.tsx",
        "src/routes/workspace.financeiro.faturas.tsx",
        "src/components/tourism/unified-proposal-workspace.tsx",
      ];
      for (const rel of files) {
        const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
        expect(src, `WaesyDocumentEditor ausente em ${rel}`).toContain("WaesyDocumentEditor");
      }
      const contractRouteSrc = fs.readFileSync(
        path.join(ROOT, "src/routes/workspace.contratos.$id.editor.tsx"),
        "utf8",
      );
      expect(contractRouteSrc).toContain("ContractWorkspaceStudio");
      const faturasSrc = fs.readFileSync(path.join(ROOT, "src/routes/workspace.financeiro.faturas.tsx"), "utf8");
      expect(faturasSrc).toContain("WaesyStudioShell");
    });
  });

  describe("2. OmniEditor Registry, DataBinding Gating, Dedup & Styling Schema", () => {
    const byId = new Map(SITE_BUILDER_BLOCKS.map((b) => [b.id, b]));

    it("desabilita aba Dados (supportsDataBinding=false) em blocos estáticos e habilita em dinâmicos", () => {
      const staticTypes = [
        "rich_text",
        "trust_badges",
        "faq_clean_accordion",
        "site_header",
        "biolink_action_buttons",
      ];
      for (const type of staticTypes) {
        const def = byId.get(type);
        expect(def, `bloco ${type} deve existir no registry`).toBeTruthy();
        expect(blockSupportsDataBinding(def), `bloco estático ${type} não deve expor Dados`).toBe(false);
      }

      const dynamicTypes = ["vitrine_product_shelf", "cms_collection_grid", "product_grid"];
      for (const type of dynamicTypes) {
        const def = byId.get(type);
        if (def) {
          expect(blockSupportsDataBinding(def), `bloco dinâmico ${type} deve suportar Dados`).toBe(true);
        }
      }
    });

    it("deduplica aliases rasos em getVisibleBuilderBlocks mantendo compatibilidade no registry completo", () => {
      const visible = getVisibleBuilderBlocks();
      const visibleIds = new Set(visible.map((b) => b.id));
      for (const aliasKey of Object.keys(CANONICAL_BLOCK_ALIAS_MAP)) {
        expect(visibleIds.has(aliasKey), `alias ${aliasKey} não deve duplicar o picker`).toBe(false);
        const canonical = CANONICAL_BLOCK_ALIAS_MAP[aliasKey];
        expect(byId.get(canonical), `alvo canônico ${canonical} deve existir`).toBeTruthy();
      }
      expect(visible.length).toBeGreaterThan(20);
      expect(visible.length).toBeLessThan(SITE_BUILDER_BLOCKS.length);
    });

    it("suporta background de seção, borda, opacidade, crop de mídia e background global de página nos schemas", () => {
      const parsedStyling = OmniBlockStylingSchema.parse({
        backgroundImageUrl: "https://cdn.waesy.com.br/bg.webp",
        backgroundOverlayOpacity: 40,
        backgroundSize: "cover",
        backgroundPosition: "center",
        opacity: 90,
        borderWidth: "1",
        borderColor: "var(--color-border)",
        mediaObjectFit: "contain",
      });
      expect(parsedStyling.backgroundImageUrl).toBe("https://cdn.waesy.com.br/bg.webp");
      expect(parsedStyling.opacity).toBe(90);
      expect(parsedStyling.mediaObjectFit).toBe("contain");

      const parsedDoc = OmniPageDocumentSchema.parse({
        version: "2.0",
        page_id: "00000000-0000-4000-8000-000000000001",
        slug: "home",
        title: "Página Inicial",
        theme: {
          backgroundImageUrl: "https://cdn.waesy.com.br/page-bg.webp",
          backgroundOverlayOpacity: 25,
        },
        nodes: {},
        rootIds: [],
      });
      expect(parsedDoc.theme?.backgroundImageUrl).toBe("https://cdn.waesy.com.br/page-bg.webp");
    });

    it("OmniEditor carrega página imediatamente ao instalar no OmniAppMarketModal e expõe UniversalAutoSchemaContentFields", () => {
      const editorSrc = fs.readFileSync(path.join(ROOT, "src/components/builder/OmniEditor.tsx"), "utf8");
      expect(editorSrc).toContain("onAppInstalled");
      expect(editorSrc).toContain("getVisibleBuilderBlocks");
      expect(editorSrc).toContain("onUpdateGlobalTheme");

      const inspectorSrc = fs.readFileSync(
        path.join(ROOT, "src/components/builder/universal-block-inspector.tsx"),
        "utf8",
      );
      expect(inspectorSrc).toContain("UniversalAutoSchemaContentFields");
      expect(inspectorSrc).toContain("blockSupportsDataBinding");
      expect(inspectorSrc).toContain("documentTheme");
    });
  });
});
