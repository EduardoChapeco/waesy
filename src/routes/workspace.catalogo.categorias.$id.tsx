import { createFileRoute, useNavigate, useRouter, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { ErrorState } from "@/components/state/states";

import { PageHeader } from "@/components/commerce/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { getCategoryById, listCategories, updateCategory, deleteCategory } from "@/services/admin-catalog.functions";

export const Route = createFileRoute("/workspace/catalogo/categorias/$id")({
 head: () => ({ meta: [{ title: "Editar Categoria | Workspace Waesy" }] }),
 loader: async ({ params }) => {
 try {
 const [resCategory, resAll] = await Promise.all([
 getCategoryById({ data: { id: params.id } }),
 listCategories(),
 ]);

 const categoryData = resCategory?.id
 ? resCategory
 : resCategory?.status === "success"
 ? resCategory.data
 : resCategory?.data || null;

 if (!categoryData) {
 return {
 category: null,
 allCategories: resAll || [],
 loadError: "Categoria não encontrada ou sem permissão de acesso.",
 };
 }

 return {
 category: categoryData,
 allCategories: resAll || [],
 loadError: null as string | null,
 };
 } catch (err: any) {
 return {
 category: null,
 allCategories: [],
 loadError: err?.message || "Não foi possível carregar os dados da categoria.",
 };
 }
 },
 component: EditCategoryPage,
});

function EditCategoryPage() {
 const router = useRouter();
 const { category, allCategories, loadError } = ((Route.useLoaderData?.() as any) || {});
 if (loadError || !category) {
 return (
 <div className="space-y-8 max-w-2xl">
 <PageHeader
 eyebrow="Catálogo"
 title="Editar Categoria"
 actions={<NativeBackButton fallbackHref="/workspace/catalogo/categorias" />}
 />
 <ErrorState
 title="Falha ao carregar categoria"
 description={loadError || "Categoria não localizada."}
 onRetry={() => router.invalidate()}
 />
 </div>
 );
 }
 return <EditCategoryForm category={category} allCategories={allCategories || []} />;
}

function EditCategoryForm({ category, allCategories }: { category: any; allCategories: any[] }) {
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const parentOptions = allCategories.filter((c: any) => c.id !== category.id);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: category.name || "",
      slug: category.slug || "",
      description: category.description || "",
      status: category.status || "active",
      parent_id: category.parent_id || "none",
    },
  });

  const [coverUrl, setCoverUrl] = useState<string | null>(category.cover_url || null);

  const onSubmit = async (values: any) => {
    setIsSubmitting(true);
    try {
      const res = await updateCategory({
        data: {
          id: category.id,
          name: values.name.trim(),
          slug: values.slug.trim(),
          description: values.description?.trim() || null,
          status: values.status,
          parent_id: values.parent_id === "none" ? null : values.parent_id,
          cover_url: coverUrl || null,
        },
      });

      if (res) {
        toast.success("Categoria atualizada com sucesso!");
        navigate({ to: "/workspace/catalogo/categorias" });
      } else {
        toast.error("Erro ao atualizar categoria.");
      }
    } catch (e: any) {
      toast.error(e?.message || "Erro inesperado ao salvar alterações.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteCategory({ data: { id: category.id } });
      toast.success(`Categoria "${category.name}" excluída.`);
      navigate({ to: "/workspace/catalogo/categorias" });
    } catch (e: any) {
      toast.error(e?.message || "Erro ao excluir categoria.");
    } finally {
      setIsDeleting(false);
    }
  };

 return (
 <div className="space-y-8 max-w-2xl">
 <PageHeader
 eyebrow="Catálogo"
 title={`Editar Categoria: ${category.name}`}
 actions={<NativeBackButton fallbackHref="/workspace/catalogo/categorias" />}
 />

 <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
 <div className="bg-card rounded-lg border border-border/60 p-6 space-y-6">
 <header className="space-y-1 pb-3 border-b border-border/40">
 <h2 className="font-bold text-base text-foreground">Dados Básicos</h2>
 </header>
 <div className="space-y-4">
 <div className="space-y-2">
 <Label>Nome da Categoria</Label>
 <Input
 {...register("name", { required: "Obrigatório" })}
 onChange={(e) => {
 register("name").onChange(e);
 const slug = e.target.value
 .toLowerCase()
 .normalize("NFD")
 .replace(/[\u0300-\u036f]/g, "")
 .replace(/[^a-z0-9]+/g, "-")
 .replace(/(^-|-$)+/g, "");
 setValue("slug", slug);
 }}
 />
 {errors.name?.message && (
 <p className="text-xs text-destructive">{String(errors.name.message)}</p>
 )}
 </div>

 <div className="space-y-2">
 <Label>Slug</Label>
 <Input {...register("slug", { required: "Obrigatório" })} />
 {errors.slug?.message && (
 <p className="text-xs text-destructive">{String(errors.slug.message)}</p>
 )}
 </div>

 <div className="space-y-2">
 <Label>Categoria Pai</Label>
 <Select
 defaultValue={category.parent_id || "none"}
 onValueChange={(v) => setValue("parent_id", v)}
 >
 <SelectTrigger>
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="none">Nenhuma (Categoria Principal)</SelectItem>
 {parentOptions.map((cat: any) => (
 <SelectItem key={cat.id} value={cat.id}>
 {cat.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>

 <div className="space-y-2">
 <Label>Status</Label>
 <Select
 defaultValue={category.status}
 onValueChange={(v) => setValue("status", v as any)}
 >
 <SelectTrigger>
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="active">Ativa</SelectItem>
 <SelectItem value="inactive">Inativa</SelectItem>
 <SelectItem value="archived">Arquivada (Arquivo Morto)</SelectItem>
 </SelectContent>
 </Select>
 </div>

 <div className="space-y-2">
 <Label>Descrição (Opcional)</Label>
 <Textarea
 {...register("description")}
 placeholder="Texto breve exibido na vitrine ou em SEO"
 rows={3}
 />
 </div>

 <div className="space-y-2">
 <Label>Foto de Capa (Opcional)</Label>
 <div className="max-w-sm">
 <ImageUpload onChange={setCoverUrl} value={coverUrl} bucket="product-media" />
 </div>
 </div>
 </div>
 </div>

 <div className="flex flex-wrap items-center justify-between gap-4">
 <Button
 type="button"
 variant="outline"
 className="text-destructive border-destructive/40 hover:bg-destructive/10 h-11 px-4 gap-2"
 onClick={() => setDeleteOpen(true)}
 >
 <Trash2 className="size-4" />
 <span>Excluir categoria</span>
 </Button>
 <div className="flex items-center gap-3">
 <Button type="button" variant="ghost" className="h-11 px-4" asChild>
 <Link to="/workspace/catalogo/categorias">Cancelar</Link>
 </Button>
 <Button type="submit" disabled={isSubmitting} className="h-11 px-5">
 {isSubmitting ? "Salvando..." : "Salvar Alterações"}
 </Button>
 </div>
 </div>
 </form>

 <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
 <DialogContent className="max-w-sm pt-safe-modal rounded-2xl">
 <DialogHeader>
 <DialogTitle className="text-base font-bold">Excluir categoria?</DialogTitle>
 </DialogHeader>
 <p className="text-xs text-muted-foreground py-2">
 A categoria <strong className="text-foreground">{category.name}</strong> será excluída permanentemente. Os itens vinculados não serão apagados.
 </p>
 <DialogFooter className="gap-2">
 <Button type="button" variant="outline" disabled={isDeleting} onClick={() => setDeleteOpen(false)} className="h-11 min-h-11 px-4 rounded-xl text-xs">
 Cancelar
 </Button>
 <Button type="button" variant="destructive" disabled={isDeleting} onClick={handleConfirmDelete} className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold">
 {isDeleting ? "Excluindo..." : "Excluir"}
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 </div>
 );
}
