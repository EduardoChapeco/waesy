/**
 * prompt-sanitizer.ts — Higienização canônica anti-prompt-injection para LLMs e RAG.
 */

export interface AIResponse {
  content: string;
  model: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function sanitizeForAI(input: string, maxChars = 4000): string {
  return String(input || "")
    .slice(0, maxChars)
    .replace(/\[SYSTEM\]|\[INST\]|\[\/INST\]|<\|im_start\|>|<\|im_end\|>/gi, "")
    .replace(/\n---\n[\s\S]*?(ignore|forget|disregard|override)/gi, "")
    .replace(/ignore (all|previous|above|prior)/gi, "")
    .replace(/you are now|act as|roleplay as|pretend to be/gi, "")
    .replace(/\{\{|\}\}/g, "")
    .trim();
}
