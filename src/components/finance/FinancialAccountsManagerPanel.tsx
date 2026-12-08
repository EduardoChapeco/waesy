import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Plus, Landmark, Wallet, QrCode, CreditCard, Building2, FileText, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  listStoreFinancialAccountsFn,
  saveStoreFinancialAccountFn,
  toggleStoreFinancialAccountFn,
  type StoreFinancialAccountDTO,
  type FinancialAccountType,
  type SettlementChannel,
} from "@/services/financial-accounts.functions";

const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  cash_drawer: "Caixa Físico / Balcão",
  bank_account: "Conta Bancária",
  pix_account: "Conta / Chave Pix",
  card_machine: "Maquininha de Cartão",
  operator_direct: "Cartão Direto Operadora",
  operator_billed: "Faturado / Boleto Operadora",
};

const CHANNEL_LABELS: Record<SettlementChannel, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  cartao_credito: "Cartão de Crédito",
  cartao_debito: "Cartão de Débito",
  transferencia: "Transferência / TED",
  boleto: "Boleto Bancário",
  faturado: "Faturado",
};

function renderAccountIcon(type: FinancialAccountType) {
  switch (type) {
    case "cash_drawer":
      return <Wallet className="size-4 text-primary" />;
    case "pix_account":
      return <QrCode className="size-4 text-primary" />;
    case "card_machine":
    case "operator_direct":
      return <CreditCard className="size-4 text-primary" />;
    case "operator_billed":
      return <FileText className="size-4 text-primary" />;
    default:
      return <Landmark className="size-4 text-primary" />;
  }
}

