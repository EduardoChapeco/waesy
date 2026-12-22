export interface CanonicalLegalDoc {
  slug: string;
  title: string;
  category:
    | "platform_terms"
    | "privacy_lgpd"
    | "cookies"
    | "disclaimer"
    | "seller_terms"
    | "delivery_terms"
    | "returns_policy"
    | "general";
  version: string;
  summary: string;
  content_markdown: string;
}

export const DEFAULT_COOKIES_DOC: CanonicalLegalDoc = {
  slug: "cookies",
  title: "Política de Cookies, Rastreamento de Terceiros e Consent Mode v2",
  category: "cookies",
  version: "4.0",
  summary:
    "Detalha cookies essenciais de sessão, preferências e tecnologias de medição/rastreamento de terceiros (GA4, GTM, Meta Pixel, TikTok Pixel), além do funcionamento do consentimento LGPD.",
  content_markdown: `## 1. O que são Cookies e Armazenamento Local
Cookies e chaves de \`localStorage\` são pequenos registros mantidos no navegador para autenticar sua sessão, preservar preferências e, somente mediante consentimento, medir audiência e desempenho de campanhas.

## 2. Cookies Estritamente Necessários (Sem Consentimento Prévio)
- **Sessão e Autenticação PKCE (\`waesy-auth-token*\`, \`waesy-auth-token-code-verifier\`):** mantêm o login seguro em \`waesy.com.br\` e subdomínios oficiais (\`Domain=.waesy.com.br\`, \`SameSite=Lax\`, \`Secure\` em HTTPS).
- **Contexto Operacional (\`waesy_active_context\`, \`waesy_active_tenant\`, \`waesy_store_id\`):** definem o workspace ativo selecionado pelo usuário autenticado (host-only).
- **Carrinho Convidado (\`waesy_guest_session\`):** preserva itens antes do login.
- **Registro de Consentimento (\`waesy_cookie_consent\`):** memoriza sua escolha sobre cookies não essenciais.

## 3. Rastreamento e Tags de Terceiros (Somente com Consentimento)
Lojas individuais podem habilitar tags de medição e publicidade. Enquanto não houver aceite explícito em \`waesy_cookie_consent\`, o **Google Consent Mode v2** inicia com todos os sinais em **\`denied\`** (\`ad_user_data\`, \`ad_personalization\`, \`ad_storage\`, \`analytics_storage\`):
- **Google Analytics 4 (\`gtag.js\`):** medição agregada de visitas e eventos de vitrine.
- **Google Tag Manager (GTM):** gerenciamento de tags configuradas pela loja (IDs validados por regex estrita).
- **Google Data Manager API v1 (offline):** eventos enviados apenas quando configurados pela loja e com \`consentGranted\` explícito.
- **Meta Pixel / CAPI e TikTok Pixel:** mensuração de campanhas ativadas pela própria loja.

## 4. Como Gerenciar ou Revogar
Você pode limpar cookies e \`localStorage\` diretamente nas configurações do navegador, recusar tags não essenciais ou revogar permissões Google em **https://myaccount.google.com/permissions**.`,
};

export const DEFAULT_ISENCAO_DOC: CanonicalLegalDoc = {
  slug: "isencao",
  title: "Isenção de Responsabilidade e Limitações de Serviços de Terceiros",
  category: "disclaimer",
  version: "4.0",
  summary:
    "Esclarece limites de responsabilidade em negociações diretas, APIs externas (Google, Meta, gateways), turismo parceiro e respostas geradas por IA.",
  content_markdown: `## 1. Negociações entre Usuários e Estabelecimentos
A Waesy fornece infraestrutura tecnológica para vitrines, classificados, atendimento e gestão comercial. Salvo quando expressamente indicado, a Waesy não fabrica, revende nem entrega os produtos ou pacotes anunciados por lojas, prestadores ou agências terceiras.

## 2. Serviços e APIs de Terceiros (Google, Meta e Provedores)
Integrações opcionais com **Google** (Login Social, Google Ads, Data Manager), **Meta**, **TikTok**, gateways de pagamento, provedores de mapa e operadoras turísticas dependem da disponibilidade, políticas e alterações técnicas desses terceiros. A Waesy não garante funcionamento ininterrupto caso um terceiro altere escopos, cotas, versões de API ou suspenda contas externas.

## 3. Conteúdo Gerado por Inteligência Artificial
Textos, análises, resumos, sugestões comerciais e artefatos gerados por IA possuem caráter exclusivamente auxiliar, podendo conter imprecisões. Nenhuma decisão financeira, fiscal, trabalhista, jurídica, médica ou de reserva deve ser tomada sem revisão humana qualificada.

## 4. Ambientes de Teste e Homologação
Funcionalidades rotuladas como teste/homologação (incluindo OAuth *Testing* e contas de teste de anúncios) não constituem oferta comercial definitiva e não devem receber dados pessoais reais de clientes.

## 5. Limitações de Garantia e Canal de Suporte
Dúvidas sobre transações específicas devem ser tratadas primeiramente com a loja/agência emissora e, quando necessário, via suporte oficial (\`/contato\`).`,
};

