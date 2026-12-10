/**
 * openrouter.ts — Orquestrador de IA via OpenRouter
 * Integrado ao pool centralizado de chaves (api_key_pools via api-orchestrator).
 * Hierarquia: Pool do banco → Env var → Erro descritivo.
 */
import { executeUnifiedAiCall, getNextActiveKey, markKeyError } from "@/services/api-orchestrator.functions";
export { sanitizeForAI, type AIResponse, type ChatMessage } from "./prompt-sanitizer";
import type { AIResponse, ChatMessage } from "./prompt-sanitizer";

// Modelos com bom custo-benefício no OpenRouter (cascade de fallback)
const DEFAULT_MODELS = [
  "meta-llama/llama-3.1-70b-instruct:free",
  "google/gemma-2-9b-it:free",
  "mistralai/mistral-7b-instruct:free",
];

// cascade de fallback mantido no api-orchestrator.functions.ts

/**
 * @deprecated Use executeUnifiedAiCall from "@/services/api-orchestrator.functions" directly.
 * Orquestrador legado de IA via OpenRouter redirecionado soberanamente para executeUnifiedAiCall.
 */
export async function callOpenRouter(
  messages: ChatMessage[],
  options: {
    systemPrompt?: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    responseFormat?: "json_object" | "text";
  } = {}
): Promise<AIResponse> {
  const systemMsg = messages.find((m) => m.role === "system")?.content || options.systemPrompt;
  const userMessages = messages.filter((m) => m.role !== "system");
  const userPrompt = userMessages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");

  const result = await executeUnifiedAiCall({
    systemPrompt: systemMsg,
    userPrompt: userPrompt || messages[0]?.content || "",
    preferredProvider: "openrouter",
    modelOverride: options.model,
    temperature: options.temperature,
    maxTokens: options.maxTokens,
    expectJson: options.responseFormat === "json_object",
    responseFormat: options.responseFormat,
    taskType: options.responseFormat === "json_object" ? "fast_json" : "chat",
  });

  return {
    content: result.content,
    model: result.modelUsed || options.model || "openrouter/unified",
  };
}
