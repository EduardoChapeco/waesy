import React, { useEffect, useRef, useState } from "react";
import {
  useEditor,
  EditorContent,
  Mark,
  Node as TipTapNode,
  Extension,
  mergeAttributes,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableCell } from "@tiptap/extension-table-cell";
import Image from "@tiptap/extension-image";
import LinkExtension from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import Placeholder from "@tiptap/extension-placeholder";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Eye,
  FileSpreadsheet,
  Highlighter,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Minus,
  MoreHorizontal,
  Palette,
  Pencil,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Upload,
  Variable,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ContractMarkdownRenderer } from "@/components/contracts/contract-markdown-renderer";
import { getDocumentThemeCanvasStyle } from "@/lib/builder/block-data-resolver";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { getSignedUploadUrl } from "@/services/storage.functions";
import { cn } from "@/lib/utils";

export interface DocumentVariableToken {
  key: string;
  label: string;
}

export const DEFAULT_DOCUMENT_VARIABLES: DocumentVariableToken[] = [
  { key: "{{cliente_nome}}", label: "Nome do Cliente" },
  { key: "{{cliente_cpf_cnpj}}", label: "CPF/CNPJ" },
  { key: "{{empresa_nome}}", label: "Empresa" },
  { key: "{{valor_total}}", label: "Valor Total" },
  { key: "{{data_hoje}}", label: "Data Atual" },
  { key: "{{validade}}", label: "Validade" },
  { key: "{{condicoes_pagamento}}", label: "Pagamento" },
];

export type DocumentSpacingMode = "compact" | "normal" | "relaxed";
export type DocumentMarginPreset = "narrow" | "normal" | "wide";
export type DocumentOrientation = "portrait" | "landscape";

export interface DocumentPageSetup {
  margins: DocumentMarginPreset;
  orientation: DocumentOrientation;
  showHeaderFooter: boolean;
  headerText?: string;
  footerText?: string;
}

export interface WaesyDocumentEditorHandle {
  insertText: (text: string) => void;
  insertHtml: (html: string) => void;
  focus: () => void;
}

export interface WaesyDocumentEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  placeholder?: string;
  variables?: DocumentVariableToken[];
  spacingMode?: DocumentSpacingMode;
  onSpacingModeChange?: (mode: DocumentSpacingMode) => void;
  pageSetup?: DocumentPageSetup;
  onPageSetupChange?: (setup: DocumentPageSetup) => void;
  brandFontFamily?: string;
  paperId?: string;
  canvasMode?: "a4" | "slides_16_9" | "web";
  layoutMode?: "card" | "word_header";
  toolbarVariant?: "full" | "compact";
  onEditorReady?: (handle: WaesyDocumentEditorHandle | null) => void;
  documentTitleHeader?: string;
  pageBadgeLabel?: string;
  previewContent?: string;
  headerRightSlot?: React.ReactNode;
  defaultVariablesOpen?: boolean;
  readOnly?: boolean;
  className?: string;
  minHeightClass?: string;
}

const RichTextStyleMark = Mark.create({
  name: "richTextStyle",
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).style.color || null,
        renderHTML: (attrs) => (attrs.color ? { style: `color:${attrs.color}` } : {}),
      },
      backgroundColor: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).style.backgroundColor || null,
        renderHTML: (attrs) =>
          attrs.backgroundColor ? { style: `background-color:${attrs.backgroundColor}` } : {},
      },
      fontFamily: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).style.fontFamily || null,
        renderHTML: (attrs) =>
          attrs.fontFamily ? { style: `font-family:${attrs.fontFamily}` } : {},
      },
      fontSize: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).style.fontSize || null,
        renderHTML: (attrs) => (attrs.fontSize ? { style: `font-size:${attrs.fontSize}` } : {}),
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: "span",
        getAttrs: (el) => {
          const style = (el as HTMLElement).getAttribute("style") || "";
          return /(color|background-color|font-family|font-size)\s*:/i.test(style) ? {} : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});

const ParagraphSpacingExtension = Extension.create({
  name: "paragraphSpacing",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => (el as HTMLElement).style.lineHeight || null,
            renderHTML: (attrs) =>
              attrs.lineHeight ? { style: `line-height:${attrs.lineHeight}` } : {},
          },
          marginBottom: {
            default: null,
            parseHTML: (el) => (el as HTMLElement).style.marginBottom || null,
            renderHTML: (attrs) =>
              attrs.marginBottom ? { style: `margin-bottom:${attrs.marginBottom}` } : {},
          },
        },
      },
    ];
  },
});

