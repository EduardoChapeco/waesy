import { describe, it, expect, vi, beforeEach } from "vitest";
import { EMBEDDED_EXTENSION_BUNDLES } from "@/generated/extensions-bundle.server";
import {
  buildExtensionZip,
  ExtensionForbiddenError,
  adminToggleStoreExtensionAuth,
} from "./extensions-distributor.server";
import {
  authenticateIngest,
  resolveIngestTokenIdentity,
} from "./whatsapp-group-ingest.server";
import {
  normalizeOperatorCode,
  normalizeBrDateToIso,
  parseOperatorCsvToSyncItems,
} from "@/lib/travel-operator-sync";
import {
  parseBrlToCents,
  reconcileOperatorSyncBatch,
} from "./travel-operator-sync.server";
import * as serverAccessMod from "@/lib/server-access";
import * as supabaseMod from "@/lib/supabase";

describe("Extensions End-to-End Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. Embedded ZIP Bundles & Manifest Hygiene", () => {
    it("contém todos os pacotes sem vazamento de output CSVs, logs ou .chrome-session", () => {
      for (const key of ["infotravel_extension", "whatsapp_extension", "infotravel_miner"] as const) {
        const entries = EMBEDDED_EXTENSION_BUNDLES[key];
        expect(entries.length).toBeGreaterThan(3);

        for (const entry of entries) {
          expect(entry.path).not.toMatch(/^output\//i);
          expect(entry.path).not.toMatch(/\.log$/i);
          expect(entry.path).not.toMatch(/\.chrome-session/i);
          expect(entry.path).not.toMatch(/^node_modules\//i);
        }
      }
    });

    it("manifest da extensão Infotravel cobre Orinter, Incomum, FRT, Schultz, *.infotravel.com.br e ícones MV3 sem wildcard redundante", () => {
      const entries = EMBEDDED_EXTENSION_BUNDLES.infotravel_extension;
      const manifestEntry = entries.find((e) => e.path === "manifest.json");
      expect(manifestEntry).toBeDefined();

      const manifest = JSON.parse(Buffer.from(manifestEntry!.base64, "base64").toString("utf-8"));
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.icons["16"]).toBe("icons/icon16.png");
      expect(manifest.permissions).toContain("scripting");
      expect(manifest.optional_host_permissions).toContain("https://*/*");
      expect(manifest.optional_host_permissions).not.toContain("http://*/*");
      expect(manifest.host_permissions).toEqual(
        expect.arrayContaining([
          "*://*.orinter.com.br/*",
          "*://*.incomumviagens.com.br/*",
          "*://*.frt.com.br/*",
          "*://*.schultz.com.br/*",
          "*://*.infotravel.com.br/*",
        ]),
      );
      expect(manifest.host_permissions).not.toContain("*://*/*infotravel*");
      expect(manifest.content_scripts?.[0]?.matches ?? []).not.toContain("*://*/*infotravel*");

      for (const iconPath of ["icons/icon16.png", "icons/icon48.png", "icons/icon128.png"]) {
        const iconEntry = entries.find((e) => e.path === iconPath);
        expect(iconEntry).toBeDefined();
        const buf = Buffer.from(iconEntry!.base64, "base64");
        expect(buf.readUInt32BE(0)).toBe(0x89504e47); // Assinatura PNG
      }
    });

    it("buildExtensionZip funciona usando bundle embutido com assinatura PKZIP válida", async () => {
      const zip = await buildExtensionZip("infotravel_extension");
      expect(zip.filename).toBe("waesy-sync-infotravel-v2.2.zip");
      expect(zip.buffer.readUInt32LE(0)).toBe(0x04034b50);
    });

    it("ExtensionForbiddenError expõe status HTTP 403", () => {
      const err = new ExtensionForbiddenError("Bloqueado");
      expect(err.status).toBe(403);
      expect(err.name).toBe("ExtensionForbiddenError");
    });
  });

  describe("2. Governança Bilateral (stores.settings + workspace_feature_grants)", () => {
    it("sincroniza workspace_feature_grants quando adminToggleStoreExtensionAuth habilita/desabilita extensão", async () => {
      vi.spyOn(serverAccessMod, "getServerIdentity").mockResolvedValue({
        id: "admin-uuid-1",
        isPlatformAdmin: true,
        role: "admin_master",
      } as any);

      const grantUpserts: any[] = [];
      const mockSupabase: any = {
        from: vi.fn((table: string) => {
          if (table === "stores") {
            const storeData = {
              id: "store-parceira-1",
              settings: { authorized_extensions: [] as string[] },
            };
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({ data: storeData, error: null }),
                  maybeSingle: vi.fn().mockResolvedValue({ data: storeData, error: null }),
                }),
              }),
              update: vi.fn((payload: any) => {
                if (payload?.settings) storeData.settings = payload.settings;
                return {
                  eq: vi.fn().mockResolvedValue({ error: null }),
                };
              }),
            };
          }
          if (table === "workspace_feature_grants") {
            return {
              upsert: vi.fn((payload: any) => {
                grantUpserts.push(payload);
                return Promise.resolve({ error: null });
              }),
            };
          }
          return {};
        }),
      };
      vi.spyOn(supabaseMod, "getServerClient").mockReturnValue(mockSupabase);

      const enabledRes = await adminToggleStoreExtensionAuth({
        storeId: "store-parceira-1",
        extensionType: "infotravel_extension",
        authorized: true,
      });
      expect(enabledRes.authorizedExtensions).toContain("infotravel_extension");
      expect(grantUpserts).toHaveLength(1);
      expect(grantUpserts[0]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            store_id: "store-parceira-1",
            feature_key: "infotravel_sync",
            enabled: true,
          }),
        ]),
      );

      const disabledRes = await adminToggleStoreExtensionAuth({
        storeId: "store-parceira-1",
        extensionType: "infotravel_extension",
        authorized: false,
      });
      expect(disabledRes.authorizedExtensions).not.toContain("infotravel_extension");
      expect(grantUpserts[1]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            store_id: "store-parceira-1",
            feature_key: "infotravel_sync",
            enabled: false,
          }),
        ]),
      );
    });
  });

  describe("3. Autenticação Escopada por Feature Key", () => {
    it("rejeita infotravel_sync se a loja só tiver whatsapp_group_ingest e resolve whoami com scopes", async () => {
      const mockSupabase: any = {
        from: vi.fn((table: string) => {
          if (table === "ingest_tokens") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: "token-1",
                      store_id: "store-parceira-wa",
                      revoked_at: null,
                      expires_at: "2099-01-01T00:00:00Z",
                    },
                    error: null,
                  }),
                }),
              }),
              update: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            };
          }
          if (table === "workspace_feature_grants") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn((_col: string, _val: string) => ({
                  eq: vi.fn((_c2: string, val2: any) => {
                    if (val2 === true) {
                      return Promise.resolve({
                        data: [{ feature_key: "whatsapp_group_ingest", enabled: true }],
                        error: null,
                      });
                    }
                    return {
                      maybeSingle: vi.fn().mockResolvedValue({
                        data: val2 === "whatsapp_group_ingest" ? { enabled: true } : null,
                        error: null,
                      }),
                    };
                  }),
                })),
              }),
              upsert: vi.fn().mockResolvedValue({ error: null }),
            };
          }
          if (table === "stores") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: "store-parceira-wa",
                      name: "Agência Só Whats",
                      slug: "agencia-so-whats",
                      city: "Chapecó",
                      settings: { authorized_extensions: ["whatsapp_extension"] },
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {};
        }),
      };
      vi.spyOn(supabaseMod, "getServerClient").mockReturnValue(mockSupabase);

      const req = new Request("https://waesy.com.br/api/v1/ingest/infotravel-reservations", {
        headers: { Authorization: "Bearer wae_1234567890abcdef1234567890abcdef" },
      });

      const forbiddenInfotravel = await authenticateIngest(req, "infotravel_sync");
      expect(forbiddenInfotravel.ok).toBe(false);
      if (!forbiddenInfotravel.ok) expect(forbiddenInfotravel.status).toBe(403);

      const allowedWa = await authenticateIngest(req, "whatsapp_group_ingest");
      expect(allowedWa.ok).toBe(true);

      const identity = await resolveIngestTokenIdentity(req);
      expect(identity.ok).toBe(true);
      if (identity.ok) {
        expect(identity.scopes).toEqual(["whatsapp_group_ingest"]);
        expect(identity.store.name).toBe("Agência Só Whats");
      }
    });
  });

  describe("4. Parser CSV RFC-4180 Canônico & Normalização de Operadoras", () => {
    it("normaliza operadores e datas BR e agrupa múltiplos passageiros da mesma reserva", () => {
      expect(normalizeOperatorCode("FRT Operadora")).toBe("frt");
      expect(normalizeOperatorCode("Schultz Turismo")).toBe("schultz");
      expect(normalizeBrDateToIso("15/08/2027")).toBe("2027-08-15");
      expect(parseBrlToCents("R$ 12.450,90")).toBe(1245090);

      const csv = [
        "\uFEFF\"ID Reserva\";\"Status Reserva\";\"Data Criacao\";\"Check-in\";\"Check-out\";\"Operadora\";\"Contato Titular\";\"Email Contato\";\"Telefone Contato\";\"Nome Passageiro\";\"CPF Passageiro\";\"Data Nascimento\";\"Idade\";\"Tipo (ADT/CHD/INF)\";\"E Titular?\";\"Hotel / Destino\";\"Acomodacao\";\"Localizador\";\"Valor Total Venda (R$)\";\"Taxas Inclusas (R$)\";\"Impostos Inclusos (R$)\";\"Forma de Pagamento\";\"Status Pagamento\";\"Score Confianca\";\"Banco Emissor\";\"Parcelamento\";\"Comissao Agencia (R$)\"",
        "\"13567890\";\"Confirmada\";\"20/10/2026\";\"10/01/2027\";\"17/01/2027\";\"frt\";\"Carlos Silva\";\"carlos@teste.com\";\"(49) 99999-8888\";\"Carlos Silva\";\"12345678901\";\"15/05/1982\";\"44\";\"ADT\";\"SIM\";\"Resort; Cancún\";\"Master\";\"ABC123\";\"10.000,00\";\"500,00\";\"0,00\";\"Boleto Faturado\";\"Aprovado\";\"95\";\"Itaú\";\"10x\";\"1.200,00\"",
        "\"13567890\";\"Confirmada\";\"20/10/2026\";\"10/01/2027\";\"17/01/2027\";\"frt\";\"Carlos Silva\";\"carlos@teste.com\";\"(49) 99999-8888\";\"Ana Silva\";\"98765432100\";\"20/08/1985\";\"41\";\"ADT\";\"NAO\";\"Resort; Cancún\";\"Master\";\"ABC123\";\"10.000,00\";\"500,00\";\"0,00\";\"Boleto Faturado\";\"Aprovado\";\"95\";\"Itaú\";\"10x\";\"1.200,00\"",
      ].join("\n");

      const items = parseOperatorCsvToSyncItems(csv, "orinter");
      expect(items).toHaveLength(1);
      expect(items[0].operatorSlug).toBe("frt");
      expect(items[0].checkIn).toBe("10/01/2027");
      expect(items[0].hotel).toBe("Resort; Cancún");
      expect(items[0].localizador).toBe("ABC123");
      expect(items[0].passageiros).toHaveLength(2);
    });
  });

  describe("5. Reconciliação SQL Real (Colunas Verificadas)", () => {
    it("grava nas colunas reais de customers_crm, tourism_trips, trip_passengers, travel_departures_kanban e financial_sheets", async () => {
      const writes: Record<string, any[]> = {};
      const record = (table: string, row: any) => {
        if (!writes[table]) writes[table] = [];
        writes[table].push(row);
      };

      const makeChain = (table: string) => {
        const chain: any = {
          eq: vi.fn(() => chain),
          ilike: vi.fn(() => chain),
          or: vi.fn(() => chain),
          limit: vi.fn(() => chain),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
          insert: vi.fn((payload: any) => {
            const rows = Array.isArray(payload) ? payload : [payload];
            rows.forEach((r) => record(table, r));
            const first = { id: `${table}-new-1`, ...rows[0] };
            return {
              select: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: first, error: null }),
                single: vi.fn().mockResolvedValue({ data: first, error: null }),
              })),
              error: null,
            };
          }),
          update: vi.fn((payload: any) => {
            record(table, { _update: payload });
            const uChain: any = {
              eq: vi.fn(() => uChain),
              then: (resolve: any) => resolve({ error: null }),
            };
            return uChain;
          }),
        };
        return chain;
      };

      const mockSupabase: any = {
        from: vi.fn((table: string) => ({
          select: vi.fn(() => makeChain(table)),
          insert: vi.fn((payload: any) => makeChain(table).insert(payload)),
          update: vi.fn((payload: any) => makeChain(table).update(payload)),
        })),
      };
      vi.spyOn(supabaseMod, "getServerClient").mockReturnValue(mockSupabase);

      const summary = await reconcileOperatorSyncBatch({
        storeId: "store-uuid-1",
        operatorCode: "incomum",
        sourceKind: "browser_extension",
        items: [
          {
            id: "13998877",
            status: "Confirmada",
            criacao: "25/10/2026",
            checkIn: "15/02/2027",
            checkOut: "22/02/2027",
            operatorSlug: "incomum",
            contato: "Mariana Costa",
            email: "mariana@costa.com",
            telefone: "(49) 98888-1122",
            hotel: "Costão do Santinho",
            acomodacao: "Suíte Luxo",
            localizador: "LOC998",
            valorTotal: "8.500,00",
            taxas: "300,00",
            impostos: "0,00",
            comissao: "850,00",
            formaPagto: "Boleto Faturado",
            statusPagto: "Aprovado",
            scoreConfianca: 95,
            bancoEmissor: "Santander",
            parcelamento: "5x",
            passageiros: [
              { nome: "Mariana Costa", cpf: "11122233344", birthDate: "10/03/1990", tipo: "ADT", titular: true },
              { nome: "Lucas Costa", cpf: "", birthDate: "12/06/2018", tipo: "CHD", titular: false },
            ],
          },
        ],
      });

      expect(summary.success).toBe(true);
      expect(summary.reconciledTripsCount).toBe(1);
      expect(summary.reconciledCustomersCount).toBe(2);
      expect(summary.reconciledLeadsCount).toBe(2);
      expect(summary.totalPax).toBe(2);
      expect(summary.errors).toHaveLength(0);

      // Verifica nomes exatos das colunas no schema Postgres
      expect(writes.customers_crm[0]).toMatchObject({
        store_id: "store-uuid-1",
        full_name: "Mariana Costa",
        email: "mariana@costa.com",
      });
      expect(writes.customers_crm[1]).toMatchObject({
        store_id: "store-uuid-1",
        full_name: "Lucas Costa",
      });
      expect(writes.leads_crm).toHaveLength(2);
      expect(writes.tourism_trips[0]).toMatchObject({
        store_id: "store-uuid-1",
        trip_number: "OP-INCOMUM-13998877",
        destination_city: "Costão do Santinho",
        travel_start_date: "2027-02-15",
        travel_end_date: "2027-02-22",
        total_cents: 850000,
        operator_name: "INCOMUM",
      });
      expect(writes.tourism_trips[0]).not.toHaveProperty("total_price_cents");
      expect(writes.trip_passengers[0]).toMatchObject({
        full_name: "Mariana Costa",
        birth_date: "1990-03-10",
        is_lead_passenger: true,
      });
      expect(writes.travel_departures_kanban[0]).toMatchObject({
        stage: "booked",
        passengers_count: 2,
        airline_locator: "LOC998",
      });
      expect(writes.travel_sale_financial_sheets[0]).toMatchObject({
        gross_sale_cents: 850000,
        commission_calculated_cents: 85000,
        agency_revenue_cents: 85000,
        primary_operator: "INCOMUM",
        locator_code: "LOC998",
      });
    });

    it("deduplica viajante em viagens distintas com outros acompanhantes, importa boletos/contratos e não fabrica datas sintéticas", async () => {
      const db: Record<string, any[]> = {
        customers_crm: [],
        leads_crm: [],
        tourism_trips: [],
        trip_passengers: [],
        travel_operator_sync_runs: [],
        travel_trip_installment_boletos: [],
        travel_trip_official_documents: [],
        trip_confirmation_items: [],
        travel_departures_kanban: [],
        travel_sale_financial_sheets: [],
        travel_operator_integrations: [],
      };
      let seq = 1;

      const makeStatefulChain = (table: string) => {
        const filters: Array<(row: any) => boolean> = [];
        const chain: any = {
          eq: vi.fn((col: string, val: any) => {
            filters.push((r) => String(r[col] ?? "") === String(val ?? ""));
            return chain;
          }),
          ilike: vi.fn((col: string, val: any) => {
            const needle = String(val ?? "").replace(/%/g, "").toLowerCase();
            filters.push((r) => String(r[col] ?? "").toLowerCase().includes(needle));
            return chain;
          }),
          or: vi.fn((expr: string) => {
            const clauses = expr.split(",").map((c) => c.trim());
            filters.push((r) =>
              clauses.some((cl) => {
                const eqM = cl.match(/^([a-z0-9_]+)\.eq\.(.+)$/i);
                if (eqM) return String(r[eqM[1]] ?? "") === eqM[2];
                const ilikeM = cl.match(/^([a-z0-9_]+)\.ilike\.%(.+)%$/i);
                if (ilikeM) return String(r[ilikeM[1]] ?? "").toLowerCase().includes(ilikeM[2].toLowerCase());
                return false;
              }),
            );
            return chain;
          }),
          limit: vi.fn(() => chain),
          maybeSingle: vi.fn(async () => {
            const found = (db[table] || []).find((r) => filters.every((f) => f(r))) || null;
            return { data: found, error: null };
          }),
          single: vi.fn(async () => {
            const found = (db[table] || []).find((r) => filters.every((f) => f(r))) || null;
            return { data: found, error: null };
          }),
          then: (resolve: any) => {
            const list = (db[table] || []).filter((r) => filters.every((f) => f(r)));
            return resolve({ data: list, error: null });
          },
        };
        return chain;
      };

      const mockSupabase: any = {
        from: vi.fn((table: string) => ({
          select: vi.fn(() => makeStatefulChain(table)),
          insert: vi.fn((payload: any) => {
            const rows = (Array.isArray(payload) ? payload : [payload]).map((r) => ({
              id: `${table}-${seq++}`,
              ...r,
            }));
            if (!db[table]) db[table] = [];
            db[table].push(...rows);
            return {
              select: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: rows[0], error: null }),
                single: vi.fn().mockResolvedValue({ data: rows[0], error: null }),
              })),
              error: null,
            };
          }),
          upsert: vi.fn(async (payload: any) => {
            const rows = Array.isArray(payload) ? payload : [payload];
            if (!db[table]) db[table] = [];
            for (const r of rows) {
              const idx = db[table].findIndex(
                (ex) => ex.trip_id === r.trip_id && ex.installment_number === r.installment_number,
              );
              if (idx >= 0) db[table][idx] = { ...db[table][idx], ...r };
              else db[table].push({ id: `${table}-${seq++}`, ...r });
            }
            return { error: null };
          }),
          update: vi.fn((payload: any) => {
            const uFilters: Array<(row: any) => boolean> = [];
            const uChain: any = {
              eq: vi.fn((col: string, val: any) => {
                uFilters.push((r) => String(r[col] ?? "") === String(val ?? ""));
                return uChain;
              }),
              then: (resolve: any) => {
                for (let i = 0; i < (db[table] || []).length; i++) {
                  if (uFilters.every((f) => f(db[table][i]))) {
                    db[table][i] = { ...db[table][i], ...payload };
                  }
                }
                return resolve({ error: null });
              },
            };
            return uChain;
          }),
        })),
      };
      vi.spyOn(supabaseMod, "getServerClient").mockReturnValue(mockSupabase);

      // Viagem 1: Maria (acompanhante) viaja com João (titular), com boletos e contrato
      const res1 = await reconcileOperatorSyncBatch({
        storeId: "store-uuid-1",
        operatorCode: "orinter",
        sourceKind: "browser_extension",
        items: [
          {
            id: "20001001",
            operatorSlug: "orinter",
            status: "Confirmada",
            criacao: "01/11/2026",
            checkIn: "10/03/2027",
            checkOut: "17/03/2027",
            contato: "João Pedro",
            email: "joao@teste.com",
            telefone: "(49) 99911-2233",
            hotel: "Resort Gramado",
            destino: "Gramado",
            localizador: "ORN001",
            valorTotal: "6.000,00",
            taxas: "200,00",
            impostos: "0,00",
            comissao: "600,00",
            formaPagto: "Boleto Faturado",
            statusPagto: "Aprovado",
            scoreConfianca: 95,
            bancoEmissor: "Santander",
            parcelamento: "2x",
            passageiros: [
              { nome: "João Pedro", cpf: "11122233344", birthDate: "01/02/1985", tipo: "ADT", titular: true },
              { nome: "Maria Souza", cpf: "55566677788", birthDate: "15/07/1988", tipo: "ADT", titular: false },
            ],
            boletos: [
              {
                numeroParcela: 1,
                totalParcelas: 2,
                vencimento: "10/12/2026",
                valor: "3.000,00",
                linhaDigitavel: "03399.63290 64000.000006 00125.201020 4 99990000300000",
                pdfUrl: "https://online.orinter.com.br/boleto/1.pdf",
                status: "pending",
              },
              {
                numeroParcela: 2,
                totalParcelas: 2,
                vencimento: "10/01/2027",
                valor: "3.000,00",
                pdfUrl: "https://online.orinter.com.br/boleto/2.pdf",
                status: "pending",
              },
            ],
            documentos: [
              {
                categoria: "signed_contract",
                titulo: "Contrato de Prestação Orinter",
                url: "https://online.orinter.com.br/contrato/20001001.pdf",
              },
              {
                categoria: "hotel_voucher",
                titulo: "Voucher Resort Gramado",
                url: "https://online.orinter.com.br/voucher/20001001.pdf",
              },
            ],
          } as any,
        ],
      });

      expect(res1.reconciledTripsCount).toBe(1);
      expect(res1.reconciledCustomersCount).toBe(2);
      expect(res1.reconciledLeadsCount).toBe(2);
      expect(res1.boletosUpserted).toBe(2);
      expect(res1.documentsUpserted).toBe(2);
      expect(db.travel_trip_installment_boletos).toHaveLength(2);
      expect(db.travel_trip_official_documents).toHaveLength(2);

      // Viagem 2: MESMA Maria viaja depois com Pedro (outra pessoa) e SEM datas preenchidas
      const res2 = await reconcileOperatorSyncBatch({
        storeId: "store-uuid-1",
        operatorCode: "frt",
        sourceKind: "local_miner",
        items: [
          {
            id: "30002002",
            operatorSlug: "frt",
            status: "Confirmada",
            criacao: "02/11/2026",
            checkIn: "",
            checkOut: "",
            contato: "Pedro Lima",
            email: "pedro@teste.com",
            telefone: "(49) 98822-3344",
            hotel: "Hotel Maceió",
            destino: "Maceió",
            localizador: "FRT002",
            valorTotal: "4.500,00",
            passageiros: [
              { nome: "Pedro Lima", cpf: "99988877766", birthDate: "20/04/1980", tipo: "ADT", titular: true },
              { nome: "Maria Souza", cpf: "55566677788", birthDate: "15/07/1988", tipo: "ADT", titular: false },
            ],
          } as any,
        ],
      });

      expect(res2.reconciledTripsCount).toBe(1);
      // Apenas Pedro foi criado; Maria foi reutilizada SEM duplicar!
      expect(res2.reconciledCustomersCount).toBe(1);
      expect(res2.reusedCustomersCount).toBe(1);
      expect(db.customers_crm).toHaveLength(3); // João, Maria (única!), Pedro
      expect(db.leads_crm).toHaveLength(3); // 1 lead por viajante sem duplicar Maria

      const maria = db.customers_crm.find((c) => c.document === "55566677788");
      expect(maria.custom_fields.linked_trip_numbers).toEqual([
        "OP-ORINTER-20001001",
        "OP-FRT-30002002",
      ]);

      // Viagem sem check-in/check-out NÃO fabrica datas sintéticas (+14d/+5d)
      const trip2 = db.tourism_trips.find((t) => t.trip_number === "OP-FRT-30002002");
      expect(trip2.travel_start_date).toBeNull();
      expect(trip2.travel_end_date).toBeNull();
    });

    it("garante contratos alinhados em miner.mjs e popup.js/background.js sem chaves divergentes", async () => {
      const minerEntry = EMBEDDED_EXTENSION_BUNDLES.infotravel_miner.find((e) => e.path === "miner.mjs");
      const popupEntry = EMBEDDED_EXTENSION_BUNDLES.infotravel_extension.find((e) => e.path === "popup.js");
      const bgEntry = EMBEDDED_EXTENSION_BUNDLES.infotravel_extension.find((e) => e.path === "background.js");
      expect(minerEntry && popupEntry && bgEntry).toBeTruthy();

      const minerSrc = Buffer.from(minerEntry!.base64, "base64").toString("utf-8");
      const popupSrc = Buffer.from(popupEntry!.base64, "base64").toString("utf-8");
      const bgSrc = Buffer.from(bgEntry!.base64, "base64").toString("utf-8");

      // miner.mjs envia schema canônico (não mais externalReservationCode/valorTotalRaw)
      expect(minerSrc).toContain("operatorCode:");
      expect(minerSrc).toMatch(/sourceKind:\s*["']local_miner["']/);
      expect(minerSrc).toContain("passageiros:");
      expect(minerSrc).not.toContain("externalReservationCode");

      // popup.js e background.js compartilham autoSyncCloud e totalSent/reconciledTripsCount
      expect(popupSrc).toContain("autoSyncCloud");
      expect(bgSrc).toContain("autoSyncCloud");
      expect(popupSrc).toContain("reconciledTripsCount");
      expect(popupSrc).toContain("boletosUpserted");
    });
  });

  describe("6. Zero-Trust Auth & Target FK Integrity", () => {
    it("endpoint /api/v1/ingest/infotravel-quotes rejeita requisição anônima com 401 mesmo com storeId no body", async () => {
      vi.spyOn(serverAccessMod, "getServerIdentity").mockResolvedValue(null as any);
      const { Route } = await import("@/routes/api.v1.ingest.infotravel-quotes");
      const handlers = (Route as any).options?.server?.handlers;
      expect(handlers?.POST).toBeTypeOf("function");

      const req = new Request("https://waesy.com.br/api/v1/ingest/infotravel-quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
          destinationCity: "Lisboa",
          totalCents: 100000,
        }),
      });

      const res: Response = await handlers.POST({ request: req });
      expect(res.status).toBe(401);
    }, 20_000);
  });
});
