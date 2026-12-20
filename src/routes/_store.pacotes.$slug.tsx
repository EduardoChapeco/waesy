import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  Package,
  QrCode,
  Repeat,
  Scissors,
  ShieldCheck,
  Store,
  Ticket,
  Banknote,
  FileText,
  Play,
} from "lucide-react";
import { toast } from "sonner";

import {
  buyServicePackageDirect,
  getPublicPackageBySlugOrId,
} from "@/services/service-packages.functions";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeMobileHeader } from "@/components/navigation/native-mobile-header";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { PageSkeleton } from "@/components/state/loading";
import { EmptyState } from "@/components/state/states";
import { ContextualStoriesRail } from "@/components/stories/contextual-stories-rail";
import { useEffectiveViewport } from "@/design-system/vitrine";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_store/pacotes/$slug")({
  head: ({ loaderData }) => {
    const pkg = (loaderData as any)?.package;
    return {
      meta: [
        { title: pkg ? `${pkg.title} | Pacotes & Combos Waesy` : "Pacote ou Combo | Waesy" },
        {
          name: "description",
          content: pkg?.description || "Confira os itens inclusos, descontos e opções de assinatura.",
        },
      ],
    };
  },
  loader: async ({ params }: { params: { slug: string } }) => {
    return await getPublicPackageBySlugOrId({ data: { slugOrId: params.slug } });
  },
  pendingComponent: PageSkeleton,
  component: PublicPackageDetailPage,
});

const PAYMENT_METHOD_META: Record<string, { label: string; icon: any; hint: string }> = {
  pix: { label: "Pix Instantâneo", icon: QrCode, hint: "Liberação imediata" },
  credit_card: { label: "Cartão de Crédito", icon: CreditCard, hint: "Recorrência ou parcelado" },
  cash: { label: "Pagar na Loja", icon: Banknote, hint: "Dinheiro ou maquininha presencial" },
  carne: { label: "Carnê da Loja", icon: FileText, hint: "Parcelamento direto" },
};

const BILLING_CYCLE_LABELS: Record<string, string> = {
  weekly: "Semanal",
  biweekly: "Quinzenal",
  monthly: "Mensal",
  quarterly: "Trimestral",
  yearly: "Anual",
};

