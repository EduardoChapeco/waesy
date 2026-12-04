export interface TourismStageConfig {
  id: string;
  title: string;
  dotColor: string;
  description: string;
}

export interface DynamicChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface DynamicChecklistGroup {
  id: string;
  title: string;
  items: DynamicChecklistItem[];
}

export interface TourismPipeCardDossierProps {
  lead: any;
  stages: TourismStageConfig[];
  team: Array<{ profile_id?: string; id?: string; name?: string; full_name?: string }>;
  proposals: any[];
  onClose: () => void;
  onMoveStage: (leadId: string, newStage: string) => void;
  onSaveLead: (updatedData: any) => Promise<void>;
  onPromoteToCustomer: (leadId: string) => Promise<any> | void;
  onGenerateProposal: (leadData: any) => void;
  onScheduleMeeting: (meetingData: {
    leadId: string;
    title: string;
    description: string | null;
    scheduledAt: string;
    meetingType: "call" | "video" | "in_person";
    durationMinutes: number;
  }) => Promise<void>;
  onToggleChecklist?: (itemId: string) => Promise<void>;
  onIssueContract?: (contractData: {
    leadId: string;
    contractTitle: string;
    packageSummary: string;
    totalValueCents: number;
    paymentConditions: string;
  }) => Promise<any>;
  onCopyContractLink?: (publicToken: string) => void;
  onOpenInternalWhatsAppChat?: (leadId: string) => Promise<void> | void;
  onIgnoreLead?: (leadId: string, scope?: "ignored" | "internal_team" | "supplier") => Promise<void> | void;
  customer360Data?: any;
  activeOnboardingForm?: any;
}

export const TOURISM_DOSSIER_INTEREST_TYPES = [
  { value: "package_flight", label: "Pacote Aéreo Completo" },
  { value: "hotel", label: "Somente Hospedagem / Resort" },
  { value: "package_ground", label: "Excursão Rodoviária / Terrestre" },
  { value: "flights", label: "Passagens Aéreas" },
  { value: "cruise", label: "Cruzeiro Marítimo" },
  { value: "visa", label: "Visto e Passaporte" },
  { value: "corporate", label: "Corporativo / Negócios" },
] as const;

export const TOURISM_DOSSIER_POPULAR_TAGS = [
  { name: "Família", color: "bg-blue-500" },
  { name: "Lua de Mel", color: "bg-rose-500" },
  { name: "Cruzeiro", color: "bg-cyan-500" },
  { name: "EUA/Disney", color: "bg-indigo-500" },
  { name: "Europa", color: "bg-emerald-500" },
  { name: "Nordeste", color: "bg-warning" },
  { name: "Alta Renda", color: "bg-violet-500" },
] as const;
