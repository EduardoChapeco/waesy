/**
 * Mapeia o CNAE principal (código ou descrição da Receita Federal / BrasilAPI)
 * para a categoria/nicho canônico do onboarding de empresas.
 */
export function resolveCategoryFromCnae(cnaeCode?: string, cnaeDesc?: string): string | null {
  const code = (cnaeCode || "").replace(/\D/g, "");
  const desc = (cnaeDesc || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (code.startsWith("79") || desc.includes("turismo") || desc.includes("agencia de viag") || desc.includes("operador turistic")) {
    return "turismo";
  }
  if (code.startsWith("55") || desc.includes("hotel") || desc.includes("pousada") || desc.includes("alojamento")) {
    return "hospedagem";
  }
  if (code.startsWith("56") || desc.includes("restaurante") || desc.includes("lanchonete") || desc.includes("aliment") || desc.includes("pizzaria") || desc.includes("hamburgueria")) {
    return "gastronomia";
  }
  if (code.startsWith("90") || code.startsWith("93") || code.startsWith("8230") || desc.includes("evento") || desc.includes("espetaculo") || desc.includes("bilheteria") || desc.includes("ingresso")) {
    return "events";
  }
  if (code.startsWith("7739") || code.startsWith("7729") || (desc.includes("aluguel") && desc.includes("equipamento"))) {
    return "equipamentos";
  }
  if (code.startsWith("9602") || desc.includes("cabeleireiro") || desc.includes("estetica") || desc.includes("beleza")) {
    return desc.includes("barbearia") ? "barbearia" : "salao";
  }
  if (code.startsWith("86") || code.startsWith("75") || desc.includes("medic") || desc.includes("odontolog") || desc.includes("clinica") || desc.includes("psicolog") || desc.includes("veterinar")) {
    return "clinica";
  }
  if (code.startsWith("45") || desc.includes("oficina") || desc.includes("veiculo") || desc.includes("automov") || desc.includes("autopeca")) {
    return "oficina";
  }
  if (code.startsWith("6920") || desc.includes("contabil")) {
    return "contabilidade";
  }
  if (code.startsWith("6911") || desc.includes("advocac") || desc.includes("juridic")) {
    return "advocacia";
  }
  if (code.startsWith("47") || desc.includes("comercio varejista") || desc.includes("loja")) {
    return "comercio";
  }
  if (code.startsWith("62") || code.startsWith("63") || code.startsWith("70") || code.startsWith("71") || code.startsWith("73") || code.startsWith("74") || code.includes("consultoria") || code.startsWith("85")) {
    return "servicos";
  }
  return null;
}
