/**
 * judicial-package-manifest.ts — Pure Judicial Evidence Package Builder.
 *
 * Produces a verifiable forensic manifest JSON and human-readable VERIFICACAO.txt
 * ready to be archived alongside the signed contract HTML/PDF and biometric proof
 * via `createZipArchive` (`src/lib/zip-packager.ts`).
 */

export interface JudicialAuditEventEntry {
  id: string;
  eventType: string;
  occurredAt: string;
  actorEmail?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
  scrollDepthPct?: number | null;
  timeOnDocSeconds?: number | null;
  previousHash?: string | null;
  eventHash?: string | null;
}

export interface JudicialSignerEntry {
  name: string;
  role?: string | null;
  email?: string | null;
  signedAt?: string | null;
  verificationMethod?: string | null;
  govbrValidated?: boolean;
  hasBiometry?: boolean;
}

export interface JudicialPackageInput {
  contractId: string;
  contractNumber: string;
  title: string;
  storeName: string;
  status: string;
  sealedAt?: string | null;
  contentSha256: string;
  verificationUrl: string;
  signers: JudicialSignerEntry[];
  auditEvents: JudicialAuditEventEntry[];
  addendums?: Array<{ id: string; sequenceNumber: number; hash: string; createdAt: string }>;
}

export interface JudicialPackageManifest {
  schemaVersion: "waesy-judicial-pack/v1";
  generatedAt: string;
  contract: {
    id: string;
    number: string;
    title: string;
    storeName: string;
    status: string;
    sealedAt: string | null;
    contentSha256: string;
    verificationUrl: string;
  };
  integrity: {
    chainValid: boolean;
    chainStatus: "verified" | "unlinked" | "broken" | "empty";
    brokenAtEventId: string | null;
    totalEvents: number;
    maxScrollDepthPct: number;
    totalReadingSeconds: number;
  };
  signers: JudicialSignerEntry[];
  addendums: Array<{ id: string; sequenceNumber: number; hash: string; createdAt: string }>;
  auditEvents: JudicialAuditEventEntry[];
}

export function verifyAuditEventChain(events: JudicialAuditEventEntry[]): {
  chainValid: boolean;
  chainStatus: "verified" | "unlinked" | "broken" | "empty";
  brokenAtEventId: string | null;
} {
  if (events.length === 0) {
    return { chainValid: true, chainStatus: "empty", brokenAtEventId: null };
  }
  let prevHash: string | null = null;
  let hasUnlinkedTransition = false;
  for (const ev of events) {
    if (prevHash !== null) {
      if (ev.previousHash === undefined || ev.previousHash === null) {
        hasUnlinkedTransition = true;
      } else if (ev.previousHash !== prevHash) {
        return { chainValid: false, chainStatus: "broken", brokenAtEventId: ev.id };
      }
    }
    if (ev.eventHash) {
      prevHash = ev.eventHash;
    }
  }
  if (hasUnlinkedTransition) {
    return { chainValid: false, chainStatus: "unlinked", brokenAtEventId: null };
  }
  return { chainValid: true, chainStatus: "verified", brokenAtEventId: null };
}

export function buildJudicialPackageManifest(
  input: JudicialPackageInput,
  nowIso = new Date().toISOString(),
): {
  manifest: JudicialPackageManifest;
  verificationText: string;
} {
  const chainCheck = verifyAuditEventChain(input.auditEvents);
  const maxScrollDepthPct = input.auditEvents.reduce(
    (max, ev) => Math.max(max, Number(ev.scrollDepthPct ?? 0)),
    0,
  );
  const totalReadingSeconds = input.auditEvents.reduce(
    (max, ev) => Math.max(max, Number(ev.timeOnDocSeconds ?? 0)),
    0,
  );

  const manifest: JudicialPackageManifest = {
    schemaVersion: "waesy-judicial-pack/v1",
    generatedAt: nowIso,
    contract: {
      id: input.contractId,
      number: input.contractNumber,
      title: input.title,
      storeName: input.storeName,
      status: input.status,
      sealedAt: input.sealedAt ?? null,
      contentSha256: input.contentSha256,
      verificationUrl: input.verificationUrl,
    },
    integrity: {
      chainValid: chainCheck.chainValid,
      chainStatus: chainCheck.chainStatus,
      brokenAtEventId: chainCheck.brokenAtEventId,
      totalEvents: input.auditEvents.length,
      maxScrollDepthPct,
      totalReadingSeconds,
    },
    signers: input.signers,
    addendums: input.addendums ?? [],
    auditEvents: input.auditEvents,
  };

  const verificationText = [
    "================================================================",
    "WAESY CARTORIO DIGITAL — PACOTE JURIDICO DE AUDITORIA",
    "================================================================",
    `Contrato: ${input.contractNumber} — ${input.title}`,
    `ID: ${input.contractId}`,
    `Empresa: ${input.storeName}`,
    `Status: ${input.status}`,
    `Selado em: ${input.sealedAt ?? "N/A"}`,
    `SHA-256 do Conteudo: ${input.contentSha256}`,
    `Integridade da Cadeia: ${
      chainCheck.chainStatus === "verified" || chainCheck.chainStatus === "empty"
        ? "VALIDA"
        : chainCheck.chainStatus === "unlinked"
          ? "INCOMPLETA (EVENTOS SEM ELO PREVIOUS_HASH)"
          : `QUEBRADA EM ${chainCheck.brokenAtEventId}`
    }`,
    `Leitura Maxima Registrada: ${maxScrollDepthPct}% (${totalReadingSeconds}s)`,
    `Total de Signatarios: ${input.signers.length}`,
    `Total de Eventos Forenses: ${input.auditEvents.length}`,
    `Total de Adendos Encadeados: ${(input.addendums ?? []).length}`,
    `Verificacao Publica: ${input.verificationUrl}`,
    `Gerado em: ${nowIso}`,
    "================================================================",
  ].join("\n");

  return { manifest, verificationText };
}
