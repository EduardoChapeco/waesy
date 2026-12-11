import { formatMoney as formatBrlFromCents } from "@/lib/money";
import { escapeHtml } from "@/lib/sanitize";
import type { ViabilityStudyDTO } from "@/services/geomarketing-cortex.functions";

function renderListItems(items: string[] | undefined): string {
  if (!items || items.length === 0) {
    return "<li>Nenhum item registrado</li>";
  }
  return items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

export function buildViabilityPrintableHtml(study: ViabilityStudyDTO): string {
  const popText =
    study.ibge_population > 0
      ? `${study.ibge_population.toLocaleString("pt-BR")} hab.${study.ibge_population_year ? ` (${escapeHtml(study.ibge_population_year)})` : ""}`
      : "Indisponível";
  const gdpText =
    typeof study.ibge_gdp_thousand_brl === "number" && study.ibge_gdp_thousand_brl > 0
      ? `R$ ${(study.ibge_gdp_thousand_brl / 1000).toFixed(1)} milhões${study.ibge_gdp_year ? ` (${escapeHtml(study.ibge_gdp_year)})` : ""}`
      : "Indisponível";
  const incomeText =
    study.ibge_per_capita_income_brl > 0
      ? `R$ ${study.ibge_per_capita_income_brl.toLocaleString("pt-BR")}/mês`
      : "Indisponível";

  const competitorsRows =
    study.comperator_matrix && study.comperator_matrix.length > 0
      ? study.comperator_matrix
          .map(
            (c) =>
              `<tr>
                <td>${escapeHtml(c.name)}${c.cnpj ? `<br /><small>CNPJ ${escapeHtml(c.cnpj)}</small>` : ""}</td>
                <td>${escapeHtml(c.category)}</td>
                <td>${c.distanceKm.toFixed(2)} km</td>
                <td>${escapeHtml(c.sourceLabel || c.source)}</td>
                <td>${c.estimatedTicketCents ? escapeHtml(formatBrlFromCents(c.estimatedTicketCents)) : "Não informado"}</td>
              </tr>`,
          )
          .join("")
      : `<tr><td colspan="5">Nenhum concorrente mapeado neste raio.</td></tr>`;

  const microregionHtml = study.ibge_microregion
    ? `<div class="box"><span class="label">Microrregião (${escapeHtml(study.ibge_microregion.municipalitiesCount)} cid.)</span><span class="val">${escapeHtml(study.ibge_microregion.immediateRegionName)} · ${escapeHtml(study.ibge_microregion.populationFormatted)} hab.</span></div>`
    : "";
  const macroregionHtml = study.ibge_macroregion
    ? `<div class="box"><span class="label">Macrorregião</span><span class="val">${escapeHtml(study.ibge_macroregion.intermediateRegionName)}</span></div>`
    : "";
  const macroIndicatorsHtml =
    study.macro_indicators && study.macro_indicators.length > 0
      ? `<h2>Indicadores Macroeconômicos (BCB)</h2>
         <div class="grid">
           ${study.macro_indicators
             .map(
               (ind) =>
                 `<div class="box"><span class="label">${escapeHtml(ind.name)} (${escapeHtml(ind.referenceDate)})</span><span class="val">${ind.unit === "BRL" ? `R$ ${ind.value.toFixed(2)}` : `${ind.value.toFixed(2)} ${escapeHtml(ind.unit)}`}</span></div>`,
             )
             .join("")}
         </div>`
      : "";
  const cnpjProfileHtml = study.company_cnpj_profile
    ? `<h2>Perfil Fiscal (Receita Federal)</h2>
       <p><strong>${escapeHtml(study.company_cnpj_profile.razaoSocial)}</strong> · CNPJ ${escapeHtml(study.company_cnpj_profile.cnpj)}${study.company_cnpj_profile.cnaeDescription ? ` · CNAE ${escapeHtml(study.company_cnpj_profile.cnaeCode || "")} (${escapeHtml(study.company_cnpj_profile.cnaeDescription)})` : ""}</p>`
    : "";
  const dataSourcesHtml =
    study.data_sources && study.data_sources.length > 0
      ? `<h2>Fontes e Auditoria de Dados</h2>
         <table>
           <thead><tr><th>Fonte</th><th>Status</th><th>Detalhe</th></tr></thead>
           <tbody>
             ${study.data_sources
               .map(
                 (s) =>
                   `<tr><td>${escapeHtml(s.label)}</td><td>${escapeHtml(s.status === "verified" ? "Verificado" : s.status === "partial" ? "Parcial" : "Indisponível")}</td><td>${escapeHtml(s.detail)}</td></tr>`,
               )
               .join("")}
           </tbody>
         </table>`
      : "";

  const anchorsItems =
    study.urban_anchors && study.urban_anchors.length > 0
      ? study.urban_anchors
          .map((a) => `<li>${escapeHtml(a.name)} (${escapeHtml(a.category)})</li>`)
          .join("")
      : "<li>Nenhuma âncora mapeada neste raio.</li>";

  const recommendationsHtml =
    study.tactical_recommendations && study.tactical_recommendations.length > 0
      ? study.tactical_recommendations
          .map((rec, idx) => `<li><strong>0${idx + 1}.</strong> ${escapeHtml(rec)}</li>`)
          .join("")
      : "<li>Sem recomendações adicionais.</li>";

  const financialBlock = study.financial_viability
    ? `<h2>Unit Economics e Retorno</h2>
       <div class="grid">
         <div class="box"><span class="label">Margem de Contribuição</span><span class="val">${escapeHtml(formatBrlFromCents(study.financial_viability.contributionMarginCents))} (${escapeHtml(study.financial_viability.contributionMarginPct)}%)</span></div>
         <div class="box"><span class="label">Equilíbrio Contábil</span><span class="val">${escapeHtml(study.financial_viability.realBreakevenOrdersPerMonth)} ped./mês</span></div>
         <div class="box"><span class="label">VPL 24m (SELIC)</span><span class="val">${escapeHtml(formatBrlFromCents(study.financial_viability.npv24MonthsCents))}</span></div>
         <div class="box"><span class="label">Payback / LTV:CAC</span><span class="val">${study.financial_viability.paybackMonths !== null ? `${escapeHtml(study.financial_viability.paybackMonths)}m` : "N/A"} · ${escapeHtml(study.financial_viability.ltvToCacRatio)}x</span></div>
       </div>`
    : "";

  const flowAndInnovationBlock =
    study.neighborhood_flow || study.innovation_experience
      ? `<h2>Bairro e Oceano Azul</h2>
         <div class="grid-2">
           ${
             study.neighborhood_flow
               ? `<div class="box"><h3>${escapeHtml(study.neighborhood_flow.zoneVocationLabel)}</h3><p>${escapeHtml(study.neighborhood_flow.diagnosis)}</p></div>`
               : ""
           }
           ${
             study.innovation_experience
               ? `<div class="box"><h3>Inovação ${escapeHtml(study.innovation_experience.innovationPotentialScore)}/100 · Experiência ${escapeHtml(study.innovation_experience.serviceExperienceScore)}/100</h3><p>Elevar: ${escapeHtml(study.innovation_experience.errcMatrix.raise[0] || "")}</p><p>Criar: ${escapeHtml(study.innovation_experience.errcMatrix.create[0] || "")}</p></div>`
               : ""
           }
         </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Dossiê de Viabilidade — ${escapeHtml(study.business_name)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: oklch(0.18 0.01 260);
      background: oklch(1 0 0);
      font-size: 12px;
      line-height: 1.5;
      margin: 0;
      padding: 24px;
    }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 14px; margin: 20px 0 8px; padding-bottom: 4px; border-bottom: 1px solid oklch(0.90 0.005 260); }
    h3 { font-size: 12px; margin: 0 0 4px; }
    p { margin: 0 0 8px; color: oklch(0.35 0.01 260); }
    .meta { color: oklch(0.45 0.01 260); font-size: 11px; margin-bottom: 16px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 6px;
      font-weight: 600;
      font-size: 11px;
      border: 1px solid oklch(0.84 0.006 260);
      margin-right: 8px;
    }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .box { background: oklch(0.98 0.002 260); border: 1px solid oklch(0.90 0.005 260); border-radius: 8px; padding: 10px; }
    .label { font-size: 10px; color: oklch(0.50 0.01 260); display: block; }
    .val { font-size: 14px; font-weight: 600; color: oklch(0.18 0.01 260); }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border-bottom: 1px solid oklch(0.90 0.005 260); padding: 6px 8px; text-align: left; }
    th { background: oklch(0.98 0.002 260); font-weight: 600; color: oklch(0.35 0.01 260); }
    ul { margin: 4px 0 0 16px; padding: 0; }
    li { margin-bottom: 3px; }
    .footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid oklch(0.90 0.005 260); font-size: 10px; color: oklch(0.50 0.01 260); }
  </style>
</head>
<body>
  <div>
    <span class="badge">${escapeHtml(study.verdict)} · ${escapeHtml(study.viability_score)}/100</span>
    <span class="badge">Raio ${escapeHtml(study.radius_km)} km</span>
  </div>
  <h1>${escapeHtml(study.business_name)}</h1>
  <div class="meta">
    ${escapeHtml(study.target_address)} · ${escapeHtml(study.city)}/${escapeHtml(study.state)} · Gerado em ${escapeHtml(new Date(study.created_at).toLocaleDateString("pt-BR"))}
  </div>

  <h2>Resumo Executivo</h2>
  <p>${escapeHtml(study.executive_summary)}</p>
  <p>${escapeHtml(study.territorial_diagnosis)}</p>

  <h2>Indicadores Econômicos e IBGE</h2>
  <div class="grid">
    <div class="box"><span class="label">População IBGE</span><span class="val">${popText}</span></div>
    <div class="box"><span class="label">PIB Municipal</span><span class="val">${gdpText}</span></div>
    <div class="box"><span class="label">Renda per capita</span><span class="val">${incomeText}</span></div>
    <div class="box"><span class="label">SOM Mensal</span><span class="val">${escapeHtml(formatBrlFromCents(study.som_monthly_cents))}</span></div>
    <div class="box"><span class="label">TAM Mensal</span><span class="val">${escapeHtml(formatBrlFromCents(study.tam_monthly_cents))}</span></div>
    <div class="box"><span class="label">SAM Mensal</span><span class="val">${escapeHtml(formatBrlFromCents(study.sam_monthly_cents))}</span></div>
    <div class="box"><span class="label">Ticket Base</span><span class="val">${escapeHtml(formatBrlFromCents(study.base_ticket_cents))}</span></div>
    <div class="box"><span class="label">Preço Ótimo</span><span class="val">${escapeHtml(formatBrlFromCents(study.cortex_dynamic_price_cents))}</span></div>
    ${microregionHtml}
    ${macroregionHtml}
  </div>
  <div class="meta">Fonte estatística: ${escapeHtml(study.ibge_source || "IBGE Censo 2022 & SIDRA")}${study.ibge_cempre?.activeCompanies ? ` · CEMPRE: ${escapeHtml(study.ibge_cempre.activeCompanies.toLocaleString("pt-BR"))} empresas ativas` : ""}${study.data_completeness ? ` · Completude: ${escapeHtml(study.data_completeness.scorePct)}%` : ""}${study.geocode_source ? ` · GPS: ${escapeHtml(study.geocode_source)}` : ""}</div>

  ${macroIndicatorsHtml}
  ${cnpjProfileHtml}
  ${dataSourcesHtml}
  ${financialBlock}
  ${flowAndInnovationBlock}
  ${
    study.huff_capture
      ? `<h2>Captura Gravitacional (Huff)</h2>
         <div class="grid">
           <div class="box"><span class="label">Share Capturado (Huff)</span><span class="val">${escapeHtml(study.huff_capture.huffCaptureProbabilityPct)}%</span></div>
           <div class="box"><span class="label">Razão Oferta/Demanda (2SFCA)</span><span class="val">${escapeHtml(study.huff_capture.twoSfcaSupplyDemandRatio)}</span></div>
           <div class="box"><span class="label">Raio Efetivo</span><span class="val">${escapeHtml(study.huff_capture.effectiveRadiusKm)} km</span></div>
           <div class="box"><span class="label">Densidade / Área</span><span class="val">${typeof study.ibge_density_hab_km2 === "number" ? `${escapeHtml(study.ibge_density_hab_km2.toLocaleString("pt-BR"))} hab/km²` : "Indisponível"}</span></div>
         </div>`
      : ""
  }
  ${
    study.porter_five_forces
      ? `<h2>5 Forças de Porter</h2>
         <div class="grid-2">
           <div class="box"><h3>1. Rivalidade Local (${escapeHtml(study.porter_five_forces.rivalry_among_competitors.level)} · ${escapeHtml(study.porter_five_forces.rivalry_among_competitors.score)})</h3><p>${escapeHtml(study.porter_five_forces.rivalry_among_competitors.diagnosis)}</p></div>
           <div class="box"><h3>2. Poder dos Clientes (${escapeHtml(study.porter_five_forces.buyer_bargaining_power.level)} · ${escapeHtml(study.porter_five_forces.buyer_bargaining_power.score)})</h3><p>${escapeHtml(study.porter_five_forces.buyer_bargaining_power.diagnosis)}</p></div>
           <div class="box"><h3>3. Fornecedores (${escapeHtml(study.porter_five_forces.supplier_bargaining_power.level)} · ${escapeHtml(study.porter_five_forces.supplier_bargaining_power.score)})</h3><p>${escapeHtml(study.porter_five_forces.supplier_bargaining_power.diagnosis)}</p></div>
           <div class="box"><h3>4. Novos Entrantes (${escapeHtml(study.porter_five_forces.threat_of_new_entrants.level)} · ${escapeHtml(study.porter_five_forces.threat_of_new_entrants.score)})</h3><p>${escapeHtml(study.porter_five_forces.threat_of_new_entrants.diagnosis)}</p></div>
           <div class="box"><h3>5. Substitutos (${escapeHtml(study.porter_five_forces.threat_of_substitutes.level)} · ${escapeHtml(study.porter_five_forces.threat_of_substitutes.score)})</h3><p>${escapeHtml(study.porter_five_forces.threat_of_substitutes.diagnosis)}</p></div>
         </div>`
      : ""
  }
  ${
    study.sexy_canvas
      ? `<h2>Direcionadores de Posicionamento</h2>
         <div class="grid-2">
           <div class="box"><h3>Desejo e Status</h3><p>${escapeHtml(study.sexy_canvas.lust_desire)}</p></div>
           <div class="box"><h3>Zero Fricção</h3><p>${escapeHtml(study.sexy_canvas.sloth_convenience)}</p></div>
           <div class="box"><h3>Pertencimento</h3><p>${escapeHtml(study.sexy_canvas.pride_belonging)}</p></div>
           <div class="box"><h3>Vantagem Percebida</h3><p>${escapeHtml(study.sexy_canvas.greed_advantage)}</p></div>
           <div class="box"><h3>Segurança e Confiança</h3><p>${escapeHtml(study.sexy_canvas.security_trust)}</p></div>
         </div>`
      : ""
  }
  ${
    study.simlab_synthesis?.personaVerbatims?.length
      ? `<h2>Simulação Exploratória (SimLab · ${escapeHtml(study.simlab_synthesis.sampleSize)} perfis)</h2>
         <div class="meta">Aprovação base: ${escapeHtml(study.simlab_synthesis.basePriceApprovalRatePct)}% · Aprovação ótimo: ${escapeHtml(study.simlab_synthesis.dynamicPriceApprovalRatePct)}% · Pedidos/mês: ${escapeHtml(study.simlab_synthesis.estimatedMonthlyOrders)}</div>
         <div class="grid-2">
           ${study.simlab_synthesis.personaVerbatims
             .map(
               (pv) =>
                 `<div class="box"><h3>${escapeHtml(pv.personaName)} (Classe ${escapeHtml(pv.socialClass)} · ${escapeHtml(pv.choiceProbabilityPct)}%)</h3><p>${escapeHtml(pv.verbatim)}</p></div>`,
             )
             .join("")}
         </div>`
      : ""
  }

  <h2>Concorrentes Mapeados (${study.comperator_matrix?.length || 0})</h2>
  <table>
    <thead>
      <tr><th>Estabelecimento</th><th>Categoria</th><th>Distância</th><th>Fonte</th><th>Ticket</th></tr>
    </thead>
    <tbody>${competitorsRows}</tbody>
  </table>

  <h2>Âncoras de Fluxo (${study.urban_anchors?.length || 0})</h2>
  <ul>${anchorsItems}</ul>

  <h2>Recomendações Táticas</h2>
  <ul>${recommendationsHtml}</ul>

  <h2>Matriz SWOT</h2>
  <div class="grid-2">
    <div class="box"><h3>Pontos Fortes</h3><ul>${renderListItems(study.swot_analysis?.strengths)}</ul></div>
    <div class="box"><h3>Pontos a Melhorar</h3><ul>${renderListItems(study.swot_analysis?.weaknesses)}</ul></div>
    <div class="box"><h3>Oportunidades</h3><ul>${renderListItems(study.swot_analysis?.opportunities)}</ul></div>
    <div class="box"><h3>Riscos e Desafios</h3><ul>${renderListItems(study.swot_analysis?.threats)}</ul></div>
  </div>

  <h2>Business Model Canvas</h2>
  <div class="grid-2">
    <div class="box"><h3>Proposta de Valor</h3><ul>${renderListItems(study.bmc_canvas?.value_propositions)}</ul></div>
    <div class="box"><h3>Segmentos de Clientes</h3><ul>${renderListItems(study.bmc_canvas?.customer_segments)}</ul></div>
    <div class="box"><h3>Canais</h3><ul>${renderListItems(study.bmc_canvas?.channels)}</ul></div>
    <div class="box"><h3>Relacionamento</h3><ul>${renderListItems(study.bmc_canvas?.customer_relationships)}</ul></div>
    <div class="box"><h3>Parceiros-Chave</h3><ul>${renderListItems(study.bmc_canvas?.key_partners)}</ul></div>
    <div class="box"><h3>Atividades-Chave</h3><ul>${renderListItems(study.bmc_canvas?.key_activities)}</ul></div>
    <div class="box"><h3>Recursos-Chave</h3><ul>${renderListItems(study.bmc_canvas?.key_resources)}</ul></div>
    <div class="box"><h3>Estrutura de Custos</h3><ul>${renderListItems(study.bmc_canvas?.cost_structure)}</ul></div>
    <div class="box"><h3>Fontes de Receita</h3><ul>${renderListItems(study.bmc_canvas?.revenue_streams)}</ul></div>
  </div>

  <div class="footer">
    Documento gerado pelo módulo de Estudo de Viabilidade Waesy · Os perfis de amostra na aba Clientes representam simulação exploratória baseada na renda municipal estimada.
  </div>
</body>
</html>`;
}
