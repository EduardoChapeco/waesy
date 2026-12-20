/**
 * unit-consumption.ts — Motor de Conversão de Unidades e Cálculo de Baixa de Estoque
 *
 * Suporta conversão determinística entre unidades de consumo e unidades de estoque:
 * - Massa: kg <-> g / gr (fator 1000)
 * - Volume: l / lt / litro / litros <-> ml (fator 1000)
 * - Comprimento: m / metro <-> cm (fator 100)
 * - Unitário: un / unidade / pc / cx / par (fator 1)
 */

export function normalizeInventoryUnit(unit?: string | null): string {
  const raw = String(unit || "un").trim().toLowerCase();
  if (["l", "lt", "litro", "litros"].includes(raw)) return "l";
  if (["ml", "mililitro", "mililitros"].includes(raw)) return "ml";
  if (["kg", "quilo", "quilos", "kilograma"].includes(raw)) return "kg";
  if (["g", "gr", "grama", "gramas"].includes(raw)) return "g";
  if (["m", "mt", "metro", "metros"].includes(raw)) return "m";
  if (["cm", "centimetro", "centimetros"].includes(raw)) return "cm";
  return "un";
}

export function computeUnitConversionFactor(consumedUnit?: string | null, stockUnit?: string | null): number {
  const from = normalizeInventoryUnit(consumedUnit);
  const to = normalizeInventoryUnit(stockUnit);

  if (from === to) return 1;
  if (from === "ml" && to === "l") return 0.001;
  if (from === "l" && to === "ml") return 1000;
  if (from === "g" && to === "kg") return 0.001;
  if (from === "kg" && to === "g") return 1000;
  if (from === "cm" && to === "m") return 0.01;
  if (from === "m" && to === "cm") return 100;

  return 1;
}

export function calculateStockDeduction(params: {
  quantity: number;
  consumedUnit?: string | null;
  stockUnit?: string | null;
  currentStock: number;
}): {
  deductedAmount: number;
  nextStock: number;
  factor: number;
} {
  const qty = Math.max(0, Number(params.quantity || 0));
  const factor = computeUnitConversionFactor(params.consumedUnit, params.stockUnit);
  const deductedAmount = Number((qty * factor).toFixed(4));
  const current = Math.max(0, Number(params.currentStock || 0));
  const nextStock = Math.max(0, Number((current - deductedAmount).toFixed(4)));

  return {
    deductedAmount,
    nextStock,
    factor,
  };
}
