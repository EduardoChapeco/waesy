/**
 * server-client-noop-shim.ts
 *
 * Shim SSR leve para widgets interativos exclusivos de navegador (croppers,
 * confetes, tabelas completas de DDD/E.164 e editor visual drag-and-drop),
 * preservando hidratação limpa e mantendo o Cloudflare Worker abaixo de 25 MiB.
 */

const NoopComponent = () => null;

export default NoopComponent;
export const OmniEditor = NoopComponent;
export const WaesyBuilder = NoopComponent;
export const TravelPromoFlyerModal = NoopComponent;
export const ManusComputerDrawer = NoopComponent;
export const ManusTaskTelemetrySheet = NoopComponent;
export const UniversalDocumentStudio = NoopComponent;
export const ContractEditorSheet = NoopComponent;
export const WorkspaceClassifiedEditorDialog = NoopComponent;
export const CommissionAwardReceiptModal = NoopComponent;
export const TourismPipeCardDossier = NoopComponent;
export const TravelPackageForm = NoopComponent;
export const WorkspaceAllToolsDialog = NoopComponent;
export const WixVisualSitemapModal = NoopComponent;
export const WixMenuManagerDrawer = NoopComponent;
export const WixCmsCollectionManagerModal = NoopComponent;
export const WixBrandedAppAndHoppPanel = NoopComponent;
export const LovableAiSquadSplitPanel = NoopComponent;
export const WixScrollAnimationsAndDockingInspector = NoopComponent;
export const VideoStudioEditor = NoopComponent;
export const CarouselWizardModal = NoopComponent;
export const computeCopilotSessionTelemetry = () => ({
  totalDurationMs: 0,
  totalTokens: 0,
  durationLabel: "0s",
  modelLabel: "Auto",
  tokensUsedLabel: "0 tokens",
  creditsUsedLabel: "0 WZ",
  createdAtLabel: "-",
  clusterNodeLabel: "Cloudflare Workers",
});
export const CopilotSkillsCenter = NoopComponent;
export const CopilotScheduledTasksView = NoopComponent;
export const CopilotConnectorsCenter = NoopComponent;
export const CopilotAnalyticsDashboard = NoopComponent;
export const CopilotBackgroundTasksDrawer = NoopComponent;
export const CopilotMemorySettingsSheet = NoopComponent;
export const SimLabQuickTestSheet = NoopComponent;
export const UniversalCrmSpreadsheetImporterModal = NoopComponent;
export const CarouselStudioEditor = NoopComponent;
export const ArtifactBuilderEditor = NoopComponent;
export const ArtifactInteractiveMap = NoopComponent;
export const ArtifactWebPreview = NoopComponent;
export const ArtifactCodeSandbox = NoopComponent;
export const ArtifactDashboard = NoopComponent;
export const ArtifactChart = NoopComponent;
export const LeadFlightGridSheet = NoopComponent;
export const OperatorVoucherImportSheet = NoopComponent;
export const NewTravelContractSheet = NoopComponent;
export const NewGroupTourWizard = NoopComponent;
export const ProductCatalogPricingSheet = NoopComponent;
export const DS4Showcase = NoopComponent;
export const DesignSystemHeader = NoopComponent;
export const ActionsFamily = NoopComponent;
export const FormsFamily = NoopComponent;
export const SurfacesFamily = NoopComponent;
export const OverlaysFamily = NoopComponent;
export const NavigationFamily = NoopComponent;
export const MediaShowcaseFamily = NoopComponent;
export const ViewportsFamily = NoopComponent;
export const StateCard = NoopComponent;
export const ContractWorkspaceStudio = NoopComponent;
export const UnifiedProposalWorkspace = NoopComponent;
export const ProposalCanvasRenderer = NoopComponent;
export const ContractMarkdownRenderer = NoopComponent;
export const ScheduleWhatsAppMessageModal = NoopComponent;
export const WhatsAppVoiceStudioModal = NoopComponent;
export const ChatQuickComposerModals = NoopComponent;
export const InChatStoreCartBanner = NoopComponent;
export const WhatsAppTeamSectorsDrawer = NoopComponent;
export const LeadCommissionCalculatorSheet = NoopComponent;
export const KanbanColumnCustomizerModal = NoopComponent;
export const Customer360PrintableDossier = NoopComponent;
export const ProductEditorStickyBar = NoopComponent;
export const TravelProposalCheckoutModal = NoopComponent;
export const ProposalShareWhatsappModal = NoopComponent;
export const HotOfferPublisherDialog = NoopComponent;
export const StudioSidebarEditor = NoopComponent;
export const ProposalWebPageBuilder = NoopComponent;
export const StudioMapWidget = NoopComponent;
export const StudioSidebar = NoopComponent;
export const StudioToolbar = NoopComponent;
export const CommercialBudgetPadSheet = NoopComponent;
export const EmployeeDossierModal = NoopComponent;
export const WhatsAppQrConnectModal = NoopComponent;
export const StudioFrame = NoopComponent;
export const StudioTemplatePicker = NoopComponent;
export const StudioFormatPicker = NoopComponent;
export const VoucherStudio = NoopComponent;
export const PassHubLiveQuoterPanel = NoopComponent;
export const AtendimentoChatWorkspace = NoopComponent;
export const Customer360Sidebar = NoopComponent;
export const MiningDashboard = NoopComponent;
export const ProfessionalResumeEditor = NoopComponent;
export const ExperienceEditSheet = NoopComponent;
export const ProfessionalLicenseEditSheet = NoopComponent;
export const GastronomyPantryHub = NoopComponent;
export const ClassifiedTravelSection = NoopComponent;
export const ClassifiedEventSection = NoopComponent;
export const ClassifiedGrocerySection = NoopComponent;
export const ClassifiedPaymentMethodsSection = NoopComponent;
export const InlineSalesSpreadsheetAndGoalsPanel = NoopComponent;
export const BrandedAppWorkspaceEditor = NoopComponent;
export const KDSPage = NoopComponent;
export const PreBoardingPresentationStudio = NoopComponent;
export const CardDetailPanel = NoopComponent;
export const ProfileInPageEditor = NoopComponent;
export const AiWritingCopilotSheet = NoopComponent;
export const SimLabResearchPanel = NoopComponent;
export const ProductSpecsTab = NoopComponent;
export const MarketplaceOrdersPanel = NoopComponent;
export const MarketplaceCatalogActionsBar = NoopComponent;
export const PublishAndPriceModal = NoopComponent;
export const MarketplaceQuestionsPanel = NoopComponent;
export const MarketplaceWarehousesPanel = NoopComponent;
export const SmartTravelBookingModal = NoopComponent;
export const TourismProposalsManager = NoopComponent;
export const ClassifiedAnalyticsSheet = NoopComponent;
export const ClassifiedBookingDialog = NoopComponent;
export const TravelBookingDossierModal = NoopComponent;
export const TripOperationalStructureEditor = NoopComponent;
export const TripOfficialDocumentsPanel = NoopComponent;
export const TravelPackageMultiHotelsSection = NoopComponent;
export const TravelPackageTransfersAndToursSection = NoopComponent;
export const TravelPackageCruisesSection = NoopComponent;
export const TravelPackageWebPageSection = NoopComponent;
export const UniversalBlockInspector = NoopComponent;
export const StudioCanvas = NoopComponent;
export const CANVAS_DIMENSIONS: Record<string, { width: string; minHeight: string; label: string; iconEmoji: string }> = {
  "a4-portrait": { width: "794px", minHeight: "1123px", label: "A4 Retrato (PDF)", iconEmoji: "A4" },
  "a4-landscape": { width: "1123px", minHeight: "794px", label: "A4 Paisagem (Lâmina)", iconEmoji: "A4L" },
  "story-916": { width: "1080px", minHeight: "1920px", label: "Story 9:16 (WhatsApp/Insta)", iconEmoji: "9:16" },
  "presentation-169": { width: "1920px", minHeight: "1080px", label: "Apresentação 16:9 (Slide)", iconEmoji: "16:9" },
  "letter-portrait": { width: "816px", minHeight: "1056px", label: "Carta (US Letter)", iconEmoji: "US" },
};