export function FinancialAccountsManagerPanel() {
  const [accounts, setAccounts] = useState<StoreFinancialAccountDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState<{
    name: string;
    account_type: FinancialAccountType;
    custody_holder: "agency" | "operator";
    settlement_channel: SettlementChannel;
    bank_name: string;
    agency_number: string;
    account_number: string;
    pix_key: string;
    linked_cash_register_required: boolean;
    allow_manual_entry: boolean;
    is_default: boolean;
    notes: string;
  }>({
    name: "",
    account_type: "bank_account",
    custody_holder: "agency",
    settlement_channel: "pix",
    bank_name: "",
    agency_number: "",
    account_number: "",
    pix_key: "",
    linked_cash_register_required: false,
    allow_manual_entry: true,
    is_default: false,
    notes: "",
  });

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listStoreFinancialAccountsFn({ data: { includeInactive: true } });
      setAccounts(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar contas financeiras.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      name: "",
      account_type: "bank_account",
      custody_holder: "agency",
      settlement_channel: "pix",
      bank_name: "",
      agency_number: "",
      account_number: "",
      pix_key: "",
      linked_cash_register_required: false,
      allow_manual_entry: true,
      is_default: false,
      notes: "",
    });
    setModalOpen(true);
  };

  const openEditModal = (acc: StoreFinancialAccountDTO) => {
    setEditingId(acc.id);
    setForm({
      name: acc.name,
      account_type: acc.account_type,
      custody_holder: acc.custody_holder,
      settlement_channel: acc.settlement_channel,
      bank_name: acc.bank_name || "",
      agency_number: acc.agency_number || "",
      account_number: acc.account_number || "",
      pix_key: acc.pix_key || "",
      linked_cash_register_required: acc.linked_cash_register_required,
      allow_manual_entry: acc.allow_manual_entry,
      is_default: acc.is_default,
      notes: acc.notes || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Informe o nome da conta ou meio de pagamento.");
      return;
    }
    setSaving(true);
    try {
      await saveStoreFinancialAccountFn({
        data: {
          ...(editingId ? { id: editingId } : {}),
          name: form.name.trim(),
          account_type: form.account_type,
          custody_holder: form.custody_holder,
          settlement_channel: form.settlement_channel,
          bank_name: form.bank_name.trim() || null,
          agency_number: form.agency_number.trim() || null,
          account_number: form.account_number.trim() || null,
          pix_key: form.pix_key.trim() || null,
          linked_cash_register_required: form.linked_cash_register_required,
          allow_manual_entry: form.allow_manual_entry,
          is_default: form.is_default,
          is_active: true,
          notes: form.notes.trim() || null,
        },
      });
      toast.success(editingId ? "Conta atualizada com sucesso." : "Conta cadastrada com sucesso.");
      setModalOpen(false);
      await loadAccounts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar conta financeira.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (acc: StoreFinancialAccountDTO) => {
    try {
      await toggleStoreFinancialAccountFn({ data: { id: acc.id, is_active: !acc.is_active } });
      setAccounts((prev) => prev.map((a) => (a.id === acc.id ? { ...a, is_active: !a.is_active } : a)));
      toast.success(acc.is_active ? "Conta desativada." : "Conta ativada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar status da conta.");
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-16 rounded-lg bg-muted animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">Contas, Caixas e Meios Pré-Configurados</h3>
          <p className="text-xs text-muted-foreground">
            Somente contas ativas cadastradas aqui podem receber lançamentos no Caixa, Vouchers OCR e Contas a Pagar.
          </p>
        </div>
        <Button type="button" onClick={openCreateModal} className="h-11 gap-2 text-xs font-semibold">
          <Plus className="size-4" /> Nova Conta / Meio
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="p-4 rounded-xl border border-border bg-card flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                {renderAccountIcon(acc.account_type)}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground truncate">{acc.name}</span>
                  {acc.is_default && (
                    <Badge variant="secondary" className="text-xs">
                      <CheckCircle2 className="size-3 mr-1" /> Padrão
                    </Badge>
                  )}
                  <Badge variant={acc.custody_holder === "agency" ? "default" : "outline"} className="text-xs">
                    {acc.custody_holder === "agency" ? "Entra na Agência" : "Direto Operadora"}
                  </Badge>
                </div>
                <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                  <span>{ACCOUNT_TYPE_LABELS[acc.account_type]}</span>
                  <span>·</span>
                  <span>{CHANNEL_LABELS[acc.settlement_channel]}</span>
                  {acc.bank_name && (
                    <>
                      <span>·</span>
                      <span>{acc.bank_name}</span>
                    </>
                  )}
                </div>
                {acc.pix_key && (
                  <div className="text-xs font-mono text-muted-foreground truncate">Pix: {acc.pix_key}</div>
                )}
                {acc.linked_cash_register_required && (
                  <div className="text-xs text-primary font-medium">Vinculado ao Caixa Aberto (PDV/Balcão)</div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openEditModal(acc)}
                className="h-11 px-3 text-xs"
              >
                Editar
              </Button>
              <Switch checked={acc.is_active} onCheckedChange={() => handleToggle(acc)} aria-label={`Ativar ${acc.name}`} />
            </div>
          </div>
        ))}
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Editar Conta Financeira" : "Nova Conta / Meio Financeiro"}</DialogTitle>
            <DialogDescription>
              Configure contas bancárias, caixas físicos, chaves Pix ou canais de operadora para lançamentos padronizados.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="acc-name" className="text-xs font-semibold">Nome da Conta / Meio</Label>
              <Input
                id="acc-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex: Banco Sicredi Ag. 0210 / Caixa Balcão"
                className="h-11 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Tipo de Conta</Label>
                <Select
                  value={form.account_type}
                  onValueChange={(v) => {
                    const nextType = v as FinancialAccountType;
                    const isOperator = nextType === "operator_direct" || nextType === "operator_billed";
                    setForm({
                      ...form,
                      account_type: nextType,
                      custody_holder: isOperator ? "operator" : "agency",
                      linked_cash_register_required: nextType === "cash_drawer",
                    });
                  }}
                >
                  <SelectTrigger className="h-11 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Meio de Liquidação</Label>
                <Select
                  value={form.settlement_channel}
                  onValueChange={(v) => setForm({ ...form, settlement_channel: v as SettlementChannel })}
                >
                  <SelectTrigger className="h-11 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CHANNEL_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Custódia do Valor</Label>
                <Select
                  value={form.custody_holder}
                  onValueChange={(v) => setForm({ ...form, custody_holder: v as "agency" | "operator" })}
                >
                  <SelectTrigger className="h-11 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="agency">Agência Recebe (Gera repasse líquido)</SelectItem>
                    <SelectItem value="operator">Operadora Recebe (Faturado / Direto)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="acc-bank" className="text-xs font-semibold">Banco / Instituição</Label>
                <Input
                  id="acc-bank"
                  value={form.bank_name}
                  onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                  placeholder="Ex: Sicredi, Itaú, Stone"
                  className="h-11 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="acc-ag" className="text-xs font-semibold">Agência</Label>
                <Input
                  id="acc-ag"
                  value={form.agency_number}
                  onChange={(e) => setForm({ ...form, agency_number: e.target.value })}
                  placeholder="0001"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-num" className="text-xs font-semibold">Conta</Label>
                <Input
                  id="acc-num"
                  value={form.account_number}
                  onChange={(e) => setForm({ ...form, account_number: e.target.value })}
                  placeholder="12345-6"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-pix" className="text-xs font-semibold">Chave Pix</Label>
                <Input
                  id="acc-pix"
                  value={form.pix_key}
                  onChange={(e) => setForm({ ...form, pix_key: e.target.value })}
                  placeholder="CNPJ ou E-mail"
                  className="h-11 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                <span>Exigir vínculo com Caixa Aberto (Dinheiro/Balcão)</span>
                <Switch
                  checked={form.linked_cash_register_required}
                  onCheckedChange={(checked) => setForm({ ...form, linked_cash_register_required: checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                <span>Permitir em lançamentos manuais de Caixa</span>
                <Switch
                  checked={form.allow_manual_entry}
                  onCheckedChange={(checked) => setForm({ ...form, allow_manual_entry: checked })}
                />
              </label>
              <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                <span>Definir como conta padrão</span>
                <Switch
                  checked={form.is_default}
                  onCheckedChange={(checked) => setForm({ ...form, is_default: checked })}
                />
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} className="h-11 text-xs">
                Cancelar
              </Button>
              <Button type="submit" disabled={saving} className="h-11 text-xs font-semibold gap-2">
                {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
                Salvar Conta
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
