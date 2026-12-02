import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTravelIntentDeterministically } from "./travel-intent-parser";
import { normalizePeriodSpec } from "./opportunity-matching-engine";
import {
  looksLikeRawImportedTranscript,
  sanitizeExtractedPersonName,
  sanitizeKanbanLeadDestination,
  sanitizeKanbanLeadTitle,
  sanitizeKanbanPeriodLabel,
} from "./lead-display-sanitizer";

const REAL_WHATSAPP_DUMP =
  "[09:00, 30/11/2026] +55 49 9821-4809: Olá! Vim pelo site e quero saber mais sobre as viagens da Excelência Tour. " +
  "[09:00, 30/11/2026] Excelência Tour: Bom dia, tudo bem? " +
  "[09:01, 30/11/2026] +55 49 9821-4809: Gostaria de saber sobre esse pacote " +
  "[09:10, 30/11/2026] Excelência Tour: Eu sou Eduardo agente de viagens da Excelência Tour, muito prazer " +
  "[09:19, 30/11/2026] Excelência Tour: Seria para 2 adultos? " +
  "[09:20, 30/11/2026] +55 49 9821-4809: Seria para 2 adultos? isso " +
  "[09:47, 30/11/2026] Excelência Tour: Estava confirmando com o hotel, eles cobram R$ 75 por animal, por diária " +
  "Produto Utilização Tarifa Impostos e taxas Valor Total Ibis Styles Maragogi Rodovia AL 101 Norte 993 Maragogi, Maragogi BR " +
  "Quarto 1 - DBCSC - Quarto Standard com 1 cama de casal e varanda - HalfBoard 2 Adultos 08/06/2027 Até 10/06/2027 " +
  "10:15 XAP (Chapecó) 17:45 MCZ (Maceió) 2 Adultos | Latam · 1 Paradas 08/06/2027 10:15 08/06/2027 17:45 " +
  "BLACK: TRANSFER IN + OUT - AERO ou HTL MCZ / HTL MARAGOGI ou JAPARATINGA 2 Adultos 08/06 Até 10/06/2027 BRL 6.615,59";

