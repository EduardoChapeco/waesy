-- ============================================================================
-- Waesy — Atualização dos 7 Documentos Legais Canônicos (v4.0)
-- Alinhamento factual com Google OAuth (OpenID), Google Ads API (v26 / adwords),
-- Google Data Manager API v1 (Consent Mode v2), Limited Use, Cookies/Pixels
-- de Terceiros, Uso de IA (Free vs Paid Tier) e Dados Sintéticos de Teste.
-- Idempotente: NÃO aplica nada destrutivo; apenas upsert em legal_documents.
-- Revisar juridicamente e validar caixa dpo@usewaesy.com antes da publicação.
-- ============================================================================

BEGIN;

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'termos',
  'Termos Gerais de Uso e Condições de Serviço',
  'platform_terms',
  '4.0',
  true,
  true,
  'Contrato de prestação de serviços tecnológicos e regras operacionais do ecossistema Waesy, abrangendo varejo, logística, turismo (Turis), integrações Google/Meta, rastreamento de terceiros, uso de IA, dados de teste e isenções de responsabilidade.',
  $md_termos$## 1. Aceitação e Natureza Jurídica
Ao acessar, criar conta ou utilizar qualquer funcionalidade do ecossistema Waesy ("Plataforma"), em `waesy.com.br` e subdomínios oficiais (incluindo `turis.waesy.com.br`), você declara aceitar estes Termos de Uso, a Política de Privacidade (`/privacidade`), a Política de Cookies (`/politicas/cookies`) e a Isenção de Responsabilidade (`/politicas/isencao`).

## 2. Acesso à Plataforma e Níveis de Credenciais
- **Usuários Civis / Consumidores:** acesso a vitrines públicas, compras, fretes, reservas turísticas e comunidade.
- **Negócios & Lojistas Parceiros:** operação de vitrines digitais, PDV, pedidos, CRM, campanhas e faturamento em workspace isolado.
- **Operadores de Logística e Condutores Parceiros:** prestação de serviços de coleta, despacho e frete urbano.
- **Agências de Turismo Parceiras:** empresas credenciadas junto ao CADASTUR que intermediam pacotes, aéreos, hospedagens e excursões no módulo Turis.

## 3. Integrações de Terceiros, APIs Google e Rastreamento
- O usuário ou empresa pode conectar opcionalmente serviços de terceiros (como **Login com Google**, **Google Ads**, **Google Data Manager**, **Meta Ads**, **GA4**, **GTM** e **TikTok Pixel**), sujeitando-se também aos termos e políticas de cada provedor.
- A Waesy utiliza os dados obtidos via APIs do Google estritamente para as finalidades solicitadas pelo titular/empresa e em observância à **Google API Services User Data Policy** (incluindo *Limited Use*).
- O titular pode revogar integrações Google a qualquer momento em **https://myaccount.google.com/permissions**.
- Cada loja que ativar pixels, tags ou envio de conversões offline é responsável por coletar e respeitar o consentimento legal de seus visitantes (LGPD).

## 4. Inteligência Artificial e Ambientes de Teste
- Recursos assistidos por IA têm caráter auxiliar e exigem revisão humana. Consulte `/politicas/uso-de-ia`.
- Contas e fluxos em homologação ou modo de teste (incluindo OAuth *Testing* e Google Ads *Test Access*) devem utilizar exclusivamente dados fictícios/sintéticos.

## 5. Isenção de Responsabilidade e Foro
A Waesy não é parte nas negociações comerciais diretas entre consumidores e estabelecimentos/agências terceiros (ver `/politicas/isencao`). Estes Termos são regidos pelas leis do Brasil, foro de São Miguel do Oeste/SC, salvo foro protetivo do consumidor.$md_termos$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'privacidade',
  'Política de Privacidade, LGPD e Uso de Dados de APIs Google',
  'privacy_lgpd',
  '4.0',
  true,
  true,
  'Diretrizes transparentes de acesso, uso, armazenamento, compartilhamento, retenção e exclusão de dados pessoais, cookies, rastreamento de terceiros, dados de teste e integrações Google (OAuth, Ads e Data Manager), conforme a LGPD.',
  $md_priv$## 1. Compromisso com a Privacidade e Princípio Zero-Trust
