import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const { telemetryInserts, mockGetBatchActiveKeys } = vi.hoisted(() => ({
  telemetryInserts: [] as Array<Record<string, any>>,
  mockGetBatchActiveKeys: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => {
      if (table === "ai_telemetry_logs") {
        return {
          insert: (row: Record<string, any>) => {
            telemetryInserts.push(row);
            return Promise.resolve({ data: [row], error: null });
          },
        };
      }
      if (table === "ai_async_jobs") {
        return {
          insert: () => ({
            select: () => ({
              single: () => Promise.resolve({ data: { id: "job-1" }, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: null, error: null }),
            order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
          }),
        }),
        insert: () => Promise.resolve({ data: null, error: null }),
      };
    },
  }),
}));

vi.mock("../api-orchestrator.functions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api-orchestrator.functions")>();
  return {
    ...actual,
    getBatchActiveKeysForProviders: mockGetBatchActiveKeys,
    getAllActiveKeysForProvider: vi.fn().mockResolvedValue([]),
    getNextActiveKey: vi.fn().mockResolvedValue(null),
    recordKeyUsage: vi.fn().mockResolvedValue(undefined),
    markKeyError: vi.fn().mockResolvedValue(undefined),
  };
});

import {
  CANONICAL_TASK_ROUTES,
  buildProviderStreamRequest,
  executeAiCoreGateway,
  executeAiCoreGatewayStream,
  circuitBreakers,
} from "../ai-core-gateway.functions";

function makeSseStream(events: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const ev of events) {
        controller.enqueue(encoder.encode(ev));
      }
      controller.close();
    },
  });
}

describe("Wave 1 P0 Regressions — Gateway Streaming Failover, Real Telemetry & Async Queue", () => {
  beforeEach(() => {
    telemetryInserts.length = 0;
    circuitBreakers.clear();
    mockGetBatchActiveKeys.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("P0-1: CANONICAL_TASK_ROUTES uses real Groq llama-3.3-70b-versatile instead of broken qwen/qwen3.8-27b", () => {
    expect(CANONICAL_TASK_ROUTES.chat[0]).toEqual({
      provider: "groq",
      model: "llama-3.3-70b-versatile",
    });
    for (const routes of Object.values(CANONICAL_TASK_ROUTES)) {
      for (const r of routes) {
        expect(r.model).not.toBe("qwen/qwen3.8-27b");
      }
    }
  });

  it("P0-1 & P0-2: executeAiCoreGatewayStream fails over across Groq models without tripping circuit breaker AND persists real stream telemetry", async () => {
    mockGetBatchActiveKeys.mockResolvedValue({
      groq: [{ id: "k-groq-1", rawKey: "gsk_test_key" }],
      gemini: [],
      anthropic: [],
      deepseek: [],
      openrouter: [],
    });

    const fetchMock = vi
      .fn()
      // First Groq model fails with 404 model_not_found
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "model not found" } }), { status: 404 }),
      )
      // Second Groq model (llama-3.1-8b-instant) succeeds with real SSE frames + usage
      .mockResolvedValueOnce(
        new Response(
          makeSseStream([
            `data: ${JSON.stringify({ choices: [{ delta: { content: "Olá " } }] })}\n\n`,
            `data: ${JSON.stringify({ choices: [{ delta: { content: "mundo!" } }] })}\n\n`,
            `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 42, completion_tokens: 18 } })}\n\n`,
            "data: [DONE]\n\n",
          ]),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const deltas: string[] = [];
    const res = await executeAiCoreGatewayStream(
      {
        task: "chat",
        module: "copilot_stream_test",
        prompt: "Teste de failover streaming",
        authContext: { userId: "u-1", storeId: "s-1" },
      },
      (d) => deltas.push(d),
    );

    expect(res.success).toBe(true);
    expect(res.text).toBe("Olá mundo!");
    expect(deltas.join("")).toBe("Olá mundo!");
    expect(res.metadata.provider).toBe("groq");
    expect(res.metadata.model).toBe("llama-3.1-8b-instant");
    expect(res.metadata.usage.inputTokens).toBe(42);
    expect(res.metadata.usage.outputTokens).toBe(18);
    expect(res.metadata.usage.totalTokens).toBe(60);
    expect(res.metadata.costUsd).toBeGreaterThan(0);

    // Circuit breaker must stay CLOSED
    expect(circuitBreakers.get("groq")?.state).toBe("closed");

    // Real telemetry MUST be persisted to ai_telemetry_logs
    expect(telemetryInserts.length).toBe(1);
    expect(telemetryInserts[0].provider).toBe("groq");
    expect(telemetryInserts[0].model).toBe("llama-3.1-8b-instant");
    expect(telemetryInserts[0].input_tokens).toBe(42);
    expect(telemetryInserts[0].output_tokens).toBe(18);
    expect(telemetryInserts[0].total_tokens).toBe(60);
    expect(telemetryInserts[0].cost_usd).toBeGreaterThan(0);
    expect(telemetryInserts[0].module).toBe("copilot_stream_test");
  });

  it("P0-2: buildProviderStreamRequest includes stream_options.include_usage for OpenAI-compatible providers", () => {
    const req = buildProviderStreamRequest({
      provider: "groq",
      model: "llama-3.3-70b-versatile",
      rawKey: "gsk_x",
      turns: [{ role: "user", content: "oi" }],
    });
    expect(req.body.stream).toBe(true);
    expect(req.body.stream_options).toEqual({ include_usage: true });
  });

  it("P0-4: executeAiCoreGateway fails honestly on task=video when no video provider key exists instead of enqueueing forever", async () => {
    mockGetBatchActiveKeys.mockResolvedValue({ openrouter: [] });

    const res = await executeAiCoreGateway({
      task: "video",
      prompt: "Gerar vídeo promocional",
      authContext: { userId: "u-1", storeId: "s-1" },
    });

    expect(res.success).toBe(false);
    expect(res.error?.code).toBe("VIDEO_PROVIDER_UNCONFIGURED");
  });

  it("P0-3 & P1-8: Cron migration schedules all 4 endpoints & ai-providers probes custom URL instead of blind isSuccess=true", () => {
    const mig = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/20270915000000_ai_os_crons_and_approvals_unification.sql"),
      "utf8",
    );
    expect(mig).toContain("waesy_copilot_ai_tasks");
    expect(mig).toContain("waesy_copilot_ai_jobs");
    expect(mig).toContain("waesy_copilot_scheduled_tasks");
    expect(mig).toContain("waesy_corporate_email_automations");

    const provSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/ai-providers.functions.ts"),
      "utf8",
    );
    expect(provSrc).not.toMatch(/\/\/ Custom\s*\r?\n\s*isSuccess = true;/);
    expect(provSrc).toContain("Base URL customizada inválida ou bloqueada");
  });
});
