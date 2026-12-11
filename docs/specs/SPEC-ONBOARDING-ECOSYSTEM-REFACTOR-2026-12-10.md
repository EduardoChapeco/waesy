# SPEC-ONBOARDING-ECOSYSTEM-REFACTOR-2026-12-10

## 1. Diagnóstico da Auditoria E2E
Auditoria realizada em `fast-company-onboarding.tsx`, `onboarding-pipeline.server.ts`, `company-mvp.functions.ts`, `branded-app.functions.ts`, `admin-team.functions.ts`, `hr.functions.ts`, `payment.functions.ts` e `addresses.functions.ts`:

| Área | Estado Atual | Lacuna / Defeito Identificado |
| :--- | :--- | :--- |
| **Fase A (Extração Real)** | `resolveExtractionTargetUrl` e `captureWebEvidence` já normalizam `@instagram` e acionam Steel `/v1/scrape`. `AiLiveExtractionDisplay` filtra slots ativos. | Falta extração e propagação estruturada de **chaves Pix, formas de pagamento aceitas e horários** (`EARS-A04`) no resultado do pipeline para preenchimento automático no onboarding. |
| **Fase B (Filiais & Condomínio)** | `addresses.functions.ts` cobre apenas `user_addresses` (cliente final). Não existe tabela de filiais da loja nem modelo de salas/Salão-Parceiro. | Falta persistência de múltiplos endereços/filiais (`store_locations`), modo operacional `single` vs `condo_salon_partner`, salas (`store_rooms`), regras de split e regra econômica R$ 0,00 base para anfitrião de condomínio. |
| **Fase C (Equipe, RH & Magic Link)** | Onboarding coleta apenas `teamSize` textual. Não há cadastro de equipe, RH, comissões nem magic link de colaborador. | Falta criação de membros/RH (`employees` + `workspace_members`) contextualizada por nicho no onboarding e geração de **Magic Link criptográfico** (`staff_magic_links`) com TTL, uso único/revogável e escopo `store_id`/`role`. |
| **Fase D (Módulos, Canais & Pagamentos)** | Etapa 5 permite escolher apenas o tier (`free`/`starter`/`professional`/`enterprise`). | Falta seletor visual de módulos, bloco de conexão rápida de canais/OAuth (WhatsApp, Google, Instagram, E-mail) e configuração visual de formas de pagamento + Pix + Gateway persistidos em `manual_payment_methods` e `stores.settings`. |
| **Fase E (App Próprio & Propagação)** | `provisionDefaultBrandedAppForStore` cria `store_pwa_configs` e `store_page_sections` quando vazio. | Falta hidratação completa de `secondary_color`, `accent_color`, `typography` e `tagline` do `BrandKit`, além da regra Zero-Trust de R$ 0,00 base para Condomínio em `resolveOnboardingPlanProvisioning`. |
| **Fase F (UX/UI & Design Lint)** | `fast-company-onboarding.tsx` tem 2.905 linhas e apresenta `DL-31` (cartões com borda/fundo dentro do `<form>` com borda/fundo) e acúmulo de `p-4` no mobile. | Extrair subcomponentes modulares (`src/components/onboarding/sections/`), remover `DL-31` e acúmulo de padding lateral no mobile (`px-0 sm:px-4`), mantendo 0 violações no `design-lint`. |

---

## 2. Requisitos EARS & Invariantes

### Fase A — Extração Real
- **EARS-A01/A02/A03**: Manter normalização `@instagram` -> `https://www.instagram.com/<handle>/`, Steel `/v1/scrape` quando `isInstagram` ou conteúdo `< 200` chars, e exibição honesta apenas das fontes acionadas.
- **EARS-A04**: Quando a extração identificar chaves Pix, formas de pagamento, horários de atendimento ou contatos adicionais, retornar em `detected_payment_methods`, `detected_pix_key` e `detected_hours` para preenchimento automático com badge de origem real.