A Waesy (`waesy.com.br` e subdomínios oficiais como `turis.waesy.com.br`) trata apenas os dados necessários para prestação dos serviços, segurança operacional e cumprimento legal (Lei nº 13.709/2018 — LGPD).

## 2. Integrações com Serviços e APIs do Google
### 2.1 Login com Google (Autenticação Social — OpenID)
- **Dados acessados:** identificador único da conta Google, e-mail, verificação de e-mail, nome completo e URL de foto de perfil (via Supabase Auth, fluxo PKCE).
- **Uso e armazenamento:** autenticação, manutenção de sessão (`SameSite=Lax`, `Secure`, `.waesy.com.br`), exibição de perfil e auditoria de login.
- **Compartilhamento:** não são vendidos nem usados para anúncios; processados apenas por **Supabase** e **Cloudflare**.

### 2.2 Google Ads OAuth 2.0 (`https://www.googleapis.com/auth/adwords`)
- **Dados acessados:** contas acessíveis (`listAccessibleCustomers`), campanhas e métricas agregadas (custo, impressões, cliques, CTR, CPC médio, conversões, parcela perdida por orçamento).
- **Uso e armazenamento:** gestão e exibição de métricas no workspace isolado da loja (`store_id`). Tokens de acesso e *refresh tokens* são cifrados em repouso (**AES-256-GCM**) em `store_ad_accounts`.

### 2.3 Google Data Manager API v1 (Conversões Offline)
- Envia identificador de transação, valor/moeda, e-mail/telefone em **hash SHA-256** e click IDs (`gclid`, `gbraid`, `wbraid`) **quando configurados pela loja e com respeito ao sinal `consentGranted`** (`DENIED` por padrão quando ausente).

### 2.4 Uso Limitado (*Limited Use*) e Revogação
O uso e a transferência de informações recebidas das APIs do Google seguem a **Google API Services User Data Policy**, incluindo os requisitos de **Limited Use**. A Waesy não vende dados Google, não os usa para anúncios direcionados a terceiros e não os usa para treinar modelos generalizados de IA. Revogação a qualquer momento em **https://myaccount.google.com/permissions**.

## 3. Rastreamento de Terceiros e Cookies
Vitrines podem ativar GA4, GTM, Meta Pixel ou TikTok Pixel. Enquanto `waesy_cookie_consent` não registrar aceite, o Consent Mode v2 mantém todos os sinais em `denied`. Consulte `/politicas/cookies`.

## 4. IA e Dados de Teste
Planos gratuitos de provedores de IA (ex.: Gemini Free Tier) não devem receber dados pessoais reais de clientes. Contas de teste (*OAuth Testing* / *Google Ads Test Access*) devem usar exclusivamente dados sintéticos/fictícios.

## 5. Subprocessadores, Direitos do Titular e DPO
Subprocessadores de infraestrutura: **Supabase** (banco/Auth) e **Cloudflare** (hospedagem/CDN/Workers). Solicitações LGPD (Art. 18) e exclusão de dados pelo canal **dpo@usewaesy.com** ou `/contato`.$md_priv$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'cookies',
  'Política de Cookies, Rastreamento de Terceiros e Consent Mode v2',
  'cookies',
  '4.0',
  true,
  false,
  'Cookies essenciais, preferências e tags de terceiros (GA4, GTM, Meta Pixel, TikTok Pixel) sob Consent Mode v2.',
  $md_cookies$## 1. Cookies Estritamente Necessários
- `waesy-auth-token*` e `waesy-auth-token-code-verifier` (sessão PKCE `.waesy.com.br`, `SameSite=Lax`, `Secure`).
- `waesy_active_context`, `waesy_active_tenant`, `waesy_store_id` (contexto do workspace, host-only).
- `waesy_guest_session` (carrinho visitante) e `waesy_cookie_consent` (escolha de cookies).

## 2. Tags e Rastreamento de Terceiros (Mediante Consentimento)
Por padrão, até aceite em `waesy_cookie_consent`, o Consent Mode v2 envia `ad_user_data`, `ad_personalization`, `ad_storage` e `analytics_storage` como **`denied`**. Tags opcionais por loja: GA4 (`gtag.js`), GTM, Google Data Manager API v1, Meta Pixel/CAPI e TikTok Pixel.

