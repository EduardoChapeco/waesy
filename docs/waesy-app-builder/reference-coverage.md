# Reference Coverage Matrix — 82/82 Telas Únicas (Onda 15)

Todas as 82 referências únicas do `DOSSIE_APP_BUILDER_EXAUSTIVO_82_TELAS.md` (89 arquivos, 7 duplicatas SHA-256) estão rastreadas abaixo para o contrato/onda canônico correspondente no repositório Waesy. Zero marcas de terceiros em labels da UI; zero imagens ou dados fictícios importados.

| IDs | Capacidade Canônica | Onda | Contrato / Arquivo Real | Status |
|---|---|---|---|---|
| #01, #23 | Marketplace modular de capacidades / onboarding | 13, 14 | `studio-editor.schema.ts`, `ai-copilot.schema.ts` | `PASS` (contrato) |
| #02, #03, #04, #05, #06 | Comparação, carteira, extrato, KPIs, composição e privacidade | 10, 11 | `digital-pass.schema.ts`, `map-travel.schema.ts`, `toggle_privacy` | `PASS` (contrato) |
| #07, #42, #46, #50, #52, #54, #65, #71 | Header/Chrome, dock dividido, top/bottom toggle, vertical tabs | 6, 11, 13 | `app-document.schema.ts` (`social_cover_actions`, `search_vertical_tabs`, `split_pill_with_fab`) | `PASS` (contrato) |
| #08, #12, #14, #36, #43, #45, #53, #55, #57, #59 | Agenda com vagas, calendário com pontos, programas/desafios, on-demand | 8 | `programs.schema.ts`, `schedule_capacity_list`, `calendar_dots_view`, `programs_challenges_grid`, `on_demand_video_library` | `PASS` (contrato) |
| #09, #35, #37, #40, #47, #48 | 10 Design Packs multi-estilo (editorial, corporativo, dark luxury, playful/sticker, retro, organic, quick-commerce, streetwear, social, brutalist) | 4, 12, 13 | `design-packs.ts` (`passedAA: true` em 10/10) | `PASS` |
| #10, #11, #56 | Shell retematizável, plano 2 zonas, tipografia responsiva | 4, 8, 13 | `membership_pricing_cards`, `studio-editor.schema.ts` | `PASS` (contrato) |
| #13, #20, #29, #30, #33, #39, #41, #60, #68, #81, #82 | Studio minimalista, Mobile Tools, breakpoints, animações, repeater, atalhos | 1, 5, 13, 14 | `app-data-bindings.schema.ts`, `studio-editor.schema.ts`, `ai-copilot.schema.ts` | `PASS` (contrato) |
| #15, #27, #28, #34, #64, #66, #70, #80 | Discovery, canais tintados, benchmark real de preço, ofertas com validade | 6, 7 | `discovery-pricing.schema.ts`, `tinted_channel_rail`, `price_benchmark_meter`, `offer_ribbon_countdown` | `PASS` (contrato) |
| #16, #17, #18, #26, #32, #44, #58, #67, #76, #77, #78, #79 | Copiloto IA, checklist real, chat transacional, busca/ranking explicável | 10, 14 | `ai-copilot.schema.ts`, `map-travel.schema.ts`, `ai_prompt_bar_footer` | `PASS` (contrato) |
| #19, #24, #31, #61, #62, #63 | Quick-commerce, lista rápida, carrinho, parcelamento rádio, resumo expansível | 3, 9 | `quick-commerce.schema.ts`, `quick_shopping_list`, `installment_radio_list` | `PASS` (contrato) |
| #21, #49, #51, #72 | Botões 2 linhas, convite+QR, cupom copiável, instalação SMS/QR | 12 | `distribution.schema.ts`, `two_line_color_buttons`, `invite_code_qr_row`, `coupon_hero_copy`, `web_to_app_sms_qr` | `PASS` (contrato) |
| #22, #25, #38, #73 | Split-view lista+mapa, timeline, cotação com link, zona/rota real | 10 | `map-travel.schema.ts`, `map_split_results` | `PASS` (contrato) |
| #69, #74, #75 | Voucher/comprovante digital, passe QR+PIN 6 dígitos, autoatendimento | 11 | `digital-pass.schema.ts`, `qr_pin_pass_card` | `PASS` (contrato) |
| #29 dynamic-sections | Reuso 29/29 sem duplicar componentes | 5 | `dynamic-section-coverage.ts` | `PASS` |
| CMS Dinâmico | `cms_collections` ligado ao `AppDocument v2` | 2 | `cms-dataset.schema.ts`, `20270905000000_branded_app_cms_source.sql` | `PASS` |
| Formulários Polimórficos | `entity_form_bindings` com `FORCE RLS` e gate servidor | 3 | `entity-form-binding.schema.ts`, `20270906000000_entity_form_bindings_and_rls.sql` | `PASS` |

**Total rastreado:** `82/82` referências únicas.
**Nota:** Itens de UI/integração externa que dependem de credenciais de terceiros ou provedor (ex.: gateway SMS, mapa de demanda em tempo real, provedor de emissão de cartão/Pix em tempo real) estão modelados com contratos seguros e permanecem `BLOCKED` para ativação automática sem credencial/autorização real.