export const DEFAULT_USO_IA_DOC: CanonicalLegalDoc = {
  slug: "uso-de-ia",
  title: "Política de Uso de Inteligência Artificial, Biometria e Dados de Teste",
  category: "general",
  version: "4.0",
  summary:
    "Regras transparentes sobre provedores externos de IA (Gemini, Groq, OpenRouter), privacidade de prompts em Free Tier vs Paid Tier, não uso de dados Google para treinamento e dados sintéticos de teste.",
  content_markdown: `## 1. Provedores de IA e Isolamento de Chaves
Os recursos de IA do ecossistema utilizam provedores configurados no servidor (como **Google Gemini**, **Groq**, **OpenRouter** e **OpenAI**), com chaves armazenadas cifradas em repouso (**AES-256-GCM**) em \`api_key_pools\` ou \`secret_vault\`. Chaves de API de servidor nunca são expostas ao bundle público do navegador e são enviadas via header HTTP seguro (\`x-goog-api-key\`).

## 2. Privacidade: Free Tier vs Paid Tier (LGPD)
- Nos termos oficiais da Google Gemini API, o **nível gratuito (Free Tier)** pode utilizar prompts/entradas para melhorar produtos do Google — portanto, **não deve ser utilizado para dados pessoais reais de clientes (CRM, WhatsApp, contratos ou documentos)**.
- Em produção com dados pessoais, deve-se utilizar **plano pago (Paid Tier)** com garantias contratuais adequadas e controle de orçamento.

## 3. Vedação de Treinamento com Dados de APIs Google
Dados recebidos via **Login com Google** ou **Google Ads API** não são vendidos nem utilizados para treinar modelos generalizados de inteligência artificial, respeitando a política de **Uso Limitado (*Limited Use*)** do Google.

## 4. Biometria e Reconhecimento de Documentos
Qualquer leitura automatizada de documentos ou mídia (OCR/transcrição) ocorre exclusivamente para apoiar a operação solicitada pelo usuário autenticado e exige conferência humana.

## 5. Política de Dados de Teste e Homologação
Testes manuais e automatizados em contas *Testing* / *Test Access* (Google OAuth, Google Ads, webhooks e IA) devem usar apenas **dados sintéticos/fictícios**, e-mails de teste autorizados e chaves restritas.`,
};

export const DEFAULT_LOJISTAS_DOC: CanonicalLegalDoc = {
  slug: "lojistas",
  title: "Termos para Lojistas, Agências e Uso de Anúncios/Pixels",
  category: "seller_terms",
  version: "4.0",
  summary:
    "Obrigações comerciais, fiscais e de privacidade para lojas e agências que usam o Workspace Waesy, Google Ads, Data Manager v1, GA4, GTM e Meta Ads.",
  content_markdown: `## 1. Cadastro, Titularidade e Isolamento
Cada empresa (loja ou agência, como no módulo Turis) opera em tenant isolado via Row-Level Security (RLS) no PostgreSQL. Apenas usuários autorizados em \`workspace_members\` (ou com vínculo validado pelo servidor) podem acessar o Workspace.

## 2. Uso de Google Ads, Data Manager v1 e Tags Próprias
- A loja que conectar sua conta **Google Ads** (\`adwords\`) ou ativar **GA4**, **GTM**, **Meta Pixel** ou **TikTok Pixel** atua como controladora dos dados de seus clientes para fins de marketing.
- É obrigatório respeitar o **Consent Mode v2** e a LGPD: a loja somente deve disparar conversões offline com \`consentGranted = true\` quando houver base legal e consentimento válido do titular.
- A desconexão/exclusão de credenciais pode ser solicitada ao suporte/DPO e o acesso Google pode ser revogado em **https://myaccount.google.com/permissions**.

## 3. Responsabilidades Fiscais, Consumeristas e de Conteúdo
A loja responde pela veracidade das ofertas, preços, disponibilidade, emissão de notas fiscais, prazos de entrega, trocas/devoluções e conformidade regulatória (incluindo CADASTUR para agências de turismo).

## 4. Segurança e Credenciais
Credenciais de APIs próprias (BYOK) inseridas pela loja são cifradas em repouso (AES-256-GCM). É proibido inserir chaves de servidor com prefixo público \`VITE_\` ou compartilhar acessos administrativos entre pessoas não autorizadas.`,
};

export const DEFAULT_ENTREGADORES_DOC: CanonicalLegalDoc = {
  slug: "entregadores",
  title: "Termos para Entregadores e Condutores Parceiros",
  category: "delivery_terms",
  version: "4.0",
  summary:
    "Condições operacionais, taxa fixa, geolocalização e regras de espera para entregadores e motoristas parceiros no ecossistema Waesy Go.",
  content_markdown: `## 1. Relação Operacional e Taxa Fixa
Entregadores e condutores parceiros atuam com autonomia na definição e aceitação de corridas e fretes, sujeitos às condições transparentes da plataforma (taxa fixa operacional por corrida finalizada, sem comissões percentuais ocultas sobre o frete).

## 2. Geolocalização e Segurança
O aplicativo coleta coordenadas GPS mediante permissão do dispositivo exclusivamente para cálculo de rotas, atribuição de chamadas próximas e comprovação operacional de chegada ao ponto de coleta e entrega.

## 3. Tolerância de Espera e Cancelamentos
A tolerância padrão de espera após chegada confirmada no ponto de coleta é de **3 (três) minutos**. Em caso de não comparecimento após esse prazo, o cancelamento segue as regras registradas na corrida.

## 4. Privacidade e Direitos
O parceiro possui os direitos previstos no Art. 18 da LGPD, podendo consultar a Política de Privacidade (\`/privacidade\`) e acionar o canal **dpo@usewaesy.com** ou \`/contato\`.`,
};

export const DEFAULT_POLICIES_BY_SLUG: Record<string, CanonicalLegalDoc> = {
  cookies: DEFAULT_COOKIES_DOC,
  isencao: DEFAULT_ISENCAO_DOC,
  "uso-de-ia": DEFAULT_USO_IA_DOC,
  lojistas: DEFAULT_LOJISTAS_DOC,
  entregadores: DEFAULT_ENTREGADORES_DOC,
};
