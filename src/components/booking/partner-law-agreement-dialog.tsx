import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Scale, Save, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getPartnerAgreement,
  savePartnerAgreement,
} from "@/services/services-erp.functions";

export interface PartnerLawAgreementDialogProps {
  isOpen: boolean;
  onClose: () => void;
  employeeId: string | null;
  professionalName: string;
}

export function PartnerLawAgreementDialog({
  isOpen,
  onClose,
  employeeId,
  professionalName,
}: PartnerLawAgreementDialogProps) {
  const queryClient = useQueryClient();

  const [isPartnerLaw, setIsPartnerLaw] = useState(true);
  const [receivesCommission, setReceivesCommission] = useState(true);
  const [isStockkeeper, setIsStockkeeper] = useState(false);
  const [dateFilterMode, setDateFilterMode] = useState<"competence" | "availability">("availability");
  const [orderStatusFilter, setOrderStatusFilter] = useState<"all" | "finalized">("finalized");
  const [gatewayFeeBearer, setGatewayFeeBearer] = useState<"proportional" | "store_100" | "pro_100" | "split_50">("proportional");
  const [discountBearer, setDiscountBearer] = useState<"proportional" | "store_100" | "pro_100" | "split_50">("store_100");
  const [consumedProductsDeduction, setConsumedProductsDeduction] = useState<"pro_commission" | "service_net" | "none">("pro_commission");
  const [consumedProductsPriceBasis, setConsumedProductsPriceBasis] = useState<"none" | "cost_price" | "sale_price" | "pro_special_price">("cost_price");
  const [adminFeeActive, setAdminFeeActive] = useState(false);
  const [adminFeePercentage, setAdminFeePercentage] = useState("0");
  const [adminFeeBase, setAdminFeeBase] = useState<"gross" | "net">("net");
  const [showGrossValueReport, setShowGrossValueReport] = useState(false);

  const { data: existing, isLoading } = useQuery({
    queryKey: ["partner-law-agreement", employeeId],
    queryFn: () => getPartnerAgreement({ data: { employeeId: employeeId! } }),
    enabled: isOpen && Boolean(employeeId),
  });

  useEffect(() => {
    if (existing) {
      setIsPartnerLaw(existing.is_partner_law !== false);
      setReceivesCommission(existing.receives_commission !== false);
      setIsStockkeeper(Boolean(existing.is_stockkeeper));
      setDateFilterMode(existing.date_filter_mode === "competence" ? "competence" : "availability");
      setOrderStatusFilter(existing.order_status_filter === "all" ? "all" : "finalized");
      setGatewayFeeBearer((existing.gateway_fee_bearer as any) || "proportional");
      setDiscountBearer((existing.discount_bearer as any) || "store_100");
      setConsumedProductsDeduction((existing.consumed_products_deduction as any) || "pro_commission");
      setConsumedProductsPriceBasis((existing.consumed_products_price_basis as any) || "cost_price");
      setAdminFeeActive(Boolean(existing.admin_fee_active));
      setAdminFeePercentage(String(existing.admin_fee_percentage ?? 0));
      setAdminFeeBase(existing.admin_fee_base === "gross" ? "gross" : "net");
      setShowGrossValueReport(Boolean(existing.show_gross_value_report));
    }
  }, [existing]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!employeeId) throw new Error("Colaborador não vinculado.");
      const pct = Math.max(0, Math.min(100, Number(adminFeePercentage.replace(",", ".")) || 0));
      return savePartnerAgreement({
        data: {
          employee_id: employeeId,
          is_partner_law: isPartnerLaw,
          receives_commission: receivesCommission,
          is_stockkeeper: isStockkeeper,
          date_filter_mode: dateFilterMode,
          order_status_filter: orderStatusFilter,
          gateway_fee_bearer: gatewayFeeBearer,
          discount_bearer: discountBearer,
          additional_cost_deduction: consumedProductsDeduction !== "none",
          consumed_products_deduction: consumedProductsDeduction,
          consumed_products_price_basis: consumedProductsPriceBasis,
          admin_fee_active: adminFeeActive,
          admin_fee_percentage: pct,
          admin_fee_base: adminFeeBase,
          show_gross_value_report: showGrossValueReport,
        },
      });
    },
    onSuccess: () => {
      toast.success("Acordo da Lei do Salão Parceiro salvo!");
      queryClient.invalidateQueries({ queryKey: ["partner-law-agreement", employeeId] });
      onClose();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar acordo."),
  });

  if (!employeeId) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-dvh overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            <Scale className="size-4 text-primary" aria-hidden="true" />
            <span>Lei do Salão Parceiro (13.352/2016)</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Configure rateio de taxas, descontos e abatimento de insumos para <strong>{professionalName}</strong>.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">Carregando contrato de parceria...</div>
        ) : (
          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2.5">
                <div>
                  <p className="font-semibold text-foreground">Enquadrar Lei Salão Parceiro</p>
                  <p className="text-2xs text-muted-foreground">Cota-parte fiscal profissional/salão</p>
                </div>
                <Switch checked={isPartnerLaw} onCheckedChange={setIsPartnerLaw} aria-label="Enquadrar Lei Salão Parceiro" />
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2.5">
                <div>
                  <p className="font-semibold text-foreground">Recebe Comissão</p>
                  <p className="text-2xs text-muted-foreground">Habilita apuração automática</p>
                </div>
                <Switch checked={receivesCommission} onCheckedChange={setReceivesCommission} aria-label="Recebe comissão" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Quem arca com Taxa de Cartão / PIX</Label>
                <Select value={gatewayFeeBearer} onValueChange={(v) => setGatewayFeeBearer(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Responsável taxa de cartão">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="proportional">Proporcional à comissão</SelectItem>
                    <SelectItem value="store_100">100% Salão / Clínica</SelectItem>
                    <SelectItem value="pro_100">100% Profissional</SelectItem>
                    <SelectItem value="split_50">Dividido 50% / 50%</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Quem arca com Descontos</Label>
                <Select value={discountBearer} onValueChange={(v) => setDiscountBearer(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Responsável descontos">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="store_100">100% Salão / Clínica</SelectItem>
                    <SelectItem value="proportional">Proporcional à comissão</SelectItem>
                    <SelectItem value="pro_100">100% Profissional</SelectItem>
                    <SelectItem value="split_50">Dividido 50% / 50%</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Abatimento de Insumos (Tintura/Produtos)</Label>
                <Select value={consumedProductsDeduction} onValueChange={(v) => setConsumedProductsDeduction(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Abatimento de insumos">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pro_commission">Descontar da comissão do profissional</SelectItem>
                    <SelectItem value="service_net">Abater do valor líquido antes da comissão</SelectItem>
                    <SelectItem value="none">Não descontar insumos</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Base de Preço do Insumo</Label>
                <Select value={consumedProductsPriceBasis} onValueChange={(v) => setConsumedProductsPriceBasis(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Base de preço dos insumos">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cost_price">Preço de Custo</SelectItem>
                    <SelectItem value="sale_price">Preço de Venda</SelectItem>
                    <SelectItem value="pro_special_price">Tabela Especial Profissional</SelectItem>
                    <SelectItem value="none">Sem cobrança</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Regime de Apuração</Label>
                <Select value={dateFilterMode} onValueChange={(v) => setDateFilterMode(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Regime de apuração">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="availability">Caixa / Disponibilidade (recebido)</SelectItem>
                    <SelectItem value="competence">Competência (data do atendimento)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Status Considerado no Extrato</Label>
                <Select value={orderStatusFilter} onValueChange={(v) => setOrderStatusFilter(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Status considerado">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="finalized">Apenas Comandas Finalizadas</SelectItem>
                    <SelectItem value="all">Todas (inclui em aberto)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-xl bg-muted/40 p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-foreground">Taxa Administrativa / Cadeira</p>
                  <p className="text-2xs text-muted-foreground">Desconto percentual fixo sobre o repasse</p>
                </div>
                <Switch checked={adminFeeActive} onCheckedChange={setAdminFeeActive} aria-label="Ativar taxa administrativa" />
              </div>

              {adminFeeActive && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="partner-admin-fee" className="text-2xs font-semibold">
                      Percentual (%)
                    </Label>
                    <Input
                      id="partner-admin-fee"
                      type="text"
                      inputMode="decimal"
                      value={adminFeePercentage}
                      onChange={(e) => setAdminFeePercentage(e.target.value)}
                      className="h-11 min-h-11 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs font-semibold">Base</Label>
                    <Select value={adminFeeBase} onValueChange={(v) => setAdminFeeBase(v as any)}>
                      <SelectTrigger className="h-11 min-h-11 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="net">Valor Líquido</SelectItem>
                        <SelectItem value="gross">Valor Bruto</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2">
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                Exibir valor bruto no extrato do profissional
              </span>
              <Switch checked={showGrossValueReport} onCheckedChange={setShowGrossValueReport} aria-label="Exibir valor bruto no extrato" />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose} className="h-11 min-h-11 px-4 text-xs font-semibold">
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={saveMutation.isPending || isLoading}
            onClick={() => saveMutation.mutate()}
            className="h-11 min-h-11 px-5 text-xs font-bold gap-2 focus-visible:ring-2"
          >
            <Save className="size-4" aria-hidden="true" />
            <span>{saveMutation.isPending ? "Salvando..." : "Salvar Acordo"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
