import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Send, Copy, Download, Image as ImageIcon, Check, Phone, TrendingUp, ArrowRight, SlidersHorizontal, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { generateProposalWhatsappMessageAI, type TravelProposalDTO } from '@/services/travel-proposal.functions';
import { exportElementAsPdf, exportElementAsImage } from '@/lib/pdf-export';
import { sanitizeProposalFilename } from '@/lib/tourism/proposal-export';
import { formatMoney } from '@/lib/money';
import {
  buildProposalWhatsappMessage,
  WHATSAPP_FORMAT_OPTIONS,
  WHATSAPP_PROFILE_OPTIONS,
  WHATSAPP_STAGE_OPTIONS,
  type ProposalCampaignMode,
  type ProposalWhatsappFormat,
  type ProposalWhatsappProfile,
  type ProposalWhatsappStage,
} from '@/lib/tourism/proposal-whatsapp-message';

export interface ProposalRadarMatchedLeadPreview {
  leadId?: string | null;
  fullName: string;
  matchScore: number;
  requiresChildRequote?: boolean;
  effectiveTotalCents: number;
  historicalVerdict?: string;
  historicalSavingsPct?: number | null;
  roomsSummary?: string | null;
  reasons?: string[];
}

interface ProposalShareWhatsappModalProps {
 isOpen: boolean;
 onClose: () => void;
 proposal: TravelProposalDTO;
 matchedLeads?: ProposalRadarMatchedLeadPreview[];
 onExportPdf?: () => Promise<void> | void;
 onExportPng?: () => Promise<void> | void;
}

