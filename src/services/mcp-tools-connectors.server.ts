/**
 * mcp-tools-connectors.server.ts — Tools MCP Reais para Google Workspace & Microsoft 365
 * Exigem token OAuth 2.1 real salvo no cofre criptografado (`ai_connectors`).
 * Zero mock, zero fallback falso: sem OAuth válido retorna erro explícito orientando conexão.
 */

import type { McpExecutionContext } from "@/registries/mcp-tool-registry";
import {
  extractConnectorToken,
  getDecryptedConnectorCredentialsForUser,
} from "./ai-connectors-secrets.server";

export async function handleGoogleCalendarOps(
  ctx: McpExecutionContext,
  args: {
    action: "list_events" | "create_event";
    maxResults?: number;
    timeMin?: string;
    summary?: string;
    description?: string;
    startIso?: string;
    endIso?: string;
  },
) {
  const userId = ctx.identity?.id;
  if (!userId) throw new Error("Sessão autenticada obrigatória para acessar o Google Calendar.");

  const record = await getDecryptedConnectorCredentialsForUser(userId, "google");
  const token = record ? extractConnectorToken(record.credentials) : "";
  if (!token) {
    throw new Error(
      "Conector Google Workspace não autenticado via OAuth. Configure um token OAuth válido em Conectores & MCP.",
    );
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (args.action === "list_events") {
    const timeMin = encodeURIComponent(args.timeMin || new Date().toISOString());
    const maxResults = Math.min(Math.max(Number(args.maxResults || 10), 1), 25);
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${timeMin}&maxResults=${maxResults}`,
      { headers, signal: AbortSignal.timeout(10_000) },
    );
    if (!res.ok) {
      throw new Error(`Google Calendar retornou HTTP ${res.status}. Verifique se o token OAuth expirou.`);
    }
    const json: any = await res.json();
    const items = Array.isArray(json?.items) ? json.items : [];
    return {
      count: items.length,
      events: items.map((e: any) => ({
        id: e.id,
        summary: e.summary || "(Sem título)",
        start: e.start?.dateTime || e.start?.date || null,
        end: e.end?.dateTime || e.end?.date || null,
        htmlLink: e.htmlLink || null,
      })),
      _summary: `${items.length} evento(s) encontrado(s) no Google Calendar.`,
    };
  }

  if (!args.summary || !args.startIso || !args.endIso) {
    throw new Error("Informe summary, startIso e endIso para criar evento no Google Calendar.");
  }

  const createRes = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        summary: args.summary,
        description: args.description || "",
        start: { dateTime: args.startIso },
        end: { dateTime: args.endIso },
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!createRes.ok) {
    throw new Error(`Falha ao criar evento no Google Calendar (HTTP ${createRes.status}).`);
  }
  const created: any = await createRes.json();
  return {
    id: created.id,
    summary: created.summary,
    htmlLink: created.htmlLink || null,
    _summary: `Evento "${created.summary}" criado no Google Calendar.`,
  };
}

export async function handleGoogleDriveSearch(
  ctx: McpExecutionContext,
  args: { query: string; limit?: number },
) {
  const userId = ctx.identity?.id;
  if (!userId) throw new Error("Sessão autenticada obrigatória para buscar no Google Drive.");

  const record = await getDecryptedConnectorCredentialsForUser(userId, "google");
  const token = record ? extractConnectorToken(record.credentials) : "";
  if (!token) {
    throw new Error(
      "Conector Google Workspace não autenticado via OAuth. Configure um token OAuth válido em Conectores & MCP.",
    );
  }

  const safeQ = String(args.query || "").replace(/'/g, "\\'").trim().slice(0, 100);
  const pageSize = Math.min(Math.max(Number(args.limit || 10), 1), 25);
  const qParam = encodeURIComponent(`name contains '${safeQ}' and trashed = false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${qParam}&pageSize=${pageSize}&fields=files(id,name,mimeType,modifiedTime,webViewLink)`,
    {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!res.ok) {
    throw new Error(`Google Drive retornou HTTP ${res.status}. Verifique se o token OAuth expirou.`);
  }
  const json: any = await res.json();
  const files = Array.isArray(json?.files) ? json.files : [];
  return {
    count: files.length,
    files,
    _summary: `${files.length} arquivo(s) encontrado(s) no Google Drive para "${safeQ}".`,
  };
}

export async function handleMicrosoftDriveSearch(
  ctx: McpExecutionContext,
  args: { query: string; limit?: number },
) {
  const userId = ctx.identity?.id;
  if (!userId) throw new Error("Sessão autenticada obrigatória para buscar no Microsoft OneDrive.");

  const record = await getDecryptedConnectorCredentialsForUser(userId, "microsoft");
  const token = record ? extractConnectorToken(record.credentials) : "";
  if (!token) {
    throw new Error(
      "Conector Microsoft 365 não autenticado via OAuth. Configure um token OAuth válido em Conectores & MCP.",
    );
  }

  const safeQ = encodeURIComponent(String(args.query || "").trim().slice(0, 100));
  const top = Math.min(Math.max(Number(args.limit || 10), 1), 25);
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/drive/root/search(q='${safeQ}')?$top=${top}`,
    {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!res.ok) {
    throw new Error(`Microsoft Graph retornou HTTP ${res.status}. Verifique se o token OAuth expirou.`);
  }
  const json: any = await res.json();
  const files = Array.isArray(json?.value) ? json.value : [];
  return {
    count: files.length,
    files: files.map((f: any) => ({
      id: f.id,
      name: f.name,
      webUrl: f.webUrl || null,
      lastModifiedDateTime: f.lastModifiedDateTime || null,
    })),
    _summary: `${files.length} arquivo(s) encontrado(s) no Microsoft OneDrive.`,
  };
}
