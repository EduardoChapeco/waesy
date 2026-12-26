// Lightweight Flight Scorer mirror for offline Sidepanel previews (mirrors src/lib/tourism/flight-scorer.ts).
const CRITICAL_HUBS = { MIA: 150, JFK: 150, PTY: 75, GRU: 120, CDG: 120, MAD: 110, LIS: 105, EZE: 120 };

export function rankFlightsLocal(options, prefs = {}) {
  if (!Array.isArray(options) || options.length === 0) return [];
  const minPrice = Math.min(...options.map((o) => Math.max(1, Number(o.priceCents) || 1)));
  const minDur = Math.min(...options.map((o) => Math.max(30, Number(o.totalDurationMinutes) || 60)));

  return options
    .map((opt) => {
      let score = 80;
      const warnings = [];
      const stops = Math.max(0, Number(opt.stopsCount) || 0);
      score -= Math.min(28, stops * 8);
      for (const hub of opt.connectionAirports || []) {
        const code = String(hub).toUpperCase();
        if (prefs.avoidHubs?.includes(code)) {
          score -= 18;
          warnings.push(`Evitar hub ${code}`);
        }
        if (CRITICAL_HUBS[code] && opt.minLayoverMinutes && opt.minLayoverMinutes < CRITICAL_HUBS[code]) {
          score -= 16;
          warnings.push(`Conexão curta em ${code}`);
        }
      }
      score -= Math.min(30, ((Number(opt.priceCents) - minPrice) / minPrice) * 25);
      score -= Math.min(26, ((Number(opt.totalDurationMinutes) - minDur) / minDur) * 20);
      if (opt.checkedBagIncluded) score += 8;
      if (opt.refundable) score += 6;
      const finalScore = Math.max(0, Math.min(100, Math.round(score)));
      return { option: opt, score: finalScore, warnings };
    })
    .sort((a, b) => b.score - a.score);
}
