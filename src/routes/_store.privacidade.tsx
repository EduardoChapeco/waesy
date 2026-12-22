import { createFileRoute } from "@tanstack/react-router";
import { getLegalDocumentBySlug } from "@/services/legal.functions";
import { LegalDocumentViewer } from "@/components/legal/legal-document-viewer";

export const DEFAULT_PRIVACIDADE = {
  title: "Política de Privacidade, LGPD e Uso de Dados de APIs Google",
  slug: "privacidade",
  version: "4.0",
  summary:
    "Diretrizes transparentes de acesso, uso, armazenamento, compartilhamento, retenção e exclusão de dados pessoais, cookies, rastreamento de terceiros, dados de teste e integrações Google (OAuth, Ads e Data Manager), conforme a Lei nº 13.709/2018 (LGPD).",
  content_markdown: `## 1. Compromisso com a Privacidade e Princípio Zero-Trust
A Waesy ("Plataforma", acessível em \`waesy.com.br\` e subdomínios oficiais como \`turis.waesy.com.br\`) trata apenas os dados necessários para a prestação dos serviços solicitados, segurança operacional e cumprimento de obrigações legais, em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD).

## 2. Categorias de Dados Pessoais Coletados
- **Dados Cadastrais e de Identificação:** Nome, e-mail, telefone, CPF (quando exigido para emissão fiscal, contrato ou verificação antifraude) e endereço para entregas/faturamento.
- **Dados Profissionais e Corporativos:** Razão social, CNPJ, CADASTUR (módulo Turis), registros de jornada/ponto eletrônico (Portaria MTE nº 671/2021) e contratos.
- **Dados de Geolocalização:** Coordenadas GPS coletadas apenas mediante consentimento/ação do usuário para roteamento, entregas e confirmação de coleta.
- **Dados Transacionais e Financeiros:** Histórico de pedidos, faturas e registros contábeis. Dados completos de cartão são processados diretamente por gateways de pagamento homologados (PCI-DSS).
- **Logs Técnicos e de Segurança:** Endereço IP (hash/registro de auditoria), agente de navegador, data/hora de acesso e eventos de autenticação.

## 3. Bases Legais para o Tratamento (LGPD Art. 7º)
- **Execução de Contrato (Inciso V):** Viabilizar contas, compras, entregas, reservas turísticas e operação do workspace.
- **Obrigação Legal ou Regulatória (Inciso II):** Documentos fiscais, escrituração contábil e ponto eletrônico.
- **Legítimo Interesse (Inciso IX):** Prevenção a fraudes, estabilidade, segurança e auditoria de acesso.
- **Consentimento (Inciso I):** Cookies não essenciais, rastreamento publicitário de terceiros, envio de conversões offline e comunicações opcionais.

## 4. Integrações com Serviços e APIs do Google
Quando o usuário ou a empresa opta voluntariamente por conectar uma conta Google, a Waesy acessa, usa, armazena e compartilha apenas os dados abaixo:

### 4.1 Login com Google (Autenticação Social)
- **Escopos solicitados:** escopos padrão OpenID (\`openid\`, \`email\`, \`profile\`), gerenciados via Supabase Auth (fluxo PKCE).
- **Dados acessados:** identificador único da conta Google, e-mail, indicador de e-mail verificado, nome completo e URL da foto de perfil.
- **Uso:** autenticar o usuário, manter a sessão ativa, exibir nome/foto no perfil e registrar logs de segurança de autenticação.
- **Armazenamento e segurança:** mantidos no provedor de autenticação (**Supabase**) e em cookies de sessão (\`SameSite=Lax\`, \`Secure\` em HTTPS) no domínio \`.waesy.com.br\` (ou host-only em ambientes de preview/localhost).
- **Compartilhamento:** não são vendidos nem utilizados para publicidade comportamental. São processados apenas pelos operadores de infraestrutura necessários (Supabase e Cloudflare).

### 4.2 Google Ads OAuth 2.0 e Google Ads API (Somente Empresas/Lojas)
- **Escopo solicitado:** \`https://www.googleapis.com/auth/adwords\` (\`access_type=offline\`).
- **Dados acessados:** identificadores e nomes de contas Google Ads acessíveis (\`listAccessibleCustomers\`), identificadores/status de campanhas e métricas agregadas de desempenho (custo, impressões, cliques, CTR, CPC médio, conversões e parcela de impressões perdidas por orçamento).
- **Uso:** permitir que a empresa conecte sua conta, crie/pause/gerencie campanhas solicitadas e visualize métricas consolidadas exclusivamente dentro do seu próprio workspace isolado (\`store_id\`).
- **Armazenamento e segurança:** tokens de acesso e atualização (*refresh tokens*) são criptografados em repouso (**AES-256-GCM**) em \`store_ad_accounts\`; métricas agregadas são vinculadas apenas à respectiva loja.
- **Compartilhamento:** isolados por empresa (multi-tenant); não são compartilhados com outros anunciantes, lojas ou terceiros para venda ou perfilamento.

### 4.3 Google Data Manager API v1 (Conversões Offline)
- Quando a empresa habilita o envio de conversões offline **e há consentimento aplicável (\`consentGranted\`)**, a plataforma envia à Google Data Manager API v1: identificador da transação, valor/moeda, e-mail e/ou telefone **em formato hash SHA-256**, além de identificadores de clique (\`gclid\`, \`gbraid\`, \`wbraid\`) quando disponíveis.
- Quando o consentimento não está explicitamente concedido, os sinais \`adUserData\` e \`adPersonalization\` são enviados como \`DENIED\`.

### 4.4 Uso Limitado (*Google API Services User Data Policy*)
O uso e a transferência pela Waesy de informações recebidas das APIs do Google para qualquer outro aplicativo seguem a **Política de Dados do Usuário dos Serviços de API do Google** (*Google API Services User Data Policy*), incluindo os requisitos de **Uso Limitado (*Limited Use*)**. A Waesy não vende dados obtidos de APIs Google, não os usa para exibir anúncios direcionados a terceiros e não os utiliza para treinar modelos generalizados de inteligência artificial.

### 4.5 Revogação e Exclusão de Dados Google
O usuário ou administrador pode revogar o acesso a qualquer momento diretamente em **https://myaccount.google.com/permissions** e solicitar a exclusão dos tokens e dados associados pelo canal de privacidade indicado na Seção 9.

## 5. Rastreamento de Terceiros, Analytics e Cookies
Vitrines comerciais individuais podem configurar tags opcionais próprias, sujeitas ao **Consent Mode v2** e à escolha registrada no banner de cookies (\`waesy_cookie_consent\`):
- **Google Analytics 4 (\`gtag.js\`) / Google Tag Manager (GTM):** medição de audiência e eventos de comércio.
- **Meta Pixel / Conversions API (CAPI):** mensuração de campanhas Meta Ads (quando ativado pela loja).
- **TikTok Pixel:** mensuração de campanhas TikTok (quando ativado pela loja).
Por padrão, enquanto o visitante não aceitar cookies, os sinais de armazenamento/publicidade permanecem definidos como **\`denied\`**. Consulte detalhes completos em \`/politicas/cookies\`.

## 6. Subprocessadores e Compartilhamento
- **Supabase:** banco de dados PostgreSQL, autenticação (Auth) e armazenamento de arquivos.
- **Cloudflare:** hospedagem, rede de entrega (CDN), proteção de borda e execução server-side (Workers/Pages).
- **Google / Meta:** apenas quando o usuário ou a loja ativa integrações/tags correspondentes.
- **Estabelecimentos e Agências Parceiras:** estritamente para execução de pedidos, entregas ou reservas contratadas.
- **Autoridades Competentes:** mediante obrigação legal ou ordem judicial.

## 7. Inteligência Artificial e Dados em Ambientes de Teste
- Recursos opcionais de IA podem encaminhar apenas o conteúdo da solicitação do usuário a provedores configurados (ex.: Gemini, Groq, OpenRouter). Para dados pessoais reais em produção, recomenda-se exclusivamente **planos pagos com garantia contratual de não uso para treinamento**. Em planos gratuitos de provedores externos, não devem ser enviados dados pessoais sensíveis.
- **Dados de Teste e Homologação:** contas de teste em modo *Testing* (Google OAuth) e contas de teste do Google Ads (*Test Access*) destinam-se exclusivamente à validação técnica e devem utilizar **dados fictícios/sintéticos**, nunca dados reais de clientes, CPF ou documentos de terceiros.

## 8. Medidas de Segurança e Isolamento
- Isolamento multi-tenant via **Row-Level Security (RLS)** no PostgreSQL.
- Criptografia em trânsito (**HTTPS/TLS**) e criptografia de credenciais/tokens em repouso (**AES-256-GCM**).
- Validação de origem OAuth, sanitização de URLs de retorno, proteção XSS em scripts de medição e logs de auditoria.

## 9. Direitos do Titular (LGPD Art. 18) e Canal do DPO
O titular pode solicitar confirmação de tratamento, acesso, correção, anonimização, portabilidade, revogação de consentimento ou eliminação de seus dados pelo canal **dpo@usewaesy.com** ou pela página de contato (\`/contato\`).`,
};

export const Route = createFileRoute("/_store/privacidade")({
  head: ({ loaderData }) => ({
    meta: [
      {
        title: (loaderData as any)?.doc?.title
          ? `${(loaderData as any).doc.title} | Waesy`
          : "Política de Privacidade e Proteção de Dados (LGPD) | Waesy",
      },
    ],
  }),
  loader: async () => {
    try {
      const doc = await getLegalDocumentBySlug({ data: { slug: "privacidade" } }).catch(() => null);
      return { doc: doc || DEFAULT_PRIVACIDADE };
    } catch {
      return { doc: DEFAULT_PRIVACIDADE };
    }
  },
  component: PrivacidadePage,
});

function PrivacidadePage() {
  const { doc } = ((Route.useLoaderData() as any) || {}) as { doc: any };
  return <LegalDocumentViewer document={doc || DEFAULT_PRIVACIDADE} />;
}
