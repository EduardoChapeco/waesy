# SPEC — Unificação de Editores de Orçamentos, Faturas, Contratos e Propostas

## 1. Inventário de Editores Existentes (Zero Duplicação)

| Editor / Builder | Rota | Shell / Primitivos Reutilizados | Lacuna Identificada |
| :--- | :--- | :--- | :--- |
| Studio de Orçamentos | `workspace.orcamentos.$id.editor.tsx` | `WaesyStudioShell`, `WaesyDocumentEditor`, `DocumentExportMenu` | Só permitia item manual; não reutilizava `MasterCatalogSearchDialog` nem `ServiceSearchDialog`; sem link rápido para **Faturas** ou **Builder Visual** |
| Novo Orçamento (Multi-nicho) | `workspace.orcamentos.novo.tsx` | `MasterCatalogSearchDialog`, `ServiceSearchDialog`, `WaesyDocumentEditor` | Wizard completo (3.172 linhas) já com catálogo, serviços e modo TravelOS |
| Studio de Propostas (Turismo) | `workspace.turismo.propostas.$id.tsx` | Templates visuais, PDF/PNG, WhatsApp, PIN SHA-256 | Específico de turismo; agora com **Excluir Seleção** + `ConfirmDeleteByWordDialog` |
| Studio de Contratos | `workspace.contratos.$id.editor.tsx` | `WaesyStudioShell`, `WaesyDocumentEditor` | Integrado via `compileContractFromQuote` |
| OmniBuilder Visual | `workspace.builder.$documentId.editor.tsx` | `OmniEditor` (blocos visuais) | Pode ser conectado como camada visual para orçamentos/faturas de alto valor |
| Faturas Comerciais | `workspace.financeiro.faturas.tsx` | `commercial-invoices.functions.ts` | Recebe conversão direta de orçamentos aprovados |

## 2. Estratégia de Refatoração (Reuso Sem Quebra)
1. **Conectar os pickers existentes** (`MasterCatalogSearchDialog` e `ServiceSearchDialog`) dentro de `workspace.orcamentos.$id.editor.tsx` — zero componente duplicado.
2. **Exibir resumo financeiro inline** (Subtotal, Descontos, Total) também logo abaixo da grade de itens no canvas principal (não apenas na barra lateral).
3. **Atalho para Faturas / Builder**: botão rápido **Faturas** (`/workspace/financeiro/faturas`) e **Builder Visual** (`/workspace/builder`) no cabeçalho do studio.
4. **Próxima etapa modular**: extrair `QuoteItemsEditableTable` de `workspace.orcamentos.$id.editor.tsx` para ser compartilhado entre Orçamentos, Faturas (`commercial-invoices`) e Contratos.
