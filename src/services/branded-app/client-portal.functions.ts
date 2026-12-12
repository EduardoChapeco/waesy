/**
 * client-portal.functions.ts — Entrada modular BFF para o Portal do Cliente no App Próprio.
 */
export {
  getClientStorePortalSummaryFn,
  generateCustomerAppMagicAccessFn,
  revokeCustomerAppMagicAccessFn,
  unlockClientStorePortalByCodeFn,
} from "@/services/branded-app.functions";
