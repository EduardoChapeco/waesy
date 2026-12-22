import { createFileRoute } from "@tanstack/react-router";
import { getLegalDocumentBySlug } from "@/services/legal.functions";
import { LegalDocumentViewer } from "@/components/legal/legal-document-viewer";

export const DEFAULT_TERMOS = {
  title: "Termos Gerais de Uso e Condições de Serviço",
  slug: "termos",
  version: "4.0",
  summary:
    "Contrato de prestação de serviços tecnológicos e regras operacionais do ecossistema Waesy, abrangendo varejo, logística, turismo (Turis), integrações Google/Meta, rastreamento de terceiros, uso de IA, dados de teste e isenções de responsabilidade.",
  content_markdown: `## 1. Aceitação e Natureza Jurídica
Ao acessar, criar conta ou utilizar qualquer funcionalidade do ecossistema Waesy ("Plataforma"), em \`waesy.com.br\` e subdomínios oficiais (incluindo \`turis.waesy.com.br\`), você declara aceitar estes Termos de Uso, a Política de Privacidade (\`/privacidade\`), a Política de Cookies (\`/politicas/cookies\`) e a Isenção de Responsabilidade (\`/politicas/isencao\`).

## 2. Acesso à Plataforma e Níveis de Credenciais
- **Usuários Civis / Consumidores:** acesso a vitrines públicas, compras, fretes, reservas turísticas e comunidade.
- **Negócios & Lojistas Parceiros:** operação de vitrines digitais, PDV, pedidos, CRM, campanhas e faturamento em workspace isolado.
- **Operadores de Logística e Condutores Parceiros:** prestação de serviços de coleta, despacho e frete urbano.
- **Agências de Turismo Parceiras:** empresas credenciadas junto ao CADASTUR que intermediam pacotes, aéreos, hospedagens e excursões no módulo Turis.

## 3. Módulos Operacionais e Condições Específicas

### 3.1 Varejo, Delivery e PDV
Os estabelecimentos são responsáveis pela disponibilidade, qualidade, precificação, garantia e conformidade sanitária/fiscal de seus produtos e serviços.

### 3.2 Logística Expressa e Serviços de Despacho
As tarifas são cotadas conforme quilometragem e condições operacionais, mediante taxa fixa operacional por corrida finalizada. A tolerância máxima de espera no ponto de coleta é de 3 (três) minutos; decorrido o prazo sem comparecimento, o cancelamento poderá gerar cobrança conforme as regras exibidas na contratação.

### 3.3 Módulo Turis (Turismo, Viagens & Hospedagem)
Reservas, alterações, reembolsos e cancelamentos seguem as regras de cada companhia aérea, hotel ou operadora parceira, além do Código de Defesa do Consumidor e da regulamentação do CADASTUR.

### 3.4 Gestão de Pessoal e Ponto Eletrônico
Ferramentas de jornada e ponto destinam-se ao apoio operacional do empregador, devendo cada empresa validar sua conformidade específica com a Portaria MTE nº 671/2021 e legislação trabalhista aplicável.

## 4. Integrações de Terceiros, APIs Google e Rastreamento
- O usuário ou empresa pode conectar opcionalmente serviços de terceiros (como **Login com Google**, **Google Ads**, **Google Data Manager**, **Meta Ads**, **GA4**, **GTM** e **TikTok Pixel**), sujeitando-se também aos termos e políticas de cada provedor.
- A Waesy utiliza os dados obtidos via APIs do Google estritamente para as finalidades solicitadas pelo titular/empresa e em observância à **Google API Services User Data Policy** (incluindo *Limited Use*).
- O titular pode revogar integrações Google a qualquer momento em **https://myaccount.google.com/permissions**.
- Cada loja que ativar pixels, tags ou envio de conversões offline é responsável por coletar e respeitar o consentimento legal de seus visitantes (LGPD), sendo vedado forçar sinais de consentimento sem base legal.

## 5. Inteligência Artificial e Ambientes de Teste
- Recursos assistidos por IA têm caráter auxiliar e devem ser revisados por responsável humano antes de uso comercial, fiscal, jurídico ou médico. Consulte \`/politicas/uso-de-ia\`.
- Contas e fluxos em homologação ou modo de teste (incluindo OAuth *Testing* e Google Ads *Test Access*) devem utilizar exclusivamente dados fictícios/sintéticos, sem inserção de dados pessoais reais de clientes.

## 6. Pagamentos, Liquidação e Inadimplência
Pagamentos via Pix, cartões ou saldo digital são liquidados por instituições de pagamento terceiras autorizadas. Pendências financeiras confirmadas de cancelamentos ou serviços prestados podem suspender novos chamados até regularização.

## 7. Propriedade Intelectual, Segurança e Uso Aceitável
É vedada engenharia reversa, acesso não autorizado a outros tenants, abuso de APIs, inserção de scripts maliciosos, falsificação de identidade ou uso indevido de dados obtidos via integrações externas.

## 8. Isenção de Responsabilidade e Limitação
A Waesy não é parte nas negociações comerciais diretas entre consumidores e estabelecimentos/agências terceiros e não responde por indisponibilidades, alterações de API ou decisões de moderação de provedores externos (Google, Meta, operadoras turísticas, bancos ou gateways). Detalhes adicionais constam em \`/politicas/isencao\`.

## 9. Alterações, Vigência e Foro
Estes Termos podem ser atualizados com registro de versão e data. Regem-se pelas leis da República Federativa do Brasil, elegendo-se o foro da Comarca de São Miguel do Oeste/SC, salvo disposições legais de foro protetivo do consumidor.`,
};

export const Route = createFileRoute("/_store/termos")({
  head: ({ loaderData }) => ({
    meta: [
      {
        title: (loaderData as any)?.doc?.title
          ? `${(loaderData as any).doc.title} | Waesy`
          : "Termos Gerais de Uso e Condições | Waesy",
      },
    ],
  }),
  loader: async () => {
    try {
      const doc = await getLegalDocumentBySlug({ data: { slug: "termos" } }).catch(() => null);
      return { doc: doc || DEFAULT_TERMOS };
    } catch {
      return { doc: DEFAULT_TERMOS };
    }
  },
  component: TermosPage,
});

function TermosPage() {
  const { doc } = ((Route.useLoaderData() as any) || {}) as { doc: any };
  return <LegalDocumentViewer document={doc || DEFAULT_TERMOS} />;
}
