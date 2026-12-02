import { describe, expect, it } from "vitest";
import { resolveContactDisplayName, resolveContactFirstName } from "./contact-display-name";

describe("contact-display-name", () => {
  it("rejeita telefone e rotulos sinteticos", () => {
    expect(resolveContactDisplayName("+5511971544154")).toBeNull();
    expect(resolveContactDisplayName("+55 11 97154-4154")).toBeNull();
    expect(resolveContactDisplayName("Contato Meta #8312")).toBeNull();
    expect(resolveContactDisplayName("WhatsApp +5511971544154")).toBeNull();
    expect(resolveContactDisplayName("Cliente")).toBeNull();
  });
  it("cai para o proximo candidato valido", () => {
    expect(resolveContactDisplayName("+5511971544154", "Camla Vasconcelos")).toBe("Camla Vasconcelos");
    expect(resolveContactFirstName("+5511971544154", "camla Vasconcelos")).toBe("Camla");
  });
  it("retorna null sem nome valido", () => {
    expect(resolveContactFirstName(null, "", "+5511971544154")).toBeNull();
  });
});
