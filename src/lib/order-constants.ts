/**
 * order-constants.ts — Constantes Canônicas do Ciclo de Vida de Pedidos
 *
 * Desacoplamento para evitar dependências circulares entre order.functions.ts e orders.functions.ts.
 */

import { ORDER_STATUSES, type OrderStatus } from "@/types/orders";

export const ORDER_STATUS_VALUES = ORDER_STATUSES;
export type { OrderStatus };
