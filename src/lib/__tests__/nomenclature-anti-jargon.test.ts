import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN_UI_JARGON: Array<{ label: string; regex: RegExp }> = [
  { label: "Motor Estatístico Preditivo", regex: /Motor Estat[ií]stico Preditivo/i },
  { label: "EWMA na UI", regex: /\bEWMA\b/ },
  { label: "Cenário P10/P50/P90", regex: /\((?:P10|P50|P90)\)|Proje[cç][aã]o P50|Estat[ií]stica P10\/P50\/P90/i },
  { label: "Índice Sazonal S_m", regex: /S_m\b/ },
  { label: "Confiança Amostral", regex: /Confian[cç]a Amostral/i },
  { label: "Pipeline Ponderado", regex: /Pipeline Ponderado/i },
  { label: "Forecast de Fechamento", regex: /Forecast de Fechamento/i },
  { label: "Crescimento MoM", regex: /Crescimento MoM/i },
  { label: "Sovereign Swarm / McFadden / Chronos / Concordia", regex: /Sovereign Swarm|Logit de McFadden|Chronos TGN|DeepMind Concordia|Truth-Loop/i },
  { label: "Bancada Amostral", regex: /Bancada Amostral/i },
  { label: "Boost ACID / Invoice Ledger", regex: /Boost ACID|Invoice Ledger|Ad-Ledger/i },
  { label: "Ghost Tenant", regex: /Ghost Tenant/i },
  { label: "Gov Harvester", regex: /Gov Harvester/i },
  { label: "Eixo Neural", regex: /Eixo Neural/i },
  { label: "Zero-PII", regex: /Zero-PII/i },
  { label: "Máscara Canônica / Catálogo Canônico / Destino Canônico", regex: /M[aá]scara Can[oô]nica|Cat[aá]logo Can[oô]nico|Destino Can[oô]nico|Superf[ií]cie Tonal Can[oô]nica/i },
  { label: "Carimbo Forense / Certidão Forense / Nível Militar", regex: /Carimbo Forense|Certid[aã]o Forense|N[ií]vel Militar/i },
  { label: "Telemetria em relatórios de cliente/negócio", regex: /Telemetria de (?:Hospedagens|Destinos|Frota)|Telemetria IP|Registrando com Telemetria|telemetria militar|telemetria probat[oó]ria/i },
  { label: "Jargão de Squad/Workflow/Brand Kit/Rooming List", regex: /Projetar Novo Squad|Instanciar Squad|Rooming List de Hospedagem|Brand Kit Oficial|Novo Workflow|Cumprimento de SLA|Margem SLA/i },
  { label: "Jargão de Pricing/Landing", regex: /Copilots ag[eê]nticos|estoque can[oô]nico|RLS Zero-Trust|Cofre.*Multi-Tenant/i },
];