describe("travel intent import hygiene & hidden raw text", () => {
  it("consumes WhatsApp + quote dump into clean structured fields without leaking raw text into title, destination or displayLabel", () => {
    const parsed = parseTravelIntentDeterministically(REAL_WHATSAPP_DUMP, {
      referenceYear: 2026,
      today: new Date("2026-11-30T12:00:00Z"),
    });

    expect(parsed.contact.whatsapp).toBe("554998214809");
    expect(parsed.contact.fullName).toBeNull();
    expect(parsed.contact.originCity).toBe("Chapecó");
    expect(parsed.contact.originIata).toBe("XAP");
    expect(parsed.period.startDate).toBe("2027-06-08");
    expect(parsed.period.endDate).toBe("2027-06-10");
    expect(parsed.period.displayLabel).toBe("2027-06-08 a 2027-06-10");
    expect(parsed.adultsCount).toBe(2);
    expect(parsed.budget.maxTotalBudgetCents).toBe(661559);
    expect(parsed.destinations.length).toBeGreaterThanOrEqual(2);
    expect(parsed.destinations.map((d) => d.normalized)).toEqual(
      expect.arrayContaining(["maceio", "maragogi"]),
    );
    for (const d of parsed.destinations) {
      expect(d.label.length).toBeLessThanOrEqual(60);
      expect(looksLikeRawImportedTranscript(d.label)).toBe(false);
    }
    expect(parsed.preferences.summaryTitle).not.toContain("[09:00");
    expect(parsed.preferences.summaryTitle?.length ?? 0).toBeLessThanOrEqual(90);
    expect(parsed.rawMarkdownPreserved).toBe(REAL_WHATSAPP_DUMP);
  });

  it("never echoes raw transcript or long notes back through normalizePeriodSpec.displayLabel", () => {
    const periodFromDump = normalizePeriodSpec({
      interestPeriodText: REAL_WHATSAPP_DUMP,
      referenceYear: 2026,
    });
    expect(looksLikeRawImportedTranscript(periodFromDump.displayLabel)).toBe(false);
    expect(periodFromDump.displayLabel).not.toContain("[09:00");

    const periodNoHints = normalizePeriodSpec({
      interestPeriodText: "[09:00, 30/11/2026] Cliente: Quero informações sobre pacote de viagem sem data definida",
      referenceYear: 2026,
    });
    expect(periodNoHints.displayLabel).toBeUndefined();

    const periodWithDates = normalizePeriodSpec({
      startDate: "2027-06-08",
      endDate: "2027-06-10",
      interestPeriodText: REAL_WHATSAPP_DUMP,
    });
    expect(periodWithDates.displayLabel).toBe("2027-06-08 a 2027-06-10");
  });

  it("does not capture single-line chat paragraphs after 'para:' or 'roteiro:' as free-text destination", () => {
    const noisy =
      "[10:00, 30/11/2026] Cliente: Bom dia, roteiro: quero ir com minha família e talvez levar cachorro e ver valores totais para julho com voo saindo de chapecó";
    const parsed = parseTravelIntentDeterministically(noisy);
    for (const d of parsed.destinations) {
      expect(d.label.length).toBeLessThanOrEqual(60);
      expect(d.label).not.toContain("cachorro");
    }
    expect(sanitizeExtractedPersonName("[10:00, 30/11/2026] Bom dia")).toBeNull();
  });

  it("sanitizes already-corrupted legacy leads before rendering on LeadCard", () => {
    expect(looksLikeRawImportedTranscript(REAL_WHATSAPP_DUMP)).toBe(true);
    expect(sanitizeKanbanLeadTitle(REAL_WHATSAPP_DUMP, "+55 49 9821-4809")).toBe("+55 49 9821-4809");
    expect(
      sanitizeKanbanLeadDestination(REAL_WHATSAPP_DUMP, [{ label: "Maragogi (AL)" }]),
    ).toBe("Maragogi (AL)");
    expect(sanitizeKanbanLeadDestination(REAL_WHATSAPP_DUMP, [])).toBe("Destino a definir");
    expect(sanitizeKanbanPeriodLabel(REAL_WHATSAPP_DUMP)).toBeNull();
  });

  it("keeps rawMarkdownPreserved out of notes in forms and collapsed by default inside TourismPipeCardDossier", () => {
    const root = process.cwd();
    const turismoRoute = fs.readFileSync(path.join(root, "src/routes/workspace.turismo.index.tsx"), "utf8");
    const comercialRoute = fs.readFileSync(path.join(root, "src/routes/workspace.comercial.tsx"), "utf8");
    const oppRoute = fs.readFileSync(path.join(root, "src/routes/workspace.turismo.oportunidades.tsx"), "utf8");
    const crmRoute = fs.readFileSync(path.join(root, "src/routes/workspace.crm.tsx"), "utf8");
    const dossier = fs.readFileSync(path.join(root, "src/components/tourism/crm/TourismPipeCardDossier.tsx"), "utf8");
    const c360View = fs.readFileSync(path.join(root, "src/components/chat/c360/C360LeadAndCommerceView.tsx"), "utf8");

    expect(turismoRoute).not.toContain("notes: prev.notes || parsed.rawMarkdownPreserved");
    expect(comercialRoute).not.toContain("notes: prev.notes || parsed.rawMarkdownPreserved");
    expect(oppRoute).not.toContain("setNotes(parsed.rawMarkdownPreserved)");
    expect(turismoRoute).toContain("HiddenRawIntentDisclosure");
    expect(comercialRoute).toContain("HiddenRawIntentDisclosure");
    expect(oppRoute).toContain("HiddenRawIntentDisclosure");
    expect(crmRoute).toContain("HiddenRawIntentDisclosure");
    expect(dossier).toContain("HiddenRawIntentDisclosure");
    expect(c360View).toContain("HiddenRawIntentDisclosure");
  });
});
