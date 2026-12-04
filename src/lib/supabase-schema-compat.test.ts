import { describe, expect, it } from "vitest";
import { extractMissingColumn, writeWithMissingColumnFallback } from "./supabase-schema-compat";

describe("supabase-schema-compat", () => {
  it("extrai coluna do erro real da tela (PGRST204)", () => {
    expect(
      extractMissingColumn({
        code: "PGRST204",
        message: "Could not find the 'captured_map_url' column of 'travel_proposals' in the schema cache",
      }),
    ).toBe("captured_map_url");
  });

  it("extrai coluna de 42703", () => {
    expect(extractMissingColumn({ code: "42703", message: 'column "foo_bar" of relation "travel_proposals" does not exist' })).toBe("foo_bar");
    expect(extractMissingColumn({ code: "42703", message: "column travel_proposals.foo does not exist" })).toBe("foo");
  });

  it("ignora erros nao relacionados a schema", () => {
    expect(extractMissingColumn({ code: "23505", message: "duplicate key value" })).toBeNull();
    expect(extractMissingColumn(null)).toBeNull();
  });

  it("remove colunas ausentes uma a uma e preserva o valor em custom_fields", async () => {
    const missing = new Set(["captured_map_url", "origin_iata"]);
    const calls: string[][] = [];
    const run = async (p: Record<string, any>) => {
      calls.push(Object.keys(p));
      for (const k of Object.keys(p)) {
        if (missing.has(k)) {
          return { data: null, error: { code: "PGRST204", message: `Could not find the '${k}' column of 'travel_proposals' in the schema cache` } };
        }
      }
      return { data: { id: "1" }, error: null };
    };
    const { result, payload, stripped } = await writeWithMissingColumnFallback(
      { title: "x", captured_map_url: "http://m", origin_iata: "GRU", custom_fields: {} as Record<string, any> },
      run,
      { preserve: { captured_map_url: (p, v) => { p.custom_fields = { ...p.custom_fields, captured_map_url: v }; } } },
    );
    expect(result.error).toBeNull();
    expect(stripped.sort()).toEqual(["captured_map_url", "origin_iata"]);
    expect(payload.custom_fields.captured_map_url).toBe("http://m");
    expect("captured_map_url" in payload).toBe(false);
  });

  it("nao entra em loop quando a coluna do erro nao esta no payload", async () => {
    let n = 0;
    const { result } = await writeWithMissingColumnFallback({ a: 1 }, async () => {
      n++;
      return { error: { code: "PGRST204", message: "Could not find the 'zzz' column of 't' in the schema cache" } };
    });
    expect(n).toBe(1);
    expect(result.error).toBeTruthy();
  });

  it("remove mais de 10 colunas ausentes simultaneas (incluindo captured_map_url e cruises) sem abortar no teto antigo de 8", async () => {
    const missing = new Set([
      "origin_iata",
      "destination_iata",
      "children_ages",
      "rooms_count",
      "airfare_per_adult_cents",
      "transfer_per_adult_cents",
      "cruises",
      "map_image_url",
      "captured_map_url",
      "source_listing_id",
      "source_listing_origin",
      "visibility_mode",
    ]);
    const run = async (p: Record<string, any>) => {
      for (const k of Object.keys(p)) {
        if (missing.has(k)) {
          return {
            data: null,
            error: {
              code: "PGRST204",
              message: `Could not find the '${k}' column of 'travel_proposals' in the schema cache`,
            },
          };
        }
      }
      return { data: { id: "prop-ok" }, error: null };
    };

    const { result, payload, stripped } = await writeWithMissingColumnFallback(
      {
        title: "Porto Seguro",
        origin_iata: "XAP",
        destination_iata: "BPS",
        children_ages: [5],
        rooms_count: 1,
        airfare_per_adult_cents: 120000,
        transfer_per_adult_cents: 15000,
        cruises: [{ ship_name: "MSC" }],
        map_image_url: "https://cdn.waesy.com/map.png",
        captured_map_url: "https://cdn.waesy.com/captured.png",
        source_listing_id: "11111111-1111-4111-8111-111111111111",
        source_listing_origin: "product",
        visibility_mode: "public",
        custom_fields: {} as Record<string, any>,
      },
      run,
      {
        preserve: {
          captured_map_url: (p, v, strippedCols) => {
            if (!strippedCols.has("custom_fields")) {
              p.custom_fields = { ...(p.custom_fields || {}), captured_map_url: v };
            }
          },
          cruises: (p, v, strippedCols) => {
            if (!strippedCols.has("custom_fields")) {
              p.custom_fields = { ...(p.custom_fields || {}), cruises: v };
            }
          },
        },
      },
    );

    expect(result.error).toBeNull();
    expect(result.data).toEqual({ id: "prop-ok" });
    expect(stripped.length).toBe(12);
    expect("captured_map_url" in payload).toBe(false);
    expect(payload.custom_fields.captured_map_url).toBe("https://cdn.waesy.com/captured.png");
    expect(payload.custom_fields.cruises).toEqual([{ ship_name: "MSC" }]);
  });

  it("impede re-injecao de custom_fields ja removida quando captured_map_url e descartada depois", async () => {
    const missing = new Set(["custom_fields", "captured_map_url"]);
    const run = async (p: Record<string, any>) => {
      for (const k of Object.keys(p)) {
        if (missing.has(k)) {
          return {
            data: null,
            error: {
              code: "PGRST204",
              message: `Could not find the '${k}' column of 'travel_proposals' in the schema cache`,
            },
          };
        }
      }
      return { data: { id: "prop-no-cf" }, error: null };
    };

    const { result, payload, stripped } = await writeWithMissingColumnFallback(
      {
        title: "Porto Seguro",
        custom_fields: { agent_name: "Eduardo" } as Record<string, any>,
        captured_map_url: "https://cdn.waesy.com/captured.png",
        pricing: { total_price_cents: 493624 } as Record<string, any>,
      },
      run,
      {
        preserve: {
          captured_map_url: (p, v) => {
            // Mesmo se um callback legado tentar escrever custom_fields, o guardrail remove
            p.custom_fields = { ...(p.custom_fields || {}), captured_map_url: v };
            p.pricing = { ...p.pricing, custom_fields: { ...(p.pricing?.custom_fields || {}), captured_map_url: v } };
          },
        },
      },
    );

    expect(result.error).toBeNull();
    expect(result.data).toEqual({ id: "prop-no-cf" });
    expect(stripped).toEqual(["custom_fields", "captured_map_url"]);
    expect("custom_fields" in payload).toBe(false);
    expect("captured_map_url" in payload).toBe(false);
    expect(payload.pricing.custom_fields.captured_map_url).toBe("https://cdn.waesy.com/captured.png");
  });

  it("captura excecao lancada contendo PGRST204 de schema cache e conclui retry", async () => {
    let attempts = 0;
    const { result, stripped } = await writeWithMissingColumnFallback(
      { title: "Teste", captured_map_url: "https://cdn.waesy.com/m.png" },
      async (p) => {
        attempts++;
        if ("captured_map_url" in p) {
          throw new Error("Could not find the 'captured_map_url' column of 'travel_proposals' in the schema cache");
        }
        return { data: { id: "ok-thrown" }, error: null };
      },
    );

    expect(attempts).toBe(2);
    expect(stripped).toEqual(["captured_map_url"]);
    expect(result.error).toBeNull();
  });
});
