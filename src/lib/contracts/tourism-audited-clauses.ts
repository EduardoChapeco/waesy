/**
 * Catálogo Auditado de Cláusulas de Turismo (49 Cláusulas Integrais Parametrizadas)
 * Parametrizado com variáveis da loja contratada ({{empresa_nome}}, {{empresa_cnpj}},
 * {{empresa_endereco}}, {{foro_cidade_uf}}) — sem hardcode de agência.
 */

export interface AuditedTourismClause {
  number: number;
  section: string;
  clause_text: string;
  is_mandatory: boolean;
  legal_basis?: string;
}

export const FULL_TOURISM_49_CLAUSES: AuditedTourismClause[] = [
  {
    number: 1,
    section: "DO OBJETO DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O objeto do presente contrato é regulamentar o agenciamento de serviços de viagens e turismo adquiridos pelo CONTRATANTE, intermediados pela CONTRATADA ({{empresa_nome}}, inscrita no CNPJ {{empresa_cnpj}}), de acordo com o valor oferecido pelos prestadores finais de serviço no modo, data e horário da contratação.\nParágrafo único: Estão inclusos neste contrato exclusivamente os serviços relacionados e descritos no quadro resumo.\nOBS: Os serviços contratados foram confirmados através do(s) fornecedor(es), motivo pelo qual o CONTRATANTE assinará uma autorização de débito e verificará na fatura do cartão de crédito o nome da(s) referida(s) empresa(s), caso opte pelo pagamento parcelado no cartão de crédito.",
  },
  {
    number: 2,
    section: "DO OBJETO DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Declara-se ciente o CONTRATANTE e/ou o passageiro quanto aos serviços especificamente contratados, bem como aqueles que não estão inclusos no respectivo preço final.\nParágrafo primeiro: São considerados \"serviços inclusos\" somente aqueles que estiverem expressamente mencionados no programa. Quaisquer informações prestadas verbalmente sobre bagagem, destino, sugestão de passeios ou indicação de serviços NÃO devem ser consideradas inclusas se não estiverem escritas como tal no contrato.\nParágrafo segundo: Qualquer cortesia concedida pela CONTRATADA constará expressamente no presente instrumento.\nParágrafo terceiro: O CONTRATANTE deve informar, no ato da inscrição e por escrito, eventuais impedimentos ou restrições (doenças crônicas, condições cardíacas, gestação, mobilidade reduzida, etc.) que importem em cuidados especiais ou documentação específica, sendo advertido da capacidade ou incapacidade de provisão de suporte necessário pelos organizadores.",
  },
  {
    number: 3,
    section: "DOS VALORES E FORMA DE PAGAMENTO",
    is_mandatory: true,
    clause_text:
      "De acordo com a prestação dos serviços relacionados e expressos neste contrato, o CONTRATANTE pagará à CONTRATADA o valor total de {{valor_total}}, conforme as condições descritas no quadro financeiro ({{forma_pagamento}}).",
  },
  {
    number: 4,
    section: "DOS VALORES E FORMA DE PAGAMENTO",
    is_mandatory: true,
    clause_text:
      "Recairão exclusivamente sobre o CONTRATANTE as responsabilidades civis, administrativas, judiciais e criminais pertinentes no caso da caracterização de chargeback fraudulento.\nParágrafo único: Entende-se por chargeback fraudulento a contestação e cancelamento de compra de viagem/serviço turístico realizada com cartão de crédito ou débito junto à CONTRATADA, pelo titular deste, ante o seu não reconhecimento munido de má-fé com o intuito de prejudicar a CONTRATADA e seus fornecedores.",
  },
  {
    number: 5,
    section: "DO PAGAMENTO E INADIMPLEMENTO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE é responsável pelo integral pagamento da viagem contratada. Caso seja financiamento, a venda somente se concretizará após a pré-aprovação do crédito junto à instituição financeira.",
  },
  {
    number: 6,
    section: "DO PAGAMENTO E INADIMPLEMENTO",
    is_mandatory: true,
    clause_text:
      "Caso solicitado e concedido o parcelamento do preço, o CONTRATANTE que tiver pago a entrada será responsável pela quitação integral do restante do preço orçado para todo o programa de viagem.",
  },
  {
    number: 7,
    section: "DO PAGAMENTO E INADIMPLEMENTO",
    is_mandatory: true,
    clause_text:
      "Pagamentos através de depósito ou transferência bancária serão processados somente após o recebimento do comprovante e confirmação do valor em conta corrente. Pagamentos via cartão de crédito somente após a confirmação do fornecedor mediante aprovação da administradora do cartão. Pagamentos via boleto bancário somente após compensação e confirmação do fornecedor.",
  },
  {
    number: 8,
    section: "DO PAGAMENTO E INADIMPLEMENTO",
    is_mandatory: true,
    clause_text:
      "Qualquer pagamento feito pelo(a) CONTRATANTE para a CONTRATADA, mesmo antes da assinatura formal deste instrumento, caracteriza aceitação do roteiro e do contrato de viagem, bem como de todas as suas cláusulas e responsabilidades da reserva.",
  },
  {
    number: 9,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE declara-se ciente de que a CONTRATADA não possui ingerência sobre os prestadores finais dos serviços contratados (companhias aéreas, marítimas, hotéis, operadoras, agências receptivas e outros), atuando na condição de intermediadora conforme a Lei Geral do Turismo.",
  },
  {
    number: 10,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE declara-se ciente de que a CONTRATADA atua em seu nome como mandatária, prestando serviços de consultoria de roteiros turísticos, cotações de hospedagens, cruzeiros ou qualquer outro serviço solicitado, efetuando reservas, confirmações, emissões, alterações e cancelamentos na dependência das regras, condições e tarifas de seus fornecedores.",
  },
  {
    number: 11,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Quando se tratar de viagem internacional, o CONTRATANTE fica ciente de que, independentemente de ser turista, está sujeito às leis, normas e costumes do país de destino, respondendo integralmente por quaisquer infrações ou penalidades sofridas.",
  },
  {
    number: 12,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Fica expressamente vedado ao CONTRATANTE ceder ou transferir, a qualquer título, salvo mediante autorização expressa da CONTRATADA e dos fornecedores envolvidos, os direitos e obrigações estabelecidos neste instrumento.",
  },
  {
    number: 13,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE fica incumbido e responsável pela correta apresentação, verificação e confirmação das informações relativas aos seus dados pessoais e cadastrais e pelos demais viajantes nomeados na Relação de Passageiros, para quem as reservas são emitidas.",
  },
  {
    number: 14,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE é responsável, por si e pelos passageiros que consigo viajarão, no tocante a:\na) Adimplir a viagem na forma, valor e data acordados entre as partes;\nb) Cumprir rigorosamente todos os horários e procedimentos recomendados pela CONTRATADA;\nc) Conferir minuciosamente todos os serviços adquiridos e inclusos no ato da compra (voos, traslados, reservas, dentre outros);\nd) Respeitar todas as orientações dadas pelo Guia de Turismo durante a viagem, quando houver;\ne) Respeitar e seguir os procedimentos de segurança;\nf) Zelar por todos os objetos pessoais de valor que portar;\ng) Arcar com as perdas e danos decorrentes de ações ou omissões originadas por sua culpa;\nh) Preservar as instalações e equipamentos que estejam à sua disposição durante a viagem;\ni) Responsabilizar-se pelas ações e/ou omissões, danos e/ou prejuízos causados pelos usuários nos serviços que contratar.\nParágrafo primeiro: No caso de o CONTRATANTE e o PASSAGEIRO não se tratarem da mesma pessoa, compromete-se o CONTRATANTE a levar ao conhecimento do PASSAGEIRO o teor destas Condições Gerais, sendo solidariamente responsável por qualquer ato deste último praticado no âmbito da execução do contrato.",
  },
  {
    number: 15,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "É de responsabilidade do CONTRATANTE providenciar, em tempo hábil, toda a documentação necessária e/ou eventualmente exigida, como documento oficial com foto, passaporte válido (mínimo 6 meses), visto consular, certificado de vacinação e autorizações judiciais para menores viajantes, de acordo com o destino escolhido.\nParágrafo único: A CONTRATADA e os fornecedores ficam isentos de quaisquer despesas decorrentes de não embarque, recusa de ingresso ou deportação por irregularidade documental ou ato soberano de autoridade migratória, não cabendo restituição de valores pagos.",
  },
  {
    number: 16,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE, no ato do recebimento de seus vouchers e bilhetes, tem a obrigação e responsabilidade de conferir os dados neles contidos, como datas da viagem, horários, nome e sobrenome inseridos no bilhete, sob pena de arcar com os prejuízos e taxas de correção que eventualmente decorrerem da falta de conferência.",
  },
  {
    number: 17,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE deverá cientificar-se das condições de desistência, transferências, cancelamentos, solicitação de carta de crédito e no-show (não comparecimento) constantes no contrato de prestação de serviços de cada fornecedor contratado, ciente de que tais eventos acarretam multas e taxas dos prestadores finais.",
  },
  {
    number: 18,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Para toda e qualquer alteração, solicitação de carta de crédito ou transferência realizada a pedido do CONTRATANTE, além das multas cobradas pelos fornecedores, a CONTRATADA poderá cobrar 5% (cinco por cento) sobre o valor dos serviços contratados a título de encargos administrativos na prestação do serviço de agenciamento.",
  },
  {
    number: 19,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Só será validado o pedido de cancelamento e alteração na hipótese de o CONTRATANTE realizar a solicitação por e-mail ou por escrito via WhatsApp oficial da CONTRATADA, sendo considerada recebida apenas mediante confirmação expressa.\nParágrafo único: Na falta do aceite expresso e/ou pagamento direto das taxas adicionais para alteração ou cancelamento, o serviço não será executado.",
  },
  {
    number: 20,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Os valores pagos diretamente à CONTRATADA ou repassados pelos fornecedores a título de comissão de intermediação já prestada não serão reembolsados na hipótese de cancelamento da viagem por iniciativa do CONTRATANTE.",
  },
  {
    number: 21,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Nas viagens aéreas, qualquer alteração que exija a reemissão do bilhete implicará multa e eventual diferença tarifária determinadas pela companhia aérea e/ou sua consolidadora, a serem pagas pelo passageiro e/ou CONTRATANTE.",
  },
  {
    number: 22,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "A CONTRATADA trabalha com fornecedores homologados de serviços turísticos no Brasil e no exterior, prestando informações objetivas sobre categoria, localização e regime contratados.",
  },
  {
    number: 23,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Em caso de parcelamento direto ou faturamento, o CONTRATANTE autoriza a CONTRATADA a realizar consultas aos sistemas de proteção ao crédito (SERASA, SCPC e afins) e a prestar informações cadastrais relativas ao adimplemento em conformidade com a legislação vigente.",
  },
  {
    number: 24,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Nos casos de transporte aéreo em que houver cancelamento de voo, atrasos ou alterações operacionais da companhia aérea, eventuais gastos emergenciais não assumidos de imediato pela transportadora deverão ser documentados por recibos e notas fiscais pelo CONTRATANTE para cobrança direta junto à companhia aérea pertinente.",
  },
  {
    number: 25,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Se no embarque, curso da viagem ou retorno, por motivo imputável ao passageiro ou perda de conexão em bilhetes separados, houver necessidade de aquisição de novo bilhete aéreo, o valor correspondente será arcado pelo CONTRATANTE.",
  },
  {
    number: 26,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "A CONTRATADA não se responsabiliza por roubos, assaltos, furtos ou extravio de documentos e valores pessoais ocorridos contra o CONTRATANTE ou passageiros dentro ou fora dos hotéis e deslocamentos.",
  },
  {
    number: 27,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "Os custos de todo e qualquer deslocamento particular, passeio opcional ou consumo extra durante a viagem fora do roteiro programado correrão por conta exclusiva do CONTRATANTE.",
  },
  {
    number: 28,
    section: "DAS CONDIÇÕES GERAIS DO CONTRATO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE declara que se certificou de que os serviços escolhidos atendem às suas necessidades em termos de estrutura e localização. Alterações voluntárias de hotel, categoria de quarto ou contratação de guias e transfers avulsos durante a viagem serão integralmente custeadas pelo CONTRATANTE.",
  },
  {
    number: 29,
    section: "DAS RESPONSABILIDADES DA CONTRATADA",
    is_mandatory: true,
    clause_text:
      "É de responsabilidade da CONTRATADA a fiel emissão de todos os serviços incluídos neste pacote, tal como ajustados neste contrato, ressalvadas as hipóteses de imprevistos oriundos de caso fortuito, força maior ou falhas operacionais exclusivas dos prestadores finais.",
  },
  {
    number: 30,
    section: "DAS RESPONSABILIDADES DA CONTRATADA",
    is_mandatory: true,
    clause_text:
      "O cancelamento ou alterações do roteiro por motivos de caso fortuito ou força maior (epidemias, eventos climáticos adversos, fechamento de fronteiras, greves ou convulsões sociais) não geram responsabilidade civil à CONTRATADA, que comunicará por escrito o CONTRATANTE assim que notificada pelos fornecedores.",
  },
  {
    number: 31,
    section: "DAS RESPONSABILIDADES DA CONTRATADA",
    is_mandatory: true,
    clause_text:
      "A CONTRATADA não se responsabiliza, não garante e não intercede pela permanência nem pelo ingresso do turista em país estrangeiro, haja vista tratar-se de ato inserido na soberania discricionária do Estado receptor.",
  },
  {
    number: 32,
    section: "DAS RESPONSABILIDADES DA CONTRATADA",
    is_mandatory: true,
    clause_text:
      "Em conformidade com a LGPD (Lei 13.709/2018), o CONTRATANTE autoriza expressamente a CONTRATADA a manter arquivo de seus dados pessoais e dos demais passageiros pelo prazo mínimo legal de 05 (cinco) anos e a compartilhá-los estritamente com os fornecedores envolvidos na execução dos serviços contratados.",
  },
  {
    number: 33,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "O bilhete de passagem aéreo é a expressão do contrato de transporte aéreo firmado entre a companhia aérea e o passageiro, sujeitando-se alterações, cancelamentos e reembolsos às regras tarifárias da respectiva companhia e à Resolução ANAC nº 400.",
  },
  {
    number: 34,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "No caso de atraso no horário previsto para o voo, a assistência material e responsabilidade obedecem às normas do Código Brasileiro de Aeronáutica, da Convenção de Montreal e da ANAC.\nParágrafo único: O serviço de traslado/receptivo aguarda até 60 minutos após o pouso do voo; atrasos superiores decorrentes de imigração ou bagagem devem ser comunicados imediatamente ao receptivo.",
  },
  {
    number: 35,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "O transportador aéreo não retardará o voo para aguardar passageiros retidos por autoridades fiscais, aduaneiras ou policiais, ficando a CONTRATADA isenta de responsabilidade por eventual perda de embarque.",
  },
  {
    number: 36,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "A eventual inclusão de cadastro de programas de fidelidade e milhagem é de responsabilidade exclusiva do CONTRATANTE e dos passageiros no ato do check-in ou reserva.",
  },
  {
    number: 37,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "Alterações operacionais pela companhia aérea (horários, rotas, conexões, equipamento ou aeroporto alternativo por condição meteorológica) obedecem à regulamentação aeronáutica vigente. Voos fretados possuem regras restritas de remarcação e não permitem desdobramento ou reembolso de trecho não voado.",
  },
  {
    number: 38,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "O transporte de bagagem segue os regulamentos da companhia aérea contratada, correndo eventual taxa por excesso de peso ou volume por conta exclusiva do CONTRATANTE/passageiro.",
  },
  {
    number: 39,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "Em aeroportos com restrição operacional de excesso de bagagem, poderá ser exigida a adequação ou retirada de itens no despacho, sendo eventuais custos extras de responsabilidade do passageiro.",
  },
  {
    number: 40,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "A bagagem e demais pertences pessoais permanecem sob custódia do passageiro ou do transportador durante o despacho, não respondendo a CONTRATADA por avarias, violações ou extravios ocorridos sob guarda de companhias aéreas, hotéis ou transportadores.",
  },
  {
    number: 41,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "Não estão incluídos carregadores de malas em portos, aeroportos, fronteiras, estações ou terminais de transbordo, salvo menção expressa no roteiro.",
  },
  {
    number: 42,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "Em caso de extravio de bagagem pela companhia aérea, o passageiro deverá registrar imediatamente o RIB (Registro de Irregularidade de Bagagem) no aeroporto antes de deixar a área restrita e guardar recibos de despesas essenciais para reembolso junto à companhia aérea ou seguro viagem contratado.",
  },
  {
    number: 43,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "A franquia de bagagem será estritamente a estipulada na tarifa adquirida (bagagem de mão e/ou despachada), devendo eventual bagagem adicional ser adquirida previamente junto à companhia aérea.",
  },
  {
    number: 44,
    section: "DAS CONDIÇÕES ESPECÍFICAS DO TRANSPORTE AÉREO",
    is_mandatory: true,
    clause_text:
      "O CONTRATANTE declara estar ciente e de acordo com os voos selecionados e apresentados pela agência quanto a datas, escalas e horários, inclusive quanto ao risco de conexões apertadas ou viagens no mesmo dia de compromissos importantes.",
  },
  {
    number: 45,
    section: "RESCISÃO E CANCELAMENTO",
    is_mandatory: true,
    clause_text:
      "Sem prejuízo das demais disposições contidas neste instrumento, o presente contrato poderá ser rescindido por qualquer das partes em caso de descumprimento total ou parcial de suas cláusulas.",
  },
  {
    number: 46,
    section: "RESCISÃO E CANCELAMENTO",
    is_mandatory: true,
    clause_text:
      "Este contrato considerar-se-á rescindido a partir da comunicação formal por escrito da desistência, apurando-se as obrigações pendentes conforme as regras tarifárias dos fornecedores e a política de cancelamento aplicável.",
  },
  {
    number: 47,
    section: "RESCISÃO E CANCELAMENTO",
    is_mandatory: true,
    clause_text:
      "Em caso de desistência após o início da viagem ou abandono voluntário de etapa contratada, não haverá redução do preço quanto à parte não utilizada nem reembolso de serviços já disponibilizados.",
  },
  {
    number: 48,
    section: "RESCISÃO E CANCELAMENTO",
    is_mandatory: true,
    clause_text:
      "Quando sobrevier cancelamento a pedido do CONTRATANTE, serão devidas as multas estipuladas pelos fornecedores dos serviços contratados, acrescidas dos encargos administrativos da agência e respeitado o prazo legal de arrependimento quando aplicável:\nParágrafo Primeiro: Para cancelamentos com antecedência superior a 24h do embarque, aplicam-se as faixas de retenção da política da agência e das operadoras.\nParágrafo Segundo: Para cancelamentos com antecedência inferior a 24h do embarque ou em caso de NO-SHOW (não comparecimento), aplicam-se as regras integrais de no-show dos prestadores finais.",
  },
  {
    number: 49,
    section: "ELEIÇÃO DE FORO",
    is_mandatory: true,
    clause_text:
      "Para dirimir qualquer dúvida proveniente do presente contrato, as partes elegem o foro da Comarca de {{foro_cidade_uf}}, renunciando a qualquer outro por mais privilegiado que seja, firmando o presente instrumento com ciência integral do pactuado.",
  },
];