export function ProposalShareWhatsappModal({
 isOpen,
 onClose,
 proposal,
 matchedLeads = [],
 onExportPdf,
 onExportPng,
}: ProposalShareWhatsappModalProps) {
 const cleanPhone = (proposal.client_whatsapp || '').replace(/\D/g, '');
 const [recipientPhone, setRecipientPhone] = useState(cleanPhone);
 const [recipientName, setRecipientName] = useState(proposal.client_name || '');
 const [format, setFormat] = useState<ProposalWhatsappFormat>('padrao');
 const [stage, setStage] = useState<ProposalWhatsappStage>('primeiro_contato');
 const [profile, setProfile] = useState<ProposalWhatsappProfile>('consultivo');
 const [campaignMode, setCampaignMode] = useState<ProposalCampaignMode>('none');
 const [includeBlackGift, setIncludeBlackGift] = useState(true);
 const [includeLink, setIncludeLink] = useState(true);
 const [priceDeltaNote, setPriceDeltaNote] = useState('');
 const [customInstruction, setCustomInstruction] = useState('');
 const [selectedMatchedLead, setSelectedMatchedLead] = useState<ProposalRadarMatchedLeadPreview | null>(null);
 const [isGeneratingAi, setIsGeneratingAi] = useState(false);
 const [isExportingPdf, setIsExportingPdf] = useState(false);
 const [isExportingPng, setIsExportingPng] = useState(false);
 const [copiedText, setCopiedText] = useState(false);

 const publicUrl = typeof window !== 'undefined'
   ? `${window.location.origin}/proposta/${proposal.public_token}`
   : `https://waesy.com.br/proposta/${proposal.public_token}`;

 const deterministicResult = useMemo(
   () =>
     buildProposalWhatsappMessage(proposal, {
       format,
       stage,
       profile,
       campaignMode,
       includeBlackGift,
       includeLink,
       publicUrl,
       recipientName: selectedMatchedLead?.fullName || recipientName,
       priceDeltaNote,
       customNote: customInstruction,
     }),
   [
     proposal,
     format,
     stage,
     profile,
     campaignMode,
     includeBlackGift,
     includeLink,
     publicUrl,
     selectedMatchedLead,
     recipientName,
     priceDeltaNote,
     customInstruction,
   ],
 );

 const [message, setMessage] = useState(deterministicResult.message);
 const [internalAlerts, setInternalAlerts] = useState<string[]>(deterministicResult.internalAlerts);
 const [lastMessageWasAi, setLastMessageWasAi] = useState(false);

 useEffect(() => {
   if (isOpen) {
     setRecipientPhone(cleanPhone);
     setRecipientName(proposal.client_name || '');
     setSelectedMatchedLead(null);
     setLastMessageWasAi(false);
   }
 }, [isOpen, cleanPhone, proposal.client_name]);

 useEffect(() => {
   if (!lastMessageWasAi) {
     setMessage(deterministicResult.message);
     setInternalAlerts(deterministicResult.internalAlerts);
   }
 }, [deterministicResult, lastMessageWasAi]);

 const handleRegenerateTemplate = () => {
   setLastMessageWasAi(false);
   setMessage(deterministicResult.message);
   setInternalAlerts(deterministicResult.internalAlerts);
 };

 const handleGenerateWithAI = async () => {
   if (!proposal.id) {
     toast.error('Salve a proposta antes de gerar a copy com IA.');
     return;
   }
   try {
     setIsGeneratingAi(true);
     const res = await generateProposalWhatsappMessageAI({
       data: {
         proposalId: proposal.id,
         format,
         stage,
         profile,
         campaignMode,
         includeBlackGift,
         includeLink,
         publicUrl,
         recipientName: selectedMatchedLead?.fullName || recipientName || undefined,
         priceDeltaNote: priceDeltaNote.trim() || undefined,
         customInstruction: customInstruction.trim() || undefined,
         opportunityContext: selectedMatchedLead
           ? {
               leadName: selectedMatchedLead.fullName,
               roomsSummary: selectedMatchedLead.roomsSummary || undefined,
               matchScore: selectedMatchedLead.matchScore,
               historicalVerdict: selectedMatchedLead.historicalVerdict,
               reasons: selectedMatchedLead.reasons,
             }
           : undefined,
       },
     });
     setMessage(res.message);
     setInternalAlerts(res.internalAlerts || []);
     setLastMessageWasAi(true);
     toast.success(
       res.usedAi
         ? 'Mensagem comercial gerada pela IA!'
         : 'IA indisponível no momento — aplicado modelo estruturado.',
     );
   } catch (err: any) {
     toast.error(err?.message || 'Não foi possível gerar a mensagem com IA.');
   } finally {
     setIsGeneratingAi(false);
   }
 };

 const handleSelectMatchedLead = (ml: ProposalRadarMatchedLeadPreview) => {
   setSelectedMatchedLead(ml);
   setRecipientName(ml.fullName);
   setStage('nova_opcao');
   setLastMessageWasAi(false);
   toast.info(`Contexto ajustado para ${ml.fullName}`);
 };

 const handleCopyText = () => {
 navigator.clipboard.writeText(message);
 setCopiedText(true);
 toast.success('Mensagem copiada para a área de transferência!');
 setTimeout(() => setCopiedText(false), 2000);
 };

 const handleExportPdf = async () => {
 try {
 setIsExportingPdf(true);
 if (onExportPdf) {
   await onExportPdf();
 } else {
   const isLandscape =
     proposal.canvas_format === 'a4-landscape' ||
     proposal.canvas_format === 'presentation-169';
   await exportElementAsPdf(
     'proposal-canvas',
     sanitizeProposalFilename(`Proposta_${proposal.title}`, 'pdf'),
     isLandscape ? 'l' : 'p',
   );
   toast.success('PDF da proposta exportado com sucesso!');
 }
 } catch (err: any) {
 toast.error('Erro ao exportar PDF: ' + err?.message);
 } finally {
 setIsExportingPdf(false);
 }
 };

 const handleExportPng = async () => {
 try {
 setIsExportingPng(true);
 if (onExportPng) {
   await onExportPng();
 } else {
   await exportElementAsImage('proposal-canvas', sanitizeProposalFilename(`Lamina_${proposal.title}`, 'png'));
   toast.success('Lâmina em imagem PNG exportada com sucesso!');
 }
 } catch (err: any) {
 toast.error('Erro ao exportar imagem: ' + err?.message);
 } finally {
 setIsExportingPng(false);
 }
 };

 const handleOpenWhatsApp = () => {
 const phoneDigits = recipientPhone.replace(/\D/g, '');
 const phoneToUse = phoneDigits ? (phoneDigits.startsWith('55') ? phoneDigits : `55${phoneDigits}`) : '';
 const encoded = encodeURIComponent(message);
 const waUrl = phoneToUse
 ? `https://wa.me/${phoneToUse}?text=${encoded}`
 : `https://wa.me/?text=${encoded}`;
 window.open(waUrl, '_blank');
 };

 return (
 <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
 <DialogContent className="sm:max-w-2xl p-0 overflow-hidden rounded-lg bg-card border border-border shadow-overlay">
 <DialogHeader className="p-5 border-b border-border/70 bg-muted/20">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-2">
 <div className="p-2 rounded-lg bg-primary/10 text-primary">
 <Send className="size-4" />
 </div>
 <div>
 <DialogTitle className="text-sm font-bold text-foreground">
 Compartilhar Proposta
 </DialogTitle>
       <p className="text-2xs text-muted-foreground">
        Escolha o formato comercial, revise e envie no WhatsApp
 </p>
 </div>
 </div>
 </div>
 </DialogHeader>

 <div className="p-5 space-y-4 max-h-vh-70 overflow-y-auto no-scrollbar">
 {/* Destinatário */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
   <div className="space-y-2">
     <label className="text-xs font-bold text-foreground flex items-center gap-2">
       <Phone className="size-3.5 text-primary" />
       <span>WhatsApp do Cliente:</span>
     </label>
     <Input
       value={recipientPhone}
       onChange={(e) => setRecipientPhone(e.target.value)}
       placeholder="Ex: (49) 99999-9999"
       className="h-11 min-h-11 text-xs rounded-lg font-mono bg-muted/20"
     />
   </div>
   <div className="space-y-2">
     <label className="text-xs font-bold text-foreground block">
       Nome na Saudação:
     </label>
     <Input
       value={recipientName}
       onChange={(e) => {
         setRecipientName(e.target.value);
         setLastMessageWasAi(false);
       }}
       placeholder="Ex: Maria"
       className="h-11 min-h-11 text-xs rounded-lg bg-muted/20"
     />
   </div>
 </div>

 {/* Controles da IA Comercial */}
 <div className="p-4 rounded-lg bg-muted/20 border border-border/70 space-y-3">
   <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
     <div className="space-y-1">
       <label className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
         Formato
       </label>
       <Select
         value={format}
         onValueChange={(v) => {
           setFormat(v as ProposalWhatsappFormat);
           setLastMessageWasAi(false);
         }}
       >
         <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg bg-background">
           <SelectValue />
         </SelectTrigger>
         <SelectContent>
           {WHATSAPP_FORMAT_OPTIONS.map((opt) => (
             <SelectItem key={opt.value} value={opt.value} className="text-xs">
               {opt.label}
             </SelectItem>
           ))}
         </SelectContent>
       </Select>
     </div>

     <div className="space-y-1">
       <label className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
         Estágio da Conversa
       </label>
       <Select
         value={stage}
         onValueChange={(v) => {
           setStage(v as ProposalWhatsappStage);
           setLastMessageWasAi(false);
         }}
       >
         <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg bg-background">
           <SelectValue />
         </SelectTrigger>
         <SelectContent>
           {WHATSAPP_STAGE_OPTIONS.map((opt) => (
             <SelectItem key={opt.value} value={opt.value} className="text-xs">
               {opt.label}
             </SelectItem>
           ))}
         </SelectContent>
       </Select>
     </div>

     <div className="space-y-1">
       <label className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
         Perfil / Tom
       </label>
       <Select
         value={profile}
         onValueChange={(v) => {
           setProfile(v as ProposalWhatsappProfile);
           setLastMessageWasAi(false);
         }}
       >
         <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg bg-background">
           <SelectValue />
         </SelectTrigger>
         <SelectContent>
           {WHATSAPP_PROFILE_OPTIONS.map((opt) => (
             <SelectItem key={opt.value} value={opt.value} className="text-xs">
               {opt.label}
             </SelectItem>
           ))}
         </SelectContent>
       </Select>
     </div>
   </div>

   <div className="flex flex-wrap items-center gap-4 pt-1">
     <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer min-h-11">
       <Switch
         checked={campaignMode === 'black'}
         onCheckedChange={(checked) => {
           setCampaignMode(checked ? 'black' : 'none');
           setLastMessageWasAi(false);
         }}
       />
       <span>Campanha Black (16x / 15x)</span>
     </label>

     {campaignMode === 'black' && (
       <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer min-h-11">
         <Switch
           checked={includeBlackGift}
           onCheckedChange={(checked) => {
             setIncludeBlackGift(checked);
             setLastMessageWasAi(false);
           }}
         />
         <span>Brinde por faixa</span>
       </label>
     )}

     <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer min-h-11">
       <Switch
         checked={includeLink}
         onCheckedChange={(checked) => {
           setIncludeLink(checked);
           setLastMessageWasAi(false);
         }}
       />
       <span>Incluir link da página</span>
     </label>
   </div>

   <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
     {(stage === 'preco_melhorou' || stage === 'preco_aumentou' || format === 'atualizacao') && (
       <Input
         value={priceDeltaNote}
         onChange={(e) => {
           setPriceDeltaNote(e.target.value);
           setLastMessageWasAi(false);
         }}
         placeholder="Ex: baixou R$ 280 por pessoa hoje"
         className="h-11 min-h-11 text-xs rounded-lg bg-background"
       />
     )}
     <Input
       value={customInstruction}
       onChange={(e) => {
         setCustomInstruction(e.target.value);
         setLastMessageWasAi(false);
       }}
       placeholder="Instrução extra (ex: resuminho, destacar piscina)"
       className={`h-11 min-h-11 text-xs rounded-lg bg-background ${
         stage === 'preco_melhorou' || stage === 'preco_aumentou' || format === 'atualizacao'
           ? ''
           : 'sm:col-span-2'
       }`}
     />
   </div>
 </div>

 {/* Alertas internos de consistência (separados da mensagem do cliente) */}
 {internalAlerts.length > 0 && (
   <div className="p-3 rounded-lg bg-warning/10 border border-warning/40 space-y-1">
     <p className="text-xs font-bold text-warning-strong flex items-center gap-2">
       <AlertTriangle className="size-3.5 shrink-0" />
       <span>Alerta interno da cotação (não enviado ao cliente):</span>
     </p>
     <ul className="list-disc pl-5 space-y-1 text-xs text-foreground">
       {internalAlerts.map((alert, idx) => (
         <li key={idx}>{alert}</li>
       ))}
     </ul>
   </div>
 )}

 {/* Mensagem Formatada */}
 <div className="space-y-2">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="flex items-center gap-2">
   <label className="text-xs font-bold text-foreground">Mensagem Comercial Formatada:</label>
   <Badge variant="secondary" className="text-2xs">
     {deterministicResult.pricingScopeLabel}
   </Badge>
 </div>
 <div className="flex items-center gap-2">
   {lastMessageWasAi && (
     <Button
       type="button"
       variant="ghost"
       size="sm"
       onClick={handleRegenerateTemplate}
       className="h-11 sm:h-8 px-3 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
     >
       <RefreshCw className="size-3.5 mr-1" />
       Modelo Base
     </Button>
   )}
   <Button
     type="button"
     variant="outline"
     size="sm"
     disabled={isGeneratingAi}
     onClick={handleGenerateWithAI}
     className="h-11 sm:h-8 px-3 text-xs font-semibold gap-2 border-primary/40 text-primary hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
   >
     {isGeneratingAi ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <SlidersHorizontal className="size-3.5" />}
     {isGeneratingAi ? 'Gerando...' : 'Gerar com IA'}
   </Button>
   <Button
     type="button"
     variant="ghost"
     size="sm"
     onClick={handleCopyText}
     className="h-11 sm:h-8 px-3 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
   >
     {copiedText ? <Check className="size-3.5 text-success mr-1" /> : <Copy className="size-3.5 mr-1" />}
     {copiedText ? 'Copiado!' : 'Copiar'}
   </Button>
 </div>
 </div>
 <Textarea
 value={message}
 onChange={(e) => setMessage(e.target.value)}
 rows={10}
 className="font-mono text-xs leading-relaxed rounded-lg bg-muted/10 resize-y p-4 border-border/80"
 />
 </div>

 {/* Atalhos Rápidos de Exportação Visual de Lâminas */}
 <div className="p-4 rounded-lg bg-muted/30 border border-border/60 space-y-2">
 <span className="text-2xs font-bold text-muted-foreground uppercase tracking-wider block">
 Anexos & Lâminas de Alta Resolução:
 </span>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
 <Button
 type="button"
 variant="outline"
 size="sm"
 disabled={isExportingPng}
 onClick={handleExportPng}
 className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <ImageIcon className="size-3.5 text-primary" />
 {isExportingPng ? 'Gerando PNG...' : 'Baixar PNG'}
 </Button>

 <Button
 type="button"
 variant="outline"
 size="sm"
 disabled={isExportingPdf}
 onClick={handleExportPdf}
 className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Download className="size-3.5 text-destructive" />
 {isExportingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
 </Button>

 <a
 href={`/proposta/${encodeURIComponent(proposal.public_token)}/card`}
 target="_blank"
 rel="noopener noreferrer"
 className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 border border-border bg-card hover:bg-muted inline-flex items-center justify-center text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <ImageIcon className="size-3.5 text-primary" />
 <span>Card Headless</span>
 </a>
 </div>
 </div>

 {matchedLeads.length > 0 && (
   <div className="space-y-2 pt-1">
     <div className="flex items-center justify-between gap-2">
       <span className="text-xs font-bold text-foreground flex items-center gap-2">
         <TrendingUp className="size-4 text-primary" />
         <span>Leads compatíveis ({matchedLeads.length}) — clique para adaptar</span>
       </span>
       <Link
         to="/workspace/turismo/oportunidades"
         onClick={onClose}
         className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
       >
         <span>Ver Radar</span>
         <ArrowRight className="size-3" />
       </Link>
     </div>
     <div className="space-y-2">
       {matchedLeads.slice(0, 4).map((ml, idx) => {
         const isSelected = selectedMatchedLead?.fullName === ml.fullName;
         return (
           <button
             key={ml.leadId || `${ml.fullName}-${idx}`}
             type="button"
             onClick={() => handleSelectMatchedLead(ml)}
             className={`w-full text-left p-3 min-h-11 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
               isSelected
                 ? 'bg-primary/10 border-primary'
                 : 'bg-muted/20 border-border/70 hover:bg-muted/40'
             }`}
           >
             <div className="min-w-0">
               <p className="font-semibold text-foreground truncate">{ml.fullName}</p>
               <p className="text-muted-foreground truncate">
                 {ml.roomsSummary || ml.reasons?.[0] || 'Compatível com destino e período'}
               </p>
             </div>
             <div className="flex items-center gap-2 shrink-0">
               {ml.requiresChildRequote && (
                 <Badge variant="warning" className="text-xs">Simulação CHD</Badge>
               )}
               <Badge variant="success" className="text-xs tabular-nums">
                 {Math.round(ml.matchScore)}%
               </Badge>
               <span className="font-mono font-semibold text-foreground">
                 {formatMoney(ml.effectiveTotalCents || 0)}
               </span>
             </div>
           </button>
         );
       })}
     </div>
   </div>
 )}
 </div>

 <DialogFooter className="p-4 border-t border-border/70 bg-muted/10 flex items-center justify-between sm:justify-between">
 <Button type="button" variant="ghost" onClick={onClose} className="rounded-lg text-xs">
 Fechar
 </Button>

 <Button
 type="button"
 onClick={handleOpenWhatsApp}
 className="h-11 min-h-11 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs gap-2 shadow-overlay px-5"
 >
 <Send className="size-3.5" />
      Abrir WhatsApp
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}
