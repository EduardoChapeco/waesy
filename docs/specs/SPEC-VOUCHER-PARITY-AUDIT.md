# SPEC-VOUCHER-PARITY-AUDIT

## 1. Matriz de Paridade (Fase 1)
| Capacidade | Legado | Studio Propostas | Novo Voucher Studio (Antes) | Classificação |
| :--- | :---: | :---: | :---: | :--- |
| Isolamento Standalone (`/voucher/$token`) | Ausente | Sim | Sim (`app-shell.tsx`) | `[SUPERADO]` |
| Isolamento Imersivo (`/vouchers/$id`) | Ausente | Sim | Sim (`workspace.tsx`) | `[SUPERADO]` |
| Painel Editor à Direita + Canvas Centralizado | Esquerda | Esquerda | Direita (`$id.tsx`) | `[SUPERADO]` |
| Auto-save Debounce + `beforeunload` + `flushPendingSaves` | Não | Sim | Ausente | `[AUSENTE]` |
| `forceLoadElementImages` antes de PDF/PNG | Não | Sim | Ausente | `[AUSENTE]` |
| `DocumentExportMenu` (PDF/PNG/HTML/MD/Print) | Sim | Sim | Ausente | `[AUSENTE]` |
| Mensagem WhatsApp Formatada + Modal/Preview | Sim | Sim | Parcial (link simples) | `[PARCIAL]` |
| `general_locator`, `terminal`, `gate`, `seat`, `class` | Sim | Sim | Parcial | `[PARCIAL]` |
| Endereço/Telefone Hotel, Motorista/Veículo Transfer, Foto Passeio | Sim | Sim | Parcial | `[PARCIAL]` |
| `FlightRouteMap` na Página Web | Não | Sim | Ausente | `[AUSENTE]` |
| CRUD de Regras/Orientações (`rules`) + `hidden_sections` | Não | Sim | Ausente | `[AUSENTE]` |
| `FONT_PRESET_OPTIONS`, `CANVAS_BG_PRESETS`, `a4-landscape` | Não | Sim | Parcial | `[PARCIAL]` |

## 2. Requisitos EARS (Fase 2)
- **REQ-01 (Auto-save & Exportação Fiel):** WHEN the staff user edits any field in `/workspace/turismo/vouchers/$id`, THE Studio SHALL auto-save with debounce (800ms), warn on `beforeunload` if unsaved, flush pending saves and run `forceLoadElementImages` before PDF/PNG/DocumentExportMenu exports.
- **REQ-02 (Zero Perda de Campos do Legado):** THE `VoucherSidebarEditor`, `VoucherWebShowcase` and `VoucherCanvasRenderer` SHALL support `general_locator`, flight `terminal`/`gate`/`seat`/`class`, hotel `address`/`phone`, transfer `driverName`/`driverPhone`/`vehicleType`/`confirmationCode`, and tour `photo_url`.
- **REQ-03 (Paridade Editorial com Studio de Propostas):** THE `VoucherSidebarEditor` SHALL provide CRUD for traveler `rules`, toggleable `hidden_sections` (including `flight_route_map`, `gallery`, `itinerary`, `rules`, `emergency`), `FONT_PRESET_OPTIONS`, `CANVAS_BG_PRESETS`, and `canvas_format` (`a4-portrait`, `a4-landscape`, `story-916`).
- **REQ-04 (Mapa Aéreo & WhatsApp Formatado):** WHEN flights with IATA origin/destination exist and `flight_route_map` is not hidden, THE `VoucherWebShowcase` SHALL render `FlightRouteMap`. THE Studio toolbar SHALL provide `DocumentExportMenu` and a formatted WhatsApp message generator/copy/send action.
