import * as React from "react";
import { PageHeader } from "@/components/commerce/page-header";
import { Button } from "@/components/ui/button";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Star, Globe } from "lucide-react";

export interface ProductEditorHeaderProps {
  entityName: string;
  isSubmitting: boolean;
  onOpenMasterCatalog: () => void;
  onOpenImportModal: () => void;
  onSaveDraft?: () => void;
  onSubmit: () => void;
}

export function ProductEditorHeader({
  entityName,
  onOpenMasterCatalog,
  onOpenImportModal,
}: ProductEditorHeaderProps) {
  return (
    <PageHeader
      eyebrow="Catálogo"
      title={`Novo ${entityName}`}
      actions={
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenMasterCatalog}
            className="rounded-lg text-xs font-bold gap-2 border-primary/30 text-primary hover:bg-primary/5 cursor-pointer h-11 px-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Star className="size-4" />
            <span>Catálogo Mestre</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenImportModal}
            className="rounded-lg text-xs font-bold gap-2 h-11 px-4 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Globe className="size-4 text-primary" />
            <span>Importar por Link</span>
          </Button>

          <NativeBackButton fallbackHref="/workspace/catalogo/produtos" />
        </div>
      }
    />
  );
}
