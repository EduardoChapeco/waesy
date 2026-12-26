import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getIdentity } from "./identity.functions";
import { enforceRateLimit } from "@/lib/rate-limiter";
import { executeAiCoreGateway } from "./ai-core-gateway.functions";

// AI Router Function — Migrado para a Porta Única (AI Core Gateway)
export const generateText = createServerFn({ method: "POST" })
  .validator(
    z.object({
      provider: z.enum(["gemini", "openrouter", "openai", "anthropic", "groq"]).optional(),
      prompt: z.string().min(1, "O prompt não pode estar vazio").max(16000, "Prompt excede 16000 caracteres"),
      systemPrompt: z.string().max(8000).optional(),
      maxTokens: z.number().int().min(1).max(4096).optional().default(1024),
      temperature: z.number().min(0).max(2).optional().default(0.7),
      task: z.enum(["chat", "resumo", "classificacao", "extracao", "geracao_texto", "imagem", "video", "embedding", "ocr", "codigo"]).optional().default("geracao_texto"),
    })
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    // 0. Rate Limiting de IA (Anti-Abuso & DDoS)
    enforceRateLimit(identity.id, "ai_generation");

    // 1. Execução via Porta Única Server-Side
    const response = await executeAiCoreGateway({
      task: input.task || "geracao_texto",
      prompt: input.prompt,
      systemPrompt: input.systemPrompt,
      constraints: {
        maxTokens: input.maxTokens,
        temperature: input.temperature,
      },
      module: "ai.functions:generateText",
      authContext: {
        userId: identity.id,
        storeId: identity.store_id || undefined,
        userRole: identity.role || undefined,
      },
    });

    if (!response.success) {
      throw new Error(response.error?.message || "Falha na geração de texto pelo Gateway de IA.");
    }

    const generatedText = response.result.text;
    const realInputTokens =
      response.metadata.usage.inputTokens || Math.max(10, Math.ceil(input.prompt.length / 4));
    const realOutputTokens =
      response.metadata.usage.outputTokens || Math.max(10, Math.ceil(generatedText.length / 4));
    const estimatedTokens =
      response.metadata.usage.totalTokens || realInputTokens + realOutputTokens;

    // 2. Faturamento canônico via motor central $WZ (unidades reais em tokens)
    if (identity.id) {
      const { chargeAiUsageWz } = await import("@/services/wz-engine.functions");
      await chargeAiUsageWz({
        data: {
          operation: "short_chat_turn",
          inputTokens: realInputTokens,
          outputTokens: realOutputTokens,
          metadata: { provider: response.metadata.provider, store_id: identity.store_id || null },
        },
      });
    }

    return {
      text: generatedText,
      provider: response.metadata.provider,
      tokensUsed: estimatedTokens,
      costUsd: response.metadata.costUsd,
      latencyMs: response.metadata.latencyMs,
      fallbackUsed: response.metadata.fallbackUsed,
      cacheHit: response.metadata.cacheHit,
    };
  });
