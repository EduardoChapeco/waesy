/**
 * contract-judicial-package.functions.ts — Judicial .ZIP Package Exporter & Scroll Telemetry.
 *
 * Schema-verified against live migrations:
 * - `contracts`: id, store_id, title, status, verification_code, metadata, created_at, updated_at
 * - `contract_versions`: contract_id, version_number, content_markdown, hash_sha256
 * - `contract_audit_chain`: contract_id, store_id, action, payload_hash, scroll_depth_pct, time_on_doc_seconds, ip_hash, user_agent, metadata
 * - `contract_addendums`: id, contract_id, title, content, status, created_at
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import {
  buildJudicialPackageManifest,
  type JudicialAuditEventEntry,
} from "@/lib/contracts/judicial-package-manifest";

const ALLOWED_ORIGINS = new Set([
  "https://usewaesy.pages.dev",
  "https://waesy.com.br",
  "https://www.waesy.com.br",
]);

function resolveSafeBaseOrigin(candidate?: string): string {
  const fallback =
    (typeof process !== "undefined" && process.env?.PUBLIC_APP_URL) ||
    "https://usewaesy.pages.dev";
  if (!candidate) return fallback.replace(/\/+$/, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" && ALLOWED_ORIGINS.has(parsed.origin)) {
      return parsed.origin;
    }
  } catch {
    // fallback below
  }
  return fallback.replace(/\/+$/, "");
}

async function sha256Hex(content: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const recordContractReadingTelemetry = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      storeId: z.string().uuid().optional(),
      eventType: z.enum(["opened", "scroll_50", "scroll_100", "reading_heartbeat"]),
      scrollDepthPct: z.number().int().min(0).max(100),
      timeOnDocSeconds: z.number().int().min(0).max(86400),
      userAgent: z.string().max(512).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para telemetria contratual.");
    }

    const supabase = getServerClient();

    // P0 Multi-Tenant guard: verify contract belongs to targetStoreId before writing audit chain
    const { data: contractRow, error: ownerErr } = await supabase
      .from("contracts")
      .select("id")
      .eq("id", data.contractId)
      .eq("store_id", targetStoreId)
      .maybeSingle();
    if (ownerErr || !contractRow) {
      throw new Error("Contrato não encontrado para esta loja.");
    }

    const { data: prevEvent } = await supabase
      .from("contract_audit_chain")
      .select("payload_hash")
      .eq("contract_id", data.contractId)
      .eq("store_id", targetStoreId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const previousHash = prevEvent?.payload_hash ?? null;

    const payloadHash = await sha256Hex(
      `${previousHash ?? "GENESIS"}:${data.contractId}:${data.eventType}:${data.scrollDepthPct}:${data.timeOnDocSeconds}:${Date.now()}`,
    );

    const { error } = await supabase.from("contract_audit_chain").insert({
      contract_id: data.contractId,
      store_id: targetStoreId,
      action: data.eventType,
      payload_hash: payloadHash,
      actor_profile: identity.id,
      scroll_depth_pct: data.scrollDepthPct,
      time_on_doc_seconds: data.timeOnDocSeconds,
      user_agent: data.userAgent ?? null,
      metadata: {
        source: "reading_telemetry",
        previous_hash: previousHash,
        scroll_depth_pct: data.scrollDepthPct,
        time_on_doc_seconds: data.timeOnDocSeconds,
      },
    });

    if (error) {
      throw new Error(`Falha ao registrar telemetria de leitura: ${error.message}`);
    }
    return { recorded: true, eventHash: payloadHash, previousHash };
  });

export const exportContractJudicialPackage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      storeId: z.string().uuid().optional(),
      baseOrigin: z.string().url().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para exportação jurídica.");
    }

    const supabase = getServerClient();
    const { data: contract, error: cErr } = await supabase
      .from("contracts")
      .select("id, store_id, title, status, verification_code, created_at, updated_at, metadata")
      .eq("id", data.contractId)
      .eq("store_id", targetStoreId)
      .single();

    if (cErr || !contract) {
      throw new Error("Contrato não encontrado para exportação jurídica.");
    }

    const [{ data: store }, { data: versions }, { data: events }, { data: addendums }] =
      await Promise.all([
        supabase.from("stores").select("name").eq("id", targetStoreId).maybeSingle(),
        supabase
          .from("contract_versions")
          .select("version_number, content_markdown, hash_sha256, created_at")
          .eq("contract_id", data.contractId)
          .order("version_number", { ascending: false })
          .limit(1),
        supabase
          .from("contract_audit_chain")
          .select(
            "id, action, payload_hash, created_at, scroll_depth_pct, time_on_doc_seconds, ip_hash, user_agent, metadata",
          )
          .eq("contract_id", data.contractId)
          .eq("store_id", targetStoreId)
          .order("created_at", { ascending: true }),
        supabase
          .from("contract_addendums")
          .select("id, title, content, status, created_at")
          .eq("contract_id", data.contractId)
          .order("created_at", { ascending: true }),
      ]);

    const latestVersion = versions?.[0] ?? null;
    const rawBody = String(latestVersion?.content_markdown || "");
    const contentSha256 =
      latestVersion?.hash_sha256 || (await sha256Hex(rawBody || contract.id));

    const origin = resolveSafeBaseOrigin(data.baseOrigin);
    const verificationUrl = contract.verification_code
      ? `${origin}/verificar-contrato?codigo=${encodeURIComponent(String(contract.verification_code))}`
      : `${origin}/workspace/contratos/${contract.id}`;

    const auditEvents: JudicialAuditEventEntry[] = (events ?? []).map((ev: any) => ({
      id: ev.id,
      eventType: ev.action || "event",
      occurredAt: ev.created_at,
      ipHash: ev.ip_hash ?? null,
      userAgent: ev.user_agent ?? null,
      scrollDepthPct: ev.scroll_depth_pct ?? ev.metadata?.scroll_depth_pct ?? null,
      timeOnDocSeconds: ev.time_on_doc_seconds ?? ev.metadata?.time_on_doc_seconds ?? null,
      previousHash:
        typeof ev.metadata?.previous_hash === "string" ? ev.metadata.previous_hash : null,
      eventHash: ev.payload_hash ?? null,
    }));

    const addendumEntries = await Promise.all(
      (addendums ?? []).map(async (ad: any, idx: number) => ({
        id: ad.id,
        sequenceNumber: idx + 1,
        hash: await sha256Hex(`${ad.id}:${ad.title || ""}:${ad.content || ""}`),
        createdAt: ad.created_at,
      })),
    );

    const { manifest, verificationText } = buildJudicialPackageManifest({
      contractId: contract.id,
      contractNumber: String(
        (contract.metadata as any)?.contract_number ||
          contract.verification_code ||
          contract.id.slice(0, 8),
      ),
      title: contract.title || "Contrato Digital",
      storeName: store?.name || "Waesy Tenant",
      status: contract.status || "draft",
      sealedAt: contract.updated_at,
      contentSha256,
      verificationUrl,
      signers: Array.isArray((contract.metadata as any)?.signers)
        ? (contract.metadata as any).signers
        : [],
      auditEvents,
      addendums: addendumEntries,
    });

    const { createZipArchive } = await import("@/lib/zip-packager");
    const zipBuffer = createZipArchive([
      { path: "VERIFICACAO.txt", content: verificationText },
      { path: "audit_manifest.json", content: JSON.stringify(manifest, null, 2) },
      {
        path: "contrato_documento.md",
        content: rawBody || "Documento sem corpo textual.",
      },
    ]);

    return {
      filename: `pacote-juridico-${contract.id.slice(0, 8)}.zip`,
      contentType: "application/zip",
      base64: zipBuffer.toString("base64"),
      manifest,
    };
  });
