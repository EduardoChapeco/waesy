# SPEC-20261122 — Onboarding Unificado em 5 Etapas, Moodboard Multimodal, Viabilidade IBGE & Governança Zero-Trust de Planos

## 1. Requisitos (Sintaxe EARS)
1. **Unificação de Rotas (`/criar-negocio` & `/onboarding/empresa`):**
   - *WHEN* um usuário autenticado acessa `/criar-negocio`, `/criar-negocio/avancado` ou `/onboarding/empresa`, *THE SYSTEM SHALL* renderizar uma única experiência guiada em 5 etapas visuais (`FastCompanyOnboarding`), iniciando na Etapa 1.
   - *WHEN* um visitante não autenticado acessa `/onboarding/empresa`, *THE SYSTEM SHALL* apresentar o Passo 0 (Titular Legal / CPF Mod11 / Maioridade 18+) integrado ao mesmo fluxo e avançar diretamente à Etapa 1 após `ensureEnterpriseTitularSessionFn`.
2. **Etapa 1 — Identificação & Localização Real:**
   - *WHEN* o usuário informa um CNPJ válido, *THE SYSTEM SHALL* consultar `lookupCnpj`, preencher Razão Social, Nome Fantasia, endereço e mapear o CNAE para um segmento real de mercado (`UNIFIED_NICHE_SPECS` / `QUICK_CATEGORIES`), jamais usando nomes internos como `Waesy Pro` ou `Waesy Talk`.
   - *WHEN* o usuário informa CEP ou arrasta o pin no mapa MapLibre (`OnboardingMapPicker`), *THE SYSTEM SHALL* sincronizar coordenadas e endereço + ponto de referência.
3. **Etapa 2 — Presença Digital, Concorrentes & Moodboard Visual:**
   - *WHEN* o usuário informa site e/ou `@instagram` e aciona importação, *THE SYSTEM SHALL* executar extração real via `magic-onboarding.functions.ts` / `onboarding-pipeline.server.ts` (Steel `"Steel-Api-Key"`, Firecrawl `onlyMainContent: false`, prints no Storage, `Promise.allSettled`).
   - *WHEN* o usuário cadastra até 3 concorrentes/referências ou envia prints/fotos no Moodboard, *THE SYSTEM SHALL* permitir análise multimodal (`analyzeOnboardingMoodboardFn`) para sugerir paleta, tipografia, estilo e tom de voz.
4. **Etapa 3 — Briefing Estratégico & Viabilidade Local:**
   - *WHEN* o usuário entra na Etapa 3 com cidade/UF e nicho definidos, *THE SYSTEM SHALL* exibir questionário adaptado ao nicho (tamanho da equipe, faixa de volume/faturamento, prioridades no Waesy, público-alvo, ticket médio, diferenciais, gargalo) e executar estudo real de viabilidade local (`getOnboardingViabilityPreviewFn` via IBGE Censo 2022 + diretório local + concorrentes informados).
5. **Etapa 4 — Brand Kit, Ofertas & Mockup Ao Vivo (`390px` / `1280px`):**
   - *THE SYSTEM SHALL* exibir editor visual silencioso de Brand Kit (logo, capa, paleta, tipografia, tom de voz), ofertas selecionáveis e `LiveCompanyPreview` em escala real `390px` (Mobile) e `1280px` (Desktop) alternando entre **App Oficial**, **Bio Link Rápido** e **Vitrine Marketplace** sem cabeçalho triplo.
6. **Etapa 5 — Governança Zero-Trust de Planos (`Free` vs Pagos) & Checkout:**
   - *THE SYSTEM SHALL* exibir os 4 planos oficiais de `STORE_PLANS` (`free`, `starter`, `professional`, `enterprise`) com limites reais e módulos aplicáveis ao nicho.
   - *WHEN* o usuário escolhe o plano `free`, *THE SYSTEM SHALL* criar a organização (`organizations` sem coluna `cnpj`) e a loja com `plan_tier = "free"`, `subscription_tier = "free"`, `enabled_modules = []`, `vertical_sku = null`, aplicando `maxStaffUsers: 1`, `allowsCustomDomain: false` e bloqueio de módulos pagos sem bypass no Workspace e BFF.
   - *WHEN* o usuário escolhe plano pago (`starter`, `professional`, `enterprise`), *THE SYSTEM SHALL* criar cobrança real via `platform_invoices` + gateway (`payment-gateway.server.ts` Pix/Cartão) — ou trial somente se habilitado pelo Admin Master — mantendo `subscription_tier = "free"` e `enabled_modules = []` até confirmação válida do pagamento.
7. **Persistência Canônica & Pós-Cadastro:**
   - *WHEN* o cadastro conclui, *THE SYSTEM SHALL* persistir em `briefings`, `brand_dna_profiles`, `brand_kits`, `store_business_model_canvas` e `market_competitors`, e redirecionar para `/workspace/onboarding` exibindo exclusivamente o checklist do nicho real (`niche-ssot.ts`) com `targetRoute` válidos (`?tab=checkout`, `?tab=contato`, `?tab=politicas`).

## 2. Escopo de Arquivos
- `src/lib/architecture/module-plan-governance.ts`
- `src/lib/multi-brand-engine.ts`
- `src/components/workspace/workspace-shell.tsx`
- `src/services/custom-domains.functions.ts`
- `src/services/company-mvp.functions.ts`
- `src/services/enterprise-onboarding.functions.ts`
- `src/components/onboarding/live-company-preview.tsx`
- `src/components/onboarding/fast-company-onboarding.tsx`
- `src/routes/onboarding.empresa.tsx`
- `src/routes/_store.criar-negocio.tsx`
- `src/routes/_store.criar-negocio.avancado.tsx`
- `src/services/unified-onboarding-5steps.test.ts`

## 3. Critérios de Aceite & Gates
- `node scripts/design-lint.mjs --ratchet`: `0` violações (Exit Code 0).
- `tsc --noEmit`: `0` erros (Exit Code 0).
- `vitest run`: 100% aprovação nas suítes de onboarding, governança de planos e nichos (Exit Code 0).
- `npm.cmd run build`: Exit Code 0.
