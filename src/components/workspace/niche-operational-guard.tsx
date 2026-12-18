import { useState, type ReactNode } from "react";
import { Link, useLoaderData } from "@tanstack/react-router";
import { ShieldAlert, ArrowRight, Plane, Users, Bus, Calendar, Layers, Store, ClipboardList, ShoppingBag, ExternalLink, ChevronRight, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getNicheSemantics, isServicesLikeNiche } from "@/lib/niches/niche-semantics";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { useWorkspaceStore } from "@/components/workspace/workspace-store-context";

interface NicheOperationalGuardProps {
  targetNiche?: string;
  requiredNiches?: string[];
  toolTitle?: string;
  toolDescription?: string;
  store?: any;
  allowBypass?: boolean;
  children: ReactNode;
}

export function NicheOperationalGuard({
  targetNiche,
  requiredNiches,
  toolTitle = "Módulo Especializado",
  toolDescription = "Esta ferramenta foi customizada para nichos operacionais específicos.",
  store,
  allowBypass = false,
  children,
}: NicheOperationalGuardProps) {
  const [dismissed, setDismissed] = useState(false);
  const workspaceContextStore = useWorkspaceStore();
  const workspaceLoaderData = useLoaderData({ strict: false }) as
    | {
        store?: any;
        session?: { store?: any; onboardingData?: { store?: any } };
        onboardingData?: { store?: any };
      }
    | undefined;
  const resolvedStore =
    store ??
    workspaceLoaderData?.store ??
    workspaceLoaderData?.session?.store ??
    workspaceLoaderData?.onboardingData?.store ??
    workspaceLoaderData?.session?.onboardingData?.store ??
    workspaceContextStore ??
    null;
  const semantics = getNicheSemantics(resolvedStore);
  const unifiedNicheId = resolveUnifiedNicheId(resolvedStore);

  const effectiveNiches = requiredNiches && requiredNiches.length > 0
    ? requiredNiches
    : targetNiche ? [targetNiche] : [];

  const matchesNiche = effectiveNiches.some((req) => {
    if (req === semantics.nicheId || req === unifiedNicheId) return true;
    if (req === "services" && ["beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "education", "law_firm", "accounting", "automotive"].includes(unifiedNicheId)) return true;
    if ((req === "vehicles" || req === "tech_repair") && unifiedNicheId === "automotive") return true;
    if (req === "legal" && (unifiedNicheId === "law_firm" || unifiedNicheId === "accounting")) return true;
    return false;
  });

  // Se o nicho da loja for o mesmo do alvo ou nenhum nicho específico exigido, libera o acesso direto
  if (effectiveNiches.length === 0 || matchesNiche || (allowBypass && dismissed)) {
    if (allowBypass && dismissed && effectiveNiches.length > 0 && !matchesNiche) {
      return (
        <div className="flex-1 min-h-0 flex flex-col gap-4">
          <div className="p-3 px-4 rounded-lg bg-warning/10 border border-warning/20 text-warning-strong text-xs flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 shrink-0" />
              <span>
                Você está visualizando uma ferramenta projetada para o segmento{" "}
                <strong>{effectiveNiches.join(", ")}</strong>.
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDismissed(false)}
              className="h-7 text-xs px-2 hover:bg-warning/20 min-h-11 sm:min-h-0"
            >
              Reativar proteção
            </Button>
          </div>
          {children}
        </div>
      );
    }
    return <>{children}</>;
  }

 // Gera sugestões de ferramentas adequadas para o nicho real da loja
 const getSuggestions = () => {
 if (semantics.nicheId === "tourism") {
 return [
 {
 title: "Central de Cotações e Leads",
 desc: "Gerencie solicitações de pacotes, orçamentos e roteiros de viagens",
 path: "/workspace/turismo/cotacoes",
 icon: Plane,
 },
 {
 title: "Grupos e Excursões",
 desc: "Lista de passageiros, guias, pontos de embarque e reservas",
 path: "/workspace/turismo/grupos",
 icon: Users,
 },
 {
 title: "Frota e Assentos (2D)",
 desc: "Mapa visual de assentos em ônibus, vans e transfers",
 path: "/workspace/turismo/frota",
 icon: Bus,
 },
 ];
 }

 if (semantics.nicheId === "services") {
 return [
 {
 title: "Grade de Agendamentos",
 desc: "Horários marcados, encaixes e escala de profissionais",
 path: "/workspace/agenda",
 icon: Calendar,
 },
 {
 title: "Catálogo de Serviços",
 desc: "Tabela de preços, duração e opções de atendimento",
 path: "/workspace/agenda/servicos",
 icon: Layers,
 },
 {
 title: "Frente de Caixa (PDV)",
 desc: "Fechamento rápido de serviços e comandas individuais",
 path: "/workspace/pdv",
 icon: Store,
 },
 ];
 }

 if (unifiedNicheId === "automotive" || semantics.nicheId === "vehicles" || semantics.nicheId === "tech_repair") {
 return [
 {
 title: "Ordens de Serviço (OS)",
 desc: "Abertura de OS, checklist de entrada, peças e entrega ao cliente",
 path: "/workspace/ordens-servico",
 icon: Wrench,
 },
 {
 title: "Orçamentos Técnicos",
 desc: "Aprovação rápida de mão de obra e peças antes da execução",
 path: "/workspace/orcamentos",
 icon: ClipboardList,
 },
 {
 title: "Frente de Caixa (PDV)",
 desc: "Faturamento de balcão e encerramento financeiro da OS",
 path: "/workspace/pdv",
 icon: Store,
 },
 ];
 }

 // Default: Varejo / Comércio Geral / Locação
 if (semantics.nicheId === "rental" || semantics.nicheId === "real_estate") {
 return [
 {
 title: "Acervo & Disponibilidade",
 desc: "Itens para locação, espaços, calendário e tabelas de diária",
 path: "/workspace/catalogo/produtos",
 icon: Layers,
 },
 {
 title: "Agenda de Reservas & Retiradas",
 desc: "Controle de retiradas, devoluções e disponibilidade por período",
 path: "/workspace/agenda",
 icon: Calendar,
 },
 {
 title: "Contratos & Cauções",
 desc: "Emissão de contratos de locação, termos de vistoria e garantias",
 path: "/workspace/orcamentos",
 icon: ClipboardList,
 },
 ];
 }
 if (semantics.nicheId === "gastronomy") {
 return [
 {
 title: "Gestor de Pedidos & Cozinha",
 desc: "Acompanhamento de pedidos em preparo, KDS e despacho",
 path: "/workspace/pedidos/gestor",
 icon: ClipboardList,
 },
 {
 title: "Mesas & Comandas",
 desc: "Atendimento presencial de salão, comandas e fechamento de conta",
 path: "/workspace/pdv/comandas",
 icon: Store,
 },
 {
 title: "Cardápio Digital",
 desc: "Pratos, bebidas, complementos e ficha técnica de insumos",
 path: "/workspace/catalogo/produtos",
 icon: ShoppingBag,
 },
 ];
 }
 return [
 {
 title: "Frente de Caixa (PDV Direto)",
 desc: "Ponto de venda rápido para balcão, código de barras e emissão",
 path: "/workspace/pdv",
 icon: Store,
 },
 {
 title: "Separação & Expedição (WMS)",
 desc: "Separação, conferência de produtos e expedição de compras",
 path: "/workspace/pedidos/expedicao",
 icon: ClipboardList,
 },
 {
 title: "Histórico de Vendas",
 desc: "Relatório completo de pedidos recebidos pelo site ou balcão",
 path: "/workspace/pedidos",
 icon: ShoppingBag,
 },
 ];
 };

 const suggestions = getSuggestions();
 const allowedNichesLabel = effectiveNiches
   .map((n) => getNicheSemantics(n).name)
   .filter(Boolean)
   .join(" / ");

 return (
 <div className="max-w-3xl mx-auto py-12 px-4 space-y-6 animate-in fade-in duration-200">
 <Card className="p-6 sm:p-8 rounded-lg border border-border/80 bg-card shadow-xs space-y-6">
 <div className="space-y-2 text-left">
 <div className="flex items-center gap-2">
 <Badge variant="outline" className="text-2xs font-mono border-primary/30 text-primary uppercase">
 Orientação de Nicho • {semantics.name}
 </Badge>
 </div>
 <h2 className="text-xl font-bold tracking-tight text-foreground">
 {toolTitle}
 </h2>
 <p className="text-xs text-muted-foreground leading-relaxed">
 {toolDescription} Sua empresa (<strong>{resolvedStore?.name || "sua conta"}</strong>) está
 operando no segmento de <strong>{semantics.name}</strong>.{allowedNichesLabel ? ` Este módulo é exclusivo para ${allowedNichesLabel}.` : ""}
 </p>
 </div>

 <div className="space-y-3 pt-2">
 <span className="text-xs font-bold text-foreground block">{suggestions[0] && (<span className="block pb-3"><Button asChild size="sm" className="h-11 min-h-11 px-4 text-xs font-semibold"><Link to={suggestions[0].path as any}>{semantics.nicheId === "tourism" ? "Ir para Vendas & Vouchers de Turismo" : `Ir para ${suggestions[0].title}`}<ChevronRight className="size-4 ml-1" /></Link></Button></span>)}
 Ferramentas recomendadas para o seu negócio:
 </span>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 {suggestions.map((item, idx) => {
 const Icon = item.icon;
 return (
 <Link
 key={idx}
 to={item.path as any}
 className="p-4 rounded-lg border border-border/70 bg-muted/20 hover:bg-muted/40 hover:border-primary/40 transition-colors duration-200 flex flex-col justify-between group space-y-3"
 >
 <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
 <Icon className="size-4" />
 </div>
 <div>
 <h3 className="text-xs font-bold text-foreground group-hover:text-primary transition-colors flex items-center gap-1">
 <span>{item.title}</span>
 <ChevronRight className="size-3 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
 </h3>
 <p className="text-2xs text-muted-foreground mt-1 leading-snug">
 {item.desc}
 </p>
 </div>
 </Link>
 );
 })}
 </div>
 </div>

 <div className="pt-4 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
 <span>
 Precisa operar com {allowedNichesLabel || toolTitle}? Ajuste o segmento da loja nas configurações.
 </span>
 {allowBypass && (
 <Button
 type="button"
 variant="ghost"
 size="sm"
 onClick={() => setDismissed(true)}
 className="text-xs font-semibold hover:text-foreground h-9 px-3 rounded-lg cursor-pointer min-h-11 sm:min-h-0"
 >
 Acessar esta ferramenta mesmo assim
 </Button>
 )}
 </div>
 </Card>
 </div>
 );
}
