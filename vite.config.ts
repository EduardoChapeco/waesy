// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { fileURLToPath } from "node:url";

const serverBrowserOnlyShim = fileURLToPath(
  new URL("./src/lib/server-browser-only-shim.ts", import.meta.url),
);

const serverRechartsShim = fileURLToPath(
  new URL("./src/lib/server-recharts-shim.ts", import.meta.url),
);

const serverClientNoopShim = fileURLToPath(
  new URL("./src/lib/server-client-noop-shim.ts", import.meta.url),
);

const clientServerCoreShim = fileURLToPath(
  new URL("./src/lib/client-start-server-core-shim.ts", import.meta.url),
);

const SSR_CLIENT_ONLY_COMPONENTS = [
  { subpath: "components/builder/OmniEditor", barrel: "/components/builder/index.ts", rel: "./OmniEditor" },
  { subpath: "components/tourism/promotional-flyer/travel-promo-flyer-modal" },
  { subpath: "components/chat/manus-computer-drawer" },
  { subpath: "components/chat/manus-task-telemetry-sheet" },
  { subpath: "components/documents/UniversalDocumentStudio" },
  { subpath: "components/office/contract-editor-sheet" },
  { subpath: "components/studio/video-studio-editor", barrel: "/components/studio/index.ts", rel: "./video-studio-editor" },
  { subpath: "components/studio/carousel-wizard-modal", barrel: "/components/studio/index.ts", rel: "./carousel-wizard-modal" },
  { subpath: "components/chat/copilot-skills-center", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./copilot-skills-center" },
  { subpath: "components/design-system/ds4-showcase" },
  { subpath: "components/design-system/design-system-header" },
  { subpath: "components/design-system/actions-family" },
  { subpath: "components/design-system/forms-family" },
  { subpath: "components/design-system/surfaces-family" },
  { subpath: "components/design-system/overlays-family" },
  { subpath: "components/design-system/navigation-family" },
  { subpath: "components/design-system/media-showcase-family" },
  { subpath: "components/design-system/viewports-family" },
  { subpath: "components/chat/copilot-scheduled-tasks-view", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./copilot-scheduled-tasks-view" },
  { subpath: "components/chat/copilot-connectors-center", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./copilot-connectors-center" },
  { subpath: "components/chat/copilot-analytics-dashboard", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./copilot-analytics-dashboard" },
  { subpath: "components/chat/copilot-background-tasks-drawer", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./copilot-background-tasks-drawer" },
  { subpath: "components/chat/copilot-memory-settings-sheet", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./copilot-memory-settings-sheet" },
  { subpath: "components/simlab/SimLabQuickTestSheet" },
  { subpath: "components/crm/UniversalCrmSpreadsheetImporterModal" },
  { subpath: "components/studio/carousel-studio-editor", barrel: "/components/studio/index.ts", rel: "./carousel-studio-editor" },
  { subpath: "components/chat/artifacts/ArtifactBuilderEditor", barrel: "/components/chat/artifacts/index.ts", rel: "./ArtifactBuilderEditor" },
  { subpath: "components/chat/artifacts/ArtifactInteractiveMap", barrel: "/components/chat/artifacts/index.ts", rel: "./ArtifactInteractiveMap" },
  { subpath: "components/chat/artifacts/ArtifactWebPreview", barrel: "/components/chat/artifacts/index.ts", rel: "./ArtifactWebPreview" },
  { subpath: "components/chat/artifacts/artifact-code-sandbox", barrel: "/components/chat/artifacts/index.ts", rel: "./artifact-code-sandbox" },
  { subpath: "components/chat/artifacts/ArtifactDashboard", barrel: "/components/chat/artifacts/index.ts", rel: "./ArtifactDashboard" },
  { subpath: "components/chat/artifacts/ArtifactChart", barrel: "/components/chat/artifacts/index.ts", rel: "./ArtifactChart" },
  { subpath: "components/commercial/lead-flight-grid-sheet" },
  { subpath: "components/tourism/vouchers/operator-voucher-import-sheet" },
  { subpath: "components/tourism/contract/new-travel-contract-sheet" },
  { subpath: "components/tourism/group-tours/NewGroupTourWizard" },
  { subpath: "components/commerce/supermarket/ProductCatalogPricingSheet", barrel: "/components/commerce/supermarket/index.ts", rel: "./ProductCatalogPricingSheet" },
  { subpath: "components/contracts/contract-workspace-studio", barrel: "/components/contracts/index.ts", rel: "./contract-workspace-studio" },
  { subpath: "components/tourism/unified-proposal-workspace" },
  { subpath: "components/atendimento/AtendimentoChatWorkspace" },
  { subpath: "components/chat/customer-360-sidebar", barrel: "/components/chat/index.ts", rel: "./customer-360-sidebar" },
  { subpath: "components/workspace/workspace-classified-editor-dialog" },
  { subpath: "components/tourism/CommissionAwardReceiptModal" },
  { subpath: "components/tourism/crm/TourismPipeCardDossier" },
  { subpath: "components/admin/builder/BuilderWixStudioPanels" },
  { subpath: "components/commerce/travel/travel-package-form" },
  { subpath: "components/commerce/travel/travel-package-unified-extensions", barrel: "/components/commerce/travel/travel-package-form.tsx", rel: "./travel-package-unified-extensions" },
  { subpath: "components/workspace/workspace-all-tools-dialog", barrel: "/components/workspace/index.ts", rel: "./workspace-all-tools-dialog" },
  { subpath: "components/tourism/studio/proposal-canvas-renderer" },
  { subpath: "components/tourism/studio/hot-offer-publisher-dialog" },
  { subpath: "components/tourism/studio/proposal-share-whatsapp-modal" },
  { subpath: "components/tourism/studio/proposal-web-page-builder" },
  { subpath: "components/tourism/studio/StudioMapWidget" },
  { subpath: "components/tourism/studio/travel-proposal-checkout-modal" },
  { subpath: "components/tourism/studio/StudioSidebar" },
  { subpath: "components/tourism/studio/studio-sidebar-editor" },
  { subpath: "components/tourism/vouchers/VoucherStudio", barrel: "/components/tourism/index.ts", rel: "./vouchers/VoucherStudio" },
  { subpath: "components/tourism/quotes/passhub-live-quoter-panel" },
  { subpath: "components/tourism/studio/studio-frame" },
  { subpath: "components/tourism/studio/StudioTemplatePicker" },
  { subpath: "components/tourism/studio/StudioFormatPicker" },
  { subpath: "components/tourism/studio/StudioToolbar" },
  { subpath: "components/documents/CommercialBudgetPadSheet" },
  { subpath: "components/hr/employee-dossier-modal" },
  { subpath: "components/chat/whatsapp-qr-connect-modal" },
  { subpath: "components/contracts/contract-markdown-renderer" },
  { subpath: "components/chat/ScheduleWhatsAppMessageModal" },
  { subpath: "components/chat/WhatsAppVoiceStudioModal" },
  { subpath: "components/chat/ChatQuickComposerModals" },
  { subpath: "components/chat/whatsapp-team-sectors-drawer" },
  { subpath: "components/commercial/lead-commission-calculator-sheet" },
  { subpath: "components/workspace/kanban/kanban-column-customizer-modal" },
  { subpath: "components/workspace/kanban/ignored-commercial-contacts-drawer" },
  { subpath: "components/dossier/customer-360-printable-dossier" },
  { subpath: "components/admin/product-editor/product-editor-sticky-bar" },
  // Fase 6 (EARS-RES-03): Shims SSR exclusivos de cliente (editores, studios, modais e paineis autenticados)
  { subpath: "components/mining/mining-dashboard" },
  { subpath: "components/profile/professional-resume-editor", barrel: "/components/profile/index.ts", rel: "./professional-resume-editor" },
  { subpath: "components/kitchen/gastronomy-pantry-hub" },
  { subpath: "components/classifieds/creator/sections/classified-travel-section" },
  { subpath: "components/classifieds/creator/sections/classified-event-section" },
  { subpath: "components/classifieds/creator/sections/classified-grocery-section" },
  { subpath: "components/classifieds/creator/sections/classified-payment-methods-section" },
  { subpath: "components/tourism/InlineSalesSpreadsheetAndGoalsPanel" },
  { subpath: "components/branded-app/branded-app-workspace-editor" },
  { subpath: "components/workspace/orders/kds-order-manager" },
  { subpath: "components/tourism/boarding/PreBoardingPresentationStudio" },
  { subpath: "components/tourism/boarding/CardDetailPanel", barrel: "/components/tourism/index.ts", rel: "./boarding/CardDetailPanel" },
  { subpath: "components/profile/ProfileInPageEditor" },
  { subpath: "components/classifieds/ai-writing-copilot-sheet" },
  { subpath: "components/simlab/simlab-research-panel", barrel: "/components/simlab/index.ts", rel: "./simlab-research-panel" },
  { subpath: "components/admin/catalog/product-editor/product-specs-tab", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "./product-specs-tab" },
  { subpath: "components/workspace/marketplace-hub-panels" },
  { subpath: "components/tourism/booking/SmartTravelBookingModal" },
  { subpath: "components/tourism/proposals/TourismProposalsManager" },
  { subpath: "components/classifieds/classified-analytics-sheet" },
  { subpath: "components/classifieds/detail/classified-booking-dialog", barrel: "/components/classifieds/detail/index.ts", rel: "./classified-booking-dialog" },
  { subpath: "components/classifieds/detail/classified-booking-dialog", barrel: "/components/classifieds/detail/classified-detail-dialogs.tsx", rel: "./classified-booking-dialog" },
  { subpath: "components/classifieds/travel-booking-dossier-modal", barrel: "/components/classifieds/editorial-showcase-view.tsx", rel: "./travel-booking-dossier-modal" },
  { subpath: "components/tourism/trips/trip-post-sale-editors" },
  { subpath: "components/builder/universal-block-inspector", barrel: "/components/builder/OmniEditor.tsx", rel: "./universal-block-inspector" },
  { subpath: "components/studio/studio-canvas", barrel: "/components/studio/index.ts", rel: "./studio-canvas" },
  { subpath: "components/studio/WaesyDocumentEditor" },
  { subpath: "components/studio/WaesyStudioShell" },
  { subpath: "components/support/HelpdeskTriPaneWorkspace" },
  { subpath: "components/tasks/task-list-spreadsheet" },
  { subpath: "components/tasks/task-documents-panel" },
  { subpath: "components/chat/c360/C360ProfileAndDocsView" },
  { subpath: "components/chat/c360/C360AttributionJourneyCard" },
  { subpath: "components/onboarding/live-company-preview" },
  { subpath: "components/onboarding/onboarding-map-picker" },
  { subpath: "components/atendimento/AiAutonomousAgentsConfigPanel" },
  { subpath: "components/atendimento/ProspectingCsvCampaignPanel" },
  { subpath: "components/atendimento/AtendimentoOverviewView" },
  { subpath: "components/admin/marketing/seasonal-marketing-calendar-widget" },
  { subpath: "components/admin/catalog/product-editor/product-brand-modal", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "./product-brand-modal" },
  { subpath: "components/admin/catalog/product-editor/product-brand-modal", barrel: "/components/admin/catalog/product-editor/product-edit-general-form.tsx", rel: "./product-brand-modal" },
  { subpath: "components/chat/structured-message-view", barrel: "/components/chat/index.ts", rel: "./structured-message-view" },
  { subpath: "components/chat/structured-message-view", barrel: "/components/chat/ai-chat-shell.tsx", rel: "./structured-message-view" },
  { subpath: "components/chat/structured-message-view", barrel: "/components/chat/waesy-copilot-drawer.tsx", rel: "./structured-message-view" },
  { subpath: "components/admin/infotravel-integration-panel" },
  { subpath: "components/chat/whatsapp-operations-metrics-panel" },
  { subpath: "components/admin/builder/OmniAppMarketModal" },
  { subpath: "components/chat/TransferChatThreadModal" },
  { subpath: "components/chat/waesy-copilot-drawer" },
  { subpath: "components/admin/product-editor/product-editor-layout" },
  { subpath: "components/admin/catalog/product-editor/product-edit-general-form", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "./product-edit-general-form" },
  { subpath: "components/builder/vitrine-block-inspector", barrel: "/components/builder/OmniEditor.tsx", rel: "./vitrine-block-inspector" },
  { subpath: "components/admin/builder/builder-global-theme-panel" },
  { subpath: "components/chat/ai-chat-shell", barrel: "/components/chat/index.ts", rel: "./ai-chat-shell" },
  { subpath: "components/admin/catalog/product-editor/product-pricing-tab", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "./product-pricing-tab" },
  { subpath: "components/admin/catalog/variant-matrix-grid" },
  { subpath: "components/chat/chat-composer", barrel: "/components/chat/index.ts", rel: "./chat-composer" },
  { subpath: "components/crm/LeadInspirationMoodboard" },
  // Redução de bundle SSR para teto < 24.5 MB (modais/painéis autenticados exclusivos de cliente)
  { subpath: "components/tasks/task-detail-sheet" },
  { subpath: "components/tasks/new-task-modal" },
  { subpath: "components/email/CorporateEmailInboxPane", barrel: "/components/email/CorporateEmailWorkspace.tsx", rel: "./CorporateEmailInboxPane" },
  { subpath: "components/hr/EmployeeFullProfileModal" },
  { subpath: "components/workspace/CustomerDrawer360" },
  { subpath: "components/workspace/workspace-quick-chat-dock", barrel: "/components/workspace/workspace-shell.tsx", rel: "./workspace-quick-chat-dock" },
  { subpath: "components/workspace/dashboard/PolymorphicDashboardRenderer" },
  { subpath: "components/crm/NewClientWizard" },
  { subpath: "components/marketing/MarketingByokVaultPanel" },
  { subpath: "components/marketing/MarketingSourcesMultiPixelPanel" },
  { subpath: "components/admin/waesy-cloud-integration-panel" },
  { subpath: "components/tourism/vouchers/voucher-creation-sheet" },
  { subpath: "components/workspace/PartnerAgreementEditor" },
  { subpath: "components/tourism/groups/group-tour-content-editor" },
  { subpath: "components/tourism/travel-quote-modal" },
  { subpath: "components/classifieds/creator/SpecializedClassifiedEditor" },
  // DEC-613: Shims SSR exclusivos de cliente para sheets/drawers autenticados das Ondas A-F (teto < 25 MiB)
  { subpath: "components/chat/chat-thread-tags-bar" },
  { subpath: "components/chat/chat-commerce-drawer" },
  { subpath: "components/support/support-macros-and-supervision-sheet" },
  { subpath: "components/tourism/travel-qualification-and-signers-sheet" },
  { subpath: "components/tourism/group-tours/bus-operations-and-checkin-sheet" },
  { subpath: "components/tourism/corporate/corporate-governance-finance-panel" },
  { subpath: "components/contracts/contract-settlement-and-templates-sheet" },
  { subpath: "components/pos/pdv-settings-and-tables-sheet" },
  { subpath: "components/contracts/CountertopSigningModal" },
  { subpath: "components/corporate/corporate-rfp-sheet" },
  { subpath: "components/reservations/floor-plan-editor-sheet" },
  { subpath: "components/pos/kds-stations-sheet" },
  { subpath: "components/pos/quick-waiter-order-modal" },
  { subpath: "components/pos/product-modifiers-modal" },
  { subpath: "components/admin/pos/manager-override-dialog" },
  { subpath: "components/tourism/contract/agency-clauses-editor-modal" },
  { subpath: "components/tourism/contract/contract-addendums-sheet" },
  // DEC-614: Shims SSR exclusivos de cliente para wizards/editores/modais autenticados (teto <= 24.5 MB)
  { subpath: "components/onboarding/fast-company-onboarding" },
  { subpath: "components/tourism/vouchers/VoucherSidebarEditor" },
  { subpath: "components/turismo/traveler-reaccommodation-and-curation" },
  { subpath: "components/settings/travel-gds-connectors-panel" },
  { subpath: "components/admin/builder/builder-add-panel-3col" },
  { subpath: "components/commerce/delivery-time-and-radius-matrix" },
  { subpath: "components/extensions/ExtensionWebStoreModal" },
  { subpath: "components/reservations/table-reservations-manager" },
  { subpath: "components/shell/AccountSwitcherDrawer" },
  { subpath: "components/admin/catalog/quick-option-group-dialog", barrel: "/components/admin/catalog/product-modifiers-card.tsx", rel: "./quick-option-group-dialog" },
  { subpath: "components/news/promethee-news-studio-modal" },
  { subpath: "components/booking/booking-dossier-modal" },
  { subpath: "components/profile/creator-profile-sheet-editor" },
  { subpath: "components/turismo/agency-post-issuance-curation-panel" },
  { subpath: "components/support/CustomerSuccessOnboardingSheet" },
  { subpath: "components/commerce/shipping-label-modal" },
  { subpath: "components/tourism/trips/new-trip-sheet" },
  { subpath: "components/tourism/OperatorBillingPanel" },
  { subpath: "components/community/post-creation-drawer" },
  { subpath: "components/simlab/observed-experiment-panel" },
  // DEC-616: Painel Meta Dual-Plane & modais/paineis autenticados exclusivos de cliente (teto <= 24.5 MB)
  { subpath: "components/marketing/meta-dual-plane-panel" },
  { subpath: "components/atendimento/ai/AiAgentStudioAndSimulator" },
  { subpath: "components/crm/QuickCustomerProfileModal" },
  { subpath: "components/admin/builder/PhotoStudioModal" },
  { subpath: "components/admin/catalog/product-barcode-label-modal", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "../product-barcode-label-modal" },
  { subpath: "components/workspace/multi-brand-ecosystem-governance-card" },
  { subpath: "components/admin/catalog/product-food-specs-card" },
  { subpath: "components/admin/catalog/product-bom-card" },
  { subpath: "components/admin/catalog/product-upsell-card" },
  { subpath: "components/admin/catalog/product-editor/product-edit-media-manager", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "./product-edit-media-manager" },
  { subpath: "components/admin/catalog/product-editor/product-basic-tab", barrel: "/components/admin/catalog/product-editor/index.ts", rel: "./product-basic-tab" },
  { subpath: "components/editorial/editorial-composer-dialog" },
  { subpath: "components/eventos/evento-credenciais", barrel: "/components/eventos/index.ts", rel: "./evento-credenciais" },
  { subpath: "components/chat/artifacts/ArtifactCreativePost", barrel: "/components/chat/artifacts/index.ts", rel: "./ArtifactCreativePost" },
  { subpath: "components/tourism/booking/OtaSelfServiceCheckoutModal" },
  { subpath: "components/email/CorporateEmailSettingsPane", barrel: "/components/email/CorporateEmailWorkspace.tsx", rel: "./CorporateEmailSettingsPane" },
  { subpath: "components/eventos/evento-subpaineis", barrel: "/components/eventos/index.ts", rel: "./evento-subpaineis" },
  { subpath: "components/eventos/evento-orcamentos", barrel: "/components/eventos/index.ts", rel: "./evento-orcamentos" },
  { subpath: "components/commerce/business-hours-editor" },
  { subpath: "components/tourism/suppliers/new-supplier-wizard" },
  { subpath: "components/eventos/evento-pesquisas", barrel: "/components/eventos/index.ts", rel: "./evento-pesquisas" },
  { subpath: "components/tourism/EmployeeCommercialProfilePanel" },
  { subpath: "components/simlab/GeomarketingInteractiveMap" },
  { subpath: "components/studio/motion/motion-viewport", barrel: "/components/studio/index.ts", rel: "./motion/motion-viewport" },
  { subpath: "components/commercial/whatsapp-group-ingest-modal" },
  { subpath: "components/editorial/editorial-kanban-board" },
  { subpath: "components/tourism/checkout/TravelerVerificationFlow" },
  { subpath: "components/finance/GlobalPaymentPolicyPanel" },
  { subpath: "components/commerce/neighborhoods-manager" },
  { subpath: "components/documents/multimodal-ocr-uploader", barrel: "/components/documents/index.ts", rel: "./multimodal-ocr-uploader" },
  { subpath: "components/eventos/evento-kanban", barrel: "/components/eventos/index.ts", rel: "./evento-kanban" },
  { subpath: "components/finance/CashSafesAndWorkingCapitalPanel" },
  { subpath: "components/hr/official-payslip-modal" },
];

const clientOnlyServerCoreGuard = {
  name: "waesy-client-only-server-core-guard",
  enforce: "pre" as const,
  resolveId(source: string, importer: string | undefined, options?: { ssr?: boolean }) {
    if (source === "@tanstack/start-server-core" && options?.ssr !== true) {
      return clientServerCoreShim;
    }
    if (options?.ssr === true) {
      if (["jspdf", "html2canvas", "maplibre-gl", "xlsx"].includes(source)) {
        return serverBrowserOnlyShim;
      }
      if (source === "recharts" || source.startsWith("recharts/")) {
        return serverRechartsShim;
      }
      if (["react-easy-crop", "canvas-confetti", "libphonenumber-js"].includes(source)) {
        return serverClientNoopShim;
      }
      const normalizedSource = source.replace(/\\/g, "/");
      const normalizedImporter = importer?.replace(/\\/g, "/");
      const matchesClientOnlyComponent = SSR_CLIENT_ONLY_COMPONENTS.some((entry) =>
        normalizedSource === `@/${entry.subpath}` ||
        normalizedSource.endsWith(`/${entry.subpath}`) ||
        normalizedSource.endsWith(`/${entry.subpath}.tsx`) ||
        (entry.rel && entry.barrel && normalizedSource === entry.rel && normalizedImporter?.endsWith(entry.barrel)),
      );
      if (matchesClientOnlyComponent) {
        return serverClientNoopShim;
      }
    }
    return null;
  },
};

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
    router: {
      routeFileIgnorePattern: "(^|[\\\\/])__tests__([\\\\/]|$)|\\.test\\.(tsx?|jsx?)$",
    },
  },
  nitro: {
    preset: "cloudflare-pages",
  },
  vite: {
    plugins: [clientOnlyServerCoreGuard],
    build: {
      rollupOptions: {
        external: ["vinxi/routes"],
        output: {
          manualChunks(id) {
            if (id.includes("node_modules")) {
              if (id.includes("maplibre-gl")) return "vendor-maps";
              if (id.includes("jspdf") || id.includes("html2canvas")) return "vendor-pdf";
              if (id.includes("recharts")) return "vendor-charts";
              if (id.includes("@radix-ui")) return "vendor-radix";
              if (id.includes("@phosphor-icons") || id.includes("lucide-react")) return "vendor-icons";
            }
          },
        },
      },
    },
  },
});
