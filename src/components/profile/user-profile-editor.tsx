import { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Laptop,
  Link as LinkIcon,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import { formatDeviceCode, getPersistentDeviceCode } from "@/lib/security-sentinel";
import { toast } from "sonner";
import {
  checkHandleAvailability,
  getUserRegisteredDevices,
  getUserSecurityAuditLogs,
  requestAccountDeletion,
  revokeUserDevice,
  trustUserDevice,
  updatePassword,
  updateProfile,
} from "@/services/auth.functions";
import { uploadProfileMediaDirect } from "@/services/storage.functions";
import { cleanDocument, validateBirthDate, validateCpfMod11 } from "@/lib/document-validator";
import { maskCpf, maskPhone, normalizeGenderValue } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { CitySelect } from "@/components/ui/city-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { NativeMobileHeader } from "@/components/navigation";
import {
  ProfessionalResumeEditor,
  type ResumeDataDTO,
} from "@/components/profile/professional-resume-editor";
import { SavedSignatureSettingsCard } from "@/components/contracts/saved-signature-settings";

export type UserProfileEditorMode = "workspace" | "civil";

export interface UserProfileEditorProps {
  mode: UserProfileEditorMode;
  profile: Record<string, any>;
  initialTab?: string;
  initialDevices?: any[];
  initialAuditLogs?: any[];
}

function resolveInitialTab(mode: UserProfileEditorMode, rawTab?: string): string {
  if (rawTab === "seguranca") return "seguranca";
  if (rawTab === "assinatura") return "assinatura";
  if (mode === "workspace") {
    return "dados";
  }
  if (rawTab === "profissional") return "profissional";
  if (rawTab === "privacidade") return "privacidade";
  if (rawTab === "links" || rawTab === "comercial") return "links";
  return "dados";
}

function formatRelativeDate(value?: string | Date | null): string {
  if (!value) return "Recentemente";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "Recentemente";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusLockPill({ label, tip }: { label: string; tip: string }) {
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-2xs font-medium bg-muted text-muted-foreground cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Lock className="size-3 shrink-0" />
            <span>{label}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs max-w-56">
          {tip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function UserProfileEditor({
  mode,
  profile,
  initialTab,
  initialDevices = [],
  initialAuditLogs = [],
}: UserProfileEditorProps) {
  const isWorkspace = mode === "workspace";
  const router = useRouter();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [cropTarget, setCropTarget] = useState<"avatar" | "cover">("avatar");

  const [activeTab, setActiveTab] = useState<string>(() => resolveInitialTab(mode, initialTab));
  useEffect(() => {
    setActiveTab(resolveInitialTab(mode, initialTab));
  }, [mode, initialTab]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [cropperOpen, setCropperOpen] = useState(false);
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  const isCpfLocked = Boolean(profile?.cpf && cleanDocument(profile.cpf).length === 11);
  const isBirthDateLocked = Boolean(profile?.birthDate || profile?.birth_date);
  const isProfileVerified = Boolean(profile?.isVerified || profile?.is_verified);

  const defaultUsername =
    profile?.username ||
    (profile?.email
      ? String(profile.email).split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "")
      : "") ||
    (profile?.fullName
      ? String(profile.fullName).toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "")
      : "") ||
    "";

  const [formData, setFormData] = useState({
    fullName: profile?.fullName || "",
    username: defaultUsername,
    phone: profile?.phone ? maskPhone(profile.phone) : "",
    avatarUrl: profile?.avatarUrl || profile?.avatar_url || "",
    coverUrl: profile?.coverUrl || profile?.cover_url || "",
    bio: profile?.bio || "",
    occupation: profile?.occupation || "",
    city: profile?.city || "",
    state: profile?.state || "SC",
    instagram: profile?.instagram || "",
    website: profile?.website || "",
    cpf: profile?.cpf ? maskCpf(profile.cpf) : "",
    birthDate: profile?.birthDate || profile?.birth_date || "",
    gender: normalizeGenderValue(profile?.gender),
    newsletterOptIn: profile?.newsletterOptIn ?? false,
    isAnonymous: profile?.is_anonymous ?? profile?.isAnonymous ?? false,
    hideLocation: profile?.hide_location ?? profile?.hideLocation ?? false,
    featuredBannerUrl: profile?.featured_banner_url || profile?.featuredBannerUrl || "",
    featuredBannerLink: profile?.featured_banner_link || profile?.featuredBannerLink || "",
  });

  useEffect(() => {
    setAvatarFailed(false);
  }, [formData.avatarUrl]);

  const set = <K extends keyof typeof formData>(key: K, value: (typeof formData)[K]) =>
    setFormData((prev) => ({ ...prev, [key]: value }));

  const cleanInputCpf = cleanDocument(formData.cpf);
  const isCpfComplete = cleanInputCpf.length === 11;
  const isCpfValid = isCpfComplete ? validateCpfMod11(cleanInputCpf) : null;

  // Verificação de @username (apenas no modo civil / público)
  const [isCheckingHandle, setIsCheckingHandle] = useState(false);
  const [handleStatus, setHandleStatus] = useState<{
    available: boolean;
    normalized?: string;
    reason?: string;
    isCurrent?: boolean;
    isQuarantined?: boolean;
    suggestions?: string[];
  } | null>(null);
  const [handleSuggestions, setHandleSuggestions] = useState<string[]>([]);

  useEffect(() => {
    if (isWorkspace) return;
    const rawInput = (formData.username || "").trim();
    const cleanInput = rawInput.replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_]/g, "");
    const initialClean = String(profile?.username || "").toLowerCase().trim();

    if (!cleanInput) {
      setHandleStatus(null);
      setHandleSuggestions([]);
      return;
    }

    if (initialClean && cleanInput === initialClean) {
      setHandleStatus({ available: true, normalized: cleanInput, isCurrent: true, suggestions: [] });
      setHandleSuggestions([]);
      return;
    }

    setIsCheckingHandle(true);
    const timer = setTimeout(async () => {
      try {
        const res = await checkHandleAvailability({
          data: {
            handle: cleanInput,
            fullName: formData.fullName,
            profileId: profile?.id,
          },
        });
        setHandleStatus(res);
        setHandleSuggestions(res?.suggestions || []);
      } catch {
        // silencioso
      } finally {
        setIsCheckingHandle(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [isWorkspace, formData.username, formData.fullName, profile?.username, profile?.id]);

  // Currículo (modo civil)
  const initialResume = profile?.resume_data || {};
  const [resumeData, setResumeData] = useState<ResumeDataDTO>({
    headline: initialResume?.headline || "",
    summary: initialResume?.summary || "",
    hiringStatus: initialResume?.hiringStatus || "open",
    skills: Array.isArray(initialResume?.skills)
      ? initialResume.skills
      : typeof initialResume?.skillsString === "string"
        ? initialResume.skillsString.split(",").map((s: string) => s.trim()).filter(Boolean)
        : [],
    availability: initialResume?.availability || {},
    experiences: Array.isArray(initialResume?.experiences) ? initialResume.experiences : [],
    educations: Array.isArray(initialResume?.educations)
      ? initialResume.educations
      : Array.isArray(initialResume?.education)
        ? initialResume.education.map((e: any) => ({
            id: e.id || `edu_${Date.now()}`,
            school: e.institution || e.school || "",
            degree: e.degree || "",
            start_date: e.startDate || e.start_date || "",
            end_date: e.year || e.endDate || e.end_date || "",
            description: e.description || "",
          }))
        : [],
    certifications: Array.isArray(initialResume?.certifications) ? initialResume.certifications : [],
    projects: Array.isArray(initialResume?.projects) ? initialResume.projects : [],
    volunteering: Array.isArray(initialResume?.volunteering) ? initialResume.volunteering : [],
    causes: Array.isArray(initialResume?.causes) ? initialResume.causes : [],
    languages: Array.isArray(initialResume?.languages) ? initialResume.languages : [],
  });

  // Links externos (modo civil)
  const [biolinks, setBiolinks] = useState<
    Array<{
      id: string;
      label: string;
      title?: string;
      url: string;
      imageUrl?: string;
      isHighlight?: boolean;
    }>
  >(Array.isArray(profile?.biolinks) ? profile.biolinks : []);
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [newLinkImage, setNewLinkImage] = useState("");

  // Segurança pessoal (compartilhada nos modos workspace e civil)
  const [devices, setDevices] = useState<any[]>(initialDevices);
  const [auditLogs, setAuditLogs] = useState<any[]>(initialAuditLogs);
  const [isLoadingSecurity, setIsLoadingSecurity] = useState(false);
  const [securityLoaded, setSecurityLoaded] = useState(initialDevices.length > 0 || initialAuditLogs.length > 0);
  const [deviceActionId, setDeviceActionId] = useState<string | null>(null);
  const [deviceToRevoke, setDeviceToRevoke] = useState<any | null>(null);
  const [currentDeviceCode, setCurrentDeviceCode] = useState<string>("");
  const [copiedDeviceCode, setCopiedDeviceCode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setCurrentDeviceCode(getPersistentDeviceCode());
    }
  }, []);

  const loadSecurityData = async () => {
    setIsLoadingSecurity(true);
    try {
      const [freshDevices, freshLogs] = await Promise.all([
        getUserRegisteredDevices().catch(() => []),
        getUserSecurityAuditLogs().catch(() => []),
      ]);
      setDevices(freshDevices || []);
      setAuditLogs(freshLogs || []);
      setSecurityLoaded(true);
    } catch {
      toast.error("Não foi possível carregar os dispositivos.");
    } finally {
      setIsLoadingSecurity(false);
    }
  };

  useEffect(() => {
    if (activeTab === "seguranca" && !securityLoaded && !isLoadingSecurity) {
      void loadSecurityData();
    }
  }, [activeTab, securityLoaded, isLoadingSecurity]);

  const handleCopyDeviceCode = () => {
    if (!currentDeviceCode || typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(formatDeviceCode(currentDeviceCode));
    setCopiedDeviceCode(true);
    toast.success("Código copiado.");
    setTimeout(() => setCopiedDeviceCode(false), 2000);
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setDeviceActionId(deviceId);
    try {
      await revokeUserDevice({ data: { deviceId } });
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
      setDeviceToRevoke(null);
      toast.success("Dispositivo desconectado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao desconectar dispositivo.");
    } finally {
      setDeviceActionId(null);
    }
  };

  const handleTrustDevice = async (deviceId: string, isTrusted: boolean) => {
    setDeviceActionId(deviceId);
    try {
      await trustUserDevice({ data: { deviceId, isTrusted } });
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? { ...d, is_trusted: isTrusted } : d)));
      toast.success(isTrusted ? "Dispositivo marcado como confiável." : "Confiança removida.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar dispositivo.");
    } finally {
      setDeviceActionId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("As senhas não conferem.");
      return;
    }
    setIsUpdatingPassword(true);
    try {
      await updatePassword({ data: { password: newPassword } });
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Senha atualizada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar senha.");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleAddBiolink = () => {
    if (!newLinkLabel.trim() || !newLinkUrl.trim()) {
      toast.error("Informe título e URL.");
      return;
    }
    let url = newLinkUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    setBiolinks((prev) => [
      ...prev,
      {
        id: `bio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        label: newLinkLabel.trim(),
        title: newLinkLabel.trim(),
        url,
        imageUrl: newLinkImage.trim() || undefined,
        isHighlight: false,
      },
    ]);
    setNewLinkLabel("");
    setNewLinkUrl("");
    setNewLinkImage("");
  };

  const handleRemoveBiolink = (id: string) => {
    setBiolinks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCropperSrc(String(reader.result || ""));
      setCropperOpen(true);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    setCropperOpen(false);
    setIsUploadingMedia(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.onerror = reject;
        reader.readAsDataURL(croppedBlob);
      });
      const isCover = cropTarget === "cover";
      const res = await uploadProfileMediaDirect({
        data: {
          fileName: `perfil_${isCover ? "cover" : "avatar"}_${Date.now()}.png`,
          fileType: "image/png",
          base64Data,
          target: isCover ? "cover" : "avatar",
        },
      });
      if (isCover) {
        set("coverUrl", res.publicUrl);
        toast.success("Capa atualizada.");
      } else {
        set("avatarUrl", res.publicUrl);
        toast.success("Foto atualizada.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar imagem.");
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;

    if (!isCpfLocked && formData.cpf) {
      const digits = cleanDocument(formData.cpf);
      if (digits.length > 0 && !validateCpfMod11(digits)) {
        toast.error("CPF inválido.");
        return;
      }
    }

    if (!isBirthDateLocked && formData.birthDate) {
      const check = validateBirthDate(formData.birthDate, { minAge: 0, maxAge: 125 });
      if (!check.isValid) {
        toast.error(check.error || "Data de nascimento inválida.");
        return;
      }
    }

    const cleanUser = formData.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (!isWorkspace && (!cleanUser || cleanUser.length < 3)) {
      toast.error("Informe um usuário com pelo menos 3 caracteres.");
      return;
    }

    setIsSubmitting(true);
    try {
      const basePayload = {
        fullName: formData.fullName.trim(),
        username: cleanUser || defaultUsername || "usuario",
        phone: formData.phone.replace(/\D/g, "") || undefined,
        avatarUrl: formData.avatarUrl || undefined,
        occupation: formData.occupation.trim() || undefined,
        city: formData.city.trim() || undefined,
        state: formData.state.trim() || undefined,
        cpf: formData.cpf.replace(/\D/g, "") || undefined,
        birthDate: formData.birthDate || undefined,
        gender: formData.gender as any,
      };

      await updateProfile({
        data: isWorkspace
          ? basePayload
          : {
              ...basePayload,
              coverUrl: formData.coverUrl || undefined,
              bio: formData.bio.trim() || undefined,
              instagram: formData.instagram.trim() || undefined,
              website: formData.website.trim() || undefined,
              newsletterOptIn: formData.newsletterOptIn,
              isAnonymous: formData.isAnonymous,
              privacyMode: formData.isAnonymous ? "unlisted" : "public",
              hideLocation: formData.hideLocation,
              featuredBannerUrl: formData.featuredBannerUrl?.trim() || undefined,
              featuredBannerLink: formData.featuredBannerLink?.trim() || undefined,
              biolinks: biolinks.map((b) => ({
                id: b.id,
                label: b.label.trim(),
                title: b.title?.trim() || b.label.trim(),
                url: b.url.trim(),
                imageUrl: b.imageUrl?.trim() || undefined,
                isHighlight: Boolean(b.isHighlight),
              })),
              resumeData: {
                ...resumeData,
                headline: resumeData.headline?.trim() || undefined,
                summary: resumeData.summary?.trim() || undefined,
                hiringStatus: resumeData.hiringStatus,
                skills: resumeData.skills || [],
                availability: resumeData.availability,
                experiences: resumeData.experiences,
                educations: resumeData.educations,
                certifications: resumeData.certifications,
                projects: resumeData.projects,
                volunteering: resumeData.volunteering,
                causes: resumeData.causes,
                languages: resumeData.languages,
              },
            },
      });

      toast.success("Alterações salvas.");
      router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar perfil.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyProfileLink = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    const handle = formData.username || profile.username;
    const link = handle
      ? `${window.location.origin}/membro/@${handle}`
      : `${window.location.origin}/membro/${profile.id}`;
    navigator.clipboard.writeText(link);
    toast.success("Link copiado.");
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== "EXCLUIR") {
      toast.error('Digite "EXCLUIR" em maiúsculas.');
      return;
    }
    setIsDeleting(true);
    try {
      await requestAccountDeletion();
      toast.success("Exclusão solicitada.");
      window.location.href = isWorkspace ? "/auth/portal-selector" : "/";
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir conta.");
    } finally {
      setIsDeleting(false);
    }
  };

  const userInitial = (formData.fullName || profile?.email || "U").trim().charAt(0).toUpperCase();
  const showSaveBar = activeTab !== "assinatura" && activeTab !== "seguranca";

  return (
    <div
      className={cn(
        "w-full mx-auto space-y-6 pb-24 sm:pb-12",
        isWorkspace ? "max-w-4xl" : "max-w-4xl px-0 sm:px-4 md:px-0",
      )}
    >
      {/* Header Mobile (apenas modo civil; no workspace o WorkspaceShell já exibe o cabeçalho) */}
      {!isWorkspace && (
        <NativeMobileHeader /* design-lint-ignore DL-15 reason:"slot nativo" expiry:"2027-12-31" */
          title="Meu Perfil"
          fallbackHref="/conta"
          rightActions={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyProfileLink}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
              >
                <LinkIcon className="size-4" />
                <span className="hidden sm:inline">Copiar link</span>
              </Button>
              {!formData.isAnonymous && (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
                >
                  <Link
                    to="/membro/$id"
                    params={{ id: formData.username || profile.username || profile.id }}
                    target="_blank"
                  >
                    <ExternalLink className="size-4" />
                    <span className="hidden sm:inline">Ver público</span>
                  </Link>
                </Button>
              )}
            </div>
          }
        />
      )}

      {/* Header Desktop Limpo */}
      <div className={cn("items-center justify-between gap-4 pb-4 border-b border-border/50", isWorkspace ? "flex" : "hidden md:flex")}>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Meu Perfil
          </h1>
          {isWorkspace && profile?.email && (
            <p className="text-xs font-mono text-muted-foreground truncate mt-1">
              {profile.email}
            </p>
          )}
        </div>

        {!isWorkspace && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyProfileLink}
              className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold gap-2"
            >
              <LinkIcon className="size-4" />
              <span>Copiar link</span>
            </Button>
            {!formData.isAnonymous && (
              <Button
                asChild
                variant="outline"
                className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold gap-2"
              >
                <Link
                  to="/membro/$id"
                  params={{ id: formData.username || profile.username || profile.id }}
                  target="_blank"
                >
                  <ExternalLink className="size-4" />
                  <span>Ver perfil público</span>
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Navegação por Abas Limpa */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <div className="waesy-tab-strip items-center min-w-0 max-w-full border-b border-border/50 pb-2">
          <TabsList className="bg-transparent p-0 gap-1 h-auto flex flex-nowrap justify-start min-w-0">
            <TabsTrigger
              value="dados"
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap data-[state=active]:bg-muted data-[state=active]:text-foreground text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {isWorkspace ? "Dados" : "Identidade"}
            </TabsTrigger>

            {!isWorkspace && (
              <>
                <TabsTrigger
                  value="profissional"
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap data-[state=active]:bg-muted data-[state=active]:text-foreground text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Currículo
                </TabsTrigger>
                <TabsTrigger
                  value="links"
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap data-[state=active]:bg-muted data-[state=active]:text-foreground text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Links
                </TabsTrigger>
                <TabsTrigger
                  value="privacidade"
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap data-[state=active]:bg-muted data-[state=active]:text-foreground text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Privacidade
                </TabsTrigger>
              </>
            )}

            <TabsTrigger
              value="assinatura"
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap data-[state=active]:bg-muted data-[state=active]:text-foreground text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Assinatura
            </TabsTrigger>

            <TabsTrigger
              value="seguranca"
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap data-[state=active]:bg-muted data-[state=active]:text-foreground text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Segurança
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ── ABA: DADOS / IDENTIDADE ── */}
        <TabsContent value="dados" className="space-y-6">
          {/* Foto de Perfil (Limpa, sem banner explicativo e sem badge técnico) */}
          <section className="rounded-xl border border-border/60 bg-card p-5 flex items-center gap-5">
            <div className="size-20 rounded-2xl bg-muted overflow-hidden flex items-center justify-center shrink-0">
              {formData.avatarUrl && !avatarFailed ? (
                <img
                  src={formData.avatarUrl}
                  alt={formData.fullName || "Foto de perfil"}
                  onError={() => setAvatarFailed(true)}
                  className="size-full object-cover"
                />
              ) : (
                <span className="text-2xl font-bold text-foreground">{userInitial}</span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0 flex-1">
              <div className="space-y-1 min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-foreground">Foto de perfil</h2>
                <p className="text-xs text-muted-foreground">PNG, JPG ou WebP</p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isUploadingMedia}
                onClick={() => {
                  setCropTarget("avatar");
                  avatarInputRef.current?.click();
                }}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
              >
                {isUploadingMedia && cropTarget === "avatar" ? "Enviando..." : "Alterar foto"}
              </Button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  setCropTarget("avatar");
                  handleFileSelected(e);
                }}
              />
            </div>
          </section>

          {!isWorkspace && (
            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">Capa do perfil</h2>
                  <p className="text-xs text-muted-foreground">Proporção 16:9</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isUploadingMedia}
                  onClick={() => {
                    setCropTarget("cover");
                    coverInputRef.current?.click();
                  }}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
                >
                  {isUploadingMedia && cropTarget === "cover" ? "Enviando..." : "Alterar capa"}
                </Button>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    setCropTarget("cover");
                    handleFileSelected(e);
                  }}
                />
              </div>
              {formData.coverUrl && (
                <div className="aspect-video w-full overflow-hidden rounded-lg bg-muted">
                  <img
                    src={formData.coverUrl}
                    alt="Capa do perfil"
                    className="size-full object-cover"
                  />
                </div>
              )}
            </section>
          )}

          {/* Dados Pessoais em Grade Simétrica 2 Colunas */}
          <section className="rounded-xl border border-border/60 bg-card p-5 space-y-5">
            <h2 className="text-sm font-semibold text-foreground">Dados pessoais</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 min-h-6">
                  <Label htmlFor="profile-fullname" className="text-xs font-medium text-foreground">
                    Nome completo
                  </Label>
                  {isProfileVerified && (
                    <StatusLockPill
                      label="Verificado"
                      tip="Alterações de nome verificado requerem contato com o suporte."
                    />
                  )}
                </div>
                <Input
                  id="profile-fullname"
                  required
                  value={formData.fullName}
                  onChange={(e) => set("fullName", e.target.value)}
                  disabled={isProfileVerified}
                  readOnly={isProfileVerified}
                  placeholder="Seu nome completo"
                  className={cn(
                    "h-11 rounded-lg text-base sm:text-sm bg-background",
                    isProfileVerified && "bg-muted/60 text-muted-foreground cursor-not-allowed",
                  )}
                />
              </div>

              {!isWorkspace ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 min-h-6">
                    <Label htmlFor="profile-username" className="text-xs font-medium text-foreground">
                      Usuário
                    </Label>
                    {isCheckingHandle ? (
                      <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                        <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                        Verificando
                      </span>
                    ) : handleStatus && !handleStatus.isCurrent ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-2xs font-medium",
                          handleStatus.available ? "text-success-strong" : "text-destructive",
                        )}
                      >
                        {handleStatus.available ? (
                          <CheckCircle2 className="size-3" />
                        ) : (
                          <AlertCircle className="size-3" />
                        )}
                        {handleStatus.available ? "Disponível" : "Indisponível"}
                      </span>
                    ) : null}
                  </div>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-sm font-mono text-muted-foreground select-none">
                      @
                    </span>
                    <Input
                      id="profile-username"
                      required
                      value={formData.username}
                      onChange={(e) =>
                        set("username", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                      }
                      placeholder="seunome"
                      className={cn(
                        "h-11 rounded-lg text-base sm:text-sm pl-7 pr-9 font-mono bg-background",
                        handleStatus &&
                          !handleStatus.available &&
                          !handleStatus.isCurrent &&
                          "border-destructive focus-visible:ring-destructive",
                      )}
                    />
                    {!isCheckingHandle && handleStatus?.isCurrent && (
                      <CheckCircle2 className="size-4 text-primary absolute right-3 pointer-events-none" />
                    )}
                    {!isCheckingHandle && handleStatus?.available && !handleStatus.isCurrent && (
                      <CheckCircle2 className="size-4 text-success-strong absolute right-3 pointer-events-none" />
                    )}
                    {!isCheckingHandle && handleStatus && !handleStatus.available && (
                      <AlertCircle className="size-4 text-destructive absolute right-3 pointer-events-none" />
                    )}
                  </div>
                  {handleStatus?.reason && !handleStatus.isCurrent && (!handleStatus.available || handleStatus.isQuarantined) && (
                    <p
                      className={cn(
                        "text-xs",
                        handleStatus.isQuarantined ? "text-warning-strong" : "text-destructive",
                      )}
                    >
                      {handleStatus.reason}
                    </p>
                  )}
                  {handleSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {handleSuggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => set("username", sug)}
                          className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-mono bg-muted hover:bg-muted/80 text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          @{sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 min-h-6">
                    <Label htmlFor="profile-phone" className="text-xs font-medium text-foreground">
                      Telefone / WhatsApp
                    </Label>
                  </div>
                  <Input
                    id="profile-phone"
                    value={formData.phone}
                    onChange={(e) => set("phone", maskPhone(e.target.value))}
                    placeholder="(00) 00000-0000"
                    maxLength={15}
                    className="h-11 rounded-lg text-base sm:text-sm font-mono bg-background"
                  />
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 min-h-6">
                  <Label htmlFor="profile-cpf" className="text-xs font-medium text-foreground">
                    CPF
                  </Label>
                  {isCpfLocked && (
                    <StatusLockPill
                      label="Verificado"
                      tip="Documento validado. Solicite retificação ao suporte."
                    />
                  )}
                </div>
                <div className="relative flex items-center">
                  <Input
                    id="profile-cpf"
                    value={formData.cpf}
                    onChange={(e) => set("cpf", maskCpf(e.target.value))}
                    disabled={isCpfLocked}
                    readOnly={isCpfLocked}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className={cn(
                      "h-11 rounded-lg text-base sm:text-sm font-mono bg-background pr-9",
                      isCpfLocked && "bg-muted/60 text-muted-foreground cursor-not-allowed",
                      !isCpfLocked && isCpfComplete && !isCpfValid && "border-destructive focus-visible:ring-destructive",
                    )}
                  />
                  {!isCpfLocked && isCpfComplete && isCpfValid && (
                    <CheckCircle2 className="size-4 text-success-strong absolute right-3 pointer-events-none" />
                  )}
                </div>
                {!isCpfLocked && isCpfComplete && !isCpfValid && (
                  <p className="text-xs text-destructive">CPF inválido.</p>
                )}
              </div>

              {!isWorkspace && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 min-h-6">
                    <Label htmlFor="profile-phone-civil" className="text-xs font-medium text-foreground">
                      Telefone / WhatsApp
                    </Label>
                  </div>
                  <Input
                    id="profile-phone-civil"
                    value={formData.phone}
                    onChange={(e) => set("phone", maskPhone(e.target.value))}
                    placeholder="(00) 00000-0000"
                    maxLength={15}
                    className="h-11 rounded-lg text-base sm:text-sm font-mono bg-background"
                  />
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 min-h-6">
                  <Label htmlFor="profile-birthdate" className="text-xs font-medium text-foreground">
                    Data de nascimento
                  </Label>
                  {isBirthDateLocked && (
                    <StatusLockPill
                      label="Bloqueado"
                      tip="Data confirmada no cadastro. Solicite alteração ao suporte."
                    />
                  )}
                </div>
                <Input
                  id="profile-birthdate"
                  type="date"
                  value={formData.birthDate}
                  onChange={(e) => set("birthDate", e.target.value)}
                  disabled={isBirthDateLocked}
                  readOnly={isBirthDateLocked}
                  className={cn(
                    "h-11 rounded-lg text-base sm:text-sm bg-background",
                    isBirthDateLocked && "bg-muted/60 text-muted-foreground cursor-not-allowed",
                  )}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 min-h-6">
                  <Label htmlFor="profile-gender" className="text-xs font-medium text-foreground">
                    Gênero
                  </Label>
                </div>
                <Select
                  value={formData.gender}
                  onValueChange={(val) => set("gender", normalizeGenderValue(val))}
                >
                  <SelectTrigger id="profile-gender" className="h-11 rounded-lg text-base sm:text-sm bg-background">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent className="rounded-lg">
                    <SelectItem value="feminino">Feminino</SelectItem>
                    <SelectItem value="masculino">Masculino</SelectItem>
                    <SelectItem value="outro">Outro</SelectItem>
                    <SelectItem value="prefiro_nao_dizer">Prefiro não informar</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="profile-occupation" className="text-xs font-medium text-foreground">
                  {isWorkspace ? "Cargo / função" : "Profissão"}
                </Label>
                <Input
                  id="profile-occupation"
                  value={formData.occupation}
                  onChange={(e) => set("occupation", e.target.value)}
                  placeholder={isWorkspace ? "Ex: Consultor, Gerente, Atendente" : "Ex: Arquiteto, Designer"}
                  className="h-11 rounded-lg text-base sm:text-sm bg-background"
                />
              </div>

              {!isWorkspace && (
                <div className="space-y-2">
                  <Label htmlFor="profile-instagram" className="text-xs font-medium text-foreground">
                    Instagram
                  </Label>
                  <Input
                    id="profile-instagram"
                    value={formData.instagram}
                    onChange={(e) => set("instagram", e.target.value)}
                    placeholder="@usuario"
                    className="h-11 rounded-lg text-base sm:text-sm bg-background"
                  />
                </div>
              )}

              {!isWorkspace && (
                <div className="space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="profile-bio" className="text-xs font-medium text-foreground">
                      Bio
                    </Label>
                    <span
                      className={cn(
                        "text-2xs font-mono tabular-nums",
                        formData.bio.length > 260 ? "text-warning-strong font-semibold" : "text-muted-foreground",
                      )}
                    >
                      {formData.bio.length}/280
                    </span>
                  </div>
                  <Textarea
                    id="profile-bio"
                    value={formData.bio}
                    maxLength={280}
                    onChange={(e) => set("bio", e.target.value)}
                    placeholder="Fale um pouco sobre você"
                    className="rounded-lg text-base sm:text-sm min-h-24 resize-none bg-background"
                  />
                </div>
              )}
            </div>
          </section>

          {/* Localização */}
          <section className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-foreground">Localização</h2>
            <CitySelect
              stateValue={formData.state || "SC"}
              cityValue={formData.city || ""}
              onStateChange={(uf) => set("state", uf)}
              onCityChange={(city) => set("city", city)}
            />
            {!isWorkspace && (
              <div className="space-y-2 pt-1 max-w-md">
                <Label htmlFor="profile-website" className="text-xs font-medium text-foreground">
                  Site
                </Label>
                <Input
                  id="profile-website"
                  value={formData.website}
                  onChange={(e) => set("website", e.target.value)}
                  placeholder="https://"
                  className="h-11 rounded-lg text-base sm:text-sm bg-background font-mono"
                />
              </div>
            )}
          </section>
        </TabsContent>

        {/* ── ABA: CURRÍCULO (apenas modo civil) ── */}
        {!isWorkspace && (
          <TabsContent value="profissional" className="space-y-5">
            <ProfessionalResumeEditor
              resumeData={resumeData}
              avatarUrl={formData.avatarUrl || profile.avatarUrl || profile.avatar_url}
              fullName={formData.fullName || profile.full_name}
              onChange={(updated) => setResumeData(updated)}
            />
          </TabsContent>
        )}

        {/* ── ABA: LINKS (apenas modo civil) ── */}
        {!isWorkspace && (
          <TabsContent value="links" className="space-y-5">
            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">Adicionar link</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="biolink-label" className="text-xs font-medium text-foreground">
                    Título
                  </Label>
                  <Input
                    id="biolink-label"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Portfólio, WhatsApp, Canal"
                    className="h-11 rounded-lg text-base sm:text-sm bg-background"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="biolink-url" className="text-xs font-medium text-foreground">
                    URL
                  </Label>
                  <Input
                    id="biolink-url"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://"
                    className="h-11 rounded-lg text-base sm:text-sm bg-background font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2 max-w-md">
                <Label className="text-xs font-medium text-foreground">
                  Imagem de destaque (opcional)
                </Label>
                <ImageUpload
                  value={newLinkImage}
                  onChange={(url) => setNewLinkImage(url)}
                  onRemove={() => setNewLinkImage("")}
                  aspectPreset="compact_banner"
                  bucket="banners"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddBiolink}
                  className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <Plus className="size-4" />
                  <span>Adicionar link</span>
                </Button>
              </div>
            </section>

            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  Links salvos{biolinks.length > 0 ? ` (${biolinks.length})` : ""}
                </h2>
              </div>

              {biolinks.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Nenhum link adicionado
                </p>
              ) : (
                <div className="divide-y divide-border/50">
                  {biolinks.map((link, idx) => (
                    <div
                      key={link.id || idx}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {link.imageUrl ? (
                          <img
                            src={link.imageUrl}
                            alt={link.label}
                            className="size-10 rounded-lg object-cover shrink-0 bg-muted"
                          />
                        ) : (
                          <div className="size-10 rounded-lg bg-muted flex items-center justify-center shrink-0 text-muted-foreground">
                            <ExternalLink className="size-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">
                            {link.label || link.title}
                          </p>
                          <p className="text-2xs text-muted-foreground font-mono truncate">
                            {link.url}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          asChild
                          variant="ghost"
                          size="icon"
                          className="size-11 min-w-11 min-h-11 rounded-lg text-muted-foreground hover:text-foreground"
                        >
                          <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir link">
                            <ExternalLink className="size-4" />
                          </a>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Remover link"
                          onClick={() => handleRemoveBiolink(link.id)}
                          className="size-11 min-w-11 min-h-11 rounded-lg text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">Banner de destaque</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-foreground">Imagem</Label>
                  <ImageUpload
                    value={formData.featuredBannerUrl}
                    onChange={(url) => set("featuredBannerUrl", url)}
                    onRemove={() => set("featuredBannerUrl", "")}
                    aspectPreset="compact_banner"
                    bucket="banners"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="banner-link" className="text-xs font-medium text-foreground">
                    Link de destino
                  </Label>
                  <Input
                    id="banner-link"
                    value={formData.featuredBannerLink}
                    onChange={(e) => set("featuredBannerLink", e.target.value)}
                    placeholder="https://"
                    className="h-11 rounded-lg text-base sm:text-sm bg-background font-mono"
                  />
                </div>
              </div>
            </section>

            {/* Prévia Fiel ao Perfil Público (restaurada com overlay semântico corrigido) */}
            {(biolinks.length > 0 || formData.featuredBannerUrl) && (
              <section className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
                <h2 className="text-sm font-semibold text-foreground">Prévia</h2>

                <div className="space-y-3 max-w-xl">
                  {biolinks.some((b) => Boolean(b.imageUrl)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
                      {biolinks
                        .filter((b) => Boolean(b.imageUrl))
                        .map((link, idx) => (
                          <div
                            key={link.id || idx}
                            className="block w-full aspect-3/1 rounded-lg overflow-hidden border border-border/60 relative select-none"
                          >
                            <img
                              src={link.imageUrl}
                              alt={link.label}
                              className="size-full object-cover"
                            />
                            <div className="absolute inset-0 bg-foreground/55 flex flex-col justify-end p-2">
                              <span className="text-xs font-semibold text-background truncate flex items-center justify-between gap-1">
                                <span>{link.label || link.title}</span>
                                <ExternalLink className="size-3 shrink-0" />
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}

                  {biolinks.some((b) => !b.imageUrl) && (
                    <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar py-1 max-w-full sm:flex-wrap">
                      {biolinks
                        .filter((b) => !b.imageUrl)
                        .map((link, idx) => (
                          <div
                            key={link.id || idx}
                            className="inline-flex items-center gap-2 h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 bg-background text-foreground border border-border/60"
                          >
                            <span>{link.label || link.title}</span>
                            <ExternalLink className="size-3 text-muted-foreground" />
                          </div>
                        ))}
                    </div>
                  )}

                  {formData.featuredBannerUrl && (
                    <div className="pt-1 max-w-64">
                      <div className="block w-full aspect-3/1 rounded-lg overflow-hidden border border-border/60 relative select-none">
                        <img
                          src={formData.featuredBannerUrl}
                          alt="Destaque"
                          className="size-full object-cover"
                        />
                        <div className="absolute inset-0 bg-foreground/55 opacity-0 hover:opacity-100 transition-opacity flex items-end p-2">
                          <span className="text-xs font-semibold text-background flex items-center gap-1">
                            <span>Acessar</span>
                            <ExternalLink className="size-3" />
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </TabsContent>
        )}

        {/* ── ABA: PRIVACIDADE (apenas modo civil) ── */}
        {!isWorkspace && (
          <TabsContent value="privacidade" className="space-y-5">
            <section className="rounded-xl border border-border/60 bg-card p-5 space-y-1">
              <h2 className="text-sm font-semibold text-foreground pb-3 border-b border-border/50">
                Visibilidade
              </h2>
              <div className="divide-y divide-border/50">
                <div className="py-4 flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="anonymous-switch" className="text-xs font-semibold text-foreground cursor-pointer">
                      Ocultar perfil da busca
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Impede indexação no diretório sem afetar pedidos ou contratos.
                    </p>
                  </div>
                  <Switch
                    id="anonymous-switch"
                    checked={formData.isAnonymous}
                    onCheckedChange={(checked) => set("isAnonymous", checked)}
                    className="shrink-0"
                  />
                </div>

                <div className="py-4 flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="location-switch" className="text-xs font-semibold text-foreground cursor-pointer">
                      Ocultar cidade
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Não exibir sua cidade no perfil e publicações.
                    </p>
                  </div>
                  <Switch
                    id="location-switch"
                    checked={formData.hideLocation}
                    onCheckedChange={(checked) => set("hideLocation", checked)}
                    className="shrink-0"
                  />
                </div>

                <div className="py-4 flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="newsletter-switch" className="text-xs font-semibold text-foreground cursor-pointer">
                      Avisos por e-mail
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Receber resumos e comunicados importantes.
                    </p>
                  </div>
                  <Switch
                    id="newsletter-switch"
                    checked={formData.newsletterOptIn}
                    onCheckedChange={(checked) => set("newsletterOptIn", checked)}
                    className="shrink-0"
                  />
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-destructive/30 bg-card p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-destructive">Excluir conta</h2>
                <p className="text-xs text-muted-foreground">
                  Ação irreversível. Documentos fiscais são mantidos por 5 anos conforme exigência legal.
                </p>
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                    <span>Excluir conta</span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="rounded-xl max-w-md">
                  <AlertDialogHeader>
                    <AlertDialogTitle className="text-base font-bold text-destructive">
                      Confirmar exclusão
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-xs text-muted-foreground">
                      Digite <strong>EXCLUIR</strong> para desativar sua conta permanentemente.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <Input
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder="EXCLUIR"
                    className="h-11 font-mono text-sm"
                  />
                  <AlertDialogFooter className="gap-2">
                    <AlertDialogCancel className="h-11 rounded-lg text-xs">Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteAccount}
                      disabled={deleteConfirm !== "EXCLUIR" || isDeleting}
                      className="h-11 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {isDeleting ? "Excluindo..." : "Confirmar"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </section>
          </TabsContent>
        )}

        {/* ── ABA: ASSINATURA DIGITAL (compartilhada) ── */}
        <TabsContent value="assinatura" className="space-y-5">
          <SavedSignatureSettingsCard
            title="Assinatura e rubrica"
            description="Usada para assinar contratos, holerites e documentos."
          />
        </TabsContent>

        {/* ── ABA: SEGURANÇA, SENHA & DISPOSITIVOS (compartilhada nos modos workspace e civil) ── */}
        <TabsContent value="seguranca" className="space-y-5">
          {currentDeviceCode && (
            <section className="rounded-xl border border-border/60 bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h2 className="text-sm font-semibold text-foreground">Dispositivo atual</h2>
                <p className="text-xs font-mono text-foreground">{formatDeviceCode(currentDeviceCode)}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyDeviceCode}
                className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 cursor-pointer"
              >
                {copiedDeviceCode ? <Check className="size-4 text-success-strong" /> : <Copy className="size-4" />}
                <span>{copiedDeviceCode ? "Copiado" : "Copiar código"}</span>
              </Button>
            </section>
          )}

          {isWorkspace && (
            <section className="rounded-xl border border-border/60 bg-card p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Bell className="size-4 text-muted-foreground shrink-0" />
                <span className="text-sm font-semibold text-foreground truncate">Notificações do Workspace</span>
              </div>
              <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold shrink-0">
                <Link to="/workspace/notificacoes">Gerenciar</Link>
              </Button>
            </section>
          )}

          <section className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">Alterar senha</h2>
            </div>
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="new-password" className="text-xs font-medium text-foreground">
                  Nova senha
                </Label>
                <Input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="h-11 rounded-lg text-base sm:text-sm bg-background"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password" className="text-xs font-medium text-foreground">
                  Confirmar senha
                </Label>
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="h-11 rounded-lg text-base sm:text-sm bg-background"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button
                  type="submit"
                  disabled={isUpdatingPassword || !newPassword || !confirmPassword}
                  className="h-11 sm:h-9 px-5 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  {isUpdatingPassword ? "Salvando..." : "Atualizar senha"}
                </Button>
              </div>
            </form>
          </section>

          <section className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Dispositivos conectados</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoadingSecurity}
                onClick={loadSecurityData}
                className="h-11 sm:h-9 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
              >
                <RefreshCw className={cn("size-3.5", isLoadingSecurity && "animate-spin motion-reduce:animate-none")} />
                <span>Atualizar</span>
              </Button>
            </div>

            {isLoadingSecurity && devices.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Carregando...</p>
            ) : devices.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhum dispositivo registrado
              </p>
            ) : (
              <div className="divide-y divide-border/50">
                {devices.map((dev: any) => {
                  const isMobile = String(dev.device_type || "").toLowerCase().includes("mobile");
                  const DeviceIcon = isMobile ? Smartphone : Laptop;
                  const busy = deviceActionId === dev.id;
                  return (
                    <div key={dev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="size-10 rounded-lg bg-muted flex items-center justify-center shrink-0 text-muted-foreground">
                          <DeviceIcon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-semibold text-foreground truncate">
                              {dev.device_name || dev.browser || "Navegador"}
                            </p>
                            {dev.is_trusted && (
                              <Badge variant="outline" className="text-2xs">Confiável</Badge>
                            )}
                          </div>
                          <p className="text-2xs text-muted-foreground font-mono truncate">
                            {formatRelativeDate(dev.last_seen_at || dev.created_at)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleTrustDevice(dev.id, !dev.is_trusted)}
                          className="h-11 sm:h-9 px-3 rounded-lg text-xs cursor-pointer gap-1"
                        >
                          <ShieldCheck className="size-3.5" />
                          <span>{dev.is_trusted ? "Remover" : "Confiar"}</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label="Desconectar dispositivo"
                          onClick={() => setDeviceToRevoke(dev)}
                          className="size-11 min-w-11 min-h-11 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border/60 bg-card p-5 space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Atividade recente</h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum registro de acesso recente.</p>
            ) : (
              <div className="divide-y divide-border/50">
                {auditLogs.slice(0, 8).map((log: any, idx: number) => (
                  <div key={log.id || idx} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-foreground truncate">
                      {log.event_type || log.action || "Acesso"}
                    </span>
                    <span className="text-2xs font-mono text-muted-foreground shrink-0">
                      {formatRelativeDate(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {isWorkspace && (
            <section className="rounded-xl border border-destructive/30 bg-card p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-destructive">Excluir conta</h2>
                <p className="text-xs text-muted-foreground">
                  Ação irreversível. Documentos fiscais são mantidos por 5 anos conforme exigência legal.
                </p>
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11 sm:h-9 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                    <span>Excluir conta</span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="rounded-xl max-w-md">
                  <AlertDialogHeader>
                    <AlertDialogTitle className="text-base font-bold text-destructive">
                      Confirmar exclusão
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-xs text-muted-foreground">
                      Digite <strong>EXCLUIR</strong> para desativar sua conta permanentemente.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <Input
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder="EXCLUIR"
                    className="h-11 font-mono text-sm"
                  />
                  <AlertDialogFooter className="gap-2">
                    <AlertDialogCancel className="h-11 rounded-lg text-xs">Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteAccount}
                      disabled={deleteConfirm !== "EXCLUIR" || isDeleting}
                      className="h-11 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {isDeleting ? "Excluindo..." : "Confirmar"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </section>
          )}
        </TabsContent>

        <AlertDialog open={Boolean(deviceToRevoke)} onOpenChange={(o) => !o && setDeviceToRevoke(null)}>
          <AlertDialogContent className="rounded-xl max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-bold">Desconectar dispositivo</AlertDialogTitle>
              <AlertDialogDescription className="text-xs text-muted-foreground">
                Encerrar a sessão em <strong>{deviceToRevoke?.device_name || deviceToRevoke?.browser || "Navegador"}</strong>?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2">
              <AlertDialogCancel className="h-11 rounded-lg text-xs">Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => deviceToRevoke && handleRevokeDevice(deviceToRevoke.id)}
                disabled={Boolean(deviceActionId)}
                className="h-11 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Desconectar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Tabs>

      {/* Única Ação Primária (desktop inline | mobile sticky — sem duplicação) */}
      {showSaveBar && (
        <>
          <div className="hidden sm:flex justify-end pt-2">
            <Button
              type="button"
              onClick={() => handleSubmit()}
              disabled={isSubmitting}
              className="h-11 sm:h-10 px-6 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Check className="size-4" />
                  <span>Salvar alterações</span>
                </>
              )}
            </Button>
          </div>

          <div className="sm:hidden fixed bottom-0 left-0 right-0 p-3 pb-safe bg-background border-t border-border/50 z-30">
            <Button
              type="button"
              onClick={() => handleSubmit()}
              disabled={isSubmitting}
              className="w-full h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Check className="size-4" />
                  <span>Salvar alterações</span>
                </>
              )}
            </Button>
          </div>
        </>
      )}

      {cropperSrc && (
        <ImageCropperDialog
          open={cropperOpen}
          onOpenChange={(v) => {
            if (!v) setCropperOpen(false);
          }}
          imageSrc={cropperSrc}
          aspect={cropTarget === "cover" ? 16 / 9 : 1}
          cropShape="rect"
          lockAspect={true}
          title={cropTarget === "cover" ? "Recortar capa" : "Recortar foto"}
          onCropComplete={handleCropComplete}
        />
      )}
    </div>
  );
}
