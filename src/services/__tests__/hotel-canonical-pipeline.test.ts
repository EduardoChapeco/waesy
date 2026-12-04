import { describe, expect, it, vi } from "vitest";
import {
  cleanCnpjDigits,
  detectHotelSourceType,
  matchQuotedRoom,
  mirrorExternalImageToStorage,
  normalizeCanonicalKey,
  resolveCanonicalHotel,
  slugifyHotelName,
  upsertCanonicalHotelAndRooms,
} from "../hotel-canonical-resolver.server";
import { MinedHotelStructuredSchema } from "../hotel-mining.functions";

describe("hotel-canonical-resolver", () => {
  it("normalizes names, slugs, CNPJs and detects source types accurately", () => {
    expect(normalizeCanonicalKey("  Oceani Beach Park Resort & Spa! ")).toBe("oceani beach park resort spa");
    expect(slugifyHotelName("Oceani Beach Park Resort - Aquiraz")).toBe("oceani-beach-park-resort-aquiraz");
    expect(cleanCnpjDigits("07.123.456/0001-89")).toBe("07123456000189");
    expect(detectHotelSourceType("https://www.zarpo.com.br/hotel/oceani-beach-park-hotel.html")).toBe("zarpo");
    expect(detectHotelSourceType("https://www.booking.com/hotel/br/oceani.html")).toBe("booking");
    expect(detectHotelSourceType("https://www.tripadvisor.com.br/Hotel_Review-123")).toBe("tripadvisor");
    expect(detectHotelSourceType("https://instagram.com/oceaniresort")).toBe("instagram");
    expect(detectHotelSourceType("https://www.beachpark.com.br")).toBe("official_site");
  });

  it("matches only the quoted room without leaking unrelated hotel rooms", () => {
    const rooms = [
      { id: "r1", name: "Gran Standard (1 cama casal, acessibilidade)", normalized_name: "gran standard 1 cama casal acessibilidade" },
      { id: "r2", name: "Superior (1 cama queen size, 1 cama twin)", normalized_name: "superior 1 cama queen size 1 cama twin" },
      { id: "r3", name: "Suíte Júnior Duplo (1 cama queen, 1 sofá-cama)", normalized_name: "suite junior duplo 1 cama queen 1 sofa cama" },
    ];

    expect(matchQuotedRoom("Gran Standard", rooms)?.id).toBe("r1");
    expect(matchQuotedRoom("Suíte Júnior Duplo", rooms)?.id).toBe("r3");
    expect(matchQuotedRoom("Bangalô Presidencial Frente Mar", rooms)).toBeNull();
  });

  it("resolves canonical hotel via RPC when available", async () => {
    const mockDb = {
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            global_hotel_id: "gh-123",
            canonical_slug: "oceani-beach-park-resort",
            hotel_name: "Oceani Beach Park Resort",
            match_reason: "exact_alias",
            similarity_score: 1,
          },
        ],
        error: null,
      }),
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { id: "hb-456" } }),
      }),
    };

    const match = await resolveCanonicalHotel(mockDb, {
      name: "Oceani Beach Park",
      city: "Aquiraz",
      storeId: "store-1",
    });

    expect(match).toEqual({
      global_hotel_id: "gh-123",
      hotels_bank_id: "hb-456",
      canonical_slug: "oceani-beach-park-resort",
      hotel_name: "Oceani Beach Park Resort",
      match_reason: "exact_alias",
      similarity_score: 1,
    });
  });

  it("does not overwrite global_hotels or hotel_rooms when is_locked_by_editor is true", async () => {
    const updateSpy = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    const upsertRoomSpy = vi.fn().mockResolvedValue({ error: null });

    const mockDb = {
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            global_hotel_id: "gh-locked",
            canonical_slug: "oceani-beach-park-resort",
            hotel_name: "Oceani Beach Park Resort",
            match_reason: "exact_name",
            similarity_score: 1,
          },
        ],
        error: null,
      }),
      from: vi.fn((table: string) => {
        if (table === "global_hotels") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: "gh-locked", is_locked_by_editor: true } }),
            update: updateSpy,
          };
        }
        if (table === "hotel_rooms") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: "rm-locked", is_locked_by_editor: true } }),
            upsert: upsertRoomSpy,
          };
        }
        return {
          upsert: vi.fn().mockResolvedValue({ error: null }),
        };
      }),
    };

    const res = await upsertCanonicalHotelAndRooms(mockDb, {
      name: "Oceani Beach Park Resort",
      city: "Aquiraz",
      description: "Nova descrição automática",
      room_categories: [{ name: "Gran Standard", description: "Nova descrição do quarto" }],
      sourceUrl: "https://www.zarpo.com.br/hotel/oceani-beach-park-hotel.html",
    });

    expect(res?.global_hotel_id).toBe("gh-locked");
    expect(updateSpy).not.toHaveBeenCalled();
    expect(upsertRoomSpy).not.toHaveBeenCalled();
  });

  it("enforces anti-fake null default for internal_rating in MinedHotelStructuredSchema", () => {
    const parsed = MinedHotelStructuredSchema.parse({
      name: "Oceani Beach Park Resort",
      city: "Aquiraz",
      policies: {},
      structure: {},
    });
    expect(parsed.internal_rating).toBeNull();
  });

  it("skips re-upload in mirrorExternalImageToStorage for existing Supabase Storage URLs", async () => {
    const storageUrl = "https://xyz.supabase.co/storage/v1/object/public/cms-media/hotels/oceani/1.jpg";
    const res = await mirrorExternalImageToStorage({}, storageUrl, "hotels/oceani");
    expect(res).toBe(storageUrl);
    expect(await mirrorExternalImageToStorage({}, null, "hotels/oceani")).toBeNull();
  });
});
