import { describe, expect, it } from "vitest";
import {
  buildAiEmailDigest,
  normalizeMessageIdHeader,
  parseReferencesHeader,
  stripQuotedEmailReplies,
} from "@/lib/email/email-thread-normalizer";
import {
  compileEmailBlocksToTableHtml,
  renderEmailTemplateWithVariables,
} from "@/lib/email/email-template-compiler";

describe("email-thread-normalizer (Onda A & C)", () => {
  it("remove citações antigas e assinaturas preservando apenas o delta da mensagem", () => {
    const raw = [
      "Olá equipe, segue comprovante do PNR XYZ789 no valor de R$ 2.450,00.",
      "Em 01/12/2026 às 10:00, Atendimento escreveu:",
      "> Mensagem anterior muito longa que não precisa ir para a IA...",
      "> Outra linha antiga...",
      "-- ",
      "Assinatura longa",
    ].join("\n");

    const delta = stripQuotedEmailReplies(raw);
    expect(delta).toBe("Olá equipe, segue comprovante do PNR XYZ789 no valor de R$ 2.450,00.");
    expect(delta).not.toContain("Mensagem anterior muito longa");
  });

  it("gera ai_digest compacto com entidades extraídas", () => {
    const digest = buildAiEmailDigest({
      subject: "Comprovante [PNR:XYZ789]",
      bodyDeltaText: "Pagamento de R$ 2.450,00 realizado em 01/12/2026 para cliente@teste.com.",
    });
    expect(digest.intent).toBe("payment");
    expect(digest.entities.pnr).toBe("XYZ789");
    expect(digest.entities.amounts).toContain("R$ 2.450,00");
    expect(digest.entities.dates).toContain("01/12/2026");
    expect(digest.tokenEstimate).toBeLessThan(80);
  });

  it("normaliza Message-ID e References RFC 5322", () => {
    expect(normalizeMessageIdHeader("<msg-123@mail.waesy.com.br>")).toBe("msg-123@mail.waesy.com.br");
    expect(parseReferencesHeader("<a@x.com> <b@x.com> <a@x.com>")).toEqual(["a@x.com", "b@x.com"]);
  });
});

describe("email-template-compiler (Onda D)", () => {
  it("compila blocos em HTML table-safe sanitizado com link de descadastro", () => {
    const compiled = compileEmailBlocksToTableHtml({
      blocks: [
        { id: "1", type: "header", title: "Oferta Especial" },
        { id: "2", type: "text", content: "Olá {{nome}}, confira sua proposta." },
        { id: "3", type: "cta", buttonLabel: "Ver Proposta", buttonUrl: "https://waesy.com.br/p/1" },
        { id: "4", type: "footer", content: "Agência Waesy" },
      ],
      unsubscribeUrl: "https://waesy.com.br/unsub",
    });

    expect(compiled.html).toContain("<table");
    expect(compiled.html).toContain("Oferta Especial");
    expect(compiled.html).toContain("https://waesy.com.br/unsub");
    expect(compiled.html).not.toContain("<script");
    expect(compiled.text).toContain("Olá {{nome}}");
  });

  it("substitui variáveis de template com segurança", () => {
    const rendered = renderEmailTemplateWithVariables({
      subjectTemplate: "Olá {{nome}}",
      bodyHtmlTemplate: "<p>Bem-vindo, {{nome}}!</p><script>alert(1)</script>",
      vars: { nome: "Maria" },
    });
    expect(rendered.subject).toBe("Olá Maria");
    expect(rendered.html).toContain("Bem-vindo, Maria!");
    expect(rendered.html).not.toContain("<script");
  });
});