function PublicPackageDetailPage() {
  const data = Route.useLoaderData() as { package: any; related: any[] } | null;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isCompact } = useEffectiveViewport();

  const pkg = data?.package;
  const related = data?.related || [];

  const mediaList = useMemo(() => {
    if (!pkg) return [];
    const list: Array<{ type: "image" | "video"; url: string }> = [];
    if (pkg.cover_image_url) list.push({ type: "image", url: pkg.cover_image_url });
    if (Array.isArray(pkg.gallery_urls)) {
      pkg.gallery_urls.forEach((u: string) => {
        if (u && u !== pkg.cover_image_url) list.push({ type: "image", url: u });
      });
    }
    if (pkg.video_url) list.push({ type: "video", url: pkg.video_url });
    return list;
  }, [pkg]);

  const [activeMediaIdx, setActiveMediaIdx] = useState(0);

  const allowedMethods: string[] = useMemo(() => {
    if (Array.isArray(pkg?.allowed_payment_methods) && pkg.allowed_payment_methods.length > 0) {
      return pkg.allowed_payment_methods;
    }
    return ["pix", "credit_card"];
  }, [pkg]);

  const canSubscribe = Boolean(pkg?.allow_subscription || pkg?.is_recurring);
  const [purchaseMode, setPurchaseMode] = useState<"one_time" | "subscription">(
    pkg?.package_type === "subscription" && canSubscribe ? "subscription" : "one_time",
  );
  const [paymentMethod, setPaymentMethod] = useState<string>(allowedMethods[0] || "pix");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});

  const customizationGroups: any[] = Array.isArray(pkg?.customization_groups) ? pkg.customization_groups : [];

  const selectedCustomizations = useMemo(() => {
    const result: Array<{
      group_id: string;
      group_title: string;
      option_id: string;
      option_label: string;
      price_delta_cents: number;
    }> = [];
    for (const group of customizationGroups) {
      const chosenId = selectedOptions[group.id];
      const opt = (group.options || []).find((o: any) => o.id === chosenId);
      if (opt) {
        result.push({
          group_id: group.id,
          group_title: group.title,
          option_id: opt.id,
          option_label: opt.label,
          price_delta_cents: Number(opt.price_delta_cents || 0),
        });
      }
    }
    return result;
  }, [customizationGroups, selectedOptions]);

  const extraCents = useMemo(
    () => selectedCustomizations.reduce((sum, item) => sum + item.price_delta_cents, 0),
    [selectedCustomizations],
  );

  const finalPriceCents = Math.max(0, Number(pkg?.price_cents || 0) + extraCents);

  const items: any[] = useMemo(() => {
    if (!pkg) return [];
    if (Array.isArray(pkg.service_package_items) && pkg.service_package_items.length > 0) {
      return pkg.service_package_items;
    }
    if (pkg.booking_services) {
      return [
        {
          id: pkg.booking_services.id,
          item_type: "service",
          quantity: pkg.total_credits || 1,
          original_price_cents: pkg.booking_services.price_cents || 0,
          combo_price_cents: Math.round((pkg.price_cents || 0) / Math.max(1, pkg.total_credits || 1)),
          booking_services: pkg.booking_services,
        },
      ];
    }
    return [];
  }, [pkg]);

  const originalTotalCents = useMemo(() => {
    if (pkg?.original_price_cents && pkg.original_price_cents > pkg.price_cents) {
      return pkg.original_price_cents + extraCents;
    }
    const summed = items.reduce(
      (acc, it) => acc + Number(it.original_price_cents || 0) * Number(it.quantity || 1),
      0,
    );
    return summed > finalPriceCents ? summed : null;
  }, [pkg, items, extraCents, finalPriceCents]);

  const savingsPercent = useMemo(() => {
    if (!originalTotalCents || originalTotalCents <= finalPriceCents) return 0;
    return Math.round(((originalTotalCents - finalPriceCents) / originalTotalCents) * 100);
  }, [originalTotalCents, finalPriceCents]);

  const buyMutation = useMutation({
    mutationFn: async () => {
      if (!pkg) throw new Error("Pacote não encontrado.");
      if (customerName.trim().length < 2) throw new Error("Informe seu nome completo.");
      if (customerPhone.trim().length < 8) throw new Error("Informe seu WhatsApp/Telefone.");
      for (const g of customizationGroups) {
        if (g.required && !selectedOptions[g.id]) {
          throw new Error(`Selecione uma opção em "${g.title}".`);
        }
      }

      return await buyServicePackageDirect({
        data: {
          package_id: pkg.id,
          payment_method: paymentMethod as any,
          purchase_mode: purchaseMode,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          selected_customizations: selectedCustomizations,
        },
      });
    },
    onSuccess: (res: any) => {
      toast.success(
        res.purchase_mode === "subscription"
          ? "Assinatura ativada! Seus créditos já estão na sua carteira."
          : `Combo adquirido! ${res.total_credits} créditos liberados na sua carteira.`,
      );
      queryClient.invalidateQueries({ queryKey: ["my-customer-passes"] });
      queryClient.invalidateQueries({ queryKey: ["my-package-recurrences"] });
      router.navigate({ to: "/conta/pacotes" });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Não foi possível concluir a contratação.");
    },
  });

  if (!pkg) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Combo ou pacote não encontrado"
          description="Esta oferta pode ter sido encerrada ou arquivada pelo estabelecimento."
          action={
            <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg font-bold">
              <Link to="/agendar">
                <ArrowLeft className="size-4 mr-2" /> Explorar Serviços
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const activeMedia = mediaList[activeMediaIdx] || null;
  const store = pkg.stores;
  const cycleLabel = BILLING_CYCLE_LABELS[pkg.subscription_billing_cycle || pkg.recurrence_interval || "monthly"] || "Mensal";

  return (
    <div className={cn("w-full pb-32 pb-safe", isCompact ? "px-0" : "max-w-6xl mx-auto px-4 md:px-6 py-6")}>
      {isCompact ? (
        <NativeMobileHeader title={pkg.title} fallbackHref="/agendar" />
      ) : (
        <div className="flex items-center justify-between mb-6">
          <NativeBackButton fallbackHref="/agendar" />
          {store?.slug && (
            <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg font-semibold text-xs">
              <Link to="/loja/$slug" params={{ slug: store.slug }}>
                <Store className="size-4 mr-2" /> Ver {store.name}
              </Link>
            </Button>
          )}
        </div>
      )}

      <div className={cn("grid grid-cols-1 lg:grid-cols-12 gap-6 items-start", isCompact && "px-4 pt-4")}>
        {store?.id && (
          <div className="lg:col-span-12">
            <ContextualStoriesRail storeId={store.id} />
          </div>
        )}
        {/* Coluna Principal: Mídia, Cabeçalho, Itens Lado a Lado, Personalização */}
        <div className="lg:col-span-7 space-y-6">
          {/* Galeria de Fotos & Vídeo (Omitida se não houver mídia real - B.33) */}
          {activeMedia && (
            <div className="space-y-3">
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-muted border border-border/60 relative">
                {activeMedia.type === "video" ? (
                  <video
                    src={activeMedia.url}
                    controls
                    playsInline
                    className="size-full object-cover"
                  />
                ) : (
                  <img
                    src={activeMedia.url}
                    alt={pkg.title}
                    className="size-full object-cover"
                  />
                )}
                {savingsPercent > 0 && (
                  <Badge className="absolute top-3 left-3 bg-primary text-primary-foreground font-mono text-xs font-bold px-3 py-1">
                    Economia de {savingsPercent}%
                  </Badge>
                )}
              </div>

              {mediaList.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  {mediaList.map((m, idx) => (
                    <button
                      key={`${m.url}-${idx}`}
                      type="button"
                      onClick={() => setActiveMediaIdx(idx)}
                      className={cn(
                        "size-16 shrink-0 rounded-lg overflow-hidden border transition-colors flex items-center justify-center bg-muted focus-visible:ring-2 focus-visible:ring-primary",
                        activeMediaIdx === idx ? "border-primary ring-2 ring-primary/30" : "border-border/60",
                      )}
                    >
                      {m.type === "video" ? (
                        <Play className="size-5 text-foreground" />
                      ) : (
                        <img src={m.url} alt="" className="size-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Cabeçalho do Combo */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="font-mono text-xs px-3 py-1">
                {pkg.package_type === "combo"
                  ? "Combo / Kit"
                  : pkg.package_type === "subscription"
                    ? "Clube de Assinatura"
                    : "Pacote de Sessões"}
              </Badge>
              <Badge className="bg-primary/10 text-primary border border-primary/20 font-mono text-xs px-3 py-1">
                {pkg.total_credits} {pkg.total_credits === 1 ? "crédito" : "créditos"} • {pkg.validity_days} dias
              </Badge>
              {canSubscribe && (
                <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-mono text-xs px-3 py-1">
                  <Repeat className="size-3 mr-1" /> Assinatura {cycleLabel}
                </Badge>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight break-words">
              {pkg.title}
            </h1>

            {pkg.description && (
              <p className="text-sm text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                {pkg.description}
              </p>
            )}
          </div>

          {/* Itens Inclusos Lado a Lado (Serviços + Produtos com Preço Original vs Combo) */}
          {items.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Layers className="size-4 text-primary" />
                  Itens Inclusos no Combo ({items.length})
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {items.map((item, idx) => {
                  const isProduct = item.item_type === "product";
                  const isService = item.item_type === "service";
                  const itemTitle =
                    item.custom_title ||
                    item.booking_services?.title ||
                    item.products?.title ||
                    item.products?.name ||
                    "Item do Combo";
                  const itemDesc =
                    item.custom_description ||
                    item.booking_services?.description ||
                    item.products?.description ||
                    null;
                  const itemImg =
                    item.custom_image_url ||
                    item.booking_services?.image_url ||
                    (Array.isArray(item.products?.images) ? item.products.images[0] : null) ||
                    null;

                  const origCents = Number(
                    item.original_price_cents ||
                      item.booking_services?.price_cents ||
                      item.products?.price_cents ||
                      0,
                  );
                  const comboCents = Number(item.combo_price_cents || 0);

                  return (
                    <div
                      key={item.id || idx}
                      className="rounded-xl border border-border/60 bg-card p-4 flex items-start gap-3"
                    >
                      {itemImg ? (
                        <img
                          src={itemImg}
                          alt={itemTitle}
                          className="size-16 rounded-lg object-cover shrink-0 bg-muted"
                        />
                      ) : (
                        <div className="size-16 rounded-lg bg-muted/60 flex items-center justify-center shrink-0 text-muted-foreground">
                          {isProduct ? <Package className="size-6" /> : <Scissors className="size-6" />}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="text-2xs font-mono px-2 py-1">
                            {item.quantity > 1 ? `${item.quantity}x ` : ""}
                            {isProduct ? "Produto" : isService ? "Serviço" : "Benefício"}
                          </Badge>
                          {item.booking_services?.duration_minutes && (
                            <span className="text-2xs text-muted-foreground font-mono flex items-center gap-1">
                              <Clock className="size-3" /> {item.booking_services.duration_minutes}m
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-bold text-foreground break-words leading-snug">
                          {itemTitle}
                        </h3>

                        {itemDesc && (
                          <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                            {itemDesc}
                          </p>
                        )}

                        <div className="pt-1 flex items-baseline gap-2">
                          {origCents > comboCents && origCents > 0 && (
                            <span className="text-xs text-muted-foreground line-through font-mono">
                              {formatMoney(origCents)}
                            </span>
                          )}
                          {comboCents > 0 ? (
                            <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 font-mono">
                              {formatMoney(comboCents)} no combo
                            </span>
                          ) : origCents > 0 ? (
                            <span className="text-xs font-bold text-foreground font-mono">
                              Valor avulso {formatMoney(origCents)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Personalização / Opcionais */}
          {customizationGroups.length > 0 && (
            <section className="space-y-4 rounded-xl border border-border/60 bg-card p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground">Personalize seu Combo</h2>
              {customizationGroups.map((group) => (
                <div key={group.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold uppercase text-muted-foreground">
                      {group.title}
                    </Label>
                    {group.required && (
                      <Badge variant="outline" className="text-2xs">Obrigatório</Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(group.options || []).map((opt: any) => {
                      const isSelected = selectedOptions[group.id] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSelectedOptions((prev) => ({
                              ...prev,
                              [group.id]: isSelected ? "" : opt.id,
                            }))
                          }
                          className={cn(
                            "h-11 min-h-11 px-4 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors focus-visible:ring-2 focus-visible:ring-primary",
                            isSelected
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-foreground hover:bg-muted/60",
                          )}
                        >
                          {isSelected && <Check className="size-3.5" />}
                          <span>{opt.label}</span>
                          {Number(opt.price_delta_cents || 0) > 0 && (
                            <span className="font-mono text-2xs">
                              +{formatMoney(opt.price_delta_cents)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Seções CMS Multi-Bloco (Destaques, Regras e Perguntas Frequentes) */}
          {Array.isArray(pkg.highlights) && pkg.highlights.length > 0 && (
            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-3">
              <h2 className="text-base font-bold text-foreground">Diferenciais do Pacote</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pkg.highlights.map((hl: string, idx: number) => (
                  <li key={idx} className="flex items-center gap-2 text-xs text-foreground">
                    <CheckCircle2 className="size-4 text-primary shrink-0" />
                    <span className="break-words">{hl}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {Array.isArray(pkg.cms_sections) && pkg.cms_sections.length > 0 && (
            <div className="space-y-4">
              {pkg.cms_sections.map((sec: any) => (
                <section key={sec.id} className="rounded-xl border border-border/60 bg-card p-5 space-y-2">
                  <h2 className="text-base font-bold text-foreground">{sec.title}</h2>
                  <p className="text-xs text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                    {sec.body}
                  </p>
                </section>
              ))}
            </div>
          )}

          {pkg.rules_summary && (
            <section className="rounded-xl border border-border/60 bg-muted/30 p-5 space-y-2">
              <h2 className="text-sm font-bold text-foreground">Regras de Utilização & Agendamento</h2>
              <p className="text-xs text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                {pkg.rules_summary}
              </p>
            </section>
          )}

          {Array.isArray(pkg.faq_items) && pkg.faq_items.length > 0 && (
            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-3">
              <h2 className="text-base font-bold text-foreground">Perguntas Frequentes</h2>
              <div className="space-y-3">
                {pkg.faq_items.map((faq: any, idx: number) => (
                  <div key={idx} className="border-b border-border/40 last:border-b-0 pb-3 last:pb-0 space-y-1">
                    <h3 className="text-xs font-bold text-foreground">{faq.question}</h3>
                    <p className="text-xs text-muted-foreground whitespace-pre-line break-words">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Coluna Lateral: Checkout / Assinatura / Formas de Pagamento */}
        <aside className="lg:col-span-5 lg:sticky lg:top-6 rounded-xl border border-border/60 bg-card p-5 space-y-5">
          <div className="space-y-1">
            {originalTotalCents && originalTotalCents > finalPriceCents && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground line-through font-mono">
                  De {formatMoney(originalTotalCents)}
                </span>
                {savingsPercent > 0 && (
                  <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-2xs font-mono">
                    -{savingsPercent}%
                  </Badge>
                )}
              </div>
            )}
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-foreground font-mono">
                {formatMoney(finalPriceCents)}
              </span>
              {purchaseMode === "subscription" && (
                <span className="text-xs font-bold text-muted-foreground">
                  / {cycleLabel.toLowerCase()}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {pkg.total_credits} {pkg.total_credits === 1 ? "sessão/crédito" : "sessões/créditos"} • Validade de {pkg.validity_days} dias
            </p>
          </div>

          {/* Seletor Compra Avulsa vs Assinatura Mensal */}
          {canSubscribe && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-muted/60">
              <button
                type="button"
                onClick={() => setPurchaseMode("one_time")}
                className={cn(
                  "h-11 min-h-11 rounded-md text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-primary",
                  purchaseMode === "one_time"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Compra Avulsa
              </button>
              <button
                type="button"
                onClick={() => setPurchaseMode("subscription")}
                className={cn(
                  "h-11 min-h-11 rounded-md text-xs font-bold flex items-center justify-center gap-2 transition-colors focus-visible:ring-2 focus-visible:ring-primary",
                  purchaseMode === "subscription"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Repeat className="size-3.5" /> Assinatura {cycleLabel}
              </button>
            </div>
          )}

          {/* Formas de Pagamento Habilitadas */}
          <div className="space-y-2">
            <Label className="text-xs font-bold uppercase text-muted-foreground">
              Forma de Pagamento
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {allowedMethods.map((methodId) => {
                const meta = PAYMENT_METHOD_META[methodId] || {
                  label: methodId.toUpperCase(),
                  icon: CreditCard,
                  hint: "",
                };
                const Icon = meta.icon;
                const active = paymentMethod === methodId;
                return (
                  <button
                    key={methodId}
                    type="button"
                    onClick={() => setPaymentMethod(methodId)}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-lg border text-left flex items-center gap-3 transition-colors focus-visible:ring-2 focus-visible:ring-primary",
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-foreground hover:bg-muted/50",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="text-xs font-bold truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dados do Cliente */}
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="pkg-customer-name" className="text-xs font-semibold">
                Seu Nome Completo
              </Label>
              <Input
                id="pkg-customer-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex: Maria Oliveira"
                className="h-11 min-h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkg-customer-phone" className="text-xs font-semibold">
                WhatsApp para Agendamento
              </Label>
              <Input
                id="pkg-customer-phone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="(00) 90000-0000"
                className="h-11 min-h-11"
              />
            </div>
          </div>

          <Button
            onClick={() => buyMutation.mutate()}
            disabled={buyMutation.isPending}
            className="w-full h-11 min-h-11 rounded-lg font-bold text-sm focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Ticket className="size-4 mr-2" />
            {buyMutation.isPending
              ? "Processando..."
              : purchaseMode === "subscription"
                ? `Assinar (${formatMoney(finalPriceCents)}/${cycleLabel.toLowerCase()})`
                : `Adquirir Agora • ${formatMoney(finalPriceCents)}`}
          </Button>

          <div className="flex items-center gap-2 text-2xs text-muted-foreground pt-1">
            <ShieldCheck className="size-4 text-emerald-600 shrink-0" />
            <span>Créditos e histórico auditáveis na sua carteira Waesy. Cancele sua assinatura quando quiser.</span>
          </div>
        </aside>
      </div>

      {/* Outros Combos da Loja */}
      {related.length > 0 && (
        <section className={cn("mt-10 space-y-4", isCompact && "px-4")}>
          <h2 className="text-lg font-bold text-foreground">Mais pacotes e combos de {store?.name}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {related.map((rel: any) => (
              <Link
                key={rel.id}
                to="/pacotes/$slug"
                params={{ slug: rel.slug || rel.id }}
                className="rounded-xl border border-border/60 bg-card p-4 flex flex-col justify-between gap-3 hover:border-foreground/30 transition-colors focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary" className="text-2xs font-mono">
                      {rel.total_credits} créditos
                    </Badge>
                    <span className="text-sm font-black font-mono text-foreground">
                      {formatMoney(rel.price_cents)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-foreground break-words">{rel.title}</h3>
                </div>
                <span className="text-xs font-bold text-primary flex items-center gap-1">
                  Ver Detalhes <CheckCircle2 className="size-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