const GUARDED_UI_FILES = [
  "src/routes/workspace.relatorios.metas.tsx",
  "src/routes/workspace.relatorios.tsx",
  "src/routes/workspace.turismo.index.tsx",
  "src/routes/workspace.turismo.minhas-vendas.tsx",
  "src/routes/workspace.turismo.hoteis.tsx",
  "src/routes/workspace.turismo.destinos.tsx",
  "src/routes/workspace.turismo.frota.index.tsx",
  "src/routes/workspace.turismo.vistos.tsx",
  "src/routes/workspace.turismo.corporativo.tsx",
  "src/routes/workspace.turismo.oportunidades.tsx",
  "src/routes/workspace.turismo.grupos.$id.tsx",
  "src/routes/workspace.marketing.anuncios.tsx",
  "src/routes/workspace.marketing.telemetria.tsx",
  "src/routes/workspace.marketing.briefing.tsx",
  "src/routes/workspace.marketing.patrocinadores.tsx",
  "src/routes/workspace.marketing.canvas-pecados.tsx",
  "src/routes/workspace.marketing.vitrine.tsx",
  "src/routes/workspace.marketing.formularios.tsx",
  "src/routes/workspace.comercial.tsx",
  "src/routes/workspace.clientes.$id.tsx",
  "src/routes/workspace.simulacao.tsx",
  "src/routes/workspace.simlab.focus-group.tsx",
  "src/routes/workspace.automacoes.tsx",
  "src/routes/workspace.licitacoes.tsx",
  "src/routes/workspace.suporte.tsx",
  "src/routes/workspace.inteligencia.radar.tsx",
  "src/routes/workspace.squads.index.tsx",
  "src/routes/workspace.match-time.tsx",
  "src/routes/workspace.captacao.ndas.tsx",
  "src/routes/m.consent.$leadId.tsx",
  "src/routes/_store.conta.colaborador.tsx",
  "src/routes/_store.conta.seguranca.tsx",
  "src/routes/_store.conta.tokens.tsx",
  "src/routes/_store.gift-cards.index.tsx",
  "src/routes/_store.afiliados.tsx",
  "src/routes/admin-master.auditoria-forense.tsx",
  "src/routes/admin-master.ads-network.tsx",
  "src/routes/admin-master.simlabs.tsx",
  "src/lib/workspace-navigation.ts",
  "src/components/simlab/simlab-research-panel.tsx",
  "src/components/simlab/SimLabQuickTestSheet.tsx",
  "src/components/simlab/simlab-review-panel.tsx",
  "src/components/marketing/meta-dual-plane-panel.tsx",
  "src/components/mining/mining-dashboard.tsx",
  "src/components/ui/image-cropper-dialog.tsx",
  "src/components/ui/hotel-combobox.tsx",
  "src/lib/vertical-landing-presets.ts",
  "src/lib/monetization-engine.ts",
  "src/lib/builder/builder-registry.ts",
  "src/lib/builder/omni-templates.ts",
  "src/components/settings/brand-kit-manager-panel.tsx",
  "src/components/onboarding/fast-company-onboarding.tsx",
  "src/components/squads/squad-architect-sheet.tsx",
  "src/components/branded-app/branded-app-workspace-editor.tsx",
  "src/components/admin/gmaps-scraper-panel.tsx",
  "src/components/tourism/groups/rooming-list-manager.tsx",
  "src/components/tourism/crm/TourismPipeCardDossier.tsx",
  "src/routes/workspace.marketing.pixels.tsx",
  "src/routes/workspace.whatsapp.automacoes.tsx",
  "src/routes/workspace.pedidos.tempo-preparo.tsx",
];

describe("Nomenclatura Comercial Limpa — Trava Anti-Jargão Técnico na UI (DEC-673)", () => {
  it("garante ausência total de jargões estatísticos, acadêmicos e de engenharia nas telas de negócio e cliente", () => {
    const violations: string[] = [];

    for (const relPath of GUARDED_UI_FILES) {
      const absPath = path.resolve(process.cwd(), relPath);
      const lines = fs.readFileSync(absPath, "utf8").split(/\r?\n/);

      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (
          !trimmed ||
          trimmed.startsWith("//") ||
          trimmed.startsWith("*") ||
          trimmed.startsWith("/*") ||
          trimmed.startsWith("{/*") ||
          trimmed.startsWith("import ") ||
          trimmed.startsWith("queryKey:")
        ) {
          return;
        }
        // Ignore pure property access / identifiers in code; focus on user-visible literals/JSX
        const hasVisibleString =
          />[^<{]*[A-Za-zÀ-ÿ]{2,}[^<]*</.test(trimmed) ||
          /["'`][^"'`]*[A-Za-zÀ-ÿ]{3,}[^"'`]*["'`]/.test(trimmed) ||
          /^[A-ZÀ-Ý][A-Za-zÀ-ÿ0-9\s/•\-–—+&(),.:%]+$/.test(trimmed);
        if (!hasVisibleString) return;

        for (const rule of FORBIDDEN_UI_JARGON) {
          if (rule.regex.test(trimmed)) {
            violations.push(`${relPath}:${idx + 1} [${rule.label}] -> ${trimmed.slice(0, 110)}`);
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
