import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any) => {
        const raw = args && typeof args === "object" && "data" in args ? args.data : args;
        const validated = schema && typeof schema.parse === "function" ? schema.parse(raw) : raw;
        return fn({ data: validated });
      },
    }),
  }),
}));

vi.mock("@/lib/rate-limiter", () => ({
  enforceRateLimit: vi.fn(async () => true),
}));

const mockGetServerIdentity = vi.fn();
const mockRequireAdmin = vi.fn();
const mockRequirePlatformAdmin = vi.fn();
const mockCreateSignedUploadUrl = vi.fn();
const mockUpload = vi.fn();
const mockCreateBucket = vi.fn();
const mockGetPublicUrl = vi.fn();

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: (...args: unknown[]) => mockGetServerIdentity(...args),
    requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
    requirePlatformAdmin: (...args: unknown[]) => mockRequirePlatformAdmin(...args),
  };
});

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    storage: {
      createBucket: (...args: unknown[]) => mockCreateBucket(...args),
      from: () => ({
        createSignedUploadUrl: (...args: unknown[]) => mockCreateSignedUploadUrl(...args),
        getPublicUrl: (...args: unknown[]) => mockGetPublicUrl(...args),
        upload: (...args: unknown[]) => mockUpload(...args),
      }),
    },
  }),
}));

describe("Micro-Onda 1.3 — Storage Private Signed URLs, SVG Block & Platform Admin Hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerIdentity.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      role: "owner",
      store_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      isPlatformAdmin: false,
      isMaster: false,
    });
    mockRequireAdmin.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      role: "owner",
      store_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    mockRequirePlatformAdmin.mockRejectedValue(new Error("Acesso restrito."));
    mockCreateSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: "https://signed.example/put", token: "tok", path: "store/file.pdf" },
      error: null,
    });
    mockGetPublicUrl.mockReturnValue({
      data: { publicUrl: "https://public.example/file.pdf" },
    });
    mockUpload.mockResolvedValue({ error: null });
  });

  it("rejeita image/svg+xml em getSignedUploadUrl", async () => {
    const { getSignedUploadUrl } = await import("@/services/storage.functions");
    await expect(
      getSignedUploadUrl({
        data: {
          fileName: "payload.svg",
          bucket: "banners",
          contentType: "image/svg+xml",
        },
      }),
    ).rejects.toThrow();
  });

  it("aceita viability-reports em getSignedUploadUrl e retorna publicUrl: null para viability-reports, task-attachments e support-attachments", async () => {
    const { getSignedUploadUrl } = await import("@/services/storage.functions");

    for (const bucket of ["viability-reports", "task-attachments", "support-attachments"] as const) {
      const res = await getSignedUploadUrl({
        data: {
          fileName: "relatorio.pdf",
          bucket,
          contentType: "application/pdf",
        },
      });
      expect(res.status).toBe("success");
      expect(res.publicUrl).toBeNull();
    }
  });

  it("permite home-banners para platform_admin mesmo quando identity tem isPlatformAdmin=true em contexto de loja", async () => {
    const { getSignedUploadUrl } = await import("@/services/storage.functions");
    mockGetServerIdentity.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      role: "owner",
      store_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      isPlatformAdmin: true,
      isMaster: false,
    });

    const res = await getSignedUploadUrl({
      data: {
        fileName: "hero.webp",
        bucket: "home-banners",
        contentType: "image/webp",
      },
    });
    expect(res.status).toBe("success");
    expect(res.publicUrl).toBe("https://public.example/file.pdf");
  });

  it("bloqueia SVG e não-platform-admin em uploadAdminMedia", async () => {
    const { uploadAdminMedia } = await import("@/services/storage.functions");
    await expect(
      uploadAdminMedia({
        data: {
          fileName: "xss.svg",
          fileType: "image/svg+xml",
          base64Data: Buffer.from("<svg></svg>").toString("base64"),
        },
      }),
    ).rejects.toThrow();

    mockRequirePlatformAdmin.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      role: "platform_admin",
      store_id: null,
      isPlatformAdmin: true,
    });

    await expect(
      uploadAdminMedia({
        data: {
          fileName: "xss.svg",
          fileType: "image/svg+xml",
          base64Data: Buffer.from("<svg></svg>").toString("base64"),
        },
      }),
    ).rejects.toThrow();
    expect(mockUpload).not.toHaveBeenCalled();

    const validOk = await uploadAdminMedia({
      data: {
        fileName: "logo.png",
        fileType: "image/png",
        base64Data: Buffer.from("png-bytes").toString("base64"),
      },
    });
    expect(validOk.url).toBe("https://public.example/file.pdf");
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });
});
