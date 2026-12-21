import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizePackageProductsMedia } from "@/services/service-packages.functions";

describe("service-packages schema contract — products.images & recurrences FKs", () => {
  const bffSrc = readFileSync(
    resolve(process.cwd(), "src/services/service-packages.functions.ts"),
    "utf-8",
  );
  const migSrc = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20270928000000_service_package_recurrences_fks.sql"),
    "utf-8",
  );

  it("nunca seleciona coluna inexistente products.images e usa product_media", () => {
    expect(bffSrc).not.toMatch(/products\s*\([^)]*\bimages\b/);
    expect(bffSrc).not.toContain('select("id, title, price_cents, images, status")');
    expect(bffSrc).toContain("product_media (");
  });

  it("normalizePackageProductsMedia ordena product_media e popula images/image_url sem falhar em vazios", () => {
    const pkg = normalizePackageProductsMedia({
      id: "pkg-1",
      service_package_items: [
        {
          id: "i2",
          sort_order: 2,
          products: {
            id: "p2",
            title: "Shampoo",
            product_media: [
              { url: "https://cdn.exemplo.com/2.jpg", sort_order: 2 },
              { url: "https://cdn.exemplo.com/1.jpg", sort_order: 1 },
            ],
          },
        },
        {
          id: "i1",
          sort_order: 1,
          products: { id: "p1", title: "Máscara", product_media: [] },
        },
      ],
    });

    expect(pkg.service_package_items[0].products.images).toEqual([]);
    expect(pkg.service_package_items[0].products.image_url).toBeNull();
    expect(pkg.service_package_items[1].products.images).toEqual([
      "https://cdn.exemplo.com/1.jpg",
      "https://cdn.exemplo.com/2.jpg",
    ]);
    expect(pkg.service_package_items[1].products.image_url).toBe("https://cdn.exemplo.com/1.jpg");
  });

  it("migration declara as 4 FKs necessárias para joins PostgREST em service_package_recurrences", () => {
    expect(migSrc).toContain("service_package_recurrences_customer_pass_id_fkey");
    expect(migSrc).toContain("service_package_recurrences_package_id_fkey");
    expect(migSrc).toContain("service_package_recurrences_customer_id_fkey");
    expect(migSrc).toContain("service_package_recurrences_store_id_fkey");
    expect(migSrc).toContain("NOTIFY pgrst, 'reload schema'");
  });
});