## 3. Gerenciamento e Revogação
Limpe cookies no navegador ou revogue permissões Google em **https://myaccount.google.com/permissions**.$md_cookies$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'isencao',
  'Isenção de Responsabilidade e Limitações de Serviços de Terceiros',
  'disclaimer',
  '4.0',
  true,
  false,
  'Limites de responsabilidade em negociações diretas, APIs externas (Google, Meta, gateways), turismo parceiro e respostas de IA.',
  $md_isencao$## 1. Negociações entre Usuários e Estabelecimentos
A Waesy provê infraestrutura tecnológica e não é parte direta nas vendas ou reservas de terceiros.

## 2. APIs e Provedores Externos
Integrações opcionais com Google, Meta, TikTok, bancos e operadoras dependem da disponibilidade e políticas desses terceiros.

## 3. Inteligência Artificial e Ambientes de Teste
Saídas de IA exigem revisão humana. Ambientes de teste/homologação usam apenas dados sintéticos e não constituem oferta definitiva.$md_isencao$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'uso-de-ia',
  'Política de Uso de Inteligência Artificial, Biometria e Dados de Teste',
  'general',
  '4.0',
  true,
  false,
  'Regras transparentes sobre provedores de IA (Gemini, Groq, OpenRouter), Free Tier vs Paid Tier (LGPD), Limited Use e dados sintéticos de teste.',
  $md_ia$## 1. Segurança de Chaves e Provedores
Chaves de IA são mantidas cifradas em repouso (AES-256-GCM) no servidor e enviadas via header HTTP (`x-goog-api-key`), nunca em query string nem com prefixo público `VITE_`.

## 2. Free Tier vs Paid Tier (LGPD)
No Free Tier do Google Gemini, inputs podem ser usados pelo Google para melhorar produtos; dados reais de clientes devem usar apenas planos pagos com garantia contratual adequada.

## 3. Vedação de Treinamento com Dados Google & Dados de Teste
Dados de APIs Google (Login/Ads) não são usados para treinar modelos generalizados de IA. Testes em *OAuth Testing* e *Google Ads Test Access* utilizam exclusivamente dados fictícios/sintéticos.$md_ia$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'lojistas',
  'Termos para Lojistas, Agências e Uso de Anúncios/Pixels',
  'seller_terms',
  '4.0',
  true,
  false,
  'Obrigações comerciais, fiscais, Consent Mode v2, Google Ads e BYOK para lojas e agências parceiras.',
  $md_lojistas$## 1. Workspace Isolado e Responsabilidades
Cada loja opera isolada via RLS. A empresa responde por ofertas, preços, emissão fiscal, atendimento e conformidade regulatória (incluindo CADASTUR no módulo Turis).

## 2. Google Ads, Data Manager v1 e Rastreamento
Ao conectar Google Ads (`adwords`), GA4, GTM, Meta ou TikTok, a loja atua como controladora dos dados de seus clientes e deve disparar conversões offline (`consentGranted`) apenas com base legal/consentimento válido. Revogação Google em **https://myaccount.google.com/permissions**.

## 3. Credenciais BYOK
Chaves próprias são cifradas (AES-256-GCM) no servidor. É proibido usar prefixo público `VITE_` para segredos.$md_lojistas$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

INSERT INTO public.legal_documents (slug, title, category, version, is_published, is_mandatory, summary, content_markdown)
VALUES (
  'entregadores',
  'Termos para Entregadores e Condutores Parceiros',
  'delivery_terms',
  '4.0',
  true,
  false,
  'Condições operacionais, taxa fixa, geolocalização e direitos LGPD para parceiros Waesy Go.',
  $md_entregadores$## 1. Modelo Operacional
Parceiros atuam com autonomia sob taxa fixa transparente por corrida finalizada, sem comissões percentuais ocultas.

## 2. Geolocalização e Espera
Coordenadas GPS são coletadas apenas mediante permissão para roteamento e confirmação de coleta/entrega. Tolerância padrão de espera: 3 (três) minutos.

## 3. Privacidade
Direitos Art. 18 da LGPD via **dpo@usewaesy.com** ou `/contato` (`/privacidade`).$md_entregadores$
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  summary = EXCLUDED.summary,
  content_markdown = EXCLUDED.content_markdown,
  updated_at = timezone('utc'::text, now());

COMMIT;
