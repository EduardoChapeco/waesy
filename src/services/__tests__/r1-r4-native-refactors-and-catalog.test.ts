import { describe, it, expect, vi, beforeEach } from "vitest";
import { throwIfQueryFailed } from "@/lib/supabase-errors";
import { sanitizeReturnToPath } from "@/lib/auth-return-path";
import { formatBrDate } from "@/lib/datetime";
import { isVideoMediaUrl, hasControlChar } from "@/lib/branded-app-links";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const validated = schema ? schema.parse(args?.data) : args?.data;
        return fn({ data: validated });
      },
    }),
    handler: (fn: any) => async (args: any) => fn({ data: args?.data }),
  }),
}));

const magazineMock = vi.hoisted(() => ({
  identity: {
    id: "usr-canonical-1",
    role: "owner",
    store_id: "11111111-1111-1111-1111-111111111111",
    name: "Editor Canônico",
    memberships: [{ store_id: "11111111-1111-1111-1111-111111111111", role: "owner" }],
    isPlatformAdmin: false,
  } as any,
  insertedRows: [] as Array<{ table: string; payload: any }>,
}));

vi.mock("@/lib/server-access", () => ({
  STAFF_ROLES: ["owner", "admin", "manager"],
  getServerIdentity: vi.fn(async () => magazineMock.identity),
  assertStoreAccess: vi.fn(),
  isPlatformAdminIdentity: vi.fn((id: any) => Boolean(id?.isPlatformAdmin)),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        gt: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () =>
          table === "news_subscription_plans"
            ? { data: { id: "plan-1", billing_interval: "monthly" }, error: null }
            : { data: null, error: null },
        insert: (payload: any) => {
          magazineMock.insertedRows.push({ table, payload });
          return {
            select: () => ({
              single: async () => ({
                data: { id: "row-1", ...payload },
                error: null,
              }),
            }),
          };
        },
        then: (resolve: any) => resolve({ data: [], error: null }),
      };
      return chain;
    },
  }),
}));

import {
  checkReaderAccessToStoreContent,
  createMagazineIssue,
  subscribeToNewsPortal,
} from "../magazine.functions";

describe("R1-R4 Native Helpers & Canonical ServerIdentity Fixes", () => {
  beforeEach(() => {
    magazineMock.insertedRows = [];
    magazineMock.identity = {
      id: "usr-canonical-1",
      role: "owner",
      store_id: "11111111-1111-1111-1111-111111111111",
      name: "Editor Canônico",
      memberships: [{ store_id: "11111111-1111-1111-1111-111111111111", role: "owner" }],
      isPlatformAdmin: false,
    };
  });

  it("throwIfQueryFailed throws contextual error on Supabase error and passes on null", () => {
    expect(() => throwIfQueryFailed(null, "Falha")).not.toThrow();
    expect(() => throwIfQueryFailed({ message: "PGRST116" }, "Consulta falhou")).toThrow(
      "Consulta falhou: PGRST116",
    );
  });

  it("sanitizeReturnToPath prevents open redirects while preserving relative paths", () => {
    expect(sanitizeReturnToPath("https://evil.com")).toBe("/workspace/marketing/anuncios");
    expect(sanitizeReturnToPath("//evil.com/path")).toBe("/workspace/marketing/anuncios");
    expect(sanitizeReturnToPath("/\\evil")).toBe("/workspace/marketing/anuncios");
    expect(sanitizeReturnToPath("/workspace/ai?ok=1")).toBe("/workspace/ai?ok=1");
  });

  it("formatBrDate formats YYYY-MM-DD cleanly without timezone shift", () => {
    expect(formatBrDate("2027-09-25T00:00:00Z")).toBe("25/09/2027");
    expect(formatBrDate("")).toBe("");
  });

  it("isVideoMediaUrl & hasControlChar work consistently", () => {
    expect(isVideoMediaUrl("https://cdn.waesy.com/video.mp4?v=1")).toBe(true);
    expect(isVideoMediaUrl("https://cdn.waesy.com/photo.jpg")).toBe(false);
    expect(hasControlChar("slug\nbreak")).toBe(true);
    expect(hasControlChar("minha-loja")).toBe(false);
  });

  it("magazine.functions works with canonical ServerIdentity (identity.id without user_id)", async () => {
    const access = await checkReaderAccessToStoreContent("11111111-1111-1111-1111-111111111111");
    expect(access).toEqual({
      hasAccess: true,
      userId: "usr-canonical-1",
      reason: "member",
    });

    const created = await createMagazineIssue({
      data: {
        edition_number: 1,
        month: 12,
        year: 2026,
        title: "Edição Dezembro",
        slug: "edicao-dezembro",
        theme_preset: "classic_paper",
        is_subscribers_only: false,
        is_next_issue_promo: false,
        status: "draft",
      },
    } as any);
    expect(created.created_by_profile_id).toBe("usr-canonical-1");

    await subscribeToNewsPortal({
      data: {
        storeId: "11111111-1111-1111-1111-111111111111",
        planId: "22222222-2222-2222-2222-222222222222",
        paymentMethod: "pix",
      },
    } as any);
    expect(magazineMock.insertedRows[1].payload.user_id).toBe("usr-canonical-1");
  });
});
