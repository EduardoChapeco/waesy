import { describe, it, expect, vi, beforeEach } from "vitest";
import { saveStoreSettingsSchema, _saveStoreSettings } from "@/services/store.functions";

const mockClearIdentityCache = vi.fn().mockResolvedValue(undefined);
const mockGetServerIdentity = vi.fn().mockResolvedValue({
  id: "user-owner-123",
  role: "owner",
  store_id: "store-uuid-123",
  isPlatformAdmin: false,
  memberships: [{ store_id: "store-uuid-123", role: "owner" }],
});

const tableUpdates: Record<string, any[]> = {};

vi.mock("@/lib/server-access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server-access")>();
  return {
    ...actual,
    getServerIdentity: (...args: any[]) => mockGetServerIdentity(...args),
    clearIdentityCache: (...args: any[]) => mockClearIdentityCache(...args),
    assertStoreAccess: vi.fn(),
    assertOwnerAccess: vi.fn(),
  };
});

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: { settings: { segment: "tourism" } },
            error: null,
          }),
          maybeSingle: async () => ({
            data: { id: `${table}-1`, logos: { main_url: null, icon_url: null, cover_url: null } },
            error: null,
          }),
        }),
      }),
      update: (payload: any) => {
        if (!tableUpdates[table]) tableUpdates[table] = [];
        tableUpdates[table].push(payload);
        return {
          eq: async () => ({ data: payload, error: null }),
        };
      },
    }),
  }),
}));

describe("Gestão de Lojas & Tenant — Ciclo 2 Microfase 2.1", () => {
 describe("Validação de Schema de Configurações da Loja", () => {
 it("valida payload completo de configurações da loja", () => {
 const validSettings = {
 name: "Waesy Matriz Florianópolis",
 email: "gestao@usewaesy.com",
 phone: "(48) 99999-8888",
 cnpj: "12.345.678/0001-90",
 address: "Av. Beira Mar Norte, 1000",
 city: "Florianópolis",
 state: "SC",
 zip_code: "88015-000",
 description: "Unidade modelo do ecossistema Waesy",
 segment: "gastronomy",
 type: "food_service",
 niche: "gastronomy",
 enabled_modules: ["catalog", "orders", "pos", "delivery", "stock"],
 order_types: {
 delivery: true,
 takeout: true,
 dine_in: true,
 },
 };

 const parsed = saveStoreSettingsSchema.safeParse(validSettings);
 expect(parsed.success).toBe(true);
 });

 it("rejeita nome de loja com menos de 2 caracteres", () => {
 const invalidSettings = {
 name: "J",
 };

 const parsed = saveStoreSettingsSchema.safeParse(invalidSettings);
 expect(parsed.success).toBe(false);
 });

 it("aceita e-mail vazio ou opcional", () => {
 const settingsWithoutEmail = {
 name: "Lanchonete Central",
 email: "",
 };

 const parsed = saveStoreSettingsSchema.safeParse(settingsWithoutEmail);
 expect(parsed.success).toBe(true);
 });

 it("valida modalidades de atendimento padrão (delivery, takeout, dine_in)", () => {
 const settings = {
 name: "Empório Sul",
 order_types: {
 delivery: true,
 takeout: false,
 dine_in: false,
 },
 };

 const parsed = saveStoreSettingsSchema.safeParse(settings);
 expect(parsed.success).toBe(true);
 if (parsed.success) {
 expect(parsed.data.order_types?.delivery).toBe(true);
 expect(parsed.data.order_types?.takeout).toBe(false);
 }
 });
 });

 describe("Propagação Bilateral de Logo, Banner e Favicon (_saveStoreSettings)", () => {
   beforeEach(() => {
     for (const k of Object.keys(tableUpdates)) {
       delete tableUpdates[k];
     }
     mockClearIdentityCache.mockClear();
   });

   it("propaga logoUrl, bannerUrl e faviconUrl para stores, brand_kits, brand_dna_profiles, store_pwa_configs, theme_settings, directory_listings e invalida cache de identidade", async () => {
     const res = await _saveStoreSettings({
       name: "EXCELENCIA TOUR",
       logoUrl: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       bannerUrl: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
       faviconUrl: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
     } as any);

     expect(res).toEqual({ status: "success" });
     expect(mockClearIdentityCache).toHaveBeenCalledTimes(1);

     // 1. stores
     expect(tableUpdates.stores?.[0]).toMatchObject({
       name: "EXCELENCIA TOUR",
       logo_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       banner_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
       settings: expect.objectContaining({
         logoUrl: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
         logo_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
         bannerUrl: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
         banner_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
         faviconUrl: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
         favicon_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
       }),
     });

     // 2. brand_kits
     expect(tableUpdates.brand_kits?.[0]).toMatchObject({
       logo_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       icon_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
       logos: {
         main_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
         icon_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
         cover_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
       },
     });

     // 3. brand_dna_profiles
     expect(tableUpdates.brand_dna_profiles?.[0]).toMatchObject({
       logos: {
         main_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
         icon_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
         cover_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
       },
     });

     // 4. store_pwa_configs
     expect(tableUpdates.store_pwa_configs?.[0]).toMatchObject({
       logo_square_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       favicon_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
       icon_192_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
       icon_512_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       cover_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
       banner_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
     });

     // 5. theme_settings
     expect(tableUpdates.theme_settings?.[0]).toMatchObject({
       logo_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       favicon_url: "https://storage.waesy.com.br/cms-media/favicon-excelencia.png",
       hero_background_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
     });

     // 6. directory_listings
     expect(tableUpdates.directory_listings?.[0]).toMatchObject({
       logo_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       avatar_url: "https://storage.waesy.com.br/cms-media/logo-excelencia.png",
       banner_url: "https://storage.waesy.com.br/cms-media/banner-excelencia.png",
     });
   });
 });
});