export function parsePhoneNumber(value?: string) {
  const raw = typeof value === "string" ? value : "";
  return {
    country: "BR",
    isValid: () => false,
    formatNational: () => raw,
    formatInternational: () => raw,
    format: () => raw,
  };
}

export class AsYouType {
  input(raw: string) {
    return raw;
  }
  getNumber() {
    return undefined;
  }
}

export const WaesyDocumentEditor = NoopComponent;
export const WaesyStudioShell = NoopComponent;
export const HelpdeskTriPaneWorkspace = NoopComponent;
export const TaskListSpreadsheet = NoopComponent;
export const TaskDocumentsPanel = NoopComponent;
export const C360ProfileAndDocsView = NoopComponent;
export const C360AttributionJourneyCard = NoopComponent;
export const LiveCompanyPreview = NoopComponent;
export const OnboardingMapPicker = NoopComponent;
export const AiAutonomousAgentsConfigPanel = NoopComponent;
export const ProspectingCsvCampaignPanel = NoopComponent;
export const AtendimentoOverviewView = NoopComponent;
export const SeasonalMarketingCalendarWidget = NoopComponent;
export const ProductBrandModal = NoopComponent;
export const StructuredMessageView = NoopComponent;
export const InfotravelIntegrationPanel = NoopComponent;
export const WhatsAppOperationsMetricsPanel = NoopComponent;
export const OmniAppMarketModal = NoopComponent;
export const TransferChatThreadModal = NoopComponent;
export const WaesyCopilotDrawer = NoopComponent;
export const ProductEditorLayout = NoopComponent;
export const ProductEditGeneralForm = NoopComponent;
export const VitrineBlockInspector = NoopComponent;
export const BidirectionalDeviceStylingFields = NoopComponent;
export const VITRINE_APP_BLOCK_TYPES = new Set<string>();
export const isVitrineAppBlock = () => false;
export const BuilderGlobalThemePanel = NoopComponent;
export const AIChatShell = NoopComponent;
export const getArtifactTableRows = () => [] as unknown[][];
export const artifactCellToText = () => "";
export const buildArtifactCsv = () => "";
export const ProductPricingTab = NoopComponent;
export const VariantMatrixGrid = NoopComponent;
export const ChatComposer = NoopComponent;
export const LeadInspirationMoodboard = NoopComponent;
export const IgnoredCommercialContactsDrawer = NoopComponent;
export const NICHE_INSPIRATION_FOLDER_PRESETS: Record<string, unknown[]> = {};
export const DEFAULT_DOCUMENT_VARIABLES: unknown[] = [];
export const sanitizeDocumentHtml = (rawHtml?: string | null) => rawHtml || "";
export const normalizeInitialDocumentContent = (raw?: string | null) => raw || "";
export const TaskDetailSheet = NoopComponent;
export const NewTaskModal = NoopComponent;
export const CorporateEmailInboxPane = NoopComponent;
export const EmployeeFullProfileModal = NoopComponent;
export const CustomerDrawer360 = NoopComponent;
export const WorkspaceQuickChatDock = NoopComponent;
export const PolymorphicDashboardRenderer = NoopComponent;
export const NewClientWizard = NoopComponent;
export const MarketingByokVaultPanel = NoopComponent;
export const MarketingSourcesMultiPixelPanel = NoopComponent;
export const WaesyCloudIntegrationPanel = NoopComponent;
export const VoucherCreationSheet = NoopComponent;
export const PartnerAgreementEditor = NoopComponent;
export const GroupTourContentEditor = NoopComponent;
export const TravelQuoteModal = NoopComponent;
export const SpecializedClassifiedEditor = NoopComponent;
export const ChatThreadTagsDialog = NoopComponent;
export const ChatCommerceDrawer = NoopComponent;
export const SupportMacrosAndSupervisionSheet = NoopComponent;
export const TravelLeadQualificationSheet = NoopComponent;
export const TravelContractSignersSheet = NoopComponent;
export const BusOperationsAndCheckinSheet = NoopComponent;
export const CorporateGovernanceFinancePanel = NoopComponent;
export const ContractGovernanceToolsSheet = NoopComponent;
export const PdvSettingsSheet = NoopComponent;
export const RestaurantTablesManagerSheet = NoopComponent;
export const KdsDedicatedQueueSheet = NoopComponent;
export const CountertopSigningModal = NoopComponent;
export const CorporateRfpSheet = NoopComponent;
export const FloorPlanEditorSheet = NoopComponent;
export const KdsStationsSheet = NoopComponent;
export const QuickWaiterOrderModal = NoopComponent;
export const ProductModifiersModal = NoopComponent;
export const ManagerOverrideDialog = NoopComponent;
export const AgencyClausesEditorModal = NoopComponent;
export const ContractAddendumsSheet = NoopComponent;
export const FastCompanyOnboarding = NoopComponent;
export const QUICK_CATEGORIES: unknown[] = [];
export const VoucherSidebarEditor = NoopComponent;
export const FlightReaccommodationComparator = NoopComponent;
export const DepartureDayVisualChecklistBanner = NoopComponent;
export const TravelerOperationalPreBoardingSection = NoopComponent;
export const TravelerAgencyCurationAndMapSection = NoopComponent;
export const TravelerMemoriesLibrary = NoopComponent;
export const AppTravelerFullTripDialog = NoopComponent;
export const TravelGdsConnectorsPanel = NoopComponent;
export const BuilderAddPanel3Col = NoopComponent;
export const TEMPLATE_CATEGORY_LABELS: Record<string, string> = {};
export const CATEGORY_TREE: unknown[] = [];
export const formatTemplateCategoryLabel = (raw?: string) => raw || "";
export const resolvePriorityCategoryForNiche = () => "";
export const getOrderedCategoriesForNiche = () => [] as unknown[];
export const resolveSectionWireframeKind = () => "generic";
export const DeliveryTimeAndRadiusMatrix = NoopComponent;
export const ExtensionWebStoreModal = NoopComponent;
export const TableReservationsPage = NoopComponent;
export const AccountSwitcherDrawer = NoopComponent;
export const QuickOptionGroupDialog = NoopComponent;
export const PrometheeNewsStudioModal = NoopComponent;
export const BookingDossierModal = NoopComponent;
export const CreatorProfileSheetEditor = NoopComponent;
export const AgencyPostIssuanceCurationPanel = NoopComponent;
export const CustomerSuccessOnboardingSheet = NoopComponent;
export const ShippingLabelModal = NoopComponent;
export const NewTripSheet = NoopComponent;
export const OperatorBillingPanel = NoopComponent;
export const PostCreationDrawer = NoopComponent;
export const ObservedExperimentPanel = NoopComponent;
export const MetaDualPlanePanel = NoopComponent;
export const AiAgentStudioAndSimulator = NoopComponent;
export const QuickCustomerProfileModal = NoopComponent;
export const PhotoStudioModal = NoopComponent;
export const ProductBarcodeLabelModal = NoopComponent;
export const MultiBrandEcosystemGovernanceCard = NoopComponent;
export const ProductFoodSpecsCard = NoopComponent;
export const ProductBomCard = NoopComponent;
export const ProductUpsellCard = NoopComponent;
export const ProductEditMediaManager = NoopComponent;
export const ProductBasicTab = NoopComponent;
export const EditorialComposerDialog = NoopComponent;
export const EventoCredenciais = NoopComponent;
export const ArtifactCreativePost = NoopComponent;
export const OtaSelfServiceCheckoutModal = NoopComponent;
export const CorporateEmailSettingsPane = NoopComponent;
export const EventoSubpaineis = NoopComponent;
export const EventoOrcamentos = NoopComponent;
export const BusinessHoursEditor = NoopComponent;
export const NewSupplierWizard = NoopComponent;
export const EventoPesquisas = NoopComponent;
export const EmployeeCommercialProfilePanel = NoopComponent;
export const GeomarketingInteractiveMap = NoopComponent;
export const MotionStudioViewport = NoopComponent;
export const WhatsAppGroupIngestModal = NoopComponent;
export const EditorialKanbanBoard = NoopComponent;
export const TravelerVerificationFlow = NoopComponent;
export const GlobalPaymentPolicyPanel = NoopComponent;
export const NeighborhoodsManager = NoopComponent;
export const MultimodalOcrUploader = NoopComponent;
export const EventoKanban = NoopComponent;
export const CashSafesAndWorkingCapitalPanel = NoopComponent;
export const OfficialPayslipModal = NoopComponent;