const PageBreakNode = TipTapNode.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: 'hr[data-page-break="true"]' }, { tag: "hr.waesy-page-break" }];
  },
  renderHTML() {
    return ["hr", { "data-page-break": "true", class: "waesy-page-break" }];
  },
});

const TEXT_COLOR_SWATCHES = [
  { label: "Padrão", value: "", dotClass: "bg-foreground" },
  { label: "Grafite", value: TOKEN_HEX.neutral900, dotClass: "bg-zinc-900" },
  { label: "Cinza", value: TOKEN_HEX.neutral600, dotClass: "bg-zinc-500" },
  { label: "Destaque", value: TOKEN_HEX.accentDefault, dotClass: "bg-primary" },
  { label: "Azul", value: TOKEN_HEX.blue600, dotClass: "bg-blue-600" },
  { label: "Verde", value: TOKEN_HEX.green600, dotClass: "bg-emerald-600" },
  { label: "Âmbar", value: TOKEN_HEX.amber700, dotClass: "bg-warning-strong" },
  { label: "Vermelho", value: TOKEN_HEX.red600, dotClass: "bg-destructive" },
];

const HIGHLIGHT_SWATCHES = [
  { label: "Sem destaque", value: "", dotClass: "bg-background" },
  { label: "Âmbar suave", value: TOKEN_HEX.amber100, dotClass: "bg-warning/20" },
  { label: "Azul suave", value: TOKEN_HEX.blue100, dotClass: "bg-blue-100" },
  { label: "Verde suave", value: TOKEN_HEX.green100, dotClass: "bg-emerald-100" },
  { label: "Vermelho suave", value: TOKEN_HEX.red100, dotClass: "bg-rose-100" },
  { label: "Neutro suave", value: TOKEN_HEX.neutral100, dotClass: "bg-muted" },
];

const FONT_SIZE_OPTIONS = ["12px", "14px", "16px", "18px", "20px", "24px"];
const LINE_HEIGHT_OPTIONS = ["1", "1.15", "1.5", "2"];

function formatInlineMarkdown(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>');
}

function isMarkdownTableLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith("|") && t.endsWith("|") && t.length >= 2;
}

