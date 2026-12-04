import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildDefaultStoreBiolinks,
  isCompleteValidCnpj,
  normalizeCepAutofillResult,
  normalizeCnpjAutofillResult,
  resolveCategoryFromCnae,
  resolveEnterpriseNicheFromCnae,
} from "./company-autofill";

describe("company-autofill — Mapeamento CNAE, CNPJ, CEP e Reuso", () => {
  it("mapeia CNAEs para categorias de /criar-negocio e nichos de /onboarding/empresa", () => {
    expect(resolveCategoryFromCnae("7911-2/00", "Agências de viagens")).toBe("turismo");
    expect(resolveEnterpriseNicheFromCnae("7911-2/00", "Agências de viagens")).toBe("turismo");

    expect(resolveCategoryFromCnae("5611-2/01", "Restaurantes e similares")).toBe("gastronomia");
    expect(resolveEnterpriseNicheFromCnae("5611-2/01", "Restaurantes e similares")).toBe("gastronomia");

    expect(resolveCategoryFromCnae("4781-4/00", "Comércio varejista de artigos do vestuário")).toBe("comercio");
    expect(resolveEnterpriseNicheFromCnae("4781-4/00", "Comércio varejista de artigos do vestuário")).toBe("varejo");

    expect(resolveCategoryFromCnae("6911-7/01", "Serviços advocatícios")).toBe("advocacia");
    expect(resolveEnterpriseNicheFromCnae("6911-7/01", "Serviços advocatícios")).toBe("juridico");
  });

  it("valida corretamente CNPJs completos vs inválidos ou incompletos", () => {
    expect(isCompleteValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isCompleteValidCnpj("11.222.333/0001-99")).toBe(false);
    expect(isCompleteValidCnpj("11.222.333/0001")).toBe(false);
  });

  it("normaliza resposta de lookupCnpj preenchendo razão social, fantasia, endereço, CNAE e nicho", () => {
    const normalized = normalizeCnpjAutofillResult({
      tradeName: "Embarque 22",
      corporateName: "Embarque 22 Turismo Ltda",
      phone: "49999887766",
      email: "contato@embarque22.com.br",
      address: {
        street: "Av. Getúlio Vargas",
        number: "1200",
        complement: "Sala 2",
        neighborhood: "centro",
        city: "chapeco",
        state: "sc",
        cep: "89801000",
        latitude: -27.1004,
        longitude: -52.6152,
      },
      mainCnae: {
        code: "7911200",
        description: "Agências de viagens",
      },
    });

    expect(normalized.tradeName).toBe("Embarque 22");
    expect(normalized.corporateName).toBe("Embarque 22 Turismo Ltda");
    expect(normalized.phone).toBe("(49) 99988-7766");
    expect(normalized.email).toBe("contato@embarque22.com.br");
    expect(normalized.cep).toBe("89801-000");
    expect(normalized.state).toBe("SC");
    expect(normalized.quickCategory).toBe("turismo");
    expect(normalized.enterpriseNiche).toBe("turismo");
    expect(normalized.latitude).toBe(-27.1004);
  });

  it("normaliza resposta de lookupCep preenchendo rua, bairro, cidade/UF e coordenadas", () => {
    const normalized = normalizeCepAutofillResult(
      {
        street: "Rua Marcílio Dias",
        neighborhood: "Centro",
        city: "São Miguel do Oeste",
        state: "sc",
        latitude: -26.7254,
        longitude: -53.5186,
      },
      "89900-000"
    );

    expect(normalized.cep).toBe("89900-000");
    expect(normalized.street).toBe("Rua Marcílio Dias");
    expect(normalized.city).toBe("São Miguel do Oeste");
    expect(normalized.state).toBe("SC");
    expect(normalized.latitude).toBe(-26.7254);
  });

  it("garante que /onboarding/empresa e /criar-negocio compartilham useCompanyAutofill sem duplicação", () => {
    const empresaSrc = fs.readFileSync(path.resolve("src/routes/onboarding.empresa.tsx"), "utf8");
    const fastSrc = fs.readFileSync(path.resolve("src/components/onboarding/fast-company-onboarding.tsx"), "utf8");

    expect(empresaSrc).toContain("useCompanyAutofill");
    expect(empresaSrc).toContain("maybeAutoLookupCnpj");
    expect(empresaSrc).toContain("maybeAutoLookupCep");
    expect(empresaSrc).toContain("OnboardingMapPicker");
    expect(fastSrc).toContain("useCompanyAutofill");
    expect(fastSrc).toContain("maybeAutoLookupCnpj");
    expect(fastSrc).toContain("OnboardingMapPicker");
    expect(fastSrc).toContain("LiveCompanyPreview");
  });

  it("gera biolinks padrão (WhatsApp, App/Catálogo, Instagram, Site e Mapa) sem links vazios", () => {
    const links = buildDefaultStoreBiolinks({
      slug: "embarque-22",
      phone: "(49) 99988-7766",
      instagram: "@embarque22",
      website: "https://embarque22.com.br",
      city: "Chapecó",
      state: "SC",
    });

    expect(links.map((l) => l.id)).toEqual([
      "biolink-whatsapp",
      "biolink-app",
      "biolink-instagram",
      "biolink-site",
      "biolink-map",
    ]);
    expect(links[0]?.url).toBe("https://wa.me/5549999887766");
    expect(links[1]?.url).toBe("/app/embarque-22");
    expect(links[2]?.url).toBe("https://instagram.com/embarque22");
    expect(links[3]?.url).toBe("https://embarque22.com.br");
    expect(links[4]?.url).toContain("Chapec");
  });

  it("garante que enterprise-onboarding.functions.ts não envia cnpj ou status para organizations e mantém endereço detalhado em settings", () => {
    const src = fs.readFileSync(path.resolve("src/services/enterprise-onboarding.functions.ts"), "utf8");
    const orgInsertMatch = src.match(/\.from\("organizations"\)\s*\.insert\(\{([\s\S]*?)\}\)/);
    expect(orgInsertMatch).not.toBeNull();
    expect(orgInsertMatch?.[1]).not.toContain("cnpj");
    expect(orgInsertMatch?.[1]).not.toContain("status");

    const storePayloadMatch = src.match(/const storePayload\s*=\s*\{([\s\S]*?)\};/);
    expect(storePayloadMatch).not.toBeNull();
    expect(storePayloadMatch?.[1]).toContain("organization_id");
    expect(storePayloadMatch?.[1]).toContain("zip_code");
    expect(storePayloadMatch?.[1]).toContain("primary_niche_id");
    expect(storePayloadMatch?.[1]).toContain("vertical_sku");
    expect(storePayloadMatch?.[1]).toContain("plan_tier");
    expect(storePayloadMatch?.[1]).toContain("subscription_status");
    expect(storePayloadMatch?.[1]).toContain("enabled_modules");
    expect(storePayloadMatch?.[1]).not.toContain("street:");
    expect(storePayloadMatch?.[1]).not.toContain("neighborhood:");
    expect(storePayloadMatch?.[1]).not.toContain("latitude:");
    expect(src).toContain("buildDefaultStoreBiolinks");
    expect(src).toContain("provisionDefaultBrandedAppForStore");
  });

  it("garante conformidade estrita das colunas reais do banco em identity, company-mvp, onboarding e onboarding-pipeline", () => {
    const identitySrc = fs.readFileSync(path.resolve("src/services/identity.functions.ts"), "utf8");
    const identityOrgInsert = identitySrc.match(/\.from\("organizations"\)\s*\.insert\(\{([\s\S]*?)\}\)/);
    expect(identityOrgInsert).not.toBeNull();
    expect(identityOrgInsert?.[1]).not.toContain("cnpj");
    expect(identityOrgInsert?.[1]).not.toContain("status");

    const mvpSrc = fs.readFileSync(path.resolve("src/services/company-mvp.functions.ts"), "utf8");
    const mvpCatMatch = mvpSrc.match(/const catPayload\s*=\s*defaultCategories\.map\([\s\S]*?\}\)\);/);
    expect(mvpCatMatch?.[0]).toContain("sort_order:");
    expect(mvpCatMatch?.[0]).toContain('status: "active"');
    expect(mvpCatMatch?.[0]).not.toContain("position:");
    expect(mvpCatMatch?.[0]).not.toContain("is_active:");

    const mvpProdInsert = mvpSrc.match(/\.from\("products"\)\.insert\(\{([\s\S]*?)\}\)/);
    expect(mvpProdInsert).not.toBeNull();
    expect(mvpProdInsert?.[1]).toContain("title:");
    expect(mvpProdInsert?.[1]).toContain("slug:");
    expect(mvpProdInsert?.[1]).toContain("attributes:");
    expect(mvpProdInsert?.[1]).not.toMatch(/\bname\s*:/);
    expect(mvpProdInsert?.[1]).not.toContain("is_active:");
    expect(mvpProdInsert?.[1]).not.toContain("metadata:");

    const onbSrc = fs.readFileSync(path.resolve("src/services/onboarding.functions.ts"), "utf8");
    const onbCatMatch = onbSrc.match(/const categoriesPayload\s*=\s*defaultCategories\.map\([\s\S]*?\}\)\);/);
    expect(onbCatMatch?.[0]).toContain("sort_order:");
    expect(onbCatMatch?.[0]).not.toContain("position:");
    expect(onbSrc).not.toContain("banner_url: data.bannerUrl || null,\n });");

    const pipeSrc = fs.readFileSync(path.resolve("src/services/onboarding-pipeline.server.ts"), "utf8");
    const pipeProdInsert = pipeSrc.match(/\.from\("products"\)\.insert\(\{([\s\S]*?)\}\)/);
    expect(pipeProdInsert).not.toBeNull();
    expect(pipeProdInsert?.[1]).toContain("title:");
    expect(pipeProdInsert?.[1]).toContain("slug:");
    expect(pipeProdInsert?.[1]).toContain("attributes:");
    expect(pipeProdInsert?.[1]).not.toMatch(/\bname\s*:/);
    expect(pipeProdInsert?.[1]).not.toContain("is_active:");
    expect(pipeProdInsert?.[1]).not.toContain("metadata:");

    const pipeDirUpsert = pipeSrc.match(/\.from\("directory_listings"\)\.upsert\(\s*\{([\s\S]*?)\},/);
    expect(pipeDirUpsert).not.toBeNull();
    expect(pipeDirUpsert?.[1]).toContain("business_name:");
    expect(pipeDirUpsert?.[1]).toContain("contact_phone:");
    expect(pipeDirUpsert?.[1]).toContain("website_url:");
    expect(pipeDirUpsert?.[1]).not.toContain("title:");
    expect(pipeDirUpsert?.[1]).not.toContain("is_active:");
  });

  it("garante que /onboarding/empresa exibe apenas segmentos reais sem nomes internos de sistema", () => {
    const empresaSrc = fs.readFileSync(path.resolve("src/routes/onboarding.empresa.tsx"), "utf8");
    for (const forbidden of ["Waesy Pro", "Waesy Talk", "Waesy Copilot", "(Wider)", "(Eventio)", "(Juris)", "(WowBook)"]) {
      expect(empresaSrc).not.toContain(forbidden);
    }
    expect(empresaSrc).toContain("street={street}");
    expect(empresaSrc).toContain("number={number}");
  });

  it("garante geocodificação precisa por rua+número (sem centroide rural de CEP 000) e normalização de UF", () => {
    const pubApisSrc = fs.readFileSync(path.resolve("src/services/public-apis.functions.ts"), "utf8");
    expect(pubApisSrc).toContain("geocodeStructuredAddress");
    expect(pubApisSrc).toContain("normalizeBrazilianStateUf");
    expect(pubApisSrc).toContain("findAddressCandidates");
    expect(pubApisSrc).toContain('!zipCode.endsWith("000")');

    const mapPickerSrc = fs.readFileSync(path.resolve("src/components/onboarding/onboarding-map-picker.tsx"), "utf8");
    expect(mapPickerSrc).toContain("geocodeStructuredAddress");
    expect(mapPickerSrc).toContain('map.on("click"');
  });
});
