import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Send, Copy, Download, Image as ImageIcon, Check, Phone, TrendingUp, ArrowRight } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import type { TravelProposalDTO } from '@/services/travel-proposal.functions';
import { exportElementAsPdf, exportElementAsImage } from '@/lib/pdf-export';
import { formatMoney } from '@/lib/money';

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
 const [isExportingPdf, setIsExportingPdf] = useState(false);
 const [isExportingPng, setIsExportingPng] = useState(false);
 const [copiedText, setCopiedText] = useState(false);

 const publicUrl = typeof window !== 'undefined'
 ? `${window.location.origin}/proposta/${proposal.public_token}`
 : `/proposta/${proposal.public_token}`;

 const totalPriceFormatted = formatMoney(proposal.pricing?.total_price_cents || 0);
 const hotelHighlight = proposal.hotels?.[0]?.hotel_name || 'Hospedagem Selecionada';
 const f = proposal.flights?.[0] as any;
 const flightHighlight = f
 ? `Voo ${f.airline_name || f.airline || 'Aéreo'} (${f.origin_iata || f.origin || ''} → ${f.destination_iata || f.destination || ''})`
 : 'Aéreo conforme roteiro';

 const defaultMessage = `Olá ${proposal.client_name}!

Preparamos com muito carinho a sua proposta exclusiva de viagem para *${proposal.destination_city}*!

*Resumo do Pacote:*
*Período:* ${proposal.travel_start_date || 'A combinar'} até ${proposal.travel_end_date || 'A combinar'}
*Hotel:* ${hotelHighlight}
*Aéreo:* ${flightHighlight}
*Valor Total:* *${totalPriceFormatted}* (confirme as condições vigentes com a agência)

*Acesse sua proposta no link abaixo:*
${publicUrl}

Ficamos à disposição para tirar dúvidas e confirmar disponibilidade e próximos passos. A reserva só existe após confirmação separada da agência. `;

 const [message, setMessage] = useState(defaultMessage);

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
   await exportElementAsPdf('proposal-canvas', `Proposta_${proposal.title.replace(/\s+/g, '_')}.pdf`);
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
   await exportElementAsImage('proposal-canvas', `Lâmina_${proposal.title.replace(/\s+/g, '_')}.png`);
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
 <DialogContent className="sm:max-w-xl p-0 overflow-hidden rounded-lg bg-card border border-border shadow-overlay">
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
        A mensagem será aberta no WhatsApp para você revisar e enviar
 </p>
 </div>
 </div>
 </div>
 </DialogHeader>

 <div className="p-5 space-y-4 max-h-vh-70 overflow-y-auto no-scrollbar">
 {/* Destinatário */}
 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground flex items-center gap-2">
 <Phone className="size-3.5 text-primary" />
 <span>WhatsApp do Cliente:</span>
 </label>
 <Input
 value={recipientPhone}
 onChange={(e) => setRecipientPhone(e.target.value)}
 placeholder="Ex: (49) 99999-9999"
 className="h-10 text-xs rounded-lg font-mono bg-muted/20"
 />
 </div>

 {/* Mensagem Formatada */}
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <label className="text-xs font-bold text-foreground">Mensagem Comercial Formatada:</label>
 <Button
 type="button"
 variant="ghost"
 size="sm"
 onClick={handleCopyText}
 className="h-7 px-2 text-2xs text-muted-foreground hover:text-foreground min-h-11 sm:min-h-0"
 >
 {copiedText ? <Check className="size-3 text-success mr-1" /> : <Copy className="size-3 mr-1" />}
 {copiedText ? 'Copiado!' : 'Copiar Texto'}
 </Button>
 </div>
 <Textarea
 value={message}
 onChange={(e) => setMessage(e.target.value)}
 rows={8}
 className="font-mono text-xs leading-relaxed rounded-lg bg-muted/10 resize-none p-4 border-border/80"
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
   <div className="p-4 rounded-lg bg-primary/5 border border-primary/25 space-y-3">
     <div className="flex items-center justify-between gap-2">
       <span className="text-xs font-bold text-foreground flex items-center gap-2">
         <TrendingUp className="size-4 text-primary" />
         <span>Outros leads compatíveis ({matchedLeads.length})</span>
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
       {matchedLeads.slice(0, 4).map((ml, idx) => (
         <div
           key={ml.leadId || `${ml.fullName}-${idx}`}
           className="p-3 rounded-lg bg-card border border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs"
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
         </div>
       ))}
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
