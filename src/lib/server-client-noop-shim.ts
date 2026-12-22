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
export const CommercialBudgetPadSheet = NoopComponent;
export const EmployeeDossierModal = NoopComponent;
export const WhatsAppQrConnectModal = NoopComponent;
export const StudioFrame = NoopComponent;
export const CanvasArtboard = NoopComponent;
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
export const WorkspaceMagazineManager = NoopComponent;
export const WorkspaceSubscriptionsManager = NoopComponent;
export const FinancialAccountsManagerPanel = NoopComponent;
export const DepartmentManagerPanel = NoopComponent;
export const AdminB2bOnboardingKanbanPanel = NoopComponent;
export const PayrollKanbanBoard = NoopComponent;
export const TaskKanbanBoard = NoopComponent;
export const BrandKitManagerPanel = NoopComponent;
export const ViabilityFloatingCard = NoopComponent;
export const ViabilityDossierSheet = NoopComponent;
export const LeadCard = NoopComponent;
export const CompanyKnowledgeBasePanel = NoopComponent;
export const FlyerInteractiveViewerModal = NoopComponent;
export const StorePersonasMatrix = NoopComponent;
export const RolePermissionsMatrix = NoopComponent;
export const LeadRemindersManager = NoopComponent;
export const RecipeStoryModal = NoopComponent;
export const MapLibreCanvas = NoopComponent;
export const TripPoliciesAndPenaltyModal = NoopComponent;
export const SectionPolicyInfoButton = NoopComponent;
export const PenaltyMiniTimer = NoopComponent;
export const TripPoliciesWorkspaceTab = NoopComponent;
export const DigitalMagazineReader = NoopComponent;
export const ArtifactInteractiveTable = NoopComponent;
export const evaluateTableFormulaCell = () => "";
// M3 (Micro-Onda 7.1): Shims SSR exclusivos de workspace/admin/editor para orçamento <= 23.5 MB
export const ProductPreviewPane = NoopComponent;
export const ProductFiscalTab = NoopComponent;
export const ProductMediaTab = NoopComponent;
export const ProductEditVariantsManager = NoopComponent;
export const PACKAGING_FORMATS: unknown[] = [];
export const PACKAGING_PRESETS: unknown[] = [];
export const calculateLogisticsMetrics = () => ({});
export const ProductPackagingSelector = NoopComponent;
export const ProductImportSheet = NoopComponent;
export const ProductCategoryModal = NoopComponent;
export const ProductDimensionModal = NoopComponent;
export const VariantOptionsBuilder = NoopComponent;
export const ProductModifiersCard = NoopComponent;
export const MasterCatalogSearchDialog = NoopComponent;
export const ImportCatalogModal = NoopComponent;
export const StoreHighlightsSheet = NoopComponent;
export const CatalogComplementsTab = NoopComponent;
export const StockAuditDialog = NoopComponent;
export const ClassifiedImportModal = NoopComponent;
export const CorporateEmailWorkspace = NoopComponent;
export const EmailTemplatesAndCampaignsPane = NoopComponent;
export const CorporateEmailAutomationsPane = NoopComponent;
export const EmailHtmlFrame = NoopComponent;
export const EventoDocumentos = NoopComponent;
export const EventoParceiros = NoopComponent;
export const EventoLoja = NoopComponent;
export const EventoAuditoria = NoopComponent;
export const EventoLineup = NoopComponent;
export const EventoSetores = NoopComponent;
export const EventoCustos = NoopComponent;
export const AlocarEquipeSheet = NoopComponent;
export const TicketPreview = NoopComponent;
export const GroupTourCashLedger = NoopComponent;
export const GroupTourBudgetManager = NoopComponent;
export const RoomingListManager = NoopComponent;
export const BusSeatMap = NoopComponent;
export const GenerateMagicLinkModal = NoopComponent;
export const PassengerOnboardingModal = NoopComponent;
export const buildBusSeatsFromLayout = () => [] as unknown[];
export const BusFleetSelectorModal = NoopComponent;
export const NewVisaWizard = NoopComponent;
export const InfotravelGdsConnectorSheet = NoopComponent;
export const CancellationPenaltyCalculatorDialog = NoopComponent;
export const HotelDeadlinesSentinelCard = NoopComponent;
export const RoomOccupancyBuilder = NoopComponent;
export const TravelPeriodTagsPicker = NoopComponent;
export const DestinationTagsPicker = NoopComponent;
export const TravelIntentAiImporter = NoopComponent;
export const TravelAiImporterBanner = NoopComponent;
export const CANONICAL_SERVICE_TAGS: unknown[] = [];
export const AdvancedLeadTagsPicker = NoopComponent;
export const HotelAutocompleteInput = NoopComponent;
export const RadarMapWidget = NoopComponent;
export const GmapsScraperPanel = NoopComponent;
export const WebAgentPanel = NoopComponent;
export const UserGovernanceModal = NoopComponent;
export const GoDaddyDnsGuideCard = NoopComponent;
export const AdminLandingSectionsEditor = NoopComponent;
export const AdminLandingSectionDialog = NoopComponent;
export const AdminLandingHeroForm = NoopComponent;
export const AdminLandingModulesPlansEditor = NoopComponent;
export const AdminLandingPlansFaqEditor = NoopComponent;
export const DocumentsPanel = NoopComponent;
export const MergeCustomerDialog = NoopComponent;
export const CustomerSearchCombobox = NoopComponent;
export const WhatsAppLeadsInbox = NoopComponent;
export const RotaryQueueView = NoopComponent;
export const FieldRoutesView = NoopComponent;
export const NicheKanbanBoard = NoopComponent;
export const UniversalKanbanCard = NoopComponent;
export const FullViewportKanban = NoopComponent;
export const UnifiedEntityTimeline = NoopComponent;
export const AgendaHeatmap = NoopComponent;
export const WorkspaceDashboardSheet = NoopComponent;
export const StoreShareQrModal = NoopComponent;
export const WelcomeOnboardingModal = NoopComponent;
export const TaskCalendarView = NoopComponent;
export const MonthlyTimecardSheetModal = NoopComponent;
export const MedicalCertificateModal = NoopComponent;
export const HistoricalMonitorSheet = NoopComponent;
export const CompleteDeadlineDialog = NoopComponent;
export const PickingWizard = NoopComponent;
export const RmaRequestWizard = NoopComponent;
export const OrderEditWizard = NoopComponent;
export const ServiceSearchDialog = NoopComponent;
export const ManualAppointmentModal = NoopComponent;
export const SquadArchitectSheet = NoopComponent;
export const LeadImportModal = NoopComponent;
export const CampaignDraftCard = NoopComponent;
export const CampaignDynamicBlock = NoopComponent;
export const CompanyAiContextBar = NoopComponent;
export const ProUpgradePaywallModal = NoopComponent;
export const AiCurationUpgradeModal = NoopComponent;
export const MagicOnboardingCard = NoopComponent;
export const ArtifactTravelDossier = NoopComponent;
export const DocumentExportMenu = NoopComponent;
export const MediaGalleryField = NoopComponent;
export const AddressField = NoopComponent;
export const BidirectionalMediaUploader = NoopComponent;
export const SYSTEM_DESTINATIONS: unknown[] = [];
export const DestinationPicker = NoopComponent;
export const SearchableSelect = NoopComponent;
export const OccupationAutocomplete = NoopComponent;
export const MotionStudioPropsPanel = NoopComponent;
// Consolidação E2E 2026-12-13: seções/painéis de workspace exclusivos de cliente
export const PackageAncillaryServicesSection = NoopComponent;
export const PackageCommercialIntelligenceSection = NoopComponent;
export const PackagePoliciesAndRegulatorySection = NoopComponent;
export const PackageQuickTemplatesAndAiTools = NoopComponent;
export const TripContractorsPanel = NoopComponent;
export const VoucherPartiesReviewSection = NoopComponent;
export const ContractBatchOcrPanel = NoopComponent;
export const ContractSignersListCard = NoopComponent;
export const SignaturePositionerCanvas = NoopComponent;
export const BrandedAppSectionInspector = NoopComponent;
export const ANAMNESE_TAXONOMY: Record<string, unknown> = {};
export const AnamneseDocEditor = NoopComponent;
export const CurriculoGeneratorModal = NoopComponent;
export const WorkspaceCanonicalToolbar = NoopComponent;
export const parseSafeVisualFenceBlock = () => null;
export const isValidWaesyInternalRoute = () => null;
export const CopilotMessageRenderer = NoopComponent;
export const resolveChecklistItemLabel = () => "";
export const C360LeadAndCommerceView = NoopComponent;
export const TokenEconomyBanner = NoopComponent;
export const DataJudMiningPanel = NoopComponent;
export const PlacesMiningPanel = NoopComponent;
export const SpecializedUrlMiningPanel = NoopComponent;
export const WHATSAPP_SEARCH_EVENT_NAME = "waesy:open-whatsapp-search";
export const openWhatsAppUnifiedSearch = () => {};
export const WhatsAppUnifiedSearchModal = NoopComponent;
export const ProposalsSheetTable = NoopComponent;
export const ProposalInternalPricingPanel = NoopComponent;
export const WAESY_APP_PREVIEW_SELECT_SECTION = "WAESY_APP_PREVIEW_SELECT_SECTION";
export const WAESY_APP_PREVIEW_SELECT_TARGET = "WAESY_APP_PREVIEW_SELECT_TARGET";
export const WAESY_APP_PREVIEW_SECTION_ACTION = "WAESY_APP_PREVIEW_SECTION_ACTION";
export const BrandedAppDeviceStage = NoopComponent;
export const ProposalCommercialPanel = NoopComponent;
export const ContractPayersAndTravelersPanel = NoopComponent;
export const resolveC360EffectiveNiche = () => "";
export const isC360TourismNiche = () => false;
export const isC360HealthOrWellnessNiche = () => false;
export const shouldShowClinicalRecordsSection = () => false;
export const C360ContractsFinanceFormsView = NoopComponent;
export const BusSeatMap2D = NoopComponent;
export const GroupTourVoucherDialog = NoopComponent;
export const GroupTourSeatPolicyBar = NoopComponent;
export const GroupTourMonthlyClosingPanel = NoopComponent;
export const ProposalGridCard = NoopComponent;
export const HostingDomainConnectContent = NoopComponent;
export const HostingDomainConnectModal = NoopComponent;
export const QuickAnswersManagerModal = NoopComponent;
export const StudioTemplateFactory = NoopComponent;
export const COPILOT_ARTIFACT_TYPE_LABELS: Record<string, string> = {};
export const getSafeArtifactMediaUrl = () => null;
export const CopilotArtifactPanel = NoopComponent;
export const TripOverviewTab = NoopComponent;
export const TripServicesTab = NoopComponent;
export const TripDetailHeader = NoopComponent;
export const INITIAL_SERVICE_FORM = {
  title: "",
  description: "",
  duration_minutes: 30,
  price_cents: 5000,
  category: "geral",
  gender_target: "todos",
  modality: "in_store",
  image_url: null,
  status: "active",
  included_items: [] as string[],
  buffer_minutes_before: 0,
  buffer_minutes_after: 0,
  allows_overbooking: false,
  guidelines: "",
  cancellation_policy: "",
  resource_ids: [] as string[],
  default_commission_type: "percent",
  default_commission_value: 0,
  default_commission_base: "gross",
};
export const ServiceEditorSheet = NoopComponent;
export const ServiceBulkEditDialog = NoopComponent;
export const ServiceBulkActionsBar = NoopComponent;
export const CrmDashboardView = NoopComponent;
export const GroupTourPassenger360Dialog = NoopComponent;
export const VideoStudioTimeline = NoopComponent;
export const CartSheet = NoopComponent;
export const ItineraryDayEditor = NoopComponent;
export const FipeVehicleSelector = NoopComponent;
export const StoryHighlightUploader = NoopComponent;
export const DigitalFileDropzone = NoopComponent;
export const ListingFiscalSection = NoopComponent;
export const ChatEmbeddedEmailPanel = NoopComponent;
export const ChatEmbeddedSettingsPanel = NoopComponent;
export const CopilotDossierPanel = NoopComponent;
export const BuilderCodeExplorerModal = NoopComponent;
export const ResumeDocument = NoopComponent;
export const ResumeJobMatchingRail = NoopComponent;
export const ResumeAnalysisCard = NoopComponent;
export const LinkedInProfileImportModal = NoopComponent;
export const DestinationCuratedPinsManager = NoopComponent;
export const CardSettingsDrawer = NoopComponent;
export const LoanSimulationSheet = NoopComponent;
export const PixHubDrawer = NoopComponent;
export const InvoicePaymentDrawer = NoopComponent;
export const InstallmentTimelineDrawer = NoopComponent;
export const ProposalQuickPreviewSheet = NoopComponent;
export const ProposalPasswordDialog = NoopComponent;
export const LawsuitDetailsSheet = NoopComponent;
export const DeadlineFormSheet = NoopComponent;
export const TicketDetailModal = NoopComponent;
export const PaymentMethodsConfigPanel = NoopComponent;
export const SavedSignatureSettingsCard = NoopComponent;
export const WorkspaceCondoMagicLinksPanel = NoopComponent;
export const WorkspaceLocationsPanel = NoopComponent;
export const FilterBottomSheet = NoopComponent;
export const FilterTriggerButton = NoopComponent;
export const CompanyDeliveryManagerModal = NoopComponent;
export const DispatchDeliveryModal = NoopComponent;
export const EmployeeDocumentsPanel = NoopComponent;
export const AirportCombobox = NoopComponent;
export const AppCheckoutSheet = NoopComponent;
export const ClassifiedFilterSheet = NoopComponent;
export const SupermarketCartSheet = NoopComponent;
export const AppClientPortalChatView = NoopComponent;
export const AppClientPortalTicketsView = NoopComponent;
// DEC-672: Shims client-only de drawers/sheets e editor do App Studio (teto < 24.5 MB SSR)
export const AppProductDetailDrawer = NoopComponent;
export const AppItemDetailDrawer = NoopComponent;
export const AppHotOfferDetailSheet = NoopComponent;
export const AppInstallDrawer = NoopComponent;
export const AppServiceBookingSheet = NoopComponent;
export const AppDirectChatDrawer = NoopComponent;
export const AppProfileDocumentsView = NoopComponent;
export const BrandedAppChromeInspector = NoopComponent;
export const BrandedAppTemplateGallery = NoopComponent;
export const BrandedAppSectionPicker = NoopComponent;
export const BrandedAppMediaLibraryPanel = NoopComponent;
export const BrandedAppIdentityDomainPanel = NoopComponent;
export const BrandedAppSeoPanel = NoopComponent;
export const BrandedAppTelemetryPanel = NoopComponent;
export const BrandedAppAiPanel = NoopComponent;
export const SectionThumbnailPreview = NoopComponent;
export const TemplatePhoneMiniMockup = NoopComponent;
export const ServiceTileInspector = NoopComponent;
export const GlobalButtonsThemeEditor = NoopComponent;
export const ServiceDockCollectionEditor = NoopComponent;
export const AppClientPortalTab = NoopComponent;
export const AppContextualAuthCard = NoopComponent;
// Lote 2: Shims client-only para headroom seguro < 24.5 MiB no Cloudflare Worker
export const VoucherCanvasRenderer = NoopComponent;
export const TourismDynamicSearchPanel = NoopComponent;
export const CommercialPoliciesPanel = NoopComponent;
export const InteractiveDestinationMapPanel = NoopComponent;
export const OnlinePaymentGatewaysQuickPanel = NoopComponent;
export const SeoGeoOptimizationPanel = NoopComponent;
export const ArticleAdConfigModal = NoopComponent;
export const TravelerOverviewTab = NoopComponent;
export const InlinePostComposer = NoopComponent;
export const GroupTourOverviewTab = NoopComponent;
export const DigitalCompanionCard = NoopComponent;
export const ModalTripExperienceCard = NoopComponent;
export const SupermarketProductDetailModal = NoopComponent;
export const FacetedSearchSheet = NoopComponent;
export const BookingDrawerSheet = NoopComponent;
export const EditorialChannelPreview = NoopComponent;
export const ProposalWebShowcase = NoopComponent;
export const VoucherWebShowcase = NoopComponent;
export const TourismProposalAiDrawer = NoopComponent;
export const FlightRouteSvgMap = NoopComponent;
export const CruiseItinerarySection = NoopComponent;
export const StepByStepAuthPage = NoopComponent;
export const ChatCartCard = NoopComponent;
export const ChatOrderTrackerCard = NoopComponent;
export const ChatAppointmentCard = NoopComponent;
export const ChatQuoteCard = NoopComponent;
export const CopilotHotOfferWorkflowCard = NoopComponent;
export const TaskMediaAttachmentsPanel = NoopComponent;
export const TaskReferenceLinksPanel = NoopComponent;
export const ChatArtifactCard = NoopComponent;
export const AiLiveExtractionDisplay = NoopComponent;
export const OnboardingTeamCondoSection = NoopComponent;
export const CreditCardInvoiceView = NoopComponent;
export const ChatBentoGrid = NoopComponent;
export const InlineInteractiveMapBlock = NoopComponent;
export const TaskItemCard = NoopComponent;
export const TicketPurchaseModal = NoopComponent;
export const CopilotProjectKnowledgePanel = NoopComponent;
export const QuickStoreEditorDialog = NoopComponent;
export const SourceGiftsPanel = NoopComponent;
export const BrandedAppCmsThemeSection = NoopComponent;
export const OrdersSplitViewWorkbench = NoopComponent;
export const SponsorDossierSheet = NoopComponent;
export const SponsorFormDialog = NoopComponent;
export const SupportKpiStrip = NoopComponent;
export const SupportDashboardPanel = NoopComponent;
export const SupportInboundFormsPanel = NoopComponent;
export const SupportRmaPanel = NoopComponent;
export const SupportKnowledgePanel = NoopComponent;
