import React, { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plane,
  Hotel,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  FileText,
  ExternalLink,
  Send,
  Download,
  AlertTriangle,
  Loader2,
  Calendar,
  Users,
  MapPin,
  Pencil,
  Check,
  Smartphone,
  ShieldAlert,
  ArrowRight,
  Ticket,
  DollarSign,
  Globe,
  RefreshCw,
  Eye,
  EyeOff,
  FileCheck2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { FileAttachmentUpload } from '@/components/ui/file-attachment-upload';
import { toast } from 'sonner';
import {
  getDepartureWithChecklist,
  updateDepartureStage,
  updateDepartureDetails,
  toggleChecklistItem,
  addChecklistItem,
  deleteChecklistItem,
  uploadBoardingDocument,
  deleteBoardingDocument,
  deleteDepartureCard,
  updateDeparturePortalRequirements,
  listChecklistTemplates,
  applyChecklistTemplateToDeparture,
  resolveAirlineCheckinUrl,
  type DepartureWithChecklist,
  type DepartureDetailResponse,
  type DeparturePortalExtraFee,
  type DeparturePortalProcedure,
  type ChecklistItem,
  type ChecklistCategory,
  type DocumentType,
} from '@/services/travel-departures.functions';
import { syncTripRegulatoryAndVisasFn } from '@/services/travel-lifecycle.functions';
import { DEPARTURE_STAGES, type DepartureStage } from '@/types/travel-departures';

const QUICK_CHECKLIST_PRESETS: Array<{ label: string; category: ChecklistCategory }> = [
  { label: 'Conferir RG/CNH ou Passaporte válido', category: 'documentation' },
  { label: 'Enviar Voucher de Hotel ao cliente', category: 'hotel' },
  { label: 'Check-in aéreo 48h realizado', category: 'airline' },
  { label: 'Confirmar Transfer de chegada/saída', category: 'logistics' },
  { label: 'Enviar apólice de Seguro Viagem', category: 'insurance' },
  { label: 'Enviar Briefing de Embarque no WhatsApp', category: 'communication' },
];

export interface CardDetailPanelProps {
  departureId: string | null;
  open: boolean;
  onClose: () => void;
  onUpdated?: () => void;
  onOpenCompanionCard?: (departure: DepartureWithChecklist) => void;
  onExportGuidePdf?: (departure: DepartureWithChecklist) => void;
  storeId?: string;
}

type BriefingTemplateKey = 'd30' | 'd7' | 'd2' | 'd0' | 'd_plus_2';

const BRIEFING_TEMPLATE_LABELS: Record<BriefingTemplateKey, string> = {
  d30: 'D-30 Docs',
  d7: 'D-7 Kit/Vouchers',
  d2: 'D-2 Check-in 48h',
  d0: 'D-0 Embarque',
  d_plus_2: 'D+2 Pós-Venda',
};

const CATEGORY_LABELS: Record<ChecklistCategory, string> = {
  documentation: 'Documentação',
  health: 'Saúde & Vacinas',
  insurance: 'Seguro Viagem',
  financial: 'Taxas & Financeiro',
  logistics: 'Logística',
  communication: 'Comunicação',
  airline: 'Aéreo & Check-in',
  hotel: 'Hotel & Hospedagem',
  custom: 'Personalizado',
};

const CATEGORY_COLORS: Record<ChecklistCategory, string> = {
  documentation: 'text-blue-600 bg-blue-500/10 border-blue-500/20',
  health: 'text-emerald-600 bg-emerald-500/10 border-emerald-500/20',
  insurance: 'text-violet-600 bg-violet-500/10 border-violet-500/20',
  financial: 'text-warning-strong bg-warning/10 border-warning/20',
  logistics: 'text-orange-600 bg-orange-500/10 border-orange-500/20',
  communication: 'text-sky-600 bg-sky-500/10 border-sky-500/20',
  airline: 'text-indigo-600 bg-indigo-500/10 border-indigo-500/20',
  hotel: 'text-pink-600 bg-pink-500/10 border-pink-500/20',
  custom: 'text-muted-foreground bg-muted border-border',
};

const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  contract: 'Contrato/Reserva',
  airline_ticket: 'Bilhete Aéreo',
  hotel_voucher: 'Voucher Hotel',
  insurance_policy: 'Seguro Viagem',
  passport_copy: 'Passaporte',
  visa_stamp: 'Visto/Carimbo',
  vaccine_card: 'Cartão Vacinas',
  invoice: 'Nota Fiscal',
  transfer_voucher: 'Voucher Transfer',
  other: 'Outro',
};

