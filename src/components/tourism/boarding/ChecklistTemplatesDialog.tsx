import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ListChecks, Plus, Trash2, Loader2, Pencil } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
  listChecklistTemplates,
  saveChecklistTemplate,
  deleteChecklistTemplate,
  type BoardingChecklistTemplateDTO,
  type ChecklistCategory,
} from '@/services/travel-departures.functions';

const DESTINATION_TYPE_LABELS: Record<'domestic' | 'international' | 'cruise' | 'all', string> = {
  domestic: 'Nacional',
  international: 'Internacional',
  cruise: 'Cruzeiro',
  all: 'Todos os Destinos',
};

const CATEGORY_OPTIONS: Array<{ id: ChecklistCategory; label: string }> = [
  { id: 'documentation', label: 'Documentação' },
  { id: 'health', label: 'Saúde & Vacinas' },
  { id: 'insurance', label: 'Seguro Viagem' },
  { id: 'financial', label: 'Taxas & Financeiro' },
  { id: 'logistics', label: 'Logística' },
  { id: 'communication', label: 'Comunicação' },
  { id: 'airline', label: 'Aéreo & Check-in' },
  { id: 'hotel', label: 'Hotel & Hospedagem' },
  { id: 'custom', label: 'Personalizado' },
];

interface DraftItem {
  label: string;
  category: ChecklistCategory;
  due_days_before: number;
  is_required: boolean;
}

export function ChecklistTemplatesDialog({
  open,
  onOpenChange,
  storeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
}) {
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [destinationType, setDestinationType] = useState<'domestic' | 'international' | 'cruise' | 'all'>('international');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<ChecklistCategory>('documentation');
  const [newDueDays, setNewDueDays] = useState('7');

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['boarding-checklist-templates', storeId],
    queryFn: () => listChecklistTemplates({ data: { store_id: storeId || undefined } }),
    enabled: Boolean(open && storeId),
  });

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setDestinationType('international');
    setItems([]);
    setNewLabel('');
    setNewDueDays('7');
  };

  const handleEdit = (tpl: BoardingChecklistTemplateDTO) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setDestinationType(tpl.destination_type);
    setItems(Array.isArray(tpl.items) ? tpl.items : []);
  };

  const handleAddDraftItem = () => {
    if (!newLabel.trim()) return;
    setItems((prev) => [
      ...prev,
      {
        label: newLabel.trim(),
        category: newCategory,
        due_days_before: Math.max(0, parseInt(newDueDays, 10) || 7),
        is_required: true,
      },
    ]);
    setNewLabel('');
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      saveChecklistTemplate({
        data: {
          id: editingId || undefined,
          store_id: storeId || undefined,
          name: name.trim(),
          destination_type: destinationType,
          is_default: true,
          items,
        },
      }),
    onSuccess: () => {
      toast.success(editingId ? 'Template atualizado!' : 'Template de checklist salvo!');
      resetForm();
      qc.invalidateQueries({ queryKey: ['boarding-checklist-templates', storeId] });
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao salvar template.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteChecklistTemplate({ data: { id } }),
    onSuccess: () => {
      toast.success('Template removido.');
      qc.invalidateQueries({ queryKey: ['boarding-checklist-templates', storeId] });
    },
    onError: (err: any) => toast.error(err?.message || 'Erro ao remover template.'),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden border-border bg-card rounded-lg">
        <DialogHeader className="p-4 border-b border-border/70 bg-muted/30">
          <DialogTitle className="text-sm font-bold flex items-center gap-2">
            <ListChecks className="size-4 text-primary" />
            Templates de Checklist Personalizáveis
          </DialogTitle>
        </DialogHeader>

        <div className="p-5 max-h-dvh overflow-y-auto space-y-5">
          {/* Templates salvos */}
          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Templates da Agência ({templates.length})</Label>
            {isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                Carregando templates...
              </div>
            ) : templates.length === 0 ? (
              <p className="text-xs text-muted-foreground py-3">
                Nenhum template customizado ainda. Os padrões do sistema (Nacional, Internacional, Cruzeiro) estão ativos.
              </p>
            ) : (
              <div className="space-y-2">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-3 rounded-lg border border-border/70 bg-background flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs font-bold text-foreground truncate">{tpl.name}</p>
                        <Badge variant="outline" className="text-2xs">
                          {DESTINATION_TYPE_LABELS[tpl.destination_type]}
                        </Badge>
                        <Badge variant="secondary" className="text-2xs font-mono">
                          {tpl.items.length} itens
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleEdit(tpl)}
                        className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer"
                        title="Editar template"
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(tpl.id)}
                        className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                        title="Remover template"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Editor de Template */}
          <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-bold text-foreground">
                {editingId ? 'Editar Template' : 'Criar Novo Template'}
              </Label>
              {editingId && (
                <Button type="button" size="sm" variant="ghost" onClick={resetForm} className="h-11 px-3 text-xs cursor-pointer">
                  Cancelar edição
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-2xs text-muted-foreground">Nome do Template</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Europa Padrão Excelência"
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-2xs text-muted-foreground">Aplicar Automaticamente em</Label>
                <select
                  aria-label="Tipo de destino do template"
                  value={destinationType}
                  onChange={(e) => setDestinationType(e.target.value as any)}
                  className="w-full h-11 px-3 rounded-lg border border-input bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {Object.entries(DESTINATION_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Itens do Template */}
            <div className="space-y-2">
              <Label className="text-2xs text-muted-foreground">Itens do Checklist ({items.length})</Label>
              {items.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="px-3 py-2 rounded-lg border border-border/60 bg-background flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-foreground">{item.label}</span>
                    <span className="text-2xs text-muted-foreground ml-2 font-mono">D-{item.due_days_before}</span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}

              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Categoria do item do template"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ChecklistCategory)}
                  className="h-11 px-3 rounded-lg border border-input bg-background text-xs shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <Input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Descrição do item..."
                  className="h-11 text-xs flex-1 rounded-lg"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDraftItem();
                    }
                  }}
                />
                <Input
                  type="number"
                  min={0}
                  max={365}
                  value={newDueDays}
                  onChange={(e) => setNewDueDays(e.target.value)}
                  placeholder="D-?"
                  className="h-11 w-20 text-xs font-mono rounded-lg"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!newLabel.trim()}
                  onClick={handleAddDraftItem}
                  className="h-11 px-3 text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="size-4" />
                </Button>
              </div>
            </div>

            <Button
              type="button"
              disabled={!name.trim() || items.length === 0 || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="w-full h-11 rounded-lg text-xs font-bold cursor-pointer"
            >
              {saveMutation.isPending ? 'Salvando...' : editingId ? 'Salvar Alterações do Template' : 'Salvar Template'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
