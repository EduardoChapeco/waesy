import React, { useState } from "react";
import { FileText, FileSignature, Plus, Save, ExternalLink, Trash2, BookOpen, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { WaesyDocumentEditor } from "@/components/studio/WaesyDocumentEditor";
import { toast } from "sonner";
import {
  QUICK_DOC_TEMPLATES,
  type QuickDocArchetype,
  type TaskLinkedDocument,
  type TaskQuickDocument,
} from "@/lib/tasks/pipe-engine";

const DOC_KIND_LABEL: Record<TaskLinkedDocument["kind"], string> = {
  contract: "SignFlow",
  briefing: "Briefing",
  travel_proposal: "Proposta",
};

export interface TaskDocumentsPanelProps {
  linkedDocuments: TaskLinkedDocument[];
  quickDocuments: TaskQuickDocument[];
  availableDocuments: TaskLinkedDocument[];
  onChangeLinked: (next: TaskLinkedDocument[]) => Promise<void> | void;
  onChangeQuickDocs: (next: TaskQuickDocument[]) => Promise<void> | void;
  disabled?: boolean;
}

export function TaskDocumentsPanel({
  linkedDocuments,
  quickDocuments,
  availableDocuments,
  onChangeLinked,
  onChangeQuickDocs,
  disabled = false,
}: TaskDocumentsPanelProps) {
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docArchetype, setDocArchetype] = useState<QuickDocArchetype>("note_sop");
  const [docTitle, setDocTitle] = useState("");
  const [docHtml, setDocHtml] = useState("");

  const linkedIds = new Set(linkedDocuments.map((d) => d.id));
  const linkableOptions = availableDocuments.filter((d) => !linkedIds.has(d.id));

  const handleLinkExisting = async () => {
    const found = availableDocuments.find((d) => d.id === selectedExistingId);
    if (!found) return;
    await onChangeLinked([
      ...linkedDocuments,
      { ...found, linkedAt: new Date().toISOString() },
    ]);
    setSelectedExistingId("");
    toast.success("Documento vinculado à tarefa");
  };

  const handleUnlinkWithUndo = async (doc: TaskLinkedDocument) => {
    const previous = [...linkedDocuments];
    await onChangeLinked(linkedDocuments.filter((d) => d.id !== doc.id));
    toast("Vínculo removido", {
      description: doc.title,
      action: {
        label: "Desfazer",
        onClick: () => {
          void onChangeLinked(previous);
        },
      },
    });
  };

  const handleOpenNewQuickDoc = (archetype: QuickDocArchetype = "note_sop") => {
    const tpl = QUICK_DOC_TEMPLATES[archetype];
    setEditingDocId(null);
    setDocArchetype(archetype);
    setDocTitle(tpl.defaultTitle);
    setDocHtml(tpl.initialHtml);
    setEditorOpen(true);
  };

  const handleEditQuickDoc = (doc: TaskQuickDocument) => {
    setEditingDocId(doc.id);
    setDocArchetype(doc.archetype);
    setDocTitle(doc.title);
    setDocHtml(doc.html);
    setEditorOpen(true);
  };

  const handleSaveQuickDoc = async () => {
    const cleanTitle = docTitle.trim() || QUICK_DOC_TEMPLATES[docArchetype].defaultTitle;
    const nowIso = new Date().toISOString();

    if (editingDocId) {
      const next = quickDocuments.map((d) =>
        d.id === editingDocId
          ? { ...d, title: cleanTitle, archetype: docArchetype, html: docHtml, updatedAt: nowIso }
          : d,
      );
      await onChangeQuickDocs(next);
    } else {
      const created: TaskQuickDocument = {
        id: `qdoc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        archetype: docArchetype,
        html: docHtml,
        updatedAt: nowIso,
      };
      await onChangeQuickDocs([created, ...quickDocuments]);
    }
    setEditorOpen(false);
    setEditingDocId(null);
  };

  const handleRemoveQuickDocWithUndo = async (doc: TaskQuickDocument) => {
    const previous = [...quickDocuments];
    await onChangeQuickDocs(quickDocuments.filter((d) => d.id !== doc.id));
    toast("Documento removido", {
      description: doc.title,
      action: {
        label: "Desfazer",
        onClick: () => {
          void onChangeQuickDocs(previous);
        },
      },
    });
  };

  const totalCount = linkedDocuments.length + quickDocuments.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="size-4 text-primary shrink-0" />
          <span className="text-xs font-semibold text-foreground">Documentos</span>
          {totalCount > 0 && (
            <span className="text-xs font-mono text-muted-foreground tabular-nums">
              ({totalCount})
            </span>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => (editorOpen ? setEditorOpen(false) : handleOpenNewQuickDoc("note_sop"))}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-3.5" />
          <span>{editorOpen ? "Fechar Editor" : "Criar Documento Rápido"}</span>
        </Button>
      </div>

      {/* Vincular documento existente (SignFlow, Briefings, Propostas) */}
      {linkableOptions.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            aria-label="Selecionar documento da loja para vincular"
            value={selectedExistingId}
            onChange={(e) => setSelectedExistingId(e.target.value)}
            disabled={disabled}
            className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Vincular contrato, proposta ou briefing existente...</option>
            {linkableOptions.map((doc) => (
              <option key={doc.id} value={doc.id}>
                [{DOC_KIND_LABEL[doc.kind]}] {doc.title}
                {doc.code ? ` (${doc.code})` : ""}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !selectedExistingId}
            onClick={() => void handleLinkExisting()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Vincular
          </Button>
        </div>
      )}

      {/* Lista de Documentos Vinculados */}
      {linkedDocuments.length > 0 && (
        <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
          {linkedDocuments.map((doc) => (
            <div key={doc.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <a
                href={doc.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 min-w-0 flex-1 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
              >
                <FileSignature className="size-4 text-primary shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground group-hover:text-primary truncate">
                    {doc.title}
                  </p>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground font-mono">
                    <span>{DOC_KIND_LABEL[doc.kind]}</span>
                    {doc.code && <span>· {doc.code}</span>}
                    {doc.status && <span>· {doc.status}</span>}
                  </div>
                </div>
              </a>
              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={doc.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Abrir ${doc.title}`}
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ExternalLink className="size-3.5" />
                </a>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void handleUnlinkWithUndo(doc)}
                  aria-label={`Remover vínculo de ${doc.title}`}
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lista de Documentos Rápidos Criados na Tarefa */}
      {quickDocuments.length > 0 && (
        <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
          {quickDocuments.map((doc) => (
            <div key={doc.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                onClick={() => handleEditQuickDoc(doc)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md py-1"
              >
                <BookOpen className="size-4 text-primary shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground group-hover:text-primary truncate">
                    {doc.title}
                  </p>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground">
                    <Badge variant="outline" className="text-3xs px-2 py-0">
                      {QUICK_DOC_TEMPLATES[doc.archetype]?.label || "Documento"}
                    </Badge>
                    <span className="font-mono">
                      {new Date(doc.updatedAt).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleEditQuickDoc(doc)}
                  aria-label={`Editar ${doc.title}`}
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void handleRemoveQuickDocWithUndo(doc)}
                  aria-label={`Remover documento ${doc.title}`}
                  className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Editor de Documento Rápido (TipTap) */}
      {editorOpen && (
        <div className="space-y-3 pt-2 border-t border-border/50">
          <div className="flex flex-wrap gap-2">
            {(Object.entries(QUICK_DOC_TEMPLATES) as [QuickDocArchetype, typeof QUICK_DOC_TEMPLATES[QuickDocArchetype]][]).map(
              ([key, tpl]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setDocArchetype(key);
                    if (!editingDocId) {
                      setDocTitle(tpl.defaultTitle);
                      setDocHtml(tpl.initialHtml);
                    }
                  }}
                  className={`h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-medium border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    docArchetype === key
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {tpl.label}
                </button>
              ),
            )}
          </div>

          <Input
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="Título do documento..."
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium"
          />

          <WaesyDocumentEditor
            value={docHtml}
            onChange={setDocHtml}
            minHeightClass="min-h-44"
            placeholder="Escreva o procedimento, ata, briefing ou rascunho..."
            variables={[
              { key: "{{cliente_nome}}", label: "Cliente" },
              { key: "{{data_hoje}}", label: "Data" },
              { key: "{{validade}}", label: "Validade" },
            ]}
          />

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditorOpen(false);
                setEditingDocId(null);
              }}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={disabled}
              onClick={() => void handleSaveQuickDoc()}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
            >
              <Save className="size-3.5" />
              <span>{editingDocId ? "Atualizar Documento" : "Anexar Documento"}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
