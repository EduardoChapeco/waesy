import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Traveler Portal Dossier & Magic Link Regression Guard", () => {
  it("disambiguates tourism_trips -> stores PostgREST embeds across BFF services", () => {
    const lifecycleSrc = readSrc("src/services/travel-lifecycle.functions.ts");
    const receivablesSrc = readSrc("src/services/receivables.functions.ts");

    // No ambiguous stores(...) embed directly on tourism_trips selects
    expect(lifecycleSrc).not.toMatch(/\.from\("tourism_trips"\)\s*\.select\([^)]*\bstores\(/);
    expect(receivablesSrc).not.toMatch(/\.from\("tourism_trips"\)\s*\.select\([^)]*\bstores\(/);

    // No ambiguous nested tourism_trips(..., stores(...)) embeds
    expect(lifecycleSrc).not.toMatch(/tourism_trips\([^)]*\bstores\(/);

    // Explicit FK hint is used in getTravelerTripPortalDossier, getTripAggregate, getTravelerFormContext, and receivables
    expect(lifecycleSrc).toContain("stores!tourism_trips_store_id_fkey(id, name, logo_url, phone, settings)");
    expect(lifecycleSrc).toContain("stores!tourism_trips_store_id_fkey(id, name, logo_url, settings)");
    expect(lifecycleSrc).toContain("stores!tourism_trips_store_id_fkey(name, logo_url, settings)");
    expect(receivablesSrc).toContain("stores!tourism_trips_store_id_fkey(id, name, logo_url, phone)");
  });

  it("keeps resilient store fallback and unified voucher reconciliation in getTravelerTripPortalDossier", () => {
    const lifecycleSrc = readSrc("src/services/travel-lifecycle.functions.ts");
    expect(lifecycleSrc).toContain("[getTravelerTripPortalDossier] Embed stores falhou, tentando consulta resiliente:");
    expect(lifecycleSrc).toMatch(/reconcileTripFieldsFromSources\(\s*trip,\s*unifiedVouchers,/);
  });

  it("enforces trip ownership on boarding_checklist_items in toggleTravelerBoardingChecklistItemFn", () => {
    const lifecycleSrc = readSrc("src/services/travel-lifecycle.functions.ts");
    expect(lifecycleSrc).toContain("FORBIDDEN: Item de checklist não pertence a esta viagem.");
    expect(lifecycleSrc).toContain('.eq("departure_id", chkItem.departure_id)');
  });

  it("accepts and validates portalToken across all traveler portal mutation BFFs", () => {
    const lifecycleSrc = readSrc("src/services/travel-lifecycle.functions.ts");
    const enginesSrc = readSrc("src/services/travel-ecosystem-engines.functions.ts");
    const incidentsSrc = readSrc("src/services/tourism-incidents.functions.ts");
    const reaccSrc = readSrc("src/services/travel-reaccommodation.functions.ts");

    // addTripGroupMemoryMedia
    expect(lifecycleSrc).toMatch(/AddTripGroupMemorySchema[\s\S]*?portalToken:\s*z\.string\(\)\.optional\(\)\.nullable\(\)/);
    // submitAndAutoMatchCustomerReceiptFn
    expect(enginesSrc).toMatch(/SubmitCustomerReceiptSchema[\s\S]*?portalToken:\s*z\.string\(\)\.optional\(\)\.nullable\(\)/);
    // createTourismIncident
    expect(incidentsSrc).toMatch(/CreateIncidentSchema[\s\S]*?portalToken:\s*z\.string\(\)\.optional\(\)\.nullable\(\)/);
    // updateChangeCaseWorkflow
    expect(reaccSrc).toMatch(/updateChangeCaseWorkflow[\s\S]*?portalToken:\s*z\.string\(\)\.optional\(\)\.nullable\(\)/);
  });

  it("isolates loaded hooks, forwards portalToken, and exposes retry CTA in viajante.viagem.$id.tsx", () => {
    const routeSrc = readSrc("src/routes/viajante.viagem.$id.tsx");
    expect(routeSrc).toContain("<TripPortalLoadedView key={dossier.trip.id}");
    expect(routeSrc).toContain("Tentar Novamente");
    expect(routeSrc).toContain("Link de acesso expirado ou inválido");
    expect(routeSrc).toContain("toSafeHref(proc.proof_url)");

    // All 4 previously unforwarded mutations now pass portalToken
    expect(routeSrc).toMatch(/submitAndAutoMatchCustomerReceiptFn\(\{[\s\S]*?portalToken:\s*portalToken \|\| null/);
    expect(routeSrc).toMatch(/addTripGroupMemoryMedia\(\{[\s\S]*?portalToken:\s*portalToken \|\| null/);
    expect(routeSrc).toMatch(/createTourismIncident\(\{[\s\S]*?portalToken:\s*portalToken \|\| null/);
    expect(routeSrc).toMatch(/updateChangeCaseWorkflow\(\{[\s\S]*?portalToken:\s*portalToken \|\| null/);
  });

  it("fixes schema mismatches across travel hub, regulatory reminders, branded app, settlement, chat, and commissions", () => {
    const lifecycleSrc = readSrc("src/services/travel-lifecycle.functions.ts");
    const remindersSrc = readSrc("src/services/travel-regulatory-reminders.server.ts");
    const brandedSrc = readSrc("src/services/branded-app.functions.ts");
    const settlementSrc = readSrc("src/services/multi-domain-payment-settlement.service.ts");
    const chatSrc = readSrc("src/services/chat.functions.ts");
    const commSrc = readSrc("src/services/travel-commissions-unified.functions.ts");

    // getMyTravelHub disambiguated FK
    expect(lifecycleSrc).toContain("stores!tourism_trips_store_id_fkey ( id, name, slug, logo_url, phone, settings )");
    // No nonexistent tourism_trips.destination column
    expect(lifecycleSrc).not.toContain('select("id, trip_number, client_name, destination,');
    expect(lifecycleSrc).not.toContain("trip_number, title, destination, departure_date, return_date");
    expect(remindersSrc).toContain("destination_city");
    // Branded app traveler portal valid embeds
    expect(brandedSrc).not.toContain("tourism_vouchers(id, public_token, voucher_code, title, status)");
    expect(brandedSrc).not.toContain("travel_vouchers(id, voucher_number, title, qr_code_hash, status)");
    // Payment settlement stores payment_status in portal_content
    expect(settlementSrc).not.toContain('select("id, store_id, customer_id, title, trip_number, total_cents, payment_status, portal_content")');
    // Chat boletos uses reconciled_at instead of nonexistent paid_at
    expect(chatSrc).not.toContain("digitable_line, paid_at");
    // Commissions workspace_members does not query nonexistent profiles.email
    expect(commSrc).not.toContain("profiles(id, full_name, avatar_url, email)");
  });

  it("removes nonexistent profile/proposal/ticket embeds from account-linked BFFs", () => {
    const support = readSrc("src/services/support-tickets.functions.ts");
    const finance = readSrc("src/services/personal-finance.functions.ts");
    const contracts = readSrc("src/services/contracts.functions.ts");
    const installments = readSrc("src/services/installments.functions.ts");
    const goals = readSrc("src/services/revenue-goals.functions.ts");
    const wa = readSrc("src/services/whatsapp-automation-runtime.server.ts");

    expect(support).not.toContain("profiles:sender_id(");
    expect(support).not.toContain("profiles:customer_id(");
    expect(finance).not.toContain("contracts!inner(title, customer_id");
    expect(contracts).not.toContain("buyer:buyer_id (id, full_name, phone, email, document)");
    expect(installments).not.toContain("profiles:installment_plans(");
    expect(goals).not.toContain("seller_profile_id, created_at");
    expect(wa).not.toContain("visual_card_url, client_name");
    expect(wa).not.toContain("total_price_cents, pricing");
  });

  it("propagates portal_token from public vouchers and guards viajante.$token.tsx against invalid tokens", () => {
    const voucherRouteSrc = readSrc("src/routes/_store.voucher.$token.tsx");
    const voucherShowcaseSrc = readSrc("src/components/tourism/vouchers/VoucherWebShowcase.tsx");
    const formRouteSrc = readSrc("src/routes/viajante.$token.tsx");

    expect(voucherRouteSrc).toContain("token: (trip as any)?.portal_token || undefined");
    expect(voucherShowcaseSrc).toContain("?token=${encodeURIComponent(String((trip as any).portal_token))}");
    expect(formRouteSrc).toContain("PublicTravelerFormContent");
    expect(formRouteSrc).toContain("Link de cadastro indisponível");
  });
});