function isMarkdownSeparatorLine(line: string): boolean {
  if (!isMarkdownTableLine(line)) return false;
  const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableCells(line: string): string[] {
  return line.trim().slice(1, -1).split("|").map((c) => formatInlineMarkdown(c.trim()));
}

/**
 * Sanitizador determinístico XSS para HTML editorial do Waesy Studio.
 * Remove tags ativas (<script>, <iframe>, <object>, <embed>, <style>, <form>, <meta>, <link>, <base>),
 * handlers inline on*= e URIs perigosas (javascript:, vbscript:, data:text/html), preservando formatação segura.
 */
export function sanitizeDocumentHtml(rawHtml?: string | null): string {
  const input = String(rawHtml || "");
  if (!input) return "";
  return input
    .replace(/<\s*(script|iframe|object|embed|applet|style|form|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|iframe|object|embed|applet|style|form|meta|link|base)\b[^>]*\/?>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[\s\S]*?\2/gi, ' $1="#"')
    .replace(/\s+(href|src)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi, ' $1="#"');
}

/**
 * Converte conteúdo legado em Markdown/texto puro (incluindo tabelas GFM, listas,
 * checklists, citações, blocos de código e links) para HTML compatível com TipTap
 * sem corromper documentos que já estejam em HTML e com sanitização XSS obrigatória.
 */
export function normalizeInitialDocumentContent(raw?: string | null): string {
  const input = String(raw || "").trim();
  if (!input) return "";
  if (/<(p|h1|h2|h3|h4|ul|ol|table|div|blockquote|pre|br|strong|em|script|iframe|img|a)\b/i.test(input)) {
    return sanitizeDocumentHtml(input);
  }

  const lines = input.split(/\r?\n/);
  const htmlParts: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Bloco de código cercado (```)
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(
          (lines[i] ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;"),
        );
        i++;
      }
      if (i < lines.length) i++;
      htmlParts.push(`<pre><code>${codeLines.join("\n")}</code></pre>`);
      continue;
    }

    // Tabela GFM
    if (isMarkdownTableLine(trimmed) && i + 1 < lines.length && isMarkdownSeparatorLine(lines[i + 1] ?? "")) {
      const headers = parseTableCells(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && isMarkdownTableLine(lines[i] ?? "")) {
        bodyRows.push(parseTableCells(lines[i] ?? ""));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>`;
      const tbody =
        bodyRows.length > 0
          ? `<tbody>${bodyRows
              .map((row) => `<tr>${headers.map((_, idx) => `<td>${row[idx] ?? ""}</td>`).join("")}</tr>`)
              .join("")}</tbody>`
          : "";
      htmlParts.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Checklist Markdown (- [ ] / - [x])
    if (/^[-*]\s+\[([ xX])\]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+\[([ xX])\]\s+/.test((lines[i] ?? "").trim())) {
        const t = (lines[i] ?? "").trim();
        const checked = /^[-*]\s+\[[xX]\]/.test(t);
        const text = formatInlineMarkdown(t.replace(/^[-*]\s+\[[ xX]\]\s+/, ""));
        items.push(`<li data-type="taskItem" data-checked="${checked ? "true" : "false"}">${text}</li>`);
        i++;
      }
      htmlParts.push(`<ul data-type="taskList">${items.join("")}</ul>`);
      continue;
    }

    // Lista não ordenada (- ou *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? "").trim())) {
        const text = formatInlineMarkdown((lines[i] ?? "").trim().replace(/^[-*]\s+/, ""));
        items.push(`<li>${text}</li>`);
        i++;
      }
      htmlParts.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Lista ordenada (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? "").trim())) {
        const text = formatInlineMarkdown((lines[i] ?? "").trim().replace(/^\d+\.\s+/, ""));
        items.push(`<li>${text}</li>`);
        i++;
      }
      htmlParts.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Citação (> )
    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("> ")) {
        quoteLines.push(formatInlineMarkdown((lines[i] ?? "").trim().slice(2)));
        i++;
      }
      htmlParts.push(`<blockquote><p>${quoteLines.join("<br />")}</p></blockquote>`);
      continue;
    }

    if (trimmed === "<!-- pagebreak -->" || trimmed === "---pagebreak---") {
      htmlParts.push('<hr data-page-break="true" class="waesy-page-break" />');
    } else if (trimmed.startsWith("### ")) {
      htmlParts.push(`<h3>${formatInlineMarkdown(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith("## ")) {
      htmlParts.push(`<h2>${formatInlineMarkdown(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith("# ")) {
      htmlParts.push(`<h1>${formatInlineMarkdown(trimmed.slice(2))}</h1>`);
    } else if (trimmed === "---" || trimmed === "***") {
      htmlParts.push("<hr />");
    } else {
      htmlParts.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
    }
    i++;
  }

  return htmlParts.join("");
}

export function WaesyDocumentEditor({
  value,
  onChange,
  placeholder = "Escreva o conteúdo do documento, insira tabelas, imagens ou {{variáveis}}...",
  variables = DEFAULT_DOCUMENT_VARIABLES,
  spacingMode: controlledSpacing,
  onSpacingModeChange,
  pageSetup: controlledPageSetup,
  onPageSetupChange,
  brandFontFamily,
  paperId,
  canvasMode = "a4",
  layoutMode = "card",
  toolbarVariant = "full",
  onEditorReady,
  documentTitleHeader,
  pageBadgeLabel,
  previewContent,
  headerRightSlot,
  defaultVariablesOpen = false,
  readOnly = false,
  className,
  minHeightClass = "min-h-96",
}: WaesyDocumentEditorProps) {
  const [internalSpacing, setInternalSpacing] = useState<DocumentSpacingMode>("normal");
  const [internalPageSetup, setInternalPageSetup] = useState<DocumentPageSetup>({
    margins: "normal",
    orientation: "portrait",
    showHeaderFooter: false,
    headerText: "",
    footerText: "",
  });
  const [showImageBar, setShowImageBar] = useState(false);
  const [showPageSetupBar, setShowPageSetupBar] = useState(false);
  const [showColorBar, setShowColorBar] = useState(false);
  const [showVariablesBar, setShowVariablesBar] = useState(defaultVariablesOpen);
  const [showExtraCompactTools, setShowExtraCompactTools] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const spacingMode = controlledSpacing || internalSpacing;
  const setSpacingMode = (mode: DocumentSpacingMode) => {
    setInternalSpacing(mode);
    onSpacingModeChange?.(mode);
  };

  const pageSetup = controlledPageSetup || internalPageSetup;
  const updatePageSetup = (patch: Partial<DocumentPageSetup>) => {
    const next = { ...pageSetup, ...patch };
    setInternalPageSetup(next);
    onPageSetupChange?.(next);
  };

  const fontOptions = [
    { label: brandFontFamily ? `Marca (${brandFontFamily})` : "Sans (Padrão)", value: brandFontFamily || "" },
    { label: "Inter / Sans", value: "Inter, ui-sans-serif, system-ui, sans-serif" },
    { label: "Editorial / Serif", value: "Georgia, ui-serif, serif" },
    { label: "Monoespaçada", value: "ui-monospace, SFMono-Regular, monospace" },
  ];

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly && !isPreview,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      RichTextStyleMark,
      ParagraphSpacingExtension,
      PageBreakNode,
      LinkExtension.configure({
        openOnClick: false,
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      }),
      Image.configure({
        inline: false,
        allowBase64: true,
      }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: normalizeInitialDocumentContent(value),
    onUpdate: ({ editor: ed }) => {
      onChange(sanitizeDocumentHtml(ed.getHTML()));
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly && !isPreview);
  }, [editor, readOnly, isPreview]);

  useEffect(() => {
    if (!editor) return;
    const normalizedIncoming = normalizeInitialDocumentContent(value);
    if (normalizedIncoming !== editor.getHTML()) {
      editor.commands.setContent(normalizedIncoming, { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    if (!onEditorReady) return;
    if (!editor) {
      onEditorReady(null);
      return;
    }
    onEditorReady({
      insertText: (text: string) => {
        if (!text || readOnly) return;
        setIsPreview(false);
        editor.chain().focus().insertContent(text).run();
      },
      insertHtml: (html: string) => {
        if (!html || readOnly) return;
        setIsPreview(false);
        editor.chain().focus().insertContent(sanitizeDocumentHtml(html)).run();
      },
      focus: () => {
        if (readOnly) return;
        setIsPreview(false);
        editor.commands.focus();
      },
    });
    return () => {
      onEditorReady(null);
    };
  }, [editor, onEditorReady, readOnly]);

  const activeBlockStyle = editor?.isActive("heading", { level: 1 })
    ? "h1"
    : editor?.isActive("heading", { level: 2 })
      ? "h2"
      : editor?.isActive("heading", { level: 3 })
        ? "h3"
        : editor?.isActive("blockquote")
          ? "blockquote"
          : editor?.isActive("codeBlock")
            ? "codeBlock"
            : "paragraph";

  const applyBlockStyle = (nextStyle: string) => {
    if (!editor || readOnly || isPreview) return;
    if (nextStyle === "h1") {
      editor.chain().focus().setHeading({ level: 1 }).run();
    } else if (nextStyle === "h2") {
      editor.chain().focus().setHeading({ level: 2 }).run();
    } else if (nextStyle === "h3") {
      editor.chain().focus().setHeading({ level: 3 }).run();
    } else if (nextStyle === "blockquote") {
      editor.chain().focus().toggleBlockquote().run();
    } else if (nextStyle === "codeBlock") {
      editor.chain().focus().toggleCodeBlock().run();
    } else {
      editor.chain().focus().setParagraph().run();
    }
  };

  const insertVariable = (token: string) => {
    if (!editor || readOnly || isPreview) return;
    editor.chain().focus().insertContent(`${token} `).run();
  };

  const applyRichTextAttr = (
    attr: "color" | "backgroundColor" | "fontFamily" | "fontSize",
    val: string,
  ) => {
    if (!editor || readOnly || isPreview) return;
    const current = editor.getAttributes("richTextStyle") || {};
    const next = { ...current, [attr]: val || null };
    const hasAny = Object.values(next).some(Boolean);
    if (!hasAny) {
      editor.chain().focus().unsetMark("richTextStyle").run();
      return;
    }
    editor.chain().focus().setMark("richTextStyle", next).run();
  };

  const applyLineHeight = (lineHeight: string) => {
    if (!editor || readOnly || isPreview) return;
    const targetNode = editor.isActive("heading") ? "heading" : "paragraph";
    editor
      .chain()
      .focus()
      .updateAttributes(targetNode, { lineHeight: lineHeight || null })
      .run();
  };

  const insertChecklistItem = () => {
    if (!editor || readOnly || isPreview) return;
    editor
      .chain()
      .focus()
      .insertContent('<ul data-type="taskList"><li data-type="taskItem" data-checked="false">Item de verificação</li></ul>')
      .run();
  };

  const insertPageBreak = () => {
    if (!editor || readOnly || isPreview) return;
    editor
      .chain()
      .focus()
      .insertContent({ type: "pageBreak" })
      .run();
  };

  const handleInsertImage = () => {
    const cleanUrl = imageUrlInput.trim();
    if (!cleanUrl || !editor) return;
    if (!/^https?:\/\/|^data:image\//i.test(cleanUrl)) {
      toast.error("Informe uma URL segura (https://) válida.");
      return;
    }
    editor.chain().focus().setImage({ src: cleanUrl }).run();
    setImageUrlInput("");
    setShowImageBar(false);
  };

  const handleUploadImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Selecione um arquivo de imagem (PNG, JPG ou WebP).");
      return;
    }
    setIsUploadingImage(true);
    try {
      const signed = await getSignedUploadUrl({
        data: {
          fileName: file.name,
          bucket: "cms-media",
          contentType: file.type,
        },
      });
      if (!signed?.signedUrl || !signed?.publicUrl) {
        throw new Error("Não foi possível gerar URL de envio.");
      }
      const res = await fetch(signed.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Falha no envio da imagem para o Storage.");
      editor.chain().focus().setImage({ src: signed.publicUrl, alt: file.name }).run();
      setShowImageBar(false);
      toast.success("Imagem inserida no documento.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar imagem.");
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const spacingClasses: Record<DocumentSpacingMode, string> = {
    compact: "leading-snug waesy-doc-spacing-compact",
    normal: "leading-relaxed waesy-doc-spacing-normal",
    relaxed: "leading-loose waesy-doc-spacing-relaxed",
  };

  const marginClasses: Record<DocumentMarginPreset, string> = {
    narrow: "waesy-doc-margin-narrow",
    normal: "waesy-doc-margin-normal",
    wide: "waesy-doc-margin-wide",
  };

  const activeTextStyle = editor?.getAttributes("richTextStyle") || {};
  const activeParagraphStyle = editor?.isActive("heading")
    ? editor?.getAttributes("heading") || {}
    : editor?.getAttributes("paragraph") || {};

  const isWordHeader = layoutMode === "word_header";
  const isCompactToolbar = toolbarVariant === "compact" && !showExtraCompactTools;

  const toolbarBtn = (
    active: boolean,
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    disabled?: boolean,
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || readOnly || isPreview}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "h-11 min-h-11 min-w-11 sm:h-9 sm:min-h-9 sm:min-w-9 px-2 rounded-lg inline-flex items-center justify-center text-xs transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "bg-primary text-primary-foreground"
          : "text-foreground hover:bg-muted",
      )}
    >
      {icon}
    </button>
  );

  const ribbonHeaderNode = !readOnly ? (
    <div
      role="toolbar"
      aria-label="Barra de ferramentas do documento"
      className={cn(
        "border-b border-border space-y-2",
        isWordHeader ? "shrink-0 z-20 bg-card px-4 py-2" : "bg-muted/30 p-2",
      )}
    >
      {/* Linha Principal: Ribbon estilo Word / Google Docs (linha única em desktop) */}
      <div className={cn(
        "flex items-center gap-2",
        isWordHeader ? "flex-nowrap" : "flex-wrap gap-1",
      )}>
        <div className={cn(
          "flex items-center gap-1 min-w-0",
          isWordHeader ? "flex-1 overflow-x-auto table-container py-1" : "flex-wrap flex-1",
        )}>
        {toolbarBtn(false, "Desfazer", <Undo2 className="size-4" />, () =>
          editor?.chain().focus().undo().run(),
        )}
        {toolbarBtn(false, "Refazer", <Redo2 className="size-4" />, () =>
          editor?.chain().focus().redo().run(),
        )}

        <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />

        <select
          aria-label="Estilo do texto"
          disabled={readOnly || isPreview}
          value={activeBlockStyle}
          onChange={(e) => applyBlockStyle(e.target.value)}
          className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="paragraph">Texto normal</option>
          <option value="h1">Título 1</option>
          <option value="h2">Título 2</option>
          <option value="h3">Título 3</option>
          <option value="blockquote">Citação</option>
          <option value="codeBlock">Código</option>
        </select>

        {!isCompactToolbar && (
          <>
            <select
              aria-label="Família da fonte"
              disabled={readOnly || isPreview}
              value={activeTextStyle.fontFamily || ""}
              onChange={(e) => applyRichTextAttr("fontFamily", e.target.value)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {fontOptions.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Tamanho da fonte"
              disabled={readOnly || isPreview}
              value={activeTextStyle.fontSize || ""}
              onChange={(e) => applyRichTextAttr("fontSize", e.target.value)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Tam.</option>
              {FONT_SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </>
        )}

        <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />

        {toolbarBtn(Boolean(editor?.isActive("bold")), "Negrito", <Bold className="size-4" />, () =>
          editor?.chain().focus().toggleBold().run(),
        )}
        {toolbarBtn(Boolean(editor?.isActive("italic")), "Itálico", <Italic className="size-4" />, () =>
          editor?.chain().focus().toggleItalic().run(),
        )}
        {toolbarBtn(Boolean(editor?.isActive("underline")), "Sublinhado", <UnderlineIcon className="size-4" />, () =>
          editor?.chain().focus().toggleUnderline().run(),
        )}
        {!isCompactToolbar && (
          <>
            {toolbarBtn(Boolean(editor?.isActive("strike")), "Tachado", <Strikethrough className="size-4" />, () =>
              editor?.chain().focus().toggleStrike().run(),
            )}
            {toolbarBtn(showColorBar, "Cor do texto e destaque", <Palette className="size-4" />, () =>
              setShowColorBar((prev) => !prev),
            )}

            <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />

            {toolbarBtn(Boolean(editor?.isActive({ textAlign: "left" })), "Alinhar à esquerda", <AlignLeft className="size-4" />, () =>
              editor?.chain().focus().setTextAlign("left").run(),
            )}
            {toolbarBtn(Boolean(editor?.isActive({ textAlign: "center" })), "Centralizar", <AlignCenter className="size-4" />, () =>
              editor?.chain().focus().setTextAlign("center").run(),
            )}
            {toolbarBtn(Boolean(editor?.isActive({ textAlign: "right" })), "Alinhar à direita", <AlignRight className="size-4" />, () =>
              editor?.chain().focus().setTextAlign("right").run(),
            )}
            {toolbarBtn(Boolean(editor?.isActive({ textAlign: "justify" })), "Justificar", <AlignJustify className="size-4" />, () =>
              editor?.chain().focus().setTextAlign("justify").run(),
            )}

            <select
              aria-label="Altura da linha"
              disabled={readOnly || isPreview}
              value={activeParagraphStyle.lineHeight || ""}
              onChange={(e) => applyLineHeight(e.target.value)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Entrelinha</option>
              {LINE_HEIGHT_OPTIONS.map((lh) => (
                <option key={lh} value={lh}>
                  {lh}x
                </option>
              ))}
            </select>
          </>
        )}

        <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />

        {toolbarBtn(Boolean(editor?.isActive("bulletList")), "Lista com marcadores", <List className="size-4" />, () =>
          editor?.chain().focus().toggleBulletList().run(),
        )}
        {toolbarBtn(Boolean(editor?.isActive("orderedList")), "Lista numerada", <ListOrdered className="size-4" />, () =>
          editor?.chain().focus().toggleOrderedList().run(),
        )}
        {!isCompactToolbar && (
          <>
            {toolbarBtn(false, "Inserir checklist", <CheckSquare className="size-4" />, insertChecklistItem)}
            {toolbarBtn(false, "Divisor horizontal", <Minus className="size-4" />, () =>
              editor?.chain().focus().setHorizontalRule().run(),
            )}
            {toolbarBtn(false, "Quebra de página A4", <Scissors className="size-4" />, insertPageBreak)}

            <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />
          </>
        )}

        {toolbarBtn(Boolean(editor?.isActive("table")), "Inserir tabela 3x3", <TableIcon className="size-4" />, () =>
          editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
        )}
        {!isCompactToolbar && (
          <>
            {toolbarBtn(showImageBar, "Inserir imagem ou mídia", <ImageIcon className="size-4" />, () =>
              setShowImageBar((prev) => !prev),
            )}
            {toolbarBtn(showPageSetupBar, "Configurar página A4", <SlidersHorizontal className="size-4" />, () =>
              setShowPageSetupBar((prev) => !prev),
            )}
          </>
        )}

        {variables.length > 0 &&
          toolbarBtn(showVariablesBar, "Variáveis dinâmicas", <Variable className="size-4" />, () =>
            setShowVariablesBar((prev) => !prev),
          )}

        {toolbarVariant === "compact" &&
          toolbarBtn(
            showExtraCompactTools,
            showExtraCompactTools ? "Recolher ferramentas" : "Mais ferramentas",
            <MoreHorizontal className="size-4" />,
            () => setShowExtraCompactTools((prev) => !prev),
          )}

        </div>

        <div className="ml-auto flex items-center gap-2 shrink-0">
          {!isCompactToolbar && (
            <select
              aria-label="Espaçamento do documento"
              value={spacingMode}
              onChange={(e) => setSpacingMode(e.target.value as DocumentSpacingMode)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="compact">Compacto</option>
              <option value="normal">Padrão</option>
              <option value="relaxed">Amplo</option>
            </select>
          )}

          <Button
            type="button"
            variant={isPreview ? "secondary" : "outline"}
            size="sm"
            onClick={() => setIsPreview((p) => !p)}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            {isPreview ? <Pencil className="size-4" /> : <Eye className="size-4" />}
            <span>{isPreview ? "Editar" : "Visualizar"}</span>
          </Button>

          {headerRightSlot}
        </div>
      </div>

      {/* Barra Contextual Completa de Tabela */}
      {editor?.isActive("table") && !isPreview && (
        <div className="flex flex-wrap items-center gap-1 pt-2 border-t border-border/60">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground mr-1">
            <FileSpreadsheet className="size-4" />
            Tabela:
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs rounded-lg"
          >
            + Linha
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs rounded-lg"
          >
            - Linha
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs rounded-lg"
          >
            + Coluna
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs rounded-lg"
          >
            - Coluna
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => editor.chain().focus().mergeCells().run()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs rounded-lg"
          >
            Mesclar
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => editor.chain().focus().splitCell().run()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs rounded-lg"
          >
            Dividir
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().deleteTable().run()}
            aria-label="Remover tabela"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 text-xs text-destructive rounded-lg gap-1"
          >
            <Trash2 className="size-4" />
            <span>Remover</span>
          </Button>
        </div>
      )}

      {/* Barra Inline de Cor do Texto e Destaque */}
      {showColorBar && !isPreview && (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border/60">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs font-semibold text-muted-foreground mr-1">Texto:</span>
            {TEXT_COLOR_SWATCHES.map((swatch) => (
              <button
                key={`txt-${swatch.label}`}
                type="button"
                title={swatch.label}
                aria-label={`Cor do texto: ${swatch.label}`}
                onClick={() => applyRichTextAttr("color", swatch.value)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 rounded-lg border border-border bg-background hover:bg-muted inline-flex items-center gap-1 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn("size-3 rounded-full border border-border shrink-0", swatch.dotClass)}
                />
                <span className="hidden sm:inline">{swatch.label}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground mr-1">
              <Highlighter className="size-4" />
              Destaque:
            </span>
            {HIGHLIGHT_SWATCHES.map((swatch) => (
              <button
                key={`hl-${swatch.label}`}
                type="button"
                title={swatch.label}
                aria-label={`Cor de destaque: ${swatch.label}`}
                onClick={() => applyRichTextAttr("backgroundColor", swatch.value)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 rounded-lg border border-border bg-background hover:bg-muted inline-flex items-center gap-1 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn("size-3 rounded-full border border-border shrink-0", swatch.dotClass)}
                />
                <span className="hidden sm:inline">{swatch.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Barra Inline de Configuração de Página A4 */}
      {showPageSetupBar && (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border/60">
          <label className="inline-flex items-center gap-2 text-xs text-foreground">
            <span className="text-muted-foreground font-medium">Margens:</span>
            <select
              aria-label="Margens da folha A4"
              value={pageSetup.margins}
              onChange={(e) => updatePageSetup({ margins: e.target.value as DocumentMarginPreset })}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="narrow">Estreita</option>
              <option value="normal">Normal</option>
              <option value="wide">Ampla</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-foreground">
            <span className="text-muted-foreground font-medium">Orientação:</span>
            <select
              aria-label="Orientação da página"
              value={pageSetup.orientation}
              onChange={(e) => updatePageSetup({ orientation: e.target.value as DocumentOrientation })}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="portrait">Retrato A4</option>
              <option value="landscape">Paisagem A4</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={pageSetup.showHeaderFooter}
              onChange={(e) => updatePageSetup({ showHeaderFooter: e.target.checked })}
              className="size-4 rounded border-border"
            />
            <span>Cabeçalho e Rodapé</span>
          </label>
          {pageSetup.showHeaderFooter && (
            <>
              <Input
                value={pageSetup.headerText || ""}
                onChange={(e) => updatePageSetup({ headerText: e.target.value })}
                placeholder="Texto do cabeçalho"
                aria-label="Texto do cabeçalho A4"
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-44 text-xs rounded-lg bg-background"
              />
              <Input
                value={pageSetup.footerText || ""}
                onChange={(e) => updatePageSetup({ footerText: e.target.value })}
                placeholder="Texto do rodapé"
                aria-label="Texto do rodapé A4"
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-44 text-xs rounded-lg bg-background"
              />
            </>
          )}
        </div>
      )}

      {/* Barra Inline de Inserção de Mídia (Upload Storage + URL) */}
      {showImageBar && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadImageFile}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            disabled={isUploadingImage}
            onClick={() => fileInputRef.current?.click()}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            {isUploadingImage ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Upload className="size-4" />
            )}
            <span>Enviar Arquivo</span>
          </Button>
          <Input
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="Ou cole a URL segura da imagem (https://...)"
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 flex-1 text-xs rounded-lg bg-background"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={handleInsertImage}
            className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold"
          >
            Inserir
          </Button>
        </div>
      )}

      {/* Barra Colapsável de Variáveis Dinâmicas {{variáveis}} */}
      {showVariablesBar && variables.length > 0 && !isPreview && (
        <div className="flex flex-wrap items-center gap-1 pt-2 border-t border-border/60">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground mr-1">
            <Variable className="size-4" />
            Variáveis:
          </span>
          {variables.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => insertVariable(v.key)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-mono text-foreground cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={`Inserir ${v.label} (${v.key})`}
            >
              {v.key}
            </button>
          ))}
        </div>
      )}
    </div>
  ) : null;

  const paperSurfaceNode = (
    <div
      id={paperId}
      data-builder-canvas-isolated={isWordHeader ? "light" : undefined}
      style={
        isWordHeader
          ? getDocumentThemeCanvasStyle({ backgroundColor: TOKEN_HEX.white }, { forceIsolate: true })
          : undefined
      }
      className={cn(
        "bg-background text-foreground mx-auto transition-colors",
        isWordHeader && "w-full rounded-lg border border-border/80 flex flex-col shrink-0 overflow-hidden",
        canvasMode === "slides_16_9"
          ? "max-w-5xl w-full"
          : canvasMode === "web"
            ? "max-w-none w-full"
            : pageSetup.orientation === "landscape"
              ? "max-w-5xl"
              : "max-w-3xl",
      )}
    >
      {isWordHeader && (documentTitleHeader || pageBadgeLabel) && (
        <div className="px-6 sm:px-8 py-3 border-b border-border/50 flex items-center justify-between gap-2 text-xs text-muted-foreground bg-background">
          <span className="font-semibold uppercase tracking-wider truncate">
            {documentTitleHeader || "Instrumento"}
          </span>
          {pageBadgeLabel && <span className="shrink-0 font-medium">{pageBadgeLabel}</span>}
        </div>
      )}
      {pageSetup.showHeaderFooter && (
        <div className="px-6 py-2 border-b border-border/50 flex items-center justify-between text-xs text-muted-foreground">
          <span className="break-words">{pageSetup.headerText || "Documento Oficial"}</span>
          <span>
            {canvasMode === "slides_16_9"
              ? "Apresentação 16:9"
              : `Folha A4 · ${pageSetup.orientation === "landscape" ? "Paisagem" : "Retrato"}`}
          </span>
        </div>
      )}
      <div
        className={cn(
          "waesy-doc-editor prose prose-sm max-w-none",
          !isWordHeader && "dark:prose-invert",
          marginClasses[pageSetup.margins],
          spacingClasses[spacingMode],
          minHeightClass,
        )}
      >
        {isPreview && previewContent !== undefined ? (
          <ContractMarkdownRenderer content={previewContent} />
        ) : (
          <EditorContent editor={editor} />
        )}
      </div>
      {pageSetup.showHeaderFooter && (
        <div className="px-6 py-2 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
          <span className="break-words">{pageSetup.footerText || "Emitido com integridade documental"}</span>
          <span>Página 1</span>
        </div>
      )}
    </div>
  );

  if (isWordHeader) {
    return (
      <div
        data-editor-layout="word_header"
        className={cn("flex flex-col h-full min-h-0 w-full overflow-hidden bg-muted/40", className)}
      >
        {ribbonHeaderNode}
        <div className="flex-1 min-h-0 overflow-y-auto pt-6 pb-16 px-4 sm:px-6 md:px-8 flex justify-center items-start">
          {paperSurfaceNode}
        </div>
      </div>
    );
  }

  return (
    <div
      data-editor-layout="card"
      className={cn("rounded-xl border border-border bg-card overflow-hidden", className)}
    >
      {ribbonHeaderNode}
      {paperSurfaceNode}
    </div>
  );
}
