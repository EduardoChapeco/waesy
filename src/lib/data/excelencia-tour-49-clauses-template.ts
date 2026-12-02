import type { ContractTemplateDefinition } from "./advanced-contract-templates";

export interface ContractContractorParty {
  name: string;
  cpf?: string | null;
  rg?: string | null;
  birth_date?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  payment_share_cents?: number | null;
  payment_method?: string | null;
}

export interface ContractPassengerParty {
  name: string;
  document?: string | null;
  birth_date?: string | null;
  age_category?: string | null;
}

export interface MultiContractorContractPayload {
  agency_legal_name: string;
  agency_fantasy_name: string;
  agency_cnpj: string;
  agency_address: string;
  agency_city: string;
  agency_penalty_pct?: number;
  reservation_id: string;
  operator_name: string;
  departure_date: string;
  return_date: string;
  services_included: string[];
  contractors: ContractContractorParty[];
  passengers: ContractPassengerParty[];
  total_cents: number;
  payment_description: string;
  issue_date_label?: string;
}

export function formatContractCurrency(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  const formatted = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(safe / 100);
  // Garante que nunca ocorra duplicação "R$ R$"
  return formatted.replace(/R\$\s*R\$/g, "R$");
}

const CLAUSE_TITLES_AND_TEXTS: Array<{ order: number; section: string; title: string; content: string }> = [
  { order: 1, section: "DO OBJETO DO CONTRATO", title: "CLÁUSULA 1ª — DO OBJETO", content: "O presente contrato tem por objeto a intermediação e prestação de serviços turísticos pela CONTRATADA ({{agency_legal_name}}, CNPJ {{agency_cnpj}}, com sede em {{agency_address}}) em favor do(s) CONTRATANTE(S) e PASSAGEIRO(S) qualificados no quadro resumo." },
  { order: 2, section: "DO OBJETO DO CONTRATO", title: "CLÁUSULA 2ª — DOS SERVIÇOS INCLUSOS", content: "Estão compreendidos exclusivamente os serviços descritos no Bloco 'Pacote Contratado' e nos vouchers emitidos pela operadora parceira, excluindo-se despesas pessoais, gorjetas, taxas turísticas locais e passeios opcionais não discriminados." },
  { order: 3, section: "DOS VALORES E FORMA DE PAGAMENTO", title: "CLÁUSULA 3ª — DO PREÇO GLOBAL", content: "O investimento total acordado para o pacote é de {{valor_total_pacote}}, conforme quadro financeiro deste instrumento, sujeito à confirmação de disponibilidade e câmbio até a efetiva quitação ou aprovação do financiamento." },
  { order: 4, section: "DOS VALORES E FORMA DE PAGAMENTO", title: "CLÁUSULA 4ª — DA FORMA DE LIQUIDAÇÃO", content: "O pagamento será realizado conforme a descrição da forma de pagamento acordada entre os CONTRATANTES/PAGADORES (entrada, cartão de crédito, PIX ou financiamento bancário/boleto), vinculando solidariamente os pagadores identificados." },
  { order: 5, section: "DO PAGAMENTO E INADIMPLEMENTO", title: "CLÁUSULA 5ª — DA PONTUALIDADE", content: "Os pagamentos deverão ocorrer estritamente nas datas de vencimento acordadas; o atraso sujeitará o débito a multa moratória de 2%, juros de 1% ao mês e atualização monetária." },
  { order: 6, section: "DO PAGAMENTO E INADIMPLEMENTO", title: "CLÁUSULA 6ª — DA SUSPENSÃO POR INADIMPLEMENTO", content: "O inadimplemento de qualquer parcela antes do embarque autoriza a CONTRATADA a suspender a emissão de vouchers ou cancelar as reservas, aplicando-se as penalidades previstas nas Cláusulas 45 a 48." },
  { order: 7, section: "DO PAGAMENTO E INADIMPLEMENTO", title: "CLÁUSULA 7ª — DO FINANCIAMENTO POR TERCEIROS", content: "Em caso de financiamento via boleto bancário ou cartão de terceiros, a análise de crédito é de responsabilidade exclusiva da instituição financeira ou operadora, não respondendo a CONTRATADA por eventual recusa." },
  { order: 8, section: "DO PAGAMENTO E INADIMPLEMENTO", title: "CLÁUSULA 8ª — DA COMPENSAÇÃO DE TAXAS", content: "Os valores pagos a título de taxas de embarque, seguros ou serviços já prestados não sofrem estorno automático em caso de inadimplemento." },
  { order: 9, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 9ª — DA INTERMEDIAÇÃO QUALIFICADA", content: "A CONTRATADA atua como intermediária entre o(s) CONTRATANTE(S) e os prestadores finais (operadoras, companhias aéreas, hotéis e receptivos locais), observando a Lei nº 11.771/2008 e o CDC." },
  { order: 10, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 10ª — DA CONFERÊNCIA DE DADOS", content: "É responsabilidade exclusiva do(s) CONTRATANTE(S) conferir a exatidão da grafia dos nomes, CPFs, datas de nascimento e validade de documentos de todos os PASSAGEIROS antes da emissão." },
  { order: 11, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 11ª — DA DOCUMENTAÇÃO DE EMBARQUE", content: "Para embarques nacionais exige-se documento oficial com foto válido (RG emitido há menos de 10 anos, CNH ou Passaporte). Para viagens internacionais, exige-se Passaporte com validade mínima de 6 meses após o retorno, vistos e vacinas obrigatórias." },
  { order: 12, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 12ª — DE MENORES DE IDADE", content: "O embarque de crianças e adolescentes desacompanhados ou acompanhados de apenas um dos genitores exige autorização judicial ou expressa com firma reconhecida nos termos do ECA e Resolução CNJ nº 131." },
  { order: 13, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 13ª — DOS HORÁRIOS DE CHECK-IN E CHECK-OUT", content: "Os horários padrão de entrada (check-in) e saída (check-out) nos meios de hospedagem seguem as normas de cada hotel (em regra, check-in a partir das 14h/15h e check-out até as 11h/12h)." },
  { order: 14, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 14ª — DA CATEGORIA E REGIME HOTELEIRO", content: "A hospedagem observará estritamente a categoria de apartamento e o regime alimentar descritos no voucher (Café da Manhã, Meia Pensão, Pensão Completa ou All Inclusive)." },
  { order: 15, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 15ª — DE PEDIDOS ESPECIAIS", content: "Solicitações como cama de casal/solteiro, andar alto, vista específica ou berço possuem caráter preferencial e ficam sujeitas à disponibilidade do hotel no momento do check-in." },
  { order: 16, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 16ª — DA SUBSTITUIÇÃO DE HOTEL", content: "Por motivos operacionais ou força maior, a operadora poderá substituir o hotel previsto por outro de categoria igual ou superior na mesma região." },
  { order: 17, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 17ª — DOS TRASLADOS REGULARES E PRIVATIVOS", content: "Os traslados regulares (compartilhados) operam em horários pré-estabelecidos pelo receptivo local, podendo haver espera no aeroporto e paradas em outros hotéis da rota." },
  { order: 18, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 18ª — DA BAGAGEM EM TRASLADOS", content: "Salvo disposição contrária no voucher, cada passageiro tem direito a 1 (uma) mala padrão de até 23kg e 1 (uma) bagagem de mão nos veículos de traslado." },
  { order: 19, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 19ª — DOS PASSEIOS E CONDIÇÕES CLIMÁTICAS", content: "A execução e ordem dos passeios contratados sujeitam-se a condições climáticas, tábuas de marés e determinações das autoridades locais, podendo ser remanejados no destino." },
  { order: 20, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 20ª — DOS PASSEIOS OPCIONAIS", content: "Passeios adquiridos diretamente no destino fora do pacote contratado não geram responsabilidade da CONTRATADA." },
  { order: 21, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 21ª — DO SEGURO VIAGEM", content: "A CONTRATADA recomenda expressamente a contratação de Seguro Viagem e Assistência Médica; caso o(s) CONTRATANTE(S) optem pela não contratação, assumem integralmente despesas médico-hospitalares." },
  { order: 22, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 22ª — DE GESTANTES E CONDIÇÕES DE SAÚDE", content: "Passageiros com necessidades especiais, mobilidade reduzida ou gestantes devem comunicar previamente à CONTRATADA para viabilizar solicitações junto às companhias aéreas e hotéis." },
  { order: 23, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 23ª — DA CONDUTA DO PASSAGEIRO", content: "O passageiro compromete-se a observar as normas de convivência, horários de embarque e legislação local, podendo ser impedido de seguir viagem em caso de conduta inadequada sem direito a reembolso." },
  { order: 24, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 24ª — DE IMIGRAÇÃO E ALFÂNDEGA", content: "A admissão em território estrangeiro é ato soberano das autoridades migratórias locais; eventual recusa de entrada não enseja restituição de valores pela CONTRATADA." },
  { order: 25, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 25ª — DE TAXAS LOCAIS E RESORT FEES", content: "Taxas ambientais, municipais, de preservação ou resort fees cobradas diretamente no balcão do hotel não integram o pacote, salvo menção expressa." },
  { order: 26, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 26ª — DA ENTREGA DE VOUCHERS", content: "Os vouchers definitivos e localizadores atualizados serão disponibilizados no Portal 'Minha Viagem' e canais oficiais da CONTRATADA em até 72 horas antes do embarque (ou conforme liberação da operadora)." },
  { order: 27, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 27ª — DA PROTEÇÃO DE DADOS (LGPD)", content: "Os dados pessoais dos CONTRATANTES e PASSAGEIROS serão tratados exclusivamente para emissão, execução e suporte da viagem, em conformidade com a Lei nº 13.709/2018 (LGPD)." },
  { order: 28, section: "DAS CONDIÇÕES GERAIS", title: "CLÁUSULA 28ª — DAS COMUNICAÇÕES OFICIAIS", content: "Consideram-se válidas todas as notificações enviadas ao WhatsApp, e-mail e Portal do Viajante cadastrados neste instrumento." },
  { order: 29, section: "DAS RESPONSABILIDADES DA CONTRATADA", title: "CLÁUSULA 29ª — DA ASSESSORIA PRÉ E PÓS-EMBARQUE", content: "A CONTRATADA obriga-se a prestar assessoria técnica na reserva, emissão, envio de documentos e suporte em intercorrências operacionais durante a viagem." },
  { order: 30, section: "DAS RESPONSABILIDADES DA CONTRATADA", title: "CLÁUSULA 30ª — DE CASO FORTUITO E FORÇA MAIOR", content: "A CONTRATADA não responde por atrasos, cancelamentos ou alterações decorrentes de fenômenos naturais, greves, fechamento de aeroportos, pandemias ou atos governamentais." },
  { order: 31, section: "DAS RESPONSABILIDADES DA CONTRATADA", title: "CLÁUSULA 31ª — DE OBJETOS PESSOAIS", content: "A guarda de bagagens de mão, documentos, joias, eletrônicos e valores monetários é de responsabilidade exclusiva do passageiro." },
  { order: 32, section: "DAS RESPONSABILIDADES DA CONTRATADA", title: "CLÁUSULA 32ª — DA RECLAMAÇÃO DE SERVIÇOS", content: "Eventuais desconformidades verificadas no destino devem ser comunicadas imediatamente à CONTRATADA para possibilitar solução corretiva in loco." },
  { order: 33, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 33ª — DA REGULAÇÃO ANAC", content: "O transporte aéreo rege-se pelo Código Brasileiro de Aeronáutica, Convenção de Montreal e Resolução ANAC nº 400/2016." },
  { order: 34, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 34ª — DA ANTECEDÊNCIA DE CHECK-IN AÉREO", content: "O passageiro deve apresentar-se ao aeroporto com antecedência mínima de 2 (duas) horas para voos nacionais e 3 (três) horas para voos internacionais." },
  { order: 35, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 35ª — DA FRANQUIA DE BAGAGEM AÉREA", content: "A franquia de bagagem (item pessoal, mala de mão de até 10kg e eventual mala despachada de 23kg) obedece estritamente à classe tarifária contratada e discriminada no bilhete emitido." },
  { order: 36, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 36ª — DA MARCAÇÃO DE ASSENTOS", content: "A marcação antecipada de assentos pode estar sujeita à cobrança adicional pela companhia aérea conforme a tarifa adquirida." },
  { order: 37, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 37ª — DA UTILIZAÇÃO SEQUENCIAL DOS TRECHOS", content: "Os trechos aéreos de um mesmo bilhete devem ser utilizados na ordem exata de emissão; o não comparecimento (no-show) no trecho de ida pode acarretar cancelamento automático dos trechos subsequentes pela cia aérea." },
  { order: 38, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 38ª — DE ALTERAÇÕES DE MALHA AÉREA", content: "Horários, números de voo e conexões podem ser alterados unilateralmente pela companhia aérea; nesses casos, a CONTRATADA auxiliará na reacomodação ou reembolso nos termos da Resolução ANAC nº 400." },
  { order: 39, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 39ª — DO DIREITO DE ARREPENDIMENTO 24H", content: "Para passagens aéreas, o passageiro poderá desistir sem ônus da cia aérea no prazo de até 24 horas do recebimento do comprovante, desde que a compra ocorra com antecedência igual ou superior a 7 dias da data do embarque." },
  { order: 40, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 40ª — DE TARIFAS PROMOCIONAIS E NÃO REEMBOLSÁVEIS", content: "Bilhetes emitidos em tarifas promocionais ou operadora podem ser não reembolsáveis e sujeitos a multas específicas por trecho e por passageiro, além de eventual diferença tarifária em caso de remarcação." },
  { order: 41, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 41ª — DE EXTRAVIO OU AVARIA DE BAGAGEM", content: "Qualquer avaria ou extravio de bagagem despachada deve ser registrado imediatamente no balcão da companhia aérea mediante RIB (Registro de Irregularidade de Bagagem) antes de deixar a área de desembarque." },
  { order: 42, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 42ª — DA PROIBIÇÃO DE CHURNING E FAKE NAMES", content: "Reservas duplicadas ou com nomes fictícios/incorretos sujeitam o responsável às taxas administrativas (ADM) repassadas pela operadora e companhia aérea." },
  { order: 43, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 43ª — DA INTRANSFERIBILIDADE DO BILHETE", content: "Passagens aéreas são nominais e intransferíveis após a emissão, não sendo permitida a substituição de titularidade." },
  { order: 44, section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO", title: "CLÁUSULA 44ª — DA VALIDADE DE CRÉDITOS AÉREOS", content: "Eventuais créditos gerados por cancelamento voluntário possuem validade máxima de 1 (um) ano a contar da data original de emissão, observada a regra da companhia aérea." },
  { order: 45, section: "RESCISÃO E CANCELAMENTO", title: "CLÁUSULA 45ª — DA MULTA DE PRESTAÇÃO DE SERVIÇOS DA AGÊNCIA", content: "Em caso de desistência ou cancelamento voluntário após a emissão dos serviços, incidirá retenção contratual de {{agency_penalty_pct}}% sobre o valor total do pacote em favor da CONTRATADA, correspondente aos honorários de assessoria, consultoria, reserva e intermediação já integralmente cumpridos." },
  { order: 46, section: "RESCISÃO E CANCELAMENTO", title: "CLÁUSULA 46ª — DAS MULTAS CUMULATIVAS DE FORNECEDORES", content: "Somam-se à retenção da Cláusula 45ª todas as multas, penalidades por prazo (deadlines), tarifas não reembolsáveis e taxas administrativas efetivamente cobradas pelas operadoras, companhias aéreas, hotéis e receptivos." },
  { order: 47, section: "RESCISÃO E CANCELAMENTO", title: "CLÁUSULA 47ª — DO NÃO COMPARECIMENTO (NO-SHOW)", content: "O não comparecimento (no-show) no embarque aéreo, check-in hoteleiro ou traslado acarreta a perda de 100% do valor dos serviços não utilizados, sem direito a reembolso ou remarcação gratuita." },
  { order: 48, section: "RESCISÃO E CANCELAMENTO", title: "CLÁUSULA 48ª — DOS PRAZOS DE RESTITUIÇÃO", content: "Apurado eventual saldo reembolsável após dedução das multas previstas nas Cláusulas 45ª e 46ª, a devolução ocorrerá conforme o meio de pagamento original (estorno em cartão pela operadora ou transferência bancária em até 30 dias úteis após repasse do fornecedor)." },
  { order: 49, section: "ELEIÇÃO DE FORO", title: "CLÁUSULA 49ª — DO FORO COMPETENTE", content: "As partes elegem o Foro da Comarca de {{agency_city}} para dirimir quaisquer dúvidas ou litígios oriundos deste instrumento, com renúncia expressa a qualquer outro, por mais privilegiado que seja." },
];

export const EXCELENCIA_TOUR_49_CLAUSES_TEMPLATE: ContractTemplateDefinition = {
  id: "template-turismo-excelencia-49-clausulas",
  title: "Contrato Canônico de Prestação de Serviços Turísticos (49 Cláusulas · Múltiplos Contratantes)",
  category: "tourism_package",
  summary:
    "Modelo completo padrão Excelência Tour com separação estrita entre Contratantes/Pagadores (1..N) e Passageiros, quadro financeiro sem duplicação e 49 cláusulas jurídicas parametrizáveis.",
  legal_framework:
    "Lei Geral do Turismo (Lei nº 11.771/2008), Resolução ANAC nº 400/2016, CDC (Lei nº 8.078/1990) e LGPD (Lei nº 13.709/2018)",
  variables_schema: [
    { key: "agency_legal_name", label: "Razão Social da Agência", type: "text" },
    { key: "agency_cnpj", label: "CNPJ da Agência", type: "text" },
    { key: "agency_address", label: "Endereço Completo da Agência", type: "text" },
    { key: "agency_city", label: "Comarca / Cidade da Agência", type: "text", default_value: "São Miguel do Oeste - SC" },
    { key: "agency_penalty_pct", label: "Multa Contratual da Agência (%)", type: "number", default_value: "30" },
    { key: "valor_total_pacote", label: "Valor Total Acordado da Viagem", type: "currency" },
  ],
  clauses: CLAUSE_TITLES_AND_TEXTS.map((cl) => ({
    order: cl.order,
    title: cl.title,
    content: cl.content,
    is_mandatory: true,
  })),
};

export function buildMultiContractorContractMarkdown(payload: MultiContractorContractPayload): string {
  const penaltyPct = payload.agency_penalty_pct ?? 30;
  const totalFormatted = formatContractCurrency(payload.total_cents);

  const contractorsMd = payload.contractors
    .map(
      (c, idx) =>
        `### Contratante / Pagador ${idx + 1}: ${c.name}\n` +
        `- **CPF/Doc:** ${c.cpf || c.rg || "Não informado"} · **Nascimento:** ${c.birth_date || "Não informado"}\n` +
        `- **Contato:** ${c.phone || "-"} · **E-mail:** ${c.email || "-"}\n` +
        `- **Endereço:** ${c.address || "-"}\n` +
        (c.payment_share_cents
          ? `- **Parcela de Responsabilidade:** ${formatContractCurrency(c.payment_share_cents)} (${c.payment_method || "Conforme acordado"})\n`
          : ""),
    )
    .join("\n");

  const passengersMd = [
    "| Nome do Passageiro | Documento Oficial | Data de Nasc. |",
    "| :--- | :--- | :--- |",
    ...payload.passengers.map(
      (p) => `| ${p.name} | ${p.document || "A confirmar"} | ${p.birth_date || "-"} |`,
    ),
  ].join("\n");

  const clausesMd = CLAUSE_TITLES_AND_TEXTS.map((cl) => {
    const resolved = cl.content
      .replace(/\{\{agency_legal_name\}\}/g, payload.agency_legal_name)
      .replace(/\{\{agency_cnpj\}\}/g, payload.agency_cnpj)
      .replace(/\{\{agency_address\}\}/g, payload.agency_address)
      .replace(/\{\{agency_city\}\}/g, payload.agency_city)
      .replace(/\{\{agency_penalty_pct\}\}/g, String(penaltyPct))
      .replace(/\{\{valor_total_pacote\}\}/g, totalFormatted);
    return `**${cl.title}**\n${resolved}`;
  }).join("\n\n");

  const signaturesMd = [
    `- **CONTRATADA:** ${payload.agency_legal_name} (CNPJ ${payload.agency_cnpj})`,
    ...payload.contractors.map(
      (c, idx) => `- **CONTRATANTE ${idx + 1}:** ${c.name} (CPF: ${c.cpf || "_______________"})`,
    ),
  ].join("\n");

  return [
    `# ${payload.agency_fantasy_name}`,
    `## CONDIÇÕES GERAIS DE CONTRATO DE PRESTAÇÃO DE SERVIÇOS TURÍSTICOS`,
    `---`,
    `## 1. DADOS PESSOAIS (CONTRATANTES / PAGADORES)`,
    contractorsMd,
    `## 2. PACOTE CONTRATADO`,
    `- **ID da Reserva:** ${payload.reservation_id} · **Operadora:** ${payload.operator_name}`,
    `- **DATA DE EMBARQUE:** ${payload.departure_date} | **DATA DE RETORNO:** ${payload.return_date}`,
    `- **SERVIÇOS INCLUSOS:**\n${payload.services_included.map((s) => `  - ${s}`).join("\n")}`,
    `## 3. RELAÇÃO DE PASSAGEIROS`,
    passengersMd,
    `## 4. INVESTIMENTO E LIQUIDAÇÃO`,
    `- **TOTAL ACORDADO DA VIAGEM:** ${totalFormatted}`,
    `- **DESCRIÇÃO DA FORMA DE PAGAMENTO:** ${payload.payment_description}`,
    `## 5. PREÂMBULO E CLÁUSULAS JURÍDICAS (1ª A 49ª)`,
    clausesMd,
    `## 6. LOCAL, DATA E ASSINATURAS`,
    `${payload.agency_city}, ${payload.issue_date_label || new Date().toLocaleDateString("pt-BR")}`,
    signaturesMd,
  ].join("\n\n");
}
