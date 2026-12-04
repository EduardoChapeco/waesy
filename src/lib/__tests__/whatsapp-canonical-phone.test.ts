import { describe, expect, it } from "vitest";
import {
  buildCanonicalPhoneVariants,
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
  computeWhatsAppThreadCanonicalKey,
  extractWhatsAppGroupJid,
  extractWhatsAppLidJid,
} from "../whatsapp-canonical-phone";

describe("whatsapp-canonical-phone", () => {
  it("normalizes 12-digit Brazilian mobile numbers to 13 digits with 9th digit", () => {
    expect(canonicalizeWhatsAppPhoneDigits("554988776655@s.whatsapp.net")).toBe("5549988776655");
    expect(canonicalizeWhatsAppPhoneE164("+55 49 8877-6655")).toBe("+5549988776655");
    expect(canonicalizeWhatsAppPhoneE164("(49) 98877-6655")).toBe("+5549988776655");
    expect(canonicalizeWhatsAppPhoneE164("49 8877-6655")).toBe("+5549988776655");
  });

  it("preserves Brazilian landlines without inserting a 9th digit", () => {
    expect(canonicalizeWhatsAppPhoneDigits("554936221100")).toBe("554936221100");
    expect(canonicalizeWhatsAppPhoneE164("(49) 3622-1100")).toBe("+554936221100");
  });

  it("rejects @lid and @g.us JIDs as phone numbers", () => {
    expect(canonicalizeWhatsAppPhoneDigits("192837465@lid")).toBe("");
    expect(canonicalizeWhatsAppPhoneE164("192837465@lid")).toBeNull();
    expect(canonicalizeWhatsAppPhoneDigits("120363044556677@g.us")).toBe("");
    expect(extractWhatsAppLidJid("192837465@LID")).toBe("192837465@lid");
    expect(extractWhatsAppGroupJid("120363044556677@G.US")).toBe("120363044556677@g.us");
  });

  it("builds comprehensive phone variants for legacy DB lookups", () => {
    const variants = buildCanonicalPhoneVariants("554988776655");
    expect(variants).toContain("+5549988776655");
    expect(variants).toContain("5549988776655");
    expect(variants).toContain("+554988776655");
    expect(variants).toContain("554988776655");
    expect(variants).toContain("49988776655");
    expect(variants).toContain("4988776655");
  });

  it("computes deterministic canonical keys matching SQL compute_chat_thread_canonical_key", () => {
    const storeId = "11111111-2222-3333-4444-555555555555";

    // 12-digit and 13-digit BR phones produce the exact same canonical key
    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "dm",
        phone: "+554988776655",
      }),
    ).toBe(`${storeId}|dm|5549988776655`);

    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "dm",
        whatsappJid: "5549988776655@s.whatsapp.net",
      }),
    ).toBe(`${storeId}|dm|5549988776655`);

    // Unresolved @lid produces deterministic |lid| key instead of null
    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "dm",
        whatsappJid: "998877665544@lid",
      }),
    ).toBe(`${storeId}|lid|998877665544@lid`);

    // @lid WITH resolved phone promotes to |dm| key
    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "dm",
        whatsappJid: "998877665544@lid",
        phone: "554988776655",
      }),
    ).toBe(`${storeId}|dm|5549988776655`);

    // Group produces |group| key
    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "group",
        groupJid: "1203630123456@g.us",
      }),
    ).toBe(`${storeId}|group|1203630123456@g.us`);
  });
});
