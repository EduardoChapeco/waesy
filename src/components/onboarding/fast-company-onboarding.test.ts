import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { findCityByLabel, formatBrazilianCityName } from "@/lib/constants/cities";
import { resolveCategoryFromCnae } from "@/lib/niches/cnae-niche-mapper";

describe("Onboarding E2E Integrity — CNAE, Cidades, Shell, Cropper e Buckets", () => {
  it("normaliza nomes de cidades brasileiras em caixa alta da BrasilAPI e encontra cidades canônicas sem acento", () => {
    expect(formatBrazilianCityName("SAO MIGUEL DO OESTE")).toBe("Sao Miguel do Oeste");
    expect(formatBrazilianCityName("FLORIANOPOLIS")).toBe("Florianopolis");

    const matched = findCityByLabel("SAO MIGUEL DO OESTE - SC");
    expect(matched?.name).toBe("São Miguel do Oeste");
    expect(matched?.state).toBe("SC");

    const matchedNoState = findCityByLabel("CHAPECO");
    expect(matchedNoState?.name).toBe("Chapecó");
  });

  it("mapeia CNAEs principais (Turismo, Gastronomia, Advocacia, Saúde, etc.) para o nicho correto", () => {
    expect(resolveCategoryFromCnae("7911-2/00", "Agências de viagens")).toBe("turismo");
    expect(resolveCategoryFromCnae("5611-2/01", "Restaurantes e similares")).toBe("gastronomia");
    expect(resolveCategoryFromCnae("5510-8/01", "Hotéis")).toBe("hospedagem");
    expect(resolveCategoryFromCnae("6911-7/01", "Serviços advocatícios")).toBe("advocacia");
    expect(resolveCategoryFromCnae("6920-6/01", "Atividades de contabilidade")).toBe("contabilidade");
    expect(resolveCategoryFromCnae("8630-5/03", "Atividade médica ambulatorial")).toBe("clinica");
    expect(resolveCategoryFromCnae("4520-0/01", "Serviços de manutenção e reparação mecânica de veículos")).toBe("oficina");
  });

  it("garante que /criar-negocio é standalone no AppShell (sem sidebar do marketplace)", () => {
    const appShell = fs.readFileSync(path.resolve("src/components/shell/app-shell.tsx"), "utf-8");
    expect(appShell).toContain('location.pathname.startsWith("/criar-negocio")');
  });

  it("garante que ImageCropperDialog tem espaçamento para o botão fechar (pr-14) e alvos táteis >= 44px", () => {
    const cropper = fs.readFileSync(path.resolve("src/components/ui/image-cropper-dialog.tsx"), "utf-8");
    expect(cropper).toContain("pr-14");
    expect(cropper).toContain("sm:max-w-3xl");
    expect(cropper).toContain("min-h-11");
  });

  it("garante que CityCombobox sincroniza valor externo (CNPJ/CEP) e suporta ocultar bairro/label duplicados", () => {
    const combobox = fs.readFileSync(path.resolve("src/components/ui/city-combobox.tsx"), "utf-8");
    expect(combobox).toContain("hideNeighborhood");
    expect(combobox).toContain("hideLabel");
    expect(combobox).toContain("hideHelperText");
    expect(combobox).toContain("useEffect");
  });

  it("garante que migration 20270623000000 corrige stores.avatar_url, blinda sync_store_to_directory e provisiona buckets", () => {
    const sql = fs.readFileSync(
      path.resolve("supabase/migrations/20270623000000_fix_stores_avatar_url_and_storage_buckets.sql"),
      "utf-8"
    );
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS avatar_url TEXT");
    expect(sql).toContain("to_jsonb(NEW)");
    expect(sql).toContain("'avatars'");
    expect(sql).toContain("'covers'");
    expect(sql).toContain("'store-assets'");
    expect(sql).toContain("'cms-media'");
  });

  it("normaliza handle Instagram sem @ para instagram.com sem gerar domínio inválido e remove cards simulados no display", () => {
    const onboardingSrc = fs.readFileSync(
      path.resolve("src/components/onboarding/fast-company-onboarding.tsx"),
      "utf-8",
    );
    expect(onboardingSrc).toContain("https://www.instagram.com/${cleanHandle}/");
    expect(onboardingSrc).toContain("notifyOnboardingProgressUpdated");
    expect(onboardingSrc).toContain("Será provisionado automaticamente ao concluir:");
    expect(onboardingSrc).toContain("Identificação Legal &amp; Nicho");
    expect(onboardingSrc).toContain("Localização &amp; Pino no Mapa");
    expect(onboardingSrc).toContain("a confirmar");
    expect(onboardingSrc).toContain("moodboardStyle={moodboardStyle}");
    expect(onboardingSrc).not.toContain("aiUrlInput");
    expect(onboardingSrc).not.toContain('className="h-24"');

    const displaySrc = fs.readFileSync(
      path.resolve("src/components/onboarding/ai-live-extraction-display.tsx"),
      "utf-8",
    );
    expect(displaySrc).toContain("isInstagramTarget");
    expect(displaySrc).toContain("Acessando perfil do Instagram...");
    expect(displaySrc).not.toContain("Sem print");
  });

  it("garante fallback real Steel /v1/scrape no pipeline de onboarding para Instagram e SPAs", () => {
    const pipelineSrc = fs.readFileSync(
      path.resolve("src/services/onboarding-pipeline.server.ts"),
      "utf-8",
    );
    expect(pipelineSrc).toContain("https://api.steel.dev/v1/scrape");
    expect(pipelineSrc).toContain("format: [\"markdown\", \"html\"]");
    expect(pipelineSrc).toContain("provisionDefaultBrandedAppForStore");
  });

  it("provisiona App Próprio a partir de BRANDED_APP_NATIVE_TEMPLATES de forma idempotente sem sobrescrever seções", () => {
    const brandedAppSrc = fs.readFileSync(
      path.resolve("src/services/branded-app.functions.ts"),
      "utf-8",
    );
    expect(brandedAppSrc).toContain("materializeTemplateSectionsForApp");
    expect(brandedAppSrc).toContain("if (!existingSectionsCount || existingSectionsCount === 0)");
    expect(brandedAppSrc).toContain('provisionedBy === "auto_onboarding"');
    expect(brandedAppSrc).toContain("secondary_color");
  });

  it("aplica regra econômica R$ 0,00 para anfitrião de Condomínio / Salão-Parceiro", async () => {
    const { resolveOnboardingPlanProvisioning } = await import("@/services/company-mvp.functions");
    const decision = resolveOnboardingPlanProvisioning({
      selectedPlan: "professional",
      billingCycle: "monthly",
      operationalModel: "condo_salon_partner",
    });
    expect(decision.chargeAmountCents).toBe(0);
    expect(decision.requiresCheckout).toBe(false);
    expect(decision.maxStaffUsers).toBeGreaterThanOrEqual(100);
  }, 15000);

  it("extrai chave Pix, formas de pagamento e horário de atendimento do HTML/Markdown (EARS-A04)", async () => {
    const { extractDeterministicFactsFromHtml } = await import("@/services/onboarding-pipeline.server");
    const facts = extractDeterministicFactsFromHtml(
      "<p>Aceitamos Pix e Cartão de Crédito em até 6x. Chave Pix: financeiro@estudio.com.br</p>",
      "Horário de atendimento: Seg a Sex 09h às 19h",
    );
    expect(facts.pixKey).toBe("financeiro@estudio.com.br");
    expect(facts.paymentMethods).toContain("pix");
    expect(facts.paymentMethods).toContain("credit_card");
    expect(facts.workingHours).toContain("Seg a Sex");
  });

  it("garante migração SQL com ENABLE + FORCE ROW LEVEL SECURITY para store_locations, store_rooms, condo_partner_rules e staff_magic_links", () => {
    const sql = fs.readFileSync(
      path.resolve("supabase/migrations/20270804000000_onboarding_locations_rooms_condo_and_staff_magic_links.sql"),
      "utf-8",
    );
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.store_locations");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.store_rooms");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.condo_partner_rules");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.staff_magic_links");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON TABLE public.staff_magic_links FROM anon");
  });
});
