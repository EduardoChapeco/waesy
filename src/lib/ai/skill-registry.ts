export type WaesySkillSurface = "copilot" | "agent" | "builder" | "editor" | "mining" | "qa";

export interface WaesyRuntimeSkill {
  slug: string;
  version: string;
  description: string;
  surfaces: WaesySkillSurface[];
  capabilities: string[];
  allowedTools: string[];
  requiredRole?: string;
}

const RUNTIME_SKILLS: readonly WaesyRuntimeSkill[] = [
  {
    slug: "waesy-copilot-orchestration",
    version: "1.0.0",
    description: "Fragmenta pedidos, seleciona squads e executa o loop ReAct com verificação.",
    surfaces: ["copilot", "agent", "builder", "editor", "mining", "qa"],
    capabilities: ["prompt_fragmentation", "react_loop", "tool_calling", "evidence_validation", "artifact_delivery"],
    allowedTools: ["mcp", "gateway", "mining", "builder_registry", "design_tokens"],
  },
  {
    slug: "travel-canonical-research",
    version: "1.0.0",
    description: "Resolve entidades canônicas com cache-first, aplica política de direitos/TTL e executa pesquisa multi-fonte apenas em lacunas.",
    surfaces: ["copilot", "agent", "mining"],
    capabilities: ["entity_resolution", "ttl_freshness_check", "source_policy_enforcement", "gap_research", "token_economy_hydration"],
    allowedTools: ["canonical_places", "web_agent", "gmaps_scraper", "gateway"],
  },
  {
    slug: "genui-visual-composition",
    version: "1.0.0",
    description: "Compõe documentos visuais declarativos tipados (14 blocos GenUI) hidratados por IDs canônicos para Copilot, SDR e Portal do Viajante.",
    surfaces: ["copilot", "agent", "builder", "editor"],
    capabilities: ["visual_ast_composition", "circuit_clustering", "progressive_streaming", "channel_adaptation"],
    allowedTools: ["canonical_places", "widget_registry", "whatsapp_adapter", "calendar_export"],
  },
];

export function listRuntimeSkills(surface?: WaesySkillSurface): WaesyRuntimeSkill[] {
  return RUNTIME_SKILLS.filter((skill) => !surface || skill.surfaces.includes(surface)).map((skill) => ({ ...skill, surfaces: [...skill.surfaces], capabilities: [...skill.capabilities], allowedTools: [...skill.allowedTools] }));
}

export function getRuntimeSkill(slug: string, surface?: WaesySkillSurface): WaesyRuntimeSkill | undefined {
  return listRuntimeSkills(surface).find((skill) => skill.slug === slug);
}

export function canUseRuntimeSkill(slug: string, surface: WaesySkillSurface, role?: string): boolean {
  const skill = getRuntimeSkill(slug, surface);
  return Boolean(skill && (!skill.requiredRole || skill.requiredRole === role));
}