export function CardDetailPanel({
  departureId,
  open,
  onClose,
  onUpdated,
  onOpenCompanionCard,
  onExportGuidePdf,
  storeId,
}: CardDetailPanelProps) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'checklist' | 'fees' | 'required_docs' | 'documents' | 'flight_hotel' | 'briefing'>('checklist');
  const [briefingKey, setBriefingKey] = useState<BriefingTemplateKey>('d7');

  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemCategory, setNewItemCategory] = useState<ChecklistCategory>('documentation');

  // New custom fee state
  const [newFeeTitle, setNewFeeTitle] = useState('');
  const [newFeeAmount, setNewFeeAmount] = useState('');
  const [newFeeUrl, setNewFeeUrl] = useState('');

  // New custom required doc state
  const [newProcTitle, setNewProcTitle] = useState('');
  const [newProcDeadline, setNewProcDeadline] = useState('');
  const [newProcUrl, setNewProcUrl] = useState('');

  const [docType, setDocType] = useState<DocumentType>('contract');
  const [docUrl, setDocUrl] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [airlineCode, setAirlineCode] = useState('');
  const [airlineLocator, setAirlineLocator] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [hotelName, setHotelName] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'departure'; label: string }
    | { kind: 'document'; docId: string }
    | null
  >(null);

  const isUuid = Boolean(departureId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(departureId));

  const { data: detailResponse, isLoading } = useQuery<DepartureDetailResponse | null>({
    queryKey: ['departure-detail', departureId],
    queryFn: async () => {
      if (!departureId || !isUuid) return null;
      return await getDepartureWithChecklist({ data: { departure_id: departureId } });
    },
    enabled: Boolean(departureId && isUuid && open),
  });

  const { data: customTemplates = [] } = useQuery({
    queryKey: ['boarding-checklist-templates', storeId],
    queryFn: () => listChecklistTemplates({ data: { store_id: storeId || undefined } }),
    enabled: Boolean(open && storeId),
  });

  const departure = detailResponse?.departure || null;
  const checklist = detailResponse?.checklist || [];
  const documents = detailResponse?.documents || [];
  const tripContext = detailResponse?.tripContext || null;
  const extraFees = tripContext?.extraFees || [];
  const requiredProcedures = tripContext?.requiredProcedures || [];

  React.useEffect(() => {
    if (departure) {
      setAirlineCode(departure.airline_code || '');
      setAirlineLocator(departure.airline_locator || '');
      setFlightNumber(departure.flight_number || '');
      setHotelName(departure.hotel_name || '');
      setNotes(departure.notes || '');
    }
  }, [departure]);

  const stageMutation = useMutation({
    mutationFn: (stage: DepartureStage) => {
      if (!departureId) throw new Error('ID não informado');
      return updateDepartureStage({ data: { id: departureId, stage } });
    },
    onSuccess: () => {
      toast.success('Estágio de embarque atualizado!');
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      qc.invalidateQueries({ queryKey: ['travel-departures'] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao atualizar estágio.'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ item_id, is_completed }: { item_id: string; is_completed: boolean }) =>
      toggleChecklistItem({ data: { item_id, departure_id: departureId || undefined, is_completed } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      qc.invalidateQueries({ queryKey: ['travel-departures'] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao atualizar checklist.'),
  });

  const addItemMutation = useMutation({
    mutationFn: (override?: { label: string; category: ChecklistCategory }) => {
      const label = (override?.label ?? newItemLabel).trim();
      const category = override?.category ?? newItemCategory;
      if (!departureId || !label) throw new Error('Dados inválidos');
      return addChecklistItem({
        data: {
          store_id: storeId || undefined,
          departure_id: departureId,
          label,
          category,
        },
      });
    },
    onSuccess: () => {
      toast.success('Item adicionado ao checklist!');
      setNewItemLabel('');
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao adicionar item.'),
  });

  const applyTemplateMutation = useMutation({
    mutationFn: (templateId: string) => {
      if (!departureId) throw new Error('Embarque inválido');
      return applyChecklistTemplateToDeparture({ data: { departure_id: departureId, template_id: templateId } });
    },
    onSuccess: (res) => {
      toast.success(`Template aplicado (${res.addedCount} novo(s) item(ns)).`);
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao aplicar template.'),
  });

  const detectRegulatoryMutation = useMutation({
    mutationFn: () => {
      if (!departure?.trip_id) throw new Error('Vincule este embarque a uma viagem para detectar taxas e documentos.');
      return syncTripRegulatoryAndVisasFn({ data: { tripId: departure.trip_id } });
    },
    onSuccess: (res: any) => {
      toast.success(`Motor regulatório sincronizado: ${res.detectedCount || 0} requisito(s) avaliado(s).`);
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      qc.invalidateQueries({ queryKey: ['travel-departures'] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao detectar taxas e documentos.'),
  });

  const updatePortalReqsMutation = useMutation({
    mutationFn: (payload: {
      extra_fees?: DeparturePortalExtraFee[];
      required_procedures?: DeparturePortalProcedure[];
    }) => {
      if (!departure?.trip_id) throw new Error('Viagem não vinculada.');
      return updateDeparturePortalRequirements({
        data: {
          trip_id: departure.trip_id,
          ...payload,
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      qc.invalidateQueries({ queryKey: ['travel-departures'] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao atualizar requisito.'),
  });

  const handleUpdateFee = (feeId: string, patch: Partial<DeparturePortalExtraFee>) => {
    const next = extraFees.map((f) => (f.id === feeId ? { ...f, ...patch } : f));
    updatePortalReqsMutation.mutate({ extra_fees: next });
  };

  const handleDeleteFee = (feeId: string) => {
    const next = extraFees.filter((f) => f.id !== feeId);
    updatePortalReqsMutation.mutate({ extra_fees: next });
  };

  const handleAddCustomFee = () => {
    if (!newFeeTitle.trim()) return;
    const next: DeparturePortalExtraFee[] = [
      ...extraFees,
      {
        id: `custom-fee-${Date.now()}`,
        title: newFeeTitle.trim(),
        amount_text: newFeeAmount.trim() || null,
        official_url: newFeeUrl.trim() || null,
        status: 'pendente',
        enabled: true,
      },
    ];
    updatePortalReqsMutation.mutate(
      { extra_fees: next },
      {
        onSuccess: () => {
          toast.success('Taxa adicionada e sincronizada com Minha Viagem!');
          setNewFeeTitle('');
          setNewFeeAmount('');
          setNewFeeUrl('');
        },
      },
    );
  };

  const handleUpdateProc = (procId: string, patch: Partial<DeparturePortalProcedure>) => {
    const next = requiredProcedures.map((p) => (p.id === procId ? { ...p, ...patch } : p));
    updatePortalReqsMutation.mutate({ required_procedures: next });
  };

  const handleDeleteProc = (procId: string) => {
    const next = requiredProcedures.filter((p) => p.id !== procId);
    updatePortalReqsMutation.mutate({ required_procedures: next });
  };

  const handleAddCustomProc = () => {
    if (!newProcTitle.trim()) return;
    const next: DeparturePortalProcedure[] = [
      ...requiredProcedures,
      {
        id: `custom-proc-${Date.now()}`,
        title: newProcTitle.trim(),
        category: 'document',
        status: 'pendente',
        enabled: true,
        deadline: newProcDeadline.trim() || null,
        official_url: newProcUrl.trim() || null,
      },
    ];
    updatePortalReqsMutation.mutate(
      { required_procedures: next },
      {
        onSuccess: () => {
          toast.success('Documento obrigatório adicionado e sincronizado com Minha Viagem!');
          setNewProcTitle('');
          setNewProcDeadline('');
          setNewProcUrl('');
        },
      },
    );
  };

  const deleteItemMutation = useMutation({
    mutationFn: (item_id: string) => deleteChecklistItem({ data: { item_id } }),
    onSuccess: () => {
      toast.success('Item removido do checklist.');
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao excluir item.'),
  });

  const uploadDocMutation = useMutation({
    mutationFn: async () => {
      if (!departureId || !docUrl.trim()) throw new Error('Selecione ou envie um documento válido.');
      return uploadBoardingDocument({
        data: {
          store_id: storeId || undefined,
          departure_id: departureId,
          document_type: docType,
          file_url: docUrl.trim(),
          file_name: `${DOC_TYPE_LABELS[docType]} - ${new Date().toLocaleDateString('pt-BR')}`,
        },
      });
    },
    onSuccess: () => {
      toast.success('Documento anexado com sucesso!');
      setDocUrl('');
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao anexar documento.'),
  });

  const deleteDocMutation = useMutation({
    mutationFn: (document_id: string) => deleteBoardingDocument({ data: { document_id } }),
    onSuccess: () => {
      toast.success('Documento excluído.');
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao excluir documento.'),
  });

  const deleteDepartureMutation = useMutation({
    mutationFn: () => {
      if (!departureId) throw new Error('ID não informado');
      return deleteDepartureCard({ data: { id: departureId } });
    },
    onSuccess: () => {
      toast.success('Cartão de embarque excluído.');
      qc.invalidateQueries({ queryKey: ['travel-departures'] });
      onUpdated?.();
      onClose();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao excluir embarque.'),
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!departureId) throw new Error('ID não informado');
      return updateDepartureDetails({
        data: {
          id: departureId,
          airline_code: airlineCode.trim().toUpperCase() || null,
          airline_locator: airlineLocator.trim().toUpperCase() || null,
          flight_number: flightNumber.trim().toUpperCase() || null,
          hotel_name: hotelName.trim() || null,
          notes: notes.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success('Informações atualizadas!');
      setIsEditing(false);
      qc.invalidateQueries({ queryKey: ['departure-detail', departureId] });
      qc.invalidateQueries({ queryKey: ['travel-departures'] });
      onUpdated?.();
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao salvar.'),
  });

  const checklistByCategory = useMemo(() => {
    const groups: Partial<Record<ChecklistCategory, ChecklistItem[]>> = {};
    checklist.forEach((item) => {
      const cat = item.category || 'custom';
      if (!groups[cat]) groups[cat] = [];
      groups[cat]!.push(item);
    });
    return groups;
  }, [checklist]);

  const daysUntilDeparture = useMemo(() => {
    if (!departure?.departure_date) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dep = new Date(departure.departure_date);
    dep.setHours(0, 0, 0, 0);
    return Math.round((dep.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }, [departure?.departure_date]);

  const checkinUrl = resolveAirlineCheckinUrl(departure?.airline_code || departure?.flight_number);
  const destinationLabel = departure?.destination || departure?.destination_city || 'Destino';

  const nextStage = useMemo(() => {
    if (!departure) return null;
    const idx = DEPARTURE_STAGES.findIndex((s) => s.id === departure.stage);
    if (idx === -1 || idx >= DEPARTURE_STAGES.length - 1) return null;
    return DEPARTURE_STAGES[idx + 1];
  }, [departure]);

  const briefingText = useMemo(() => {
    if (!departure) return '';
    const depDate = departure.departure_date
      ? new Date(departure.departure_date).toLocaleDateString('pt-BR')
      : 'A definir';
    const pnrLine = departure.airline_locator ? `Localizador (PNR): ${departure.airline_locator}` : null;
    const flightLine = departure.flight_number
      ? `Voo: ${departure.airline_code || ''} ${departure.flight_number}`.trim()
      : null;
    const hotelLine = departure.hotel_name ? `Hospedagem: ${departure.hotel_name}` : null;

    if (briefingKey === 'd30') {
      const pendingDocs = checklist.filter((i) => !i.is_completed && (i.category === 'documentation' || i.category === 'health'));
      return [
        `Olá, *${departure.client_name}*! Falta cerca de 1 mês para sua viagem para *${destinationLabel}* (${depDate}).`,
        '',
        'Conferência preventiva de documentação:',
        ...(pendingDocs.length > 0
          ? pendingDocs.map((i) => `- [Pendente] ${i.label}`)
          : ['- Documentação básica em dia. Confirme validade do RG/CNH ou Passaporte.']),
        '',
        'Se precisar de apoio com vistos, vacinas ou seguro viagem, responda esta mensagem.',
      ].join('\n');
    }

    if (briefingKey === 'd2') {
      return [
        `Olá, *${departure.client_name}*! A janela de check-in (48h) para *${destinationLabel}* já está aberta!`,
        '',
        `Embarque: ${depDate}`,
        ...(flightLine ? [flightLine] : []),
        ...(pnrLine ? [pnrLine] : []),
        ...(checkinUrl ? [`Link de Check-in Online: ${checkinUrl}`] : []),
        '',
        'Confirme seus assentos e tenha o documento original com foto em mãos. Qualquer imprevisto, chame nosso plantão.',
      ].join('\n');
    }

    if (briefingKey === 'd0') {
      return [
        `Chegou o dia do seu embarque para *${destinationLabel}*, *${departure.client_name}*!`,
        '',
        ...(flightLine ? [flightLine] : []),
        ...(pnrLine ? [pnrLine] : []),
        ...(hotelLine ? [hotelLine] : []),
        '',
        'Lembrete: chegue ao aeroporto com 2h de antecedência (nacional) ou 3h (internacional). Boa viagem!',
      ].join('\n');
    }

    if (briefingKey === 'd_plus_2') {
      return [
        `Olá, *${departure.client_name}*! Esperamos que tenha tido uma experiência incrível em *${destinationLabel}*.`,
        '',
        'Como foi o voo, a hospedagem e o atendimento da nossa equipe? Seu feedback é muito importante para continuarmos evoluindo.',
      ].join('\n');
    }

    // Default D-7 Kit/Vouchers
    const lines = [
      `*BRIEFING DE EMBARQUE — ${departure.client_name}*`,
      `Destino: ${destinationLabel}`,
      `Embarque: ${depDate}`,
    ];
    if (flightLine) lines.push(flightLine);
    if (pnrLine) lines.push(pnrLine);
    if (hotelLine) lines.push(hotelLine);
    if (checklist.length > 0) {
      lines.push('\n*Checklist de Pré-Embarque:*');
      checklist.forEach((item) => {
        lines.push(`${item.is_completed ? '[OK]' : '[Pendente]'} ${item.label}`);
      });
    }
    lines.push('\nTenha uma excelente viagem! Qualquer dúvida, estamos à disposição.');
    return lines.join('\n');
  }, [departure, checklist, destinationLabel, briefingKey, checkinUrl]);

  const handleShareBriefing = () => {
    if (!briefingText) return;
    const cleanPhone = (departure?.client_phone || '').replace(/\D/g, '');
    const url = cleanPhone
      ? `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(briefingText)}`
      : `https://wa.me/?text=${encodeURIComponent(briefingText)}`;
    window.open(url, '_blank');
  };

  const totalUnifiedDocs =
    documents.length + (tripContext?.vouchers.length || 0) + (tripContext?.officialDocuments.length || 0);

  return (
    <>
      <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
        <SheetContent
          side="right"
          size="dossier"
          className="flex flex-col p-0 bg-background text-foreground border-l border-border/70"
        >
          {isLoading ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-primary" />
              <p className="text-xs text-muted-foreground font-mono">Carregando dossiê de embarque...</p>
            </div>
          ) : !departure ? (
            <div className="p-8 text-center space-y-3">
              <AlertTriangle className="size-8 text-warning-strong mx-auto" />
              <p className="text-sm font-bold text-foreground">Embarque não encontrado</p>
              <Button variant="outline" size="sm" onClick={onClose} className="h-11 rounded-lg">
                Fechar
              </Button>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              {/* Header com resumo operacional */}
              <div className="p-5 border-b border-border/60 bg-muted/20 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="text-2xs font-bold uppercase">
                        {departure.destination_type === 'international'
                          ? 'Internacional'
                          : departure.destination_type === 'cruise'
                            ? 'Cruzeiro'
                            : 'Nacional'}
                      </Badge>
                      {tripContext?.tripNumber && (
                        <Badge variant="secondary" className="text-2xs font-mono">
                          {tripContext.tripNumber}
                        </Badge>
                      )}
                      {tripContext?.operatorName && (
                        <Badge variant="outline" className="text-2xs">
                          {tripContext.operatorName}
                        </Badge>
                      )}
                      {daysUntilDeparture !== null && (
                        <Badge
                          variant="outline"
                          className={`text-2xs font-bold ${
                            daysUntilDeparture <= 1
                              ? 'bg-red-500/10 text-red-600 border-red-500/30'
                              : daysUntilDeparture <= 3
                                ? 'bg-warning/10 text-warning-strong border-warning/30'
                                : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                          }`}
                        >
                          {daysUntilDeparture === 0
                            ? 'Embarque Hoje'
                            : daysUntilDeparture < 0
                              ? `Embarcou há ${Math.abs(daysUntilDeparture)}d`
                              : `Faltam ${daysUntilDeparture} dias`}
                        </Badge>
                      )}
                    </div>
                    <h3 className="text-lg font-black text-foreground leading-tight">{departure.client_name}</h3>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1 font-semibold text-foreground">
                        <MapPin className="size-3.5 text-primary" />
                        {destinationLabel}
                      </span>
                      {departure.departure_date && (
                        <span className="flex items-center gap-1 font-mono">
                          <Calendar className="size-3.5" />
                          {new Date(departure.departure_date).toLocaleDateString('pt-BR')}
                          {departure.return_date
                            ? ` -> ${new Date(departure.return_date).toLocaleDateString('pt-BR')}`
                            : ''}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Users className="size-3.5" />
                        {tripContext?.passengers.length || departure.passengers_count || 1} Pax
                      </span>
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      setConfirmAction({ kind: 'departure', label: departure.client_name || 'este passageiro' })
                    }
                    disabled={deleteDepartureMutation.isPending}
                    className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                    title="Excluir embarque"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>

                {/* Controle de Estágio + Ações Rápidas */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Estágio do embarque"
                    value={departure.stage}
                    onChange={(e) => stageMutation.mutate(e.target.value as DepartureStage)}
                    disabled={stageMutation.isPending}
                    className="h-11 px-3 rounded-lg border border-input bg-background text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {DEPARTURE_STAGES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>

                  {nextStage && (
                    <Button
                      size="sm"
                      variant="default"
                      disabled={stageMutation.isPending}
                      onClick={() => stageMutation.mutate(nextStage.id)}
                      className="h-11 px-3 gap-2 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      <span>Avançar: {nextStage.shortLabel}</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  )}

                  {departure.trip_id && (
                    <Button asChild size="sm" variant="outline" className="h-11 px-3 gap-2 text-xs font-semibold rounded-lg">
                      <Link to="/workspace/turismo/viagens/$id" params={{ id: departure.trip_id }}>
                        <ExternalLink className="size-3.5" />
                        <span>Dossiê Viagem</span>
                      </Link>
                    </Button>
                  )}

                  {departure.trip_id && (
                    <Button asChild size="sm" variant="outline" className="h-11 px-3 gap-2 text-xs font-semibold rounded-lg">
                      <Link to="/viajante/viagem/$id" params={{ id: departure.trip_id }}>
                        <Globe className="size-3.5" />
                        <span>Portal</span>
                      </Link>
                    </Button>
                  )}

                  {onOpenCompanionCard && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenCompanionCard(departure)}
                      className="h-11 px-3 gap-2 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Smartphone className="size-3.5" />
                      <span>Cartão 9:16</span>
                    </Button>
                  )}

                  {onExportGuidePdf && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onExportGuidePdf(departure)}
                      className="h-11 px-3 gap-2 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Download className="size-3.5" />
                      <span>Guia PDF</span>
                    </Button>
                  )}
                </div>

                {/* Alertas Operacionais Sincronizados */}
                {tripContext &&
                  (tripContext.financialSummary.overdueCount > 0 ||
                    tripContext.openIncidentsCount > 0 ||
                    tripContext.visas.some((v) => v.status !== 'aprovado' && v.status !== 'approved') ||
                    tripContext.passengers.some((p) => p.passportWarning)) && (
                    <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 flex flex-wrap items-center gap-2 text-xs">
                      <ShieldAlert className="size-4 text-warning-strong shrink-0" />
                      {tripContext.financialSummary.overdueCount > 0 && (
                        <Badge variant="destructive" className="text-2xs gap-1">
                          <DollarSign className="size-3" />
                          {tripContext.financialSummary.overdueCount} parcela(s) vencida(s)
                        </Badge>
                      )}
                      {tripContext.visas.filter((v) => v.status !== 'aprovado' && v.status !== 'approved').length > 0 && (
                        <Badge variant="outline" className="text-2xs border-warning/50 text-warning-strong">
                          Visto pendente
                        </Badge>
                      )}
                      {tripContext.passengers.filter((p) => p.passportWarning).length > 0 && (
                        <Badge variant="destructive" className="text-2xs">
                          Passaporte vencendo/vencido
                        </Badge>
                      )}
                      {tripContext.openIncidentsCount > 0 && (
                        <Badge variant="destructive" className="text-2xs">
                          {tripContext.openIncidentsCount} incidente(s) aberto(s)
                        </Badge>
                      )}
                    </div>
                  )}

                {/* Navegação por Abas */}
                <div className="tab-list flex border-b border-border/60 gap-2 -mb-5 pt-1 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'checklist', label: `Checklist (${checklist.length})` },
                    { id: 'fees', label: `Taxas (${extraFees.length})` },
                    { id: 'required_docs', label: `Docs Necessários (${requiredProcedures.length})` },
                    { id: 'documents', label: `Vouchers & Anexos (${totalUnifiedDocs})` },
                    { id: 'flight_hotel', label: 'Voo, Hotel & Pax' },
                    { id: 'briefing', label: 'Régua WhatsApp' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`px-3 py-3 text-xs font-bold border-b-2 transition-colors duration-200 cursor-pointer min-h-11 whitespace-nowrap ${
                        activeTab === tab.id
                          ? 'border-primary text-primary'
                          : 'border-transparent text-muted-foreground hover:text-foreground'
                      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Conteúdo das Abas */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* ABA 1: CHECKLIST */}
                {activeTab === 'checklist' && (
                  <div className="space-y-5">
                    {Object.entries(checklistByCategory).map(([cat, items]) => (
                      <div key={cat} className="space-y-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={`text-2xs font-bold uppercase ${CATEGORY_COLORS[cat as ChecklistCategory] || CATEGORY_COLORS.custom}`}
                          >
                            {CATEGORY_LABELS[cat as ChecklistCategory] || 'Personalizado'}
                          </Badge>
                          <span className="text-2xs text-muted-foreground font-mono">
                            {items?.filter((i) => i.is_completed).length}/{items?.length} concluídos
                          </span>
                        </div>
                        <div className="space-y-2">
                          {items?.map((item) => (
                            <div
                              key={item.id}
                              className={`p-3 rounded-lg border transition-colors duration-200 flex items-center justify-between gap-3 ${
                                item.is_completed
                                  ? 'bg-emerald-500/5 border-emerald-500/20'
                                  : 'bg-card border-border/70 hover:border-primary/40'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleMutation.mutate({ item_id: item.id, is_completed: !item.is_completed })}
                                className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer min-h-11 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {item.is_completed ? (
                                  <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                                ) : (
                                  <Circle className="size-4 text-muted-foreground shrink-0" />
                                )}
                                <span
                                  className={`text-xs font-medium leading-tight ${
                                    item.is_completed ? 'line-through text-muted-foreground' : 'text-foreground'
                                  }`}
                                >
                                  {item.label}
                                </span>
                              </button>

                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => deleteItemMutation.mutate(item.id)}
                                className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                                title="Remover item"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}

                    {checklist.length === 0 && (
                      <p className="text-xs text-muted-foreground italic text-center py-6">
                        Nenhum item de checklist configurado para este embarque.
                      </p>
                    )}

                    {/* Checklists Rápidos (1 clique) + Aplicar Template */}
                    <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs font-bold text-foreground">Checklist Rápido (1 clique)</Label>
                        {customTemplates.length > 0 && (
                          <select
                            aria-label="Aplicar template customizado"
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                applyTemplateMutation.mutate(e.target.value);
                                e.target.value = '';
                              }
                            }}
                            disabled={applyTemplateMutation.isPending}
                            className="h-11 px-3 rounded-lg border border-input bg-background text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <option value="">Aplicar template salvo...</option>
                            {customTemplates.map((tpl) => (
                              <option key={tpl.id} value={tpl.id}>
                                {tpl.name} ({tpl.items.length} itens)
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {QUICK_CHECKLIST_PRESETS.filter(
                          (preset) => !checklist.some((c) => c.label.toLowerCase() === preset.label.toLowerCase()),
                        ).map((preset) => (
                          <Button
                            key={preset.label}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={addItemMutation.isPending}
                            onClick={() => addItemMutation.mutate(preset)}
                            className="h-11 px-3 text-xs rounded-lg cursor-pointer"
                          >
                            <Plus className="size-3.5 mr-1" />
                            {preset.label}
                          </Button>
                        ))}
                      </div>
                    </div>

                    {/* Adicionar Novo Item */}
                    <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
                      <Label className="text-xs font-bold text-foreground">Novo Item Personalizado</Label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          aria-label="Categoria do item"
                          value={newItemCategory}
                          onChange={(e) => setNewItemCategory(e.target.value as ChecklistCategory)}
                          className="h-11 px-3 rounded-lg border border-input bg-background text-xs shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                        <Input
                          value={newItemLabel}
                          onChange={(e) => setNewItemLabel(e.target.value)}
                          placeholder="Descrição da pendência..."
                          className="h-11 text-xs flex-1 rounded-lg"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newItemLabel.trim()) addItemMutation.mutate(undefined);
                          }}
                        />
                        <Button
                          disabled={!newItemLabel.trim() || addItemMutation.isPending}
                          onClick={() => addItemMutation.mutate(undefined)}
                          className="h-11 px-4 rounded-lg font-bold text-xs cursor-pointer shrink-0"
                        >
                          <Plus className="size-4 mr-1" />
                          Adicionar
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ABA 2: TAXAS & PAGAMENTOS DO DESTINO / ESCALAS (SEPARADO DE DOCUMENTOS) */}
                {activeTab === 'fees' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-1">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <DollarSign className="size-4 text-primary" />
                          Taxas Governamentais, Ambientais &amp; Escalas
                        </h4>
                        <p className="text-2xs text-muted-foreground">
                          Sincronizado em tempo real com Minha Viagem (separado do preço do pacote).
                        </p>
                      </div>
                      {departure.trip_id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={detectRegulatoryMutation.isPending}
                          onClick={() => detectRegulatoryMutation.mutate()}
                          className="h-11 px-3 gap-2 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <RefreshCw className={`size-3.5 ${detectRegulatoryMutation.isPending ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                          Detectar Taxas &amp; Docs
                        </Button>
                      )}
                    </div>

                    {!departure.trip_id ? (
                      <div className="p-4 rounded-lg border border-border/60 bg-muted/20 text-xs text-muted-foreground">
                        Este cartão é manual e ainda não está vinculado a uma viagem oficial.
                      </div>
                    ) : (
                      <>
                        {extraFees.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic text-center py-6">
                            Nenhuma taxa cadastrada. Clique em &ldquo;Detectar Taxas &amp; Docs&rdquo; ou adicione abaixo.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {extraFees.map((fee) => (
                              <div
                                key={fee.id}
                                className="p-4 rounded-lg border border-border/70 bg-card space-y-3"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-xs font-bold text-foreground">{fee.title}</p>
                                      {fee.airport_iata && (
                                        <Badge variant="outline" className="text-2xs font-mono">
                                          Escala {fee.airport_iata}
                                        </Badge>
                                      )}
                                      {fee.amount_text && (
                                        <Badge variant="secondary" className="text-2xs font-mono">
                                          {fee.amount_text}
                                        </Badge>
                                      )}
                                    </div>
                                    {fee.deadline && (
                                      <p className="text-2xs text-muted-foreground font-mono">
                                        Prazo sugerido: {fee.deadline}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => handleUpdateFee(fee.id, { enabled: !fee.enabled })}
                                      className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer"
                                      title={fee.enabled ? 'Visível no App Minha Viagem' : 'Oculto no App Minha Viagem'}
                                    >
                                      {fee.enabled ? <Eye className="size-4 text-primary" /> : <EyeOff className="size-4 text-muted-foreground" />}
                                    </Button>
                                    {fee.official_url && (
                                      <Button asChild size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-lg">
                                        <a href={fee.official_url} target="_blank" rel="noreferrer" title="Site oficial de pagamento">
                                          <ExternalLink className="size-4" />
                                        </a>
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => handleDeleteFee(fee.id)}
                                      className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                                      title="Remover taxa"
                                    >
                                      <Trash2 className="size-4" />
                                    </Button>
                                  </div>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                  {(
                                    [
                                      { id: 'pago', label: 'Pago' },
                                      { id: 'nao_pago', label: 'Não Pago' },
                                      { id: 'pendente', label: 'Pendente' },
                                      { id: 'cortesia', label: 'Cortesia' },
                                    ] as const
                                  ).map((st) => (
                                    <Button
                                      key={st.id}
                                      type="button"
                                      size="sm"
                                      variant={fee.status === st.id ? 'default' : 'outline'}
                                      disabled={updatePortalReqsMutation.isPending}
                                      onClick={() => handleUpdateFee(fee.id, { status: st.id })}
                                      className="h-11 px-3 text-xs font-semibold rounded-lg cursor-pointer"
                                    >
                                      {st.label}
                                    </Button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
                          <Label className="text-xs font-bold text-foreground">Adicionar Taxa / Pagamento Manual</Label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              value={newFeeTitle}
                              onChange={(e) => setNewFeeTitle(e.target.value)}
                              placeholder="Ex: TPA Noronha, Visitax, Resort Fee"
                              className="h-11 text-xs rounded-lg sm:col-span-2"
                            />
                            <Input
                              value={newFeeAmount}
                              onChange={(e) => setNewFeeAmount(e.target.value)}
                              placeholder="Estimativa (ex: R$ 97,16/dia)"
                              className="h-11 text-xs rounded-lg"
                            />
                            <Input
                              value={newFeeUrl}
                              onChange={(e) => setNewFeeUrl(e.target.value)}
                              placeholder="Link oficial (opcional)"
                              className="h-11 text-xs rounded-lg"
                            />
                          </div>
                          <Button
                            type="button"
                            disabled={!newFeeTitle.trim() || updatePortalReqsMutation.isPending}
                            onClick={handleAddCustomFee}
                            className="w-full h-11 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            <Plus className="size-4 mr-1" />
                            Adicionar Taxa
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* ABA 3: DOCUMENTAÇÃO NECESSÁRIA & VISTOS (SEPARADO DE TAXAS) */}
                {activeTab === 'required_docs' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-1">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <FileCheck2 className="size-4 text-primary" />
                          Documentação Obrigatória, Vistos &amp; Vacinas
                        </h4>
                        <p className="text-2xs text-muted-foreground">
                          Ative ou oculte cada item no App Minha Viagem do passageiro.
                        </p>
                      </div>
                      {departure.trip_id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={detectRegulatoryMutation.isPending}
                          onClick={() => detectRegulatoryMutation.mutate()}
                          className="h-11 px-3 gap-2 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <RefreshCw className={`size-3.5 ${detectRegulatoryMutation.isPending ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                          Detectar Documentos
                        </Button>
                      )}
                    </div>

                    {!departure.trip_id ? (
                      <div className="p-4 rounded-lg border border-border/60 bg-muted/20 text-xs text-muted-foreground">
                        Este cartão é manual e ainda não está vinculado a uma viagem oficial.
                      </div>
                    ) : (
                      <>
                        {requiredProcedures.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic text-center py-6">
                            Nenhum documento obrigatório listado ainda. Clique em &ldquo;Detectar Documentos&rdquo; ou adicione abaixo.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {requiredProcedures.map((proc) => (
                              <div
                                key={proc.id}
                                className="p-4 rounded-lg border border-border/70 bg-card space-y-3"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 space-y-1">
                                    <p className="text-xs font-bold text-foreground">{proc.title}</p>
                                    <div className="flex items-center gap-2 flex-wrap text-2xs text-muted-foreground">
                                      {proc.deadline && <span className="font-mono">Prazo: {proc.deadline}</span>}
                                      {proc.proof_url && (
                                        <a
                                          href={proc.proof_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="text-primary font-semibold hover:underline"
                                        >
                                          Ver comprovante enviado
                                        </a>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => handleUpdateProc(proc.id, { enabled: !proc.enabled })}
                                      className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer"
                                      title={proc.enabled ? 'Visível no App Minha Viagem' : 'Oculto no App Minha Viagem'}
                                    >
                                      {proc.enabled ? <Eye className="size-4 text-primary" /> : <EyeOff className="size-4 text-muted-foreground" />}
                                    </Button>
                                    {proc.official_url && (
                                      <Button asChild size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-lg">
                                        <a href={proc.official_url} target="_blank" rel="noreferrer" title="Portal oficial">
                                          <ExternalLink className="size-4" />
                                        </a>
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => handleDeleteProc(proc.id)}
                                      className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                                      title="Remover documento"
                                    >
                                      <Trash2 className="size-4" />
                                    </Button>
                                  </div>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                  {(
                                    [
                                      { id: 'pendente', label: 'Pendente' },
                                      { id: 'em_analise', label: 'Em Análise' },
                                      { id: 'concluido', label: 'Concluído' },
                                    ] as const
                                  ).map((st) => (
                                    <Button
                                      key={st.id}
                                      type="button"
                                      size="sm"
                                      variant={proc.status === st.id || (st.id === 'concluido' && proc.status === 'visto_emitido') ? 'default' : 'outline'}
                                      disabled={updatePortalReqsMutation.isPending}
                                      onClick={() => handleUpdateProc(proc.id, { status: st.id })}
                                      className="h-11 px-3 text-xs font-semibold rounded-lg cursor-pointer"
                                    >
                                      {st.label}
                                    </Button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
                          <Label className="text-xs font-bold text-foreground">Adicionar Documento Obrigatório</Label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              value={newProcTitle}
                              onChange={(e) => setNewProcTitle(e.target.value)}
                              placeholder="Ex: Passaporte válido, CIVP Febre Amarela, Autorização Menor"
                              className="h-11 text-xs rounded-lg sm:col-span-2"
                            />
                            <Input
                              type="date"
                              value={newProcDeadline}
                              onChange={(e) => setNewProcDeadline(e.target.value)}
                              className="h-11 text-xs rounded-lg"
                            />
                            <Input
                              value={newProcUrl}
                              onChange={(e) => setNewProcUrl(e.target.value)}
                              placeholder="Link oficial (opcional)"
                              className="h-11 text-xs rounded-lg"
                            />
                          </div>
                          <Button
                            type="button"
                            disabled={!newProcTitle.trim() || updatePortalReqsMutation.isPending}
                            onClick={handleAddCustomProc}
                            className="w-full h-11 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            <Plus className="size-4 mr-1" />
                            Adicionar Documento Necessário
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* ABA 2: VOUCHERS & DOCUMENTOS UNIFICADOS */}
                {activeTab === 'documents' && (
                  <div className="space-y-5">
                    {/* Vouchers sincronizados da Viagem */}
                    {tripContext && tripContext.vouchers.length > 0 && (
                      <div className="space-y-2">
                        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
                          <Ticket className="size-3.5 text-primary" />
                          Vouchers Emitidos ({tripContext.vouchers.length})
                        </Label>
                        <div className="space-y-2">
                          {tripContext.vouchers.map((v) => (
                            <div
                              key={v.id}
                              className="p-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-foreground truncate">{v.title || v.voucher_code}</p>
                                <p className="text-2xs text-muted-foreground font-mono">
                                  {v.voucher_type || 'general'} · {v.status || 'issued'}
                                </p>
                              </div>
                              {v.public_token ? (
                                <Button asChild size="sm" variant="outline" className="h-11 px-3 text-xs rounded-lg">
                                  <Link to="/voucher/$token" params={{ token: v.public_token }}>
                                    <ExternalLink className="size-3.5 mr-1" />
                                    Abrir
                                  </Link>
                                </Button>
                              ) : v.pdf_url ? (
                                <Button asChild size="sm" variant="outline" className="h-11 px-3 text-xs rounded-lg">
                                  <a href={v.pdf_url} target="_blank" rel="noreferrer">
                                    <ExternalLink className="size-3.5 mr-1" />
                                    PDF
                                  </a>
                                </Button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Documentos Oficiais da Viagem */}
                    {tripContext && tripContext.officialDocuments.length > 0 && (
                      <div className="space-y-2">
                        <Label className="text-xs font-bold text-foreground">
                          Documentos Oficiais da Viagem ({tripContext.officialDocuments.length})
                        </Label>
                        <div className="space-y-2">
                          {tripContext.officialDocuments.map((od) => (
                            <div
                              key={od.id}
                              className="p-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-foreground truncate">{od.title}</p>
                                <p className="text-2xs text-muted-foreground">{od.document_type || 'Documento oficial'}</p>
                              </div>
                              <Button asChild size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-lg">
                                <a href={od.file_url} target="_blank" rel="noreferrer" title="Visualizar arquivo">
                                  <ExternalLink className="size-3.5" />
                                </a>
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Anexos diretos do Embarque */}
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-foreground">
                        Anexos de Embarque ({documents.length})
                      </Label>
                      {documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="p-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                              <FileText className="size-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-foreground truncate">{DOC_TYPE_LABELS[doc.document_type]}</p>
                              <p className="text-2xs text-muted-foreground truncate">{doc.file_name || 'Arquivo anexo'}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {doc.ocr_status === 'completed' && (
                              <Badge variant="outline" className="text-2xs text-emerald-600 border-emerald-500/30">
                                OCR
                              </Badge>
                            )}
                            <Button asChild size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground">
                              <a href={doc.file_url} target="_blank" rel="noreferrer" title="Visualizar arquivo">
                                <ExternalLink className="size-3.5" />
                              </a>
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setConfirmAction({ kind: 'document', docId: doc.id })}
                              disabled={deleteDocMutation.isPending}
                              className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                              title="Excluir documento"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}

                      {totalUnifiedDocs === 0 && (
                        <p className="text-xs text-muted-foreground italic text-center py-6">
                          Nenhum voucher ou documento anexado ainda.
                        </p>
                      )}
                    </div>

                    {/* Upload de Novo Documento */}
                    <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
                      <Label className="text-xs font-bold text-foreground">Anexar Documento de Viagem</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label className="text-2xs text-muted-foreground">Tipo de Documento</Label>
                          <select
                            aria-label="Tipo de documento"
                            value={docType}
                            onChange={(e) => setDocType(e.target.value as DocumentType)}
                            className="w-full h-11 px-3 rounded-lg border border-input bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-2xs text-muted-foreground">Arquivo</Label>
                          <FileAttachmentUpload
                            value={docUrl}
                            onChange={setDocUrl}
                            helperText="Selecionar PDF ou imagem..."
                          />
                        </div>
                      </div>
                      <Button
                        onClick={() => uploadDocMutation.mutate()}
                        disabled={!docUrl || uploadDocMutation.isPending}
                        className="w-full rounded-lg font-bold text-xs h-11 min-h-11 gap-2 cursor-pointer"
                      >
                        {uploadDocMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Plus className="size-3.5" />
                        )}
                        Salvar Documento Anexado
                      </Button>
                    </div>
                  </div>
                )}

                {/* ABA 3: VOO, HOSPEDAGEM & PASSAGEIROS */}
                {activeTab === 'flight_hotel' && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg border border-border/70 bg-card space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <Plane className="size-4 text-primary" />
                          Detalhes do Voo e Check-in
                        </h4>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsEditing(!isEditing)}
                          className="h-11 min-h-11 px-3 text-xs font-bold rounded-lg cursor-pointer"
                        >
                          {isEditing ? <Check className="size-3.5 mr-1 text-emerald-500" /> : <Pencil className="size-3.5 mr-1" />}
                          {isEditing ? 'Fechar Edição' : 'Editar'}
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground">CIA Aérea</Label>
                          {isEditing ? (
                            <Input
                              value={airlineCode}
                              onChange={(e) => setAirlineCode(e.target.value.toUpperCase())}
                              placeholder="LA, G3, AD"
                              maxLength={5}
                              className="h-11 text-xs font-mono font-bold uppercase"
                            />
                          ) : (
                            <p className="text-xs font-bold font-mono text-foreground">
                              {departure.airline_code || 'Não informada'}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground">Número do Voo</Label>
                          {isEditing ? (
                            <Input
                              value={flightNumber}
                              onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
                              placeholder="Ex: LA3214"
                              className="h-11 text-xs font-mono"
                            />
                          ) : (
                            <p className="text-xs font-bold font-mono text-foreground">
                              {departure.flight_number || 'Não informado'}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground">Localizador / PNR</Label>
                          {isEditing ? (
                            <Input
                              value={airlineLocator}
                              onChange={(e) => setAirlineLocator(e.target.value.toUpperCase())}
                              placeholder="Ex: ABC123"
                              className="h-11 text-xs font-mono font-bold uppercase"
                            />
                          ) : (
                            <p className="text-xs font-bold font-mono text-foreground">
                              {departure.airline_locator || 'Não informado'}
                            </p>
                          )}
                        </div>
                      </div>

                      {checkinUrl && (
                        <div className="pt-2">
                          <Button asChild size="sm" variant="outline" className="w-full h-11 text-xs font-bold gap-2 rounded-lg">
                            <a href={checkinUrl} target="_blank" rel="noreferrer">
                              <ExternalLink className="size-3.5" />
                              Acessar Check-in Oficial da Companhia Aérea
                            </a>
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Detalhes do Hotel */}
                    <div className="p-4 rounded-lg border border-border/70 bg-card space-y-3">
                      <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                        <Hotel className="size-4 text-primary" />
                        Hospedagem e Hotel
                      </h4>
                      <div className="space-y-1">
                        <Label className="text-2xs text-muted-foreground">Nome do Hotel / Resort</Label>
                        {isEditing ? (
                          <Input
                            value={hotelName}
                            onChange={(e) => setHotelName(e.target.value)}
                            placeholder="Ex: Grand Palladium Resort"
                            className="h-11 text-xs"
                          />
                        ) : (
                          <p className="text-xs font-bold text-foreground">
                            {departure.hotel_name || 'Hospedagem não informada'}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Passageiros Sincronizados da Viagem */}
                    {tripContext && tripContext.passengers.length > 0 && (
                      <div className="p-4 rounded-lg border border-border/70 bg-card space-y-3">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <Users className="size-4 text-primary" />
                          Passageiros ({tripContext.passengers.length})
                        </h4>
                        <div className="space-y-2">
                          {tripContext.passengers.map((pax) => (
                            <div
                              key={pax.id}
                              className="flex items-center justify-between gap-2 text-xs py-2 border-b border-border/40 last:border-b-0"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-foreground truncate">{pax.full_name}</p>
                                <p className="text-2xs text-muted-foreground font-mono">
                                  {pax.document ? `${pax.document_type || 'Doc'}: ${pax.document}` : 'Documento pendente'}
                                </p>
                              </div>
                              {pax.passportWarning === 'expired' && (
                                <Badge variant="destructive" className="text-2xs shrink-0">
                                  Vencido
                                </Badge>
                              )}
                              {pax.passportWarning === 'expiring_soon' && (
                                <Badge variant="outline" className="text-2xs border-warning/50 text-warning-strong shrink-0">
                                  Validade &lt; 6m
                                </Badge>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Observações Operacionais */}
                    <div className="p-4 rounded-lg border border-border/70 bg-card space-y-2">
                      <Label className="text-xs font-bold text-foreground">Observações Operacionais e Cuidados</Label>
                      {isEditing ? (
                        <Textarea
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Instruções especiais, conexões curtas, bagagem diferenciada..."
                          className="rounded-lg text-xs resize-none"
                          rows={3}
                        />
                      ) : (
                        <p className="text-xs text-muted-foreground whitespace-pre-wrap">
                          {departure.notes || 'Nenhuma observação informada.'}
                        </p>
                      )}
                    </div>

                    {isEditing && (
                      <Button
                        onClick={() => updateMutation.mutate()}
                        disabled={updateMutation.isPending}
                        className="w-full h-11 rounded-lg font-bold text-xs cursor-pointer"
                      >
                        Salvar Alterações
                      </Button>
                    )}
                  </div>
                )}

                {/* ABA 4: RÉGUA DE BRIEFING WHATSAPP */}
                {activeTab === 'briefing' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(BRIEFING_TEMPLATE_LABELS) as BriefingTemplateKey[]).map((key) => (
                        <Button
                          key={key}
                          type="button"
                          size="sm"
                          variant={briefingKey === key ? 'default' : 'outline'}
                          onClick={() => setBriefingKey(key)}
                          className="h-11 px-3 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          {BRIEFING_TEMPLATE_LABELS[key]}
                        </Button>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-foreground">
                        Mensagem Pré-Formatada ({BRIEFING_TEMPLATE_LABELS[briefingKey]})
                      </Label>
                      <Textarea
                        value={briefingText}
                        readOnly
                        rows={12}
                        className="font-mono text-xs bg-muted/30 rounded-lg"
                      />
                    </div>

                    <Button
                      onClick={handleShareBriefing}
                      className="w-full h-11 gap-2 font-bold text-xs rounded-lg cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      Enviar pelo WhatsApp
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(confirmAction)} onOpenChange={(isOpen) => { if (!isOpen) setConfirmAction(null); }}>
        <AlertDialogContent className="max-w-md rounded-lg p-6 border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold">
              {confirmAction?.kind === 'departure' ? 'Excluir cartão de embarque?' : 'Excluir documento?'}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {confirmAction?.kind === 'departure'
                ? `Tem certeza que deseja excluir o cartão de embarque de ${confirmAction.label}?`
                : 'Este arquivo será removido permanentemente do dossiê de embarque.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel
              disabled={deleteDepartureMutation.isPending || deleteDocMutation.isPending}
              className="h-11 px-4 rounded-lg text-xs font-semibold"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction /* design-lint-ignore DL-15 reason:"Primitivo Radix com anel de foco teclado nativo" expiry:"2027-12-31" */
              onClick={(e) => {
                e.preventDefault();
                if (!confirmAction) return;
                if (confirmAction.kind === 'departure') {
                  deleteDepartureMutation.mutate();
                } else {
                  deleteDocMutation.mutate(confirmAction.docId);
                }
                setConfirmAction(null);
              }}
              disabled={deleteDepartureMutation.isPending || deleteDocMutation.isPending}
              className="h-11 px-4 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {(deleteDepartureMutation.isPending || deleteDocMutation.isPending) ? 'Excluindo...' : 'Confirmar Exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
