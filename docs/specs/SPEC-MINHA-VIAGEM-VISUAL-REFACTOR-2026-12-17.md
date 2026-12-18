# SPEC-MINHA-VIAGEM-VISUAL-REFACTOR-2026-12-17 — Refatoração End-to-End Visual, Estrutural e de Integridade do Portal Minha Viagem

## 1. Diagnóstico Forense (Estado Anterior)
- **Monólito**: `src/routes/viajante.viagem.$id.tsx` concentrava 3.099 linhas misturando orquestração, normalização incompleta e UI estéril.
- **Defeito P0 (Datas / Fuso Horário)**: Uso de `new Date(trip.travel_start_date).toLocaleDateString("pt-BR")` deslocava datas `YYYY-MM-DD` em `-1 dia` no fuso `America/Sao_Paulo` (ex: `2027-06-07` exibido como `06/06/2027`), enquanto cards de hotel e parcelas exibiam ISO bruto (`2027-06-07`).
- **Defeito P0 (Voos Quebrados)**: Mapeamento ignorava `origin`/`destination`/`from`/`to` e fixava `direction || "ida"` sem usar `classifyVoucherFlights`, resultando em todos os trechos marcados como `Voo de Ida` com `Origem → Destino` e bagagem quebrada (`Mala de mão (kg)`).
- **Defeito P0 (Experiência Visual & Hierarquia)**: Cabeçalho sem identidade visual da agência, capa da viagem enterrada no meio do grid de resumo, ausência de contagem regressiva e painel de resumo rápido, abas horizontais cortadas (`Política...`) sem controles de navegação, e Containeritis (DL-31: cards com borda aninhados dentro de cards com borda) em praticamente todas as abas.
- **Defeito P1 (Consistência de Dados)**: `portal_tips` tratado ora como objeto ora como string; `trip.tours` duplicado duas vezes na aba Roteiro; ausência de mapa de rotas aéreas (`FlightRouteMap`) e lista de passageiros no Resumo.

## 2. Requisitos em Sintaxe EARS
- **REQ-01 (Normalização Canônica de Datas, Voos, Hotéis e Dicas):** WHEN `viajante.viagem.$id.tsx` carregar o dossiê da viagem, THE `traveler-portal-normalization.ts` SHALL formatar todas as datas civis via `formatDateOnlyBr` (sem shift de -1 dia), classificar voos em `ida`/`volta`/`trecho` via `classifyVoucherFlights`, resolver códigos IATA/cidades em qualquer schema (`origin`, `originIata`, `origin_iata`, `departure_airport`, `from`), formatar franquia de bagagem sem valores nulos/vazios e normalizar `portal_tips` (string ou objeto).
- **REQ-02 (Hero Editorial, Branding da Agência & Snapshot KPI):** WHEN o viajante abrir `/viajante/viagem/$id`, THE `TravelerTripHero` SHALL apresentar identidade da agência (logo + nome), capa visual real da viagem ou hospedagem (sem stock fake — B.33), contagem regressiva dinâmica para embarque, período formatado com contagem de noites, ações rápidas táteis (`h-11 min-h-11`) e barra de resumo de 4 indicadores (Datas, Hospedagem, Viajantes, Status/Localizador).
- **REQ-03 (Navegação Sticky Sem Cortes):** WHEN houver múltiplas abas visíveis conforme `portal_content.visibility`, THE `TravelerPortalNav` SHALL renderizar barra sticky com rótulos concisos, contadores contextuais, botões laterais de rolagem no desktop quando houver overflow e alvos de toque >= 44px (`h-11 min-h-11`) sem cortar palavras no meio.
- **REQ-04 (Resumo Visual de Alta Fidelidade & Zero Containeritis):** WHEN o viajante visualizar a aba Resumo, THE `TravelerOverviewTab` SHALL exibir passagens aéreas em formato cartão de embarque separadas por Ida/Volta com `FlightRouteMap`, vitrine de hospedagem com galeria e datas formatadas, lista de viajantes, traslados, passeios, orientações da agência, documentos oficiais e anamnese, respeitando estritamente DL-31 (uma única casca soberana por entidade).
- **REQ-05 (Modularização Completa de Todas as Abas):** THE sistema SHALL modularizar todas as abas do portal (`Vouchers`, `Vistos & Embarque`, `Guia de Embarque`, `Roteiro & Destino`, `Políticas`, `Financeiro`, `Grupo & Memórias`, `Assistente IA`, `Tickets & Emergência`) em `src/components/tourism/traveler/portal/`, eliminando duplicações (como passeios duplicados no roteiro) e elevando a clareza visual com stepper de embarque, barra de progresso financeiro e sugestões rápidas no Assistente IA.
- **REQ-06 (Preservação de Segurança Zero-Trust e Contratos BFF):** THE rota `src/routes/viajante.viagem.$id.tsx` SHALL preservar integralmente a barreira Zero-Trust, `<TripPortalLoadedView key={dossier.trip.id}`, o encaminhamento de `portalToken` em todas as mutações BFF e todos os testes de regressão existentes.

## 3. Arquivos no Escopo
- `src/lib/tourism/traveler-portal-normalization.ts` (novo)
- `src/components/tourism/traveler/portal/TravelerTripHero.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerPortalNav.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerOverviewTab.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerVouchersTab.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerVisasAndBoardingTab.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerItineraryTab.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerFinancialTab.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerCommunityAndCopilotTabs.tsx` (novo)
- `src/components/tourism/traveler/portal/TravelerEmergencyAndSupportTab.tsx` (novo)
- `src/routes/viajante.viagem.$id.tsx` (edição cirúrgica)
- `src/lib/tourism/traveler-portal-normalization.test.ts` (novo teste unitário)

## 4. Gates de Aceite
- `npm run typecheck` (Exit Code 0)
- `npm run build` (Exit Code 0)
- `npx vitest run src/lib/tourism/traveler-portal-normalization.test.ts src/services/__tests__/traveler-portal-dossier-regression.test.ts` (100% pass)
- `node scripts/design-lint.mjs --ratchet` (0 violações P0/P1)
