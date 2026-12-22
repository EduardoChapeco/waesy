import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Gift, CheckCircle2, Truck, Store, ShieldCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  getPublicGiftClaimByToken,
  submitPublicGiftClaimByToken,
} from "@/services/gift-campaigns.functions";
import { generateQrCodeDataUri } from "@/lib/qr-code";

export const Route = createFileRoute("/_store/brinde/$claimToken")({
  loader: async ({ params }) => {
    try {
      const claim = await getPublicGiftClaimByToken({ data: { claimToken: params.claimToken } });
      return { claim };
    } catch {
      return { claim: null };
    }
  },
  component: PublicGiftClaimPage,
});

function PublicGiftClaimPage() {
  const { claimToken } = Route.useParams();
  const { claim } = Route.useLoaderData();

  const [selectedGiftId, setSelectedGiftId] = useState<string>(
    claim?.allocation?.gift_item?.id || "",
  );
  const [fulfillmentMode, setFulfillmentMode] = useState<"pickup" | "delivery">(
    claim?.campaign?.allow_delivery !== false ? "delivery" : "pickup",
  );
  const [recipientName, setRecipientName] = useState(claim?.allocation?.customer_name || "");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(claim?.allocation?.status === "scheduled");
  const [address, setAddress] = useState({
    cep: "",
    street: "",
    number: "",
    complement: "",
    neighborhood: "",
    city: "",
    state: "",
  });

  if (!claim) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-6 text-center space-y-2">
          <Gift className="size-8 text-muted-foreground mx-auto" />
          <h1 className="text-lg font-bold text-foreground">Link indisponível</h1>
          <p className="text-sm text-muted-foreground">
            Este link de resgate de brinde não foi encontrado ou já expirou.
          </p>
        </div>
      </div>
    );
  }

  const { allocation, store, campaign, eligible_tier } = claim;
  const isFinalized = ["delivered", "picked_up", "cancelled"].includes(allocation.status);
  const options = eligible_tier?.options?.filter((o: any) => o.in_stock) || [];
  const allowChoice = Boolean(eligible_tier?.requires_customer_choice && options.length > 1);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!termsAccepted) {
      toast.error("Aceite o termo do brinde para confirmar.");
      return;
    }
    setSubmitting(true);
    try {
      await submitPublicGiftClaimByToken({
        data: {
          claimToken,
          selectedGiftItemId: allowChoice ? selectedGiftId : undefined,
          fulfillmentMode,
          recipientName: recipientName.trim(),
          recipientPhone: recipientPhone.trim(),
          scheduledDate: scheduledDate || null,
          termsAccepted: true,
          address: fulfillmentMode === "delivery" ? address : null,
        },
      });
      setSubmitted(true);
      toast.success("Dados do brinde confirmados com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível confirmar o resgate.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-muted/40 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="bg-card border border-border rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {store?.logo_url ? (
              <img src={store.logo_url} alt={store.name || "Loja"} className="h-10 w-auto max-w-36 object-contain" />
            ) : (
              <div className="size-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                <Gift className="size-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground break-words">
                {store?.name || "Loja Oficial"}
              </p>
              <h1 className="text-xl font-bold text-foreground break-words">
                {campaign?.name || "Resgate seu Brinde"}
              </h1>
            </div>
          </div>
          {allocation.source_reference && (
            <span className="text-xs font-mono font-semibold px-3 py-1 rounded-full bg-muted text-foreground shrink-0 whitespace-nowrap">
              {allocation.source_reference}
            </span>
          )}
        </div>

        {submitted || isFinalized ? (
          <div className="bg-card border border-border rounded-2xl p-8 text-center space-y-4">
            <CheckCircle2 className="size-10 text-primary mx-auto" />
            <h2 className="text-lg font-bold text-foreground">
              {allocation.status === "delivered"
                ? "Brinde entregue"
                : allocation.status === "picked_up"
                  ? "Brinde retirado"
                  : allocation.status === "cancelled"
                    ? "Brinde cancelado"
                    : "Confirmação recebida"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {allocation.gift_item?.name || "Seu brinde"} está registrado com a equipe da loja.
            </p>
            {allocation.status !== "cancelled" && (
              <div className="flex flex-col items-center gap-2 pt-2">
                <img
                  src={generateQrCodeDataUri(`WAESY-GIFT:${claimToken}`)}
                  alt="QR Code de retirada do brinde"
                  className="size-36 rounded-xl border border-border bg-card p-2"
                />
                <span className="text-xs font-mono text-muted-foreground">
                  Apresente este QR Code na retirada ou confira na entrega.
                </span>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-card border border-border rounded-2xl p-6 space-y-6">
            {allowChoice ? (
              <div className="space-y-3">
                <Label className="text-sm font-bold text-foreground">Escolha seu brinde</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {options.map((opt: any) => (
                    <button
                      key={opt.gift_item_id}
                      type="button"
                      onClick={() => setSelectedGiftId(opt.gift_item_id)}
                      className={`text-left p-4 rounded-xl border transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selectedGiftId === opt.gift_item_id
                          ? "border-primary bg-primary/5"
                          : "border-border bg-background hover:bg-muted/50"
                      }`}
                    >
                      <p className="text-sm font-bold text-foreground break-words">
                        {opt.quantity > 1 ? `${opt.quantity}x ` : ""}
                        {opt.name}
                      </p>
                      {opt.variant_label && (
                        <p className="text-xs text-muted-foreground mt-1">{opt.variant_label}</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-muted/40 border border-border flex items-center gap-3">
                <Gift className="size-5 text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Brinde liberado</p>
                  <p className="text-sm font-bold text-foreground break-words">
                    {allocation.quantity > 1 ? `${allocation.quantity}x ` : ""}
                    {allocation.gift_item?.name || "Brinde exclusivo"}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <Label className="text-sm font-bold text-foreground">Como prefere receber?</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {campaign?.allow_delivery !== false && (
                  <button
                    type="button"
                    onClick={() => setFulfillmentMode("delivery")}
                    className={`p-4 rounded-xl border flex items-center gap-3 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      fulfillmentMode === "delivery" ? "border-primary bg-primary/5" : "border-border"
                    }`}
                  >
                    <Truck className="size-4 text-primary shrink-0" />
                    <span className="text-sm font-semibold text-foreground">Entrega no endereço</span>
                  </button>
                )}
                {campaign?.allow_pickup !== false && (
                  <button
                    type="button"
                    onClick={() => setFulfillmentMode("pickup")}
                    className={`p-4 rounded-xl border flex items-center gap-3 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      fulfillmentMode === "pickup" ? "border-primary bg-primary/5" : "border-border"
                    }`}
                  >
                    <Store className="size-4 text-primary shrink-0" />
                    <span className="text-sm font-semibold text-foreground">Retirar na loja</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="gift-recipient-name">Nome completo</Label>
                <Input
                  id="gift-recipient-name"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="h-11"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gift-recipient-phone">WhatsApp / Telefone</Label>
                <Input
                  id="gift-recipient-phone"
                  required
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className="h-11"
                />
              </div>
            </div>

            {fulfillmentMode === "delivery" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
                <div className="space-y-2">
                  <Label htmlFor="gift-cep">CEP</Label>
                  <Input
                    id="gift-cep"
                    required
                    value={address.cep}
                    onChange={(e) => setAddress((a) => ({ ...a, cep: e.target.value }))}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gift-street">Rua / Avenida</Label>
                  <Input
                    id="gift-street"
                    required
                    value={address.street}
                    onChange={(e) => setAddress((a) => ({ ...a, street: e.target.value }))}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gift-number">Número</Label>
                  <Input
                    id="gift-number"
                    required
                    value={address.number}
                    onChange={(e) => setAddress((a) => ({ ...a, number: e.target.value }))}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gift-complement">Complemento</Label>
                  <Input
                    id="gift-complement"
                    value={address.complement}
                    onChange={(e) => setAddress((a) => ({ ...a, complement: e.target.value }))}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gift-neighborhood">Bairro</Label>
                  <Input
                    id="gift-neighborhood"
                    required
                    value={address.neighborhood}
                    onChange={(e) => setAddress((a) => ({ ...a, neighborhood: e.target.value }))}
                    className="h-11"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="gift-city">Cidade</Label>
                    <Input
                      id="gift-city"
                      required
                      value={address.city}
                      onChange={(e) => setAddress((a) => ({ ...a, city: e.target.value }))}
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="gift-state">UF</Label>
                    <Input
                      id="gift-state"
                      required
                      maxLength={2}
                      value={address.state}
                      onChange={(e) => setAddress((a) => ({ ...a, state: e.target.value.toUpperCase() }))}
                      className="h-11"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-2 border-t border-border">
                {campaign?.pickup_instructions && (
                  <p className="text-xs text-muted-foreground whitespace-pre-line">{campaign.pickup_instructions}</p>
                )}
                <Label htmlFor="gift-pickup-date">Data preferencial de retirada</Label>
                <Input
                  id="gift-pickup-date"
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="h-11"
                />
              </div>
            )}

            <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-foreground">
                <ShieldCheck className="size-4 text-primary shrink-0" />
                <span>{campaign?.terms_title || "Termo de Concessão de Brinde"}</span>
              </div>
              {campaign?.terms_markdown && (
                <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                  {campaign.terms_markdown}
                </p>
              )}
              <label className="flex items-start gap-3 cursor-pointer">
                <Checkbox
                  checked={termsAccepted}
                  onCheckedChange={(v) => setTermsAccepted(v === true)}
                />
                <span className="text-xs text-foreground">
                  Li e concordo com os termos e condições de concessão deste brinde.
                </span>
              </label>
            </div>

            <Button type="submit" disabled={submitting} className="w-full h-11 min-h-11">
              {submitting ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
              Confirmar brinde
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
