# SPEC-TOURISM-GROUPS-BUS2D-ECOSYSTEM

## 1. Objetivo
Refatorar ponta a ponta o ecossistema de Excursões, Grupos, Frota 2D, Reservas de Assentos, Isolamento de Vendedores (RBAC), Caixa/Fechamento Mensal, Vouchers/Portal do Passageiro ("Minha Viagem") e Unificação do Page Builder da Vitrine com o Studio de Propostas.

## 2. Requisitos em Sintaxe EARS

### 2.1 Frota 2D & Mapa Proporcional de Ônibus (Onda 1)
- **REQ-01 (Fidelidade 2D):** QUANDO um layout de veículo (`vehicle_layouts`) for vinculado a uma excursão (`travel_group_tours`), o sistema DEVE preservar o snapshot completo da matriz 2D (`r`, `c`, `deck`, `type`, `label`, `category`, `fee_cents`), incluindo elementos estruturais (`driver`, `guide`, `door`, `wc`, `stairs`, `aisle`, `frigobar`, `cafeteira`, `vip_room`, `hall`, `empty`) e configurações 2+1 (ex: Leito Total DD 43 lugares), 2+2 e 1+1.
- **REQ-02 (Presets Reais):** O Editor de Frota 2D (`/workspace/turismo/frota/$id`) DEVE oferecer presets prontos incluindo **Leito Total DD 43 Lugares (2+1)** (Piso Superior P-01..P-31 com Frigobar/Escada/Cafeteira e Piso Inferior Sala VIP/WC/Hall/P-32..P-43/Geladeira Elétrica), **DD 60 Semi-Leito** e **Executivo 46**.
- **REQ-03 (Taxa de Marcação de Assento):** QUANDO o gestor configurar `seat_selection_mode` como `paid` ou `paid_by_category`, o mapa 2D DEVE exibir o valor adicional da poltrona e somá-lo ao total do checkout (ou permitir marcação gratuita quando `free`).

### 2.2 Motor de Reserva Atômica, Lock 15min & Reserva Manual (Onda 2)
- **REQ-04 (Hold Atômico 15min):** QUANDO um cliente ou vendedor selecionar poltronas livres, o servidor DEVE executar reserva temporária atômica (`status = 'held'`, `hold_expires_at = now() + 15 min`) protegida por índice único parcial no Postgres, impedindo conflitos concorrentes.
- **REQ-05 (Expiração Automática):** SE o pagamento não for efetivado em até 15 minutos, o hold DEVE expirar automaticamente (`status = 'expired'`) e liberar a poltrona para outros compradores.
- **REQ-06 (Permissão Restrita por Pagamento):** QUANDO `require_payment_to_select_seat = true`, o cliente na vitrine só terá sua poltrona confirmada (`status = 'confirmed'`) e voucher liberado mediante pagamento aprovado (PIX/Cartão/Sinal); reservas sem pagamento permanecem em `held` até expirar.
- **REQ-07 (Reserva Manual pelo Vendedor):** Vendedores autenticados do tenant DEVEM poder registrar reservas manuais diretamente pelo Mapa 2D (informando passageiro, CPF/RG, telefone, embarque, forma de pagamento, valor pago e emissão imediata de voucher).

### 2.3 Isolamento de Vendedores / RBAC (Onda 3)
- **REQ-08 (Privacidade no Mapa):** QUANDO o usuário autenticado possuir papel de vendedor/agente (não gestor/owner/financeiro), poltronas reservadas por outros vendedores DEVEM aparecer estritamente como `Ocupada` sem expor nome, documento, telefone, e-mail ou valor do cliente de terceiros. O vendedor vê e gerencia apenas os seus próprios clientes.
- **REQ-09 (Ocultação de Custos e Financeiro da Agência):** Vendedores/agentes NÃO DEVEM visualizar abas de Orçamento/Custos da Viagem, Caixa da Viagem ou Fechamento Mensal da Agência; o bloqueio DEVE ser garantido tanto na UI quanto no BFF (`requireManager` / `requireFinance`).

### 2.4 Financeiro, Caixa & Fechamento Mensal por Viagem (Onda 4)
- **REQ-10 (Fluxo de Caixa):** TODA confirmação de reserva paga (online ou manual) DEVE registrar lançamento idempotente em `group_tour_cash_ledger` e sincronizar com o caixa central (`cash_register_entries`), discriminando valor do pacote e taxa de assento.
- **REQ-11 (Fechamento Mensal):** O faturamento por viagem só pode ser fechado no encerramento do mês de competência (`competence_month = YYYY-MM`), consolidado em `group_tour_monthly_closings` com total bruto, taxas de assento, custos operacionais e margem líquida.

### 2.5 Vouchers & "Minha Viagem" Multi-Modal (Onda 5)
- **REQ-12 (Emissão de Voucher):** TODA reserva confirmada DEVE gerar `voucher_code` único, QR Code verificável e card imprimível/compartilhável tanto no workspace quanto em `/_store/conta/viagens` e `/viajante/viagem/$id`.
- **REQ-13 (Personalização por Modal):** A vitrine e a tela "Minha Viagem" DEVEM adaptar hero, badges, informações operacionais e roteiro dia a dia conforme `transport_mode`: **Ônibus** (poltrona 2D, piso, embarque, placa/motorista), **Cruzeiro** (navio, cabine, deck, portos de escala) ou **Avião** (localizador PNR, voos, bagagem, portões).

### 2.6 Unificação do Page Builder (Onda 6)
- **REQ-14 (Padronização Vitrine = Propostas):** O editor de página web de excursões/pacotes (`GroupTourContentEditor`) DEVE utilizar o mesmo `ProposalWebPageBuilder` avançado (temas, layouts de hero, galeria, roteiro dia a dia rico, cronômetro, banners promocionais e blocos ordenáveis) e renderizar na vitrine (`_store.turismo.$id`) via `ProposalWebShowcase` + `CanonicalTravelBlueprint`.

## 3. Invariantes & Gates
- Zero cores literais hex/rgb fora de tokens (`AGENTS.md` B.4 / B.8).
- Alvos táteis mínimos `h-11` (`44px`) no mobile e `:focus-visible:ring-2`.
- Sem containeritis (card dentro de card) e sem `write_file` sobrescrevendo arquivos existentes.
- `npm run typecheck`, `vitest` e `npm run build` com Exit Code 0.
