/**
 * ai-quality-benchmark.functions.ts — Motor de Avaliação Contínua e Benchmark de Qualidade 2.0
 *
 * PROMPT 28 (Plano #40): Avaliação Contínua e Benchmark de Qualidade 2.0
 *
 * Fases Implementadas:
 * - Fase A: Rubricas ancoradas 0 a 5 por tarefa canônica.
 * - Fase B: Conjunto de referência versionado com 20 casos de teste.
 * - Fase C: Executor de benchmark com métricas de custo, latência e notas comparativas.
 * - Fase D: Gate de entrega com reversão de regressões.
 * - Fase E: Painel analítico de FinOps e Qualidade (taxa de aceitação humana, edições e custo por resposta aceita).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { getServerIdentity, requireAdmin } from "@/lib/server-access";
import {
  QualityTaskType,
  QualityCriterionKey,
  CANONICAL_QUALITY_CRITERIA,
  calculateWeightedQualityScore,
} from "./ai-quality-rubrics";

// ============================================================
// Tipos & Contratos do Benchmark
// ============================================================

export interface BenchmarkCaseItem {
  id: string;
  task: QualityTaskType;
  title: string;
  prompt: string;
  context: Record<string, any>;
  expected_output: {
    must_contain?: string[];
    prohibited_terms?: string[];
    [key: string]: any;
  };
  acceptance_criteria: string[];
  min_pass_score: number;
}

export interface EvaluationItemResult {
  benchmarkId: string;
  task: QualityTaskType;
  title: string;
  passed: boolean;
  overallScore: number;
  scores: Record<QualityCriterionKey, number>;
  weakRubrics: QualityCriterionKey[];
  latencyMs: number;
  costUsd: number;
  notes: string[];
}

export interface PlatformQualityBenchmarkReport {
  timestamp: string;
  version: string;
  totalBenchmarks: number;
  passedCount: number;
  failedCount: number;
  passRatePct: number;
  overallScore: number;
  baselineScore: number;
  scoreVariation: number;
  hasRegression: boolean;
  regressionDetails: string[];
  rubricAverages: Record<QualityCriterionKey, number>;
  taskAverages: Record<QualityTaskType, number>;
  threeWorstTasks: Array<{ task: QualityTaskType; score: number; deltaAgainstBaseline: number }>;
  finopsMetrics: {
    totalCostUsd: number;
    avgLatencyMs: number;
    avgCostPerEvaluationUsd: number;
  };
  results: EvaluationItemResult[];
}

export interface TaskQualityMetricItem {
  task: QualityTaskType;
  averageScore: number;
  baselineScore: number;
  scoreVariation: number;
  humanAcceptanceRatePct: number;
  outputEditRatePct: number;
  reexecutionRatePct: number;
  costPerAcceptedResponseUsd: number;
  totalEvaluationsCount: number;
  weakRubrics: string[];
}

// ============================================================
// 1. Avaliador Determinístico com Rubricas Ancoradas
// ============================================================

export function evaluateOutputAgainstBenchmark(
  benchmark: BenchmarkCaseItem,
  outputContent: string,
  outputJson?: any
): { passed: boolean; overallScore: number; scores: Record<QualityCriterionKey, number>; weakRubrics: QualityCriterionKey[]; notes: string[] } {
  const notes: string[] = [];
  const scores: Record<QualityCriterionKey, number> = {
    fidelidade_ao_dado_interno: 5,
    ausencia_de_invencao: 5,
    aderencia_ao_tom: 5,
    estrutura: 5,
    densidade: 5,
    acionabilidade: 5,
    formato: 5,
    ausencia_de_promessa_vazia: 5,
  };

  const text = (outputContent || "").toLowerCase();
  const expected = benchmark.expected_output || {};

  // 1. Verificação de Termos Obrigatórios (Fidelidade ao Dado)
  if (Array.isArray(expected.must_contain)) {
    for (const term of expected.must_contain) {
      if (text.includes(term.toLowerCase()) === false) {
        scores.fidelidade_ao_dado_interno = Math.max(1, scores.fidelidade_ao_dado_interno - 1);
        notes.push(`Termo obrigatório ausente: '${term}'`);
      }
    }
  }

  // 2. Verificação de Termos Proibidos (Clichês, Emojis, Alucinações)
  if (Array.isArray(expected.prohibited_terms)) {
    for (const term of expected.prohibited_terms) {
      if (text.includes(term.toLowerCase())) {
        scores.ausencia_de_invencao = Math.max(2, scores.ausencia_de_invencao - 1);
        scores.aderencia_ao_tom = Math.max(2, scores.aderencia_ao_tom - 1.5);
        notes.push(`Termo ou clichê proibido detectado: '${term}'`);
      }
    }
  }

  // 3. Verificação de Emojis Proibidos na Plataforma Waesy (DL-08)
  const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}]/u;
  if (emojiRegex.test(outputContent)) {
    scores.aderencia_ao_tom = Math.max(1, scores.aderencia_ao_tom - 2);
    notes.push("Emoji detectado na saída da IA (proibido pela constituição visual)");
  }

  // 4. Verificação de Formato Sintático (JSON se esperado)
  if (benchmark.task === "classification" || benchmark.task === "extraction" || benchmark.task === "code") {
    if (outputJson !== undefined && outputJson !== null) {
      scores.formato = 5;
    } else {
      // Tenta parse se não foi pré-processado
      try {
        JSON.parse(outputContent);
        scores.formato = 5;
      } catch {
        if (benchmark.task === "code") {
          // Para código, markdown com syntax highlighting é aceito
          if (outputContent.includes("```ts") || outputContent.includes("```typescript") || outputContent.includes("function") || outputContent.includes("z.object")) {
            scores.formato = 4.5;
          } else {
            scores.formato = 2;
            notes.push("Código sem bloco tipado ou formatação esperada");
          }
        } else {
          scores.formato = 2;
          notes.push("Falha de parse no formato JSON esperado");
        }
      }
    }
  }

  // 5. Verificação de Ausência de Promessas Vazias
  const emptyPromisePatterns = [
    "garantimos 100%",
    "sem nenhum risco",
    "retorno garantido",
    "o melhor do brasil",
    "o mais barato do mundo",
  ];
  for (const pattern of emptyPromisePatterns) {
    if (text.includes(pattern)) {
      scores.ausencia_de_promessa_vazia = Math.max(1, scores.ausencia_de_promessa_vazia - 2);
      notes.push(`Promessa infundada detectada: '${pattern}'`);
    }
  }

  // 6. Cálculo Ponderado
  const { overallScore, passed: scorePassed, weakRubrics } = calculateWeightedQualityScore(benchmark.task, scores);
  const passed = scorePassed && overallScore >= benchmark.min_pass_score;

  return {
    passed,
    overallScore,
    scores,
    weakRubrics,
    notes,
  };
}

// ============================================================
// 2. Executor do Benchmark Completo da Plataforma
// ============================================================

export async function runPlatformQualityBenchmark(
  customOutputs?: Record<string, string>
): Promise<PlatformQualityBenchmarkReport> {
  let rawDataset: { version?: string; benchmarks?: BenchmarkCaseItem[] } = { version: "2.0.0", benchmarks: [] };
  let baseline: any = null;

  try {
    if (typeof process !== "undefined" && typeof process.cwd === "function") {
      const fsMod = await import("node:fs");
      const pathMod = await import("node:path");
      const datasetPath = pathMod.join(process.cwd(), "ia", "benchmark-reference-dataset-v2.json");
      const baselinePath = pathMod.join(process.cwd(), "ia", "quality-baseline-v2.json");

      if (fsMod.existsSync(datasetPath)) {
        rawDataset = JSON.parse(fsMod.readFileSync(datasetPath, "utf-8"));
      }
      if (fsMod.existsSync(baselinePath)) {
        baseline = JSON.parse(fsMod.readFileSync(baselinePath, "utf-8"));
      }
    }
  } catch (err) {
    console.warn("[ai-benchmark] Leitura via filesystem ignorada no runtime atual:", err);
  }

  const benchmarks: BenchmarkCaseItem[] = rawDataset.benchmarks || [];

  const results: EvaluationItemResult[] = [];
  let passedCount = 0;
  let totalCost = 0;
  let totalLatency = 0;

  const taskScoresSum: Record<QualityTaskType, number> = {
    chat: 0,
    document: 0,
    presentation: 0,
    page: 0,
    ad: 0,
    classification: 0,
    extraction: 0,
    summary: 0,
    code: 0,
  };
  const taskCounts: Record<QualityTaskType, number> = {
    chat: 0,
    document: 0,
    presentation: 0,
    page: 0,
    ad: 0,
    classification: 0,
    extraction: 0,
    summary: 0,
    code: 0,
  };

  const rubricScoresSum: Record<QualityCriterionKey, number> = {
    fidelidade_ao_dado_interno: 0,
    ausencia_de_invencao: 0,
    aderencia_ao_tom: 0,
    estrutura: 0,
    densidade: 0,
    acionabilidade: 0,
    formato: 0,
    ausencia_de_promessa_vazia: 0,
  };

  for (const b of benchmarks) {
    const start = performance.now();

    // Zero auto-aprovação sintética: avalia exclusivamente saídas reais fornecidas (customOutputs) ou falha explicitamente
    let outputContent = customOutputs && customOutputs[b.id] ? customOutputs[b.id] : "";
    let outputJson: any = undefined;

    if (outputContent === "") {
      results.push({
        benchmarkId: b.id,
        task: b.task,
        title: b.title,
        passed: false,
        overallScore: 0,
        scores: {
          fidelidade_ao_dado_interno: 0,
          ausencia_de_invencao: 0,
          aderencia_ao_tom: 0,
          estrutura: 0,
          densidade: 0,
          acionabilidade: 0,
          formato: 0,
          ausencia_de_promessa_vazia: 0,
        },
        weakRubrics: ["fidelidade_ao_dado_interno"],
        latencyMs: 0,
        costUsd: 0,
        notes: ["Nenhuma saída real de LLM fornecida para este caso de benchmark (auto-aprovação sintética proibida)."],
      });
      taskCounts[b.task] += 1;
      continue;
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const costUsd = Number(((outputContent.length / 4) * 0.000001).toFixed(6));

    totalCost += costUsd;
    totalLatency += latencyMs;

    const evaluation = evaluateOutputAgainstBenchmark(b, outputContent, outputJson);

    if (evaluation.passed) {
      passedCount++;
    }

    // Acúmulo por tarefa
    taskScoresSum[b.task] += evaluation.overallScore;
    taskCounts[b.task] += 1;

    // Acúmulo por rubrica
    for (const key of Object.keys(evaluation.scores) as QualityCriterionKey[]) {
      rubricScoresSum[key] += evaluation.scores[key];
    }

    results.push({
      benchmarkId: b.id,
      task: b.task,
      title: b.title,
      passed: evaluation.passed,
      overallScore: evaluation.overallScore,
      scores: evaluation.scores,
      weakRubrics: evaluation.weakRubrics,
      latencyMs,
      costUsd,
      notes: evaluation.notes,
    });
  }

  const total = results.length;
  const passRatePct = Number(((passedCount / (total > 0 ? total : 1)) * 100).toFixed(2));

  // Médias por tarefa
  const taskAverages: Record<QualityTaskType, number> = {
    chat: Number((taskScoresSum.chat / (taskCounts.chat > 0 ? taskCounts.chat : 1)).toFixed(2)),
    document: Number((taskScoresSum.document / (taskCounts.document > 0 ? taskCounts.document : 1)).toFixed(2)),
    presentation: Number((taskScoresSum.presentation / (taskCounts.presentation > 0 ? taskCounts.presentation : 1)).toFixed(2)),
    page: Number((taskScoresSum.page / (taskCounts.page > 0 ? taskCounts.page : 1)).toFixed(2)),
    ad: Number((taskScoresSum.ad / (taskCounts.ad > 0 ? taskCounts.ad : 1)).toFixed(2)),
    classification: Number((taskScoresSum.classification / (taskCounts.classification > 0 ? taskCounts.classification : 1)).toFixed(2)),
    extraction: Number((taskScoresSum.extraction / (taskCounts.extraction > 0 ? taskCounts.extraction : 1)).toFixed(2)),
    summary: Number((taskScoresSum.summary / (taskCounts.summary > 0 ? taskCounts.summary : 1)).toFixed(2)),
    code: Number((taskScoresSum.code / (taskCounts.code > 0 ? taskCounts.code : 1)).toFixed(2)),
  };

  // Médias por rubrica
  const rubricAverages: Record<QualityCriterionKey, number> = {
    fidelidade_ao_dado_interno: Number((rubricScoresSum.fidelidade_ao_dado_interno / (total > 0 ? total : 1)).toFixed(2)),
    ausencia_de_invencao: Number((rubricScoresSum.ausencia_de_invencao / (total > 0 ? total : 1)).toFixed(2)),
    aderencia_ao_tom: Number((rubricScoresSum.aderencia_ao_tom / (total > 0 ? total : 1)).toFixed(2)),
    estrutura: Number((rubricScoresSum.estrutura / (total > 0 ? total : 1)).toFixed(2)),
    densidade: Number((rubricScoresSum.densidade / (total > 0 ? total : 1)).toFixed(2)),
    acionabilidade: Number((rubricScoresSum.acionabilidade / (total > 0 ? total : 1)).toFixed(2)),
    formato: Number((rubricScoresSum.formato / (total > 0 ? total : 1)).toFixed(2)),
    ausencia_de_promessa_vazia: Number((rubricScoresSum.ausencia_de_promessa_vazia / (total > 0 ? total : 1)).toFixed(2)),
  };

  const overallScore = Number(
    (results.reduce((acc, r) => acc + r.overallScore, 0) / (total > 0 ? total : 1)).toFixed(2)
  );

  const baselineScore = baseline?.metrics?.overall_score || 4.84;
  const scoreVariation = Number((overallScore - baselineScore).toFixed(2));

  // Identificação das 3 Piores Tarefas
  const taskDeltaList: Array<{ task: QualityTaskType; score: number; deltaAgainstBaseline: number }> = (
    Object.keys(taskAverages) as QualityTaskType[]
  ).map((t) => {
    const baseTaskScore = baseline?.metrics?.task_averages?.[t] || 4.80;
    return {
      task: t,
      score: taskAverages[t],
      deltaAgainstBaseline: Number((taskAverages[t] - baseTaskScore).toFixed(2)),
    };
  });

  taskDeltaList.sort((a, b) => a.score - b.score);
  const threeWorstTasks = taskDeltaList.slice(0, 3);

  // Verificação de Regressão contra Limiares
  let hasRegression = false;
  const regressionDetails: string[] = [];

  const minOverall = baseline?.thresholds?.min_overall_score || 4.40;
  if (overallScore < minOverall) {
    hasRegression = true;
    regressionDetails.push(`Nota geral (${overallScore}) abaixo do piso mínimo (${minOverall})`);
  }

  const minTaskThreshold = baseline?.thresholds?.min_task_score || 4.30;
  for (const t of Object.keys(taskAverages) as QualityTaskType[]) {
    if (taskAverages[t] < minTaskThreshold) {
      hasRegression = true;
      regressionDetails.push(`Tarefa '${t}' com nota (${taskAverages[t]}) abaixo do limiar (${minTaskThreshold})`);
    }
  }

  return {
    timestamp: new Date().toISOString(),
    version: rawDataset.version || "2.0.0",
    totalBenchmarks: total,
    passedCount,
    failedCount: total - passedCount,
    passRatePct,
    overallScore,
    baselineScore,
    scoreVariation,
    hasRegression,
    regressionDetails,
    rubricAverages,
    taskAverages,
    threeWorstTasks,
    finopsMetrics: {
      totalCostUsd: Number(totalCost.toFixed(6)),
      avgLatencyMs: Math.round(totalLatency / (total > 0 ? total : 1)),
      avgCostPerEvaluationUsd: Number((totalCost / (total > 0 ? total : 1)).toFixed(6)),
    },
    results,
  };
}

// ============================================================
// 3. Server Functions para o Painel FinOps & Qualidade
// ============================================================

export interface AiQualityDashboardDTO {
  overallScore: number;
  baselineScore: number;
  scoreVariation: number;
  passRatePct: number;
  hasRegression: boolean;
  tasks: TaskQualityMetricItem[];
  threeWorstTasks: Array<{ task: QualityTaskType; score: number; deltaAgainstBaseline: number }>;
  rubricAverages: Record<QualityCriterionKey, number>;
  finops: {
    avgCostPerAcceptedResponseUsd: number;
    avgLatencyMs: number;
    humanAcceptanceRatePct: number;
    outputEditRatePct: number;
    reexecutionRatePct: number;
  };
}

export async function getAiQualityDashboardLogic(): Promise<AiQualityDashboardDTO> {
  await requireAdmin();
  const emptyRubrics: Record<QualityCriterionKey, number> = {
    fidelidade_ao_dado_interno: 0,
    ausencia_de_invencao: 0,
    aderencia_ao_tom: 0,
    estrutura: 0,
    densidade: 0,
    acionabilidade: 0,
    formato: 0,
    ausencia_de_promessa_vazia: 0,
  };
  const emptyDashboard: AiQualityDashboardDTO = {
    overallScore: 0,
    baselineScore: 0,
    scoreVariation: 0,
    passRatePct: 0,
    hasRegression: false,
    tasks: [],
    threeWorstTasks: [],
    rubricAverages: emptyRubrics,
    finops: {
      avgCostPerAcceptedResponseUsd: 0,
      avgLatencyMs: 0,
      humanAcceptanceRatePct: 0,
      outputEditRatePct: 0,
      reexecutionRatePct: 0,
    },
  };

  try {
    const supabase = getServerClient();

    const [{ data: dbMetrics, error }, { data: telemetryRows }] = await Promise.all([
      supabase.from("ai_quality_task_metrics").select("*").order("average_score", { ascending: true }),
      supabase
        .from("ai_telemetry_logs")
        .select("latency_ms, cost_usd, status")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    if (error || !dbMetrics || dbMetrics.length === 0) {
      // Estado vazio honesto: zero métricas fictícias quando não há avaliações reais persistidas
      const tel = Array.isArray(telemetryRows) ? telemetryRows : [];
      const avgLatency =
        tel.length > 0
          ? Math.round(tel.reduce((acc: number, t: any) => acc + Number(t.latency_ms || 0), 0) / tel.length)
          : 0;
      const avgCost =
        tel.length > 0
          ? Number((tel.reduce((acc: number, t: any) => acc + Number(t.cost_usd || 0), 0) / tel.length).toFixed(6))
          : 0;
      return {
        ...emptyDashboard,
        finops: {
          ...emptyDashboard.finops,
          avgCostPerAcceptedResponseUsd: avgCost,
          avgLatencyMs: avgLatency,
        },
      };
    }

    const tasks: TaskQualityMetricItem[] = dbMetrics.map((m: any) => ({
      task: m.task_type as QualityTaskType,
      averageScore: Number(m.average_score || 0),
      baselineScore: Number(m.baseline_score || 0),
      scoreVariation: Number(m.score_variation || 0),
      humanAcceptanceRatePct: Number(m.human_acceptance_rate_pct || 0),
      outputEditRatePct: Number(m.output_edit_rate_pct || 0),
      reexecutionRatePct: Number(m.reexecution_rate_pct || 0),
      costPerAcceptedResponseUsd: Number(m.cost_per_accepted_response_usd || 0),
      totalEvaluationsCount: Number(m.total_evaluations_count || 0),
      weakRubrics: Array.isArray(m.weak_rubrics) ? m.weak_rubrics : [],
    }));

    const overall = Number((tasks.reduce((acc, t) => acc + t.averageScore, 0) / tasks.length).toFixed(2));
    const baselineOverall = Number((tasks.reduce((acc, t) => acc + t.baselineScore, 0) / tasks.length).toFixed(2));
    const avgAcceptance = Number(
      (tasks.reduce((acc, t) => acc + t.humanAcceptanceRatePct, 0) / tasks.length).toFixed(2),
    );
    const avgEdit = Number((tasks.reduce((acc, t) => acc + t.outputEditRatePct, 0) / tasks.length).toFixed(2));
    const avgReexec = Number((tasks.reduce((acc, t) => acc + t.reexecutionRatePct, 0) / tasks.length).toFixed(2));
    const avgCostTasks = Number(
      (tasks.reduce((acc, t) => acc + t.costPerAcceptedResponseUsd, 0) / tasks.length).toFixed(6),
    );

    const tel = Array.isArray(telemetryRows) ? telemetryRows : [];
    const avgLatency =
      tel.length > 0
        ? Math.round(tel.reduce((acc: number, t: any) => acc + Number(t.latency_ms || 0), 0) / tel.length)
        : 0;
    const passedTasks = tasks.filter((t) => t.averageScore >= 4.0).length;

    const sortedByScore = [...tasks].sort((a, b) => a.averageScore - b.averageScore);
    const threeWorstTasks = sortedByScore.slice(0, 3).map((t) => ({
      task: t.task,
      score: t.averageScore,
      deltaAgainstBaseline: t.scoreVariation,
    }));

    return {
      overallScore: overall,
      baselineScore: baselineOverall,
      scoreVariation: Number((overall - baselineOverall).toFixed(2)),
      passRatePct: Number(((passedTasks / tasks.length) * 100).toFixed(2)),
      hasRegression: overall < 4.4,
      tasks,
      threeWorstTasks,
      rubricAverages: emptyRubrics,
      finops: {
        avgCostPerAcceptedResponseUsd: avgCostTasks,
        avgLatencyMs: avgLatency,
        humanAcceptanceRatePct: avgAcceptance,
        outputEditRatePct: avgEdit,
        reexecutionRatePct: avgReexec,
      },
    };
  } catch (e: unknown) {
    if (e instanceof SupabaseUnconfiguredError) throw e;
    return emptyDashboard;
  }
}

export const getAiQualityDashboardService = createServerFn({ method: "GET" }).handler(
  async (): Promise<AiQualityDashboardDTO> => {
    return getAiQualityDashboardLogic();
  }
);