### Fase B — Múltiplos Endereços, Filiais & Condomínio / Salão-Parceiro
- **EARS-B01**: Criar tabela `store_locations` (`ENABLE + FORCE ROW LEVEL SECURITY`) para armazenar endereço principal (`is_primary = true`) e N unidades/filiais adicionais com CEP, coordenadas, horário e flags `accepts_pickup`/`accepts_delivery`.
- **EARS-B02**: Adicionar suporte a `operational_model` (`'single' | 'condo_salon_partner'`) e criar tabelas `store_rooms` e `condo_partner_rules` com `ENABLE + FORCE ROW LEVEL SECURITY` e isolamento por `is_store_staff(store_id)` / `is_platform_admin()`.
- **Invariante Econômico**: Quando `operational_model === 'condo_salon_partner'`, `resolveOnboardingPlanProvisioning` força assinatura base `R$ 0,00` para o anfitrião, cobrando/licenciando por profissional parceiro ativo.

### Fase C — Equipe, RH, Comissões & Magic Link
- **EARS-C01/C02**: Permitir adicionar membros no onboarding com papel contextualizado por nicho (`seller`, `partner_professional`, `cashier`, `attendant`, `courier`, `manager`), vínculo (`clt`, `pj`, `partner_salon`, `commissioned`, `freelancer`), salário base, comissão (%), sala vinculada e split Salão-Parceiro (%). Persistir em `employees` e `workspace_members`.
- **EARS-C03**: Criar tabela `staff_magic_links` (`ENABLE + FORCE ROW LEVEL SECURITY`) com token SHA-256 / criptográfico aleatório, `expires_at` (TTL), `max_uses` / `used_at`, `revoked_at`, `store_id` e `role` estritos. Expor BFF `generateStaffMagicLink`, `revokeStaffMagicLink` e `validateAndConsumeStaffMagicLink` com testes positivos, negativos (expirado, revogado, outra loja) e multi-tenant.

### Fase D — Módulos, Canais, OAuth & Pagamentos
- **EARS-D01**: Exibir seletor visual de módulos compatíveis com o nicho, diferenciando incluídos no plano vs add-ons.
- **EARS-D02**: Integrar status/ação rápida de canais (WhatsApp, Google OAuth, Instagram, E-mail) no onboarding sem exigir redigitação quando OAuth estiver conectado.
- **EARS-D03**: Permitir configurar formas de pagamento aceitas (Pix, Cartão Crédito/Débito, Boleto/Carnê, Link, Dinheiro, Split Salão-Parceiro), chave Pix e preferência de Gateway, persistindo em `manual_payment_methods`, `profiles.pix_settings` e `stores.settings.payment_preferences`.

### Fase E — App Próprio, Plano & Propagação
- **EARS-E01**: `provisionDefaultBrandedAppForStore` hidrata `theme_color`, `secondary_color`, `accent_color`, `typography` e `tagline` do `BrandKit` quando a loja ainda não customizou o App Studio, preservando 100% edições manuais posteriores.
- **EARS-E02/E03**: Sincronizar todas as tabelas e disparar `notifyOnboardingProgressUpdated`.

---

## 3. Escopo de Arquivos Autorizados
- **Novos Arquivos**:
  - `docs/specs/SPEC-ONBOARDING-ECOSYSTEM-REFACTOR-2026-12-10.md`
  - `supabase/migrations/20270804000000_onboarding_locations_rooms_condo_and_staff_magic_links.sql`
  - `src/services/staff-magic-link.functions.ts`
  - `src/services/staff-magic-link.test.ts`
  - `src/components/onboarding/sections/onboarding-locations-section.tsx`
  - `src/components/onboarding/sections/onboarding-team-condo-section.tsx`
  - `src/components/onboarding/sections/onboarding-channels-payments-section.tsx`
- **Arquivos Editados (Mutação Cirúrgica)**:
  - `src/services/onboarding-pipeline.server.ts`
  - `src/services/company-mvp.functions.ts`
  - `src/services/branded-app.functions.ts`
  - `src/components/onboarding/fast-company-onboarding.tsx`
  - `src/components/onboarding/fast-company-onboarding.test.ts`
  - `docs/design/DECISIONS.md`
