import React, { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserCircle,
  FileArrowUp,
  Trash,
  ArrowSquareOut,
  CheckCircle,
  FloppyDisk,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ImageUpload } from "@/components/ui/image-upload";
import { EmptyState } from "@/components/state/states";
import {
  updateBrandedAppClientProfileFn,
  saveBrandedAppClientDocumentFn,
  removeBrandedAppClientDocumentFn,
} from "@/services/branded-app-portal-actions.functions";
import { formatDate } from "@/lib/datetime";
import { isSafeHttpUrl } from "@/lib/branded-app-links";
import type { ClientStorePortalSummaryDTO } from "@/types/branded-app";

export interface AppProfileDocumentsViewProps {
  storeId: string;
  storeName: string;
  accessToken?: string | null;
  profile: ClientStorePortalSummaryDTO["profile"];
  documentTypes: Array<{ value: string; label: string }>;
  onProfileUpdated?: () => Promise<void> | void;
}

export function AppProfileDocumentsView({
  storeId,
  storeName,
  accessToken,
  profile,
  documentTypes,
  onProfileUpdated,
}: AppProfileDocumentsViewProps) {
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [birthDate, setBirthDate] = useState(profile?.birth_date || "");
  const [city, setCity] = useState(profile?.city || "");
  const [state, setState] = useState(profile?.state || "");
  const [cpf, setCpf] = useState((profile as any)?.cpf || "");
  const [passportNumber, setPassportNumber] = useState((profile as any)?.passport_number || "");
  const [passportExpiry, setPassportExpiry] = useState((profile as any)?.passport_expiry || "");
  const [addressZip, setAddressZip] = useState((profile as any)?.address_zip || "");
  const [addressStreet, setAddressStreet] = useState((profile as any)?.address_street || "");
  const [addressNumber, setAddressNumber] = useState((profile as any)?.address_number || "");
  const [addressNeighborhood, setAddressNeighborhood] = useState((profile as any)?.address_neighborhood || "");

  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState(documentTypes[0]?.value || "other");
  const [docFileUrl, setDocFileUrl] = useState("");

  useEffect(() => {
    setFullName(profile?.full_name || "");
    setPhone(profile?.phone || "");
    setBirthDate(profile?.birth_date || "");
    setCity(profile?.city || "");
    setState(profile?.state || "");
    setCpf((profile as any)?.cpf || "");
    setPassportNumber((profile as any)?.passport_number || "");
    setPassportExpiry((profile as any)?.passport_expiry || "");
    setAddressZip((profile as any)?.address_zip || "");
    setAddressStreet((profile as any)?.address_street || "");
    setAddressNumber((profile as any)?.address_number || "");
    setAddressNeighborhood((profile as any)?.address_neighborhood || "");
  }, [profile]);

  const passportAlert = (() => {
    if (!passportExpiry) return null;
    const exp = new Date(`${passportExpiry.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(exp.getTime())) return null;
    const diffDays = Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) return { level: "expired" as const, text: "Passaporte vencido. Renove antes de viagens internacionais." };
    if (diffDays <= 180) return { level: "warning" as const, text: `Passaporte vence em ${diffDays} dias (< 6 meses). Muitos países exigem validade mínima de 6 meses.` };
    return null;
  })();

  const invalidatePortal = async () => {
    await queryClient.invalidateQueries({ queryKey: ["client-store-portal", storeId] });
    await onProfileUpdated?.();
  };

  const { mutate: saveProfile, isPending: isSavingProfile } = useMutation({
    mutationFn: () =>
      updateBrandedAppClientProfileFn({
        data: {
          storeId,
          accessToken: accessToken || null,
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          birthDate: birthDate.trim() || null,
          city: city.trim() || null,
          state: state.trim() || null,
          cpf: cpf.trim() || null,
          passportNumber: passportNumber.trim() || null,
          passportExpiry: passportExpiry.trim() || null,
          addressZip: addressZip.trim() || null,
          addressStreet: addressStreet.trim() || null,
          addressNumber: addressNumber.trim() || null,
          addressNeighborhood: addressNeighborhood.trim() || null,
        },
      }),
    onSuccess: async () => {
      toast.success("Dados cadastrais atualizados!");
      await invalidatePortal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar perfil.");
    },
  });

  const { mutate: saveDocument, isPending: isSavingDoc } = useMutation({
    mutationFn: () =>
      saveBrandedAppClientDocumentFn({
        data: {
          storeId,
          accessToken: accessToken || null,
          title: docTitle.trim(),
          docType,
          fileUrl: docFileUrl.trim(),
        },
      }),
    onSuccess: async () => {
      toast.success("Documento enviado com sucesso!");
      setDocTitle("");
      setDocFileUrl("");
      await invalidatePortal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar documento.");
    },
  });

  const { mutate: removeDocument, isPending: isRemovingDoc } = useMutation({
    mutationFn: (documentId: string) =>
      removeBrandedAppClientDocumentFn({
        data: {
          storeId,
          accessToken: accessToken || null,
          documentId,
        },
      }),
    onSuccess: async () => {
      toast.success("Documento removido.");
      await invalidatePortal();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao remover documento.");
    },
  });

  const docs = profile?.documents || [];

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error("Informe seu nome completo.");
      return;
    }
    saveProfile();
  };

  const handleDocSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (docTitle.trim().length < 2) {
      toast.error("Informe um título para o documento.");
      return;
    }
    if (!docFileUrl.trim()) {
      toast.error("Envie o arquivo do documento antes de salvar.");
      return;
    }
    saveDocument();
  };

  return (
    <div className="space-y-6">
      {/* Dados Cadastrais */}
      <form
        onSubmit={handleProfileSubmit}
        className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <UserCircle className="size-6" weight="bold" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-foreground">Dados do Perfil</h3>
            <p className="text-xs text-muted-foreground">
              Suas informações cadastrais em {storeName}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="app-prof-name" className="text-xs font-bold">
              Nome Completo
            </Label>
            <Input
              id="app-prof-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Seu nome completo"
              className="h-11 min-h-11 rounded-lg text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="app-prof-email" className="text-xs font-bold">
              E-mail
            </Label>
            <Input
              id="app-prof-email"
              value={profile?.email || ""}
              disabled
              className="h-11 min-h-11 rounded-lg text-sm bg-muted/50"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="app-prof-phone" className="text-xs font-bold">
              Telefone / WhatsApp
            </Label>
            <Input
              id="app-prof-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(00) 00000-0000"
              className="h-11 min-h-11 rounded-lg text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="app-prof-birth" className="text-xs font-bold">
              Data de Nascimento
            </Label>
            <Input
              id="app-prof-birth"
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="h-11 min-h-11 rounded-lg text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2 space-y-2">
              <Label htmlFor="app-prof-city" className="text-xs font-bold">
                Cidade
              </Label>
              <Input
                id="app-prof-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Sua cidade"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="app-prof-state" className="text-xs font-bold">
                UF
              </Label>
              <Input
                id="app-prof-state"
                value={state}
                onChange={(e) => setState(e.target.value.toUpperCase().slice(0, 2))}
                placeholder="SP"
                className="h-11 min-h-11 rounded-lg text-sm uppercase"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="app-prof-cpf" className="text-xs font-bold">
              CPF
            </Label>
            <Input
              id="app-prof-cpf"
              value={cpf}
              onChange={(e) => setCpf(e.target.value)}
              placeholder="000.000.000-00"
              className="h-11 min-h-11 rounded-lg text-sm font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-2">
              <Label htmlFor="app-prof-passport" className="text-xs font-bold">
                Passaporte
              </Label>
              <Input
                id="app-prof-passport"
                value={passportNumber}
                onChange={(e) => setPassportNumber(e.target.value.toUpperCase())}
                placeholder="AA000000"
                className="h-11 min-h-11 rounded-lg text-sm font-mono uppercase"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="app-prof-passport-exp" className="text-xs font-bold">
                Validade Passaporte
              </Label>
              <Input
                id="app-prof-passport-exp"
                type="date"
                value={passportExpiry}
                onChange={(e) => setPassportExpiry(e.target.value)}
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>
          </div>

          {passportAlert && (
            <div
              role="alert"
              className={`sm:col-span-2 p-3 rounded-lg border text-xs font-semibold ${
                passportAlert.level === "expired"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              }`}
            >
              {passportAlert.text}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="app-prof-zip" className="text-xs font-bold">
              CEP
            </Label>
            <Input
              id="app-prof-zip"
              value={addressZip}
              onChange={(e) => setAddressZip(e.target.value)}
              placeholder="00000-000"
              className="h-11 min-h-11 rounded-lg text-sm font-mono"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="app-prof-street" className="text-xs font-bold">
              Endereço (Rua / Av.)
            </Label>
            <Input
              id="app-prof-street"
              value={addressStreet}
              onChange={(e) => setAddressStreet(e.target.value)}
              placeholder="Rua, Avenida..."
              className="h-11 min-h-11 rounded-lg text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 sm:col-span-2">
            <div className="space-y-2">
              <Label htmlFor="app-prof-num" className="text-xs font-bold">
                Número
              </Label>
              <Input
                id="app-prof-num"
                value={addressNumber}
                onChange={(e) => setAddressNumber(e.target.value)}
                placeholder="123"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="app-prof-neigh" className="text-xs font-bold">
                Bairro
              </Label>
              <Input
                id="app-prof-neigh"
                value={addressNeighborhood}
                onChange={(e) => setAddressNeighborhood(e.target.value)}
                placeholder="Seu bairro"
                className="h-11 min-h-11 rounded-lg text-sm"
              />
            </div>
          </div>
        </div>

        <Button
          type="submit"
          disabled={isSavingProfile}
          className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <FloppyDisk className="size-4" weight="bold" />
          <span>{isSavingProfile ? "Salvando..." : "Salvar Alterações"}</span>
        </Button>
      </form>

      {/* Envio de Documentos */}
      <form
        onSubmit={handleDocSubmit}
        className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <FileArrowUp className="size-6" weight="bold" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-foreground">Enviar Documento</h3>
            <p className="text-xs text-muted-foreground">
              Anexe documentos necessários para seu atendimento em {storeName}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="app-doc-type" className="text-xs font-bold">
              Tipo de Documento
            </Label>
            <Select value={docType} onValueChange={setDocType}>
              <SelectTrigger id="app-doc-type" className="h-11 min-h-11 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {documentTypes.map((dt) => (
                  <SelectItem key={dt.value} value={dt.value}>
                    {dt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="app-doc-title" className="text-xs font-bold">
              Identificação / Nome do Documento
            </Label>
            <Input
              id="app-doc-title"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Ex: Passaporte Titular"
              className="h-11 min-h-11 rounded-lg text-sm"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold">Arquivo (Imagem ou PDF)</Label>
          <ImageUpload
            value={docFileUrl}
            onChange={(url) => setDocFileUrl(url)}
            onRemove={() => setDocFileUrl("")}
            bucket="legal-documents"
            aspectPreset="free"
            accept="image/png, image/jpeg, image/webp, application/pdf"
          />
        </div>

        <Button
          type="submit"
          disabled={isSavingDoc || !docFileUrl}
          className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <FileArrowUp className="size-4" weight="bold" />
          <span>{isSavingDoc ? "Enviando..." : "Salvar Documento"}</span>
        </Button>
      </form>

      {/* Lista de Documentos Enviados */}
      <section aria-label="Documentos enviados" className="space-y-3">
        <h3 className="text-sm font-extrabold text-foreground">Documentos Enviados</h3>
        {docs.length === 0 ? (
          <EmptyState
            title="Nenhum documento enviado"
            description="Os documentos enviados ficam salvos com segurança apenas nesta empresa."
          />
        ) : (
          <div className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden">
            {docs.map((doc) => {
              const typeLabel =
                documentTypes.find((dt) => dt.value === doc.doc_type)?.label || doc.doc_type;
              return (
                <div
                  key={doc.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-foreground truncate">
                        {doc.title}
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {typeLabel}
                      </Badge>
                      <Badge variant="secondary" className="text-xs gap-1">
                        <CheckCircle className="size-3 text-success" weight="bold" />
                        <span>Recebido</span>
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Enviado em {formatDate(doc.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isSafeHttpUrl(doc.file_url) && (
                      <Button
                        asChild
                        variant="outline"
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2"
                      >
                        <a href={doc.file_url} target="_blank" rel="noreferrer">
                          <ArrowSquareOut className="size-4" />
                          <span>Visualizar</span>
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={isRemovingDoc}
                      onClick={() => removeDocument(doc.id)}
                      aria-label={`Remover ${doc.title}`}
                      className="size-11 min-h-11 min-w-11 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
