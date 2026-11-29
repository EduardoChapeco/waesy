import { describe, expect, it } from "vitest";
import { buildFallbackSdrReply, buildSdrKnownFacts, hasRepeatedKnownQuestion, listMissingSdrFields } from "./sdr-known-facts";

describe("sdr-known-facts", () => {
  const customerText =
    "Olá! Vim pelo site e quero saber mais sobre as viagens. Quero cotação para 2 adultos e 1 criança 13 anos, para cancun período de 18/04 a 26/04";

  it("nao pergunta periodo nem passageiros ja informados (nicho tourism)", () => {
    const facts = buildSdrKnownFacts(customerText, "tourism");
    expect(facts.travelStart).toBeTruthy();
    expect(facts.adults).toBe(2);
    expect(facts.children).toBe(1);
    const missing = listMissingSdrFields(facts);
    expect(missing).not.toContain("período");
    expect(missing).not.toContain("passageiros");
  });

  it("fallback usa nome do atendente, sem telefone e sem perguntar o que ja sabe", () => {
    const reply = buildFallbackSdrReply({
      customerFirstName: null,
      operatorFirstName: "Eduardo",
      storeName: "Agência Horizonte",
      facts: buildSdrKnownFacts(customerText, "tourism"),
      alreadyIntroduced: false,
    });
    expect(reply).toContain("Eduardo");
    expect(reply).not.toMatch(/\+55|\d{8,}/);
    expect(reply.toLowerCase()).not.toContain("quantas pessoas");
    expect(reply.toLowerCase()).not.toContain("período");
  });

  it("detecta quando LLM repete perguntas ja respondidas pelo cliente", () => {
    const facts = buildSdrKnownFacts(customerText, "tourism");
    expect(
      hasRepeatedKnownQuestion("Qual período e quantas pessoas viajariam com você?", facts),
    ).toBe(true);
    expect(
      hasRepeatedKnownQuestion("De qual cidade vocês pretendem embarcar?", facts),
    ).toBe(false);
  });

  it("nao emite campos de viagem (destino, passageiros, cidade de saida) em nichos nao-turismo", () => {
    const gastroFacts = buildSdrKnownFacts(
      "Quero pedir 2 pizzas calabresa para entrega hoje no Pix",
      "gastronomy",
    );
    expect(gastroFacts.nicheId).toBe("gastronomy");
    expect(gastroFacts.destination).toBeNull();
    expect(gastroFacts.requestedItemOrService).toContain("2 pizzas calabresa");
    expect(gastroFacts.fulfillmentOrSchedule?.toLowerCase()).toContain("entrega");
    expect(gastroFacts.budgetOrPayment?.toLowerCase()).toContain("pix");
    expect(listMissingSdrFields(gastroFacts)).toEqual([]);

    const defaultGeneric = buildSdrKnownFacts("Olá, quero saber valores");
    expect(defaultGeneric.nicheId).toBe("generic");
    expect(listMissingSdrFields(defaultGeneric)).not.toContain("destino");
    expect(listMissingSdrFields(defaultGeneric)).not.toContain("passageiros");
    expect(listMissingSdrFields(defaultGeneric)).not.toContain("cidade de saída");
  });
});
