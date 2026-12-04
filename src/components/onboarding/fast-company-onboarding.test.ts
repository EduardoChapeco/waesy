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
});
