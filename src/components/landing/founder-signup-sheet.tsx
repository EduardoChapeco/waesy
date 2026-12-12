import React, { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Star, Building2, Phone, User, MapPin, Loader2, Ticket, ArrowRight, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { submitFounderLead } from "@/services/launch.functions";
import { collectClientAttribution } from "@/lib/attribution-collector";
import type { CnpjCompanyDTO } from "@/services/public-apis.functions";

interface FounderSignupSheetProps {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (result: {
    companyName: string;
    responsibleName: string;
    whatsapp: string;
    ticketNumber: string;
    city: string;
    companyDetails: CnpjCompanyDTO | null;
  }) => void;
}

export function FounderSignupSheet({
  open,
  isOpen,
  onOpenChange,
  onSuccess,
}: FounderSignupSheetProps) {
  const effectiveOpen = open ?? isOpen ?? false;
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [businessIdentifier, setBusinessIdentifier] = useState("");
  const [city, setCity] = useState("Chapecó - SC");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Formatação de WhatsApp
  const handleWhatsappChange = (val: string) => {
    const raw = val.replace(/\D/g, "").slice(0, 11);
    if (raw.length <= 2) {
      setWhatsapp(raw);
    } else if (raw.length <= 7) {
      setWhatsapp(`(${raw.slice(0, 2)}) ${raw.slice(2)}`);
    } else {
      setWhatsapp(`(${raw.slice(0, 2)}) ${raw.slice(2, 7)}-${raw.slice(7)}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error("Por favor, informe seu nome.");
      return;
    }

    const cleanWa = whatsapp.replace(/\D/g, "");
    if (cleanWa.length < 10) {
      toast.error("Por favor, informe um WhatsApp válido com DDD.");
      return;
    }

    setIsSubmitting(true);
    try {
      const isCnpj = /^\d/.test(businessIdentifier.trim());
      const isHandle = businessIdentifier.trim().startsWith("@");

      let cnpjPayload: string | undefined = undefined;
      let instagramPayload: string | undefined = undefined;
      let companyNamePayload: string | undefined = undefined;

      if (isCnpj) {
        cnpjPayload = businessIdentifier.trim();
      } else if (isHandle) {
        instagramPayload = businessIdentifier.trim();
      } else if (businessIdentifier.trim()) {
        companyNamePayload = businessIdentifier.trim();
      }

      const res = await submitFounderLead({
        data: {
          name: name.trim(),
          whatsapp: cleanWa,
          cnpj: cnpjPayload,
          instagram_handle: instagramPayload,
          company_name: companyNamePayload,
          city: city.trim(),
          attribution: collectClientAttribution() as unknown as Record<string, unknown>,
        },
      });

      toast.success("Vaga de Membro Fundador garantida!", {
        description: `Seu número da sorte para viagens é ${res.ticketNumber}`,
      });

      onSuccess({
        companyName:
          res.companyDetails?.tradeName ||
          res.companyDetails?.corporateName ||
          companyNamePayload ||
          (instagramPayload ? `@${instagramPayload.replace(/^@/, "")}` : name.trim()),
        responsibleName: name.trim(),
        whatsapp: cleanWa,
        ticketNumber: res.ticketNumber,
        city: city.trim(),
        companyDetails: res.companyDetails,
      });

      onOpenChange(false);
    } catch (err: any) {
      toast.error(err.message || "Erro ao registrar inscrição. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet open={effectiveOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="rounded-t-lg max-w-lg mx-auto p-6 space-y-5 border-t border-border/80 shadow-overlay max-h-screen overflow-y-auto"
      >
        <SheetHeader className="text-left space-y-2">
          <div className="flex items-center justify-between">
            <Badge
              variant="outline"
              className="bg-muted text-muted-foreground border-border text-xs font-medium gap-1 px-3 py-1"
            >
              <Star className="size-3" />
              <span>Membro Fundador 2027</span>
            </Badge>
            <div className="flex items-center gap-2">
              <div className="size-1.5 rounded-full bg-emerald-500" />
              <span className="text-xs text-muted-foreground/75 text-muted-foreground font-mono font-medium">
                Vagas Abertas
              </span>
            </div>
          </div>
          <SheetTitle className="text-xl font-bold text-foreground">
            Entre na Lista de Fundadores
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground leading-relaxed">
            Tenha visibilidade antecipada no Circuito Internacional Waesy Chapecó e SMO, participe dos workshops e concorra a viagens em 2027 com chances duplicadas.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          {/* Campo Nome */}
          <div className="space-y-2">
            <Label className="text-xs font-bold flex items-center gap-2 text-foreground">
              <User className="size-3.5 text-primary" />
              <span>Seu Nome</span>
            </Label>
            <Input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: João da Silva"
              className="h-11 rounded-lg text-xs bg-muted/20 border-border"
            />
          </div>

          {/* Campo WhatsApp */}
          <div className="space-y-2">
            <Label className="text-xs font-bold flex items-center gap-2 text-foreground">
              <Phone className="size-3.5 text-primary" />
              <span>WhatsApp para Contato</span>
            </Label>
            <Input
              type="tel"
              required
              value={whatsapp}
              onChange={(e) => handleWhatsappChange(e.target.value)}
              placeholder="(49) 99999-9999"
              className="h-11 rounded-lg text-xs bg-muted/20 border-border font-mono"
            />
          </div>

          {/* Campo Empresa / CNPJ / Instagram */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold flex items-center gap-2 text-foreground">
                <Building2 className="size-3.5 text-primary" />
                <span>Minha Empresa (CNPJ, @ ou Nome)</span>
              </Label>
              <span className="text-xs text-muted-foreground/75 text-muted-foreground">Opcional</span>
            </div>
            <Input
              type="text"
              value={businessIdentifier}
              onChange={(e) => setBusinessIdentifier(e.target.value)}
              placeholder="Ex: 00.000.000/0001-00 ou @sualoja"
              className="h-11 rounded-lg text-xs bg-muted/20 border-border"
            />
            <p className="text-xs text-muted-foreground/75 text-muted-foreground flex items-center gap-1">
              <CheckCircle2 className="size-3 text-emerald-500 shrink-0" />
              CNPJ? Buscamos logo e dados oficiais automaticamente.
            </p>
          </div>

          {/* Campo Cidade — chips rápidos */}
          <div className="space-y-2">
            <Label className="text-xs font-bold flex items-center gap-2 text-foreground">
              <MapPin className="size-3.5 text-primary" />
              <span>Cidade de Atuação</span>
            </Label>
            <div className="flex items-center gap-2 flex-wrap">
              {["Chapecó - SC", "São Miguel do Oeste - SC", "Outra cidade"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCity(c === "Outra cidade" ? "" : c)}
                  className={`text-xs text-muted-foreground/75 font-semibold px-3 py-2 rounded-lg border transition-colors duration-200 cursor-pointer ${
                    city === c
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted/30 text-muted-foreground border-border/60 hover:border-primary/40"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  {c}
                </button>
              ))}
            </div>
            {(city === "" || !["Chapecó - SC", "São Miguel do Oeste - SC"].includes(city)) && (
              <Input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex: Pinhalzinho - SC"
                className="h-10 rounded-lg text-xs bg-muted/20 border-border mt-2"
              />
            )}
          </div>

          {/* Benefício em Destaque */}
          <div className="rounded-lg bg-muted/40 border border-border/60 p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Ticket className="size-4 text-primary shrink-0" />
              <strong className="text-xs text-foreground font-bold">
                Benefícios exclusivos de Fundador
              </strong>
            </div>
            <ul className="space-y-1 text-xs text-muted-foreground/75 text-muted-foreground pl-1">
              {[
                "Número da sorte automático para viagens em 2027",
                "Perfil digital verificado na plataforma Waesy",
                "Acesso antecipado aos workshops e conexões regionais",
                "Chances duplicadas nos sorteios mensais",
              ].map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="size-3 text-emerald-500 shrink-0 mt-1" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Botão de Envio */}
          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-12 rounded-lg text-sm font-bold gap-2 cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 transition-colors duration-200"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                <span>Consultando dados e gerando mockup...</span>
              </>
            ) : (
              <>
                <span>Garantir Vaga e Ver Perfil da Empresa</span>
                <ArrowRight className="size-4" />
              </>
            )}
          </Button>

          <p className="text-center text-xs text-muted-foreground/75 text-muted-foreground">
            Gratuito • Sem spam • Dados protegidos pela LGPD
          </p>
        </form>
      </SheetContent>
    </Sheet>
  );
}
