import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Image as ImageIcon, Upload, Eye, Type, Palette, Globe, Loader2, CheckCircle2, AlertCircle, Trash2, Layers, Smartphone, Tablet, Monitor, Phone, Mail, Clock, Instagram, Facebook, Linkedin, Search, MapPin, ShoppingBag, Bell, ArrowRight, ShieldAlert, ChevronLeft } from 'lucide-react';
import { useState, useRef, useMemo } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { getPlatformBrandSettings, updatePlatformBrandSettings } from "@/services/master.functions";
import { uploadBrandAsset } from "@/services/storage.functions";

export const Route = createFileRoute("/admin-master/marca")({
 head: () => ({ meta: [{ title: "Identidade da Marca e CMS | Admin Waesy" }] }),
 loader: async () => {
 try {
 const brand = await getPlatformBrandSettings();
 return { brand };
 } catch {
 return {
 brand: {
 store_id: null,
 platform_name: "Waesy",
 logo_url: null,
 favicon_url: null,
 show_name: true,
 show_logo: true,
 support_email: "contato@usewaesy.com",
 support_whatsapp: "+554988416296",
 support_hours: "Segunda a Sexta, das 08h às 18h",
 login_split_image_url: null,
 login_bg_desktop_url: null,
 login_bg_tablet_url: null,
 login_bg_mobile_url: null,
 social_instagram: "@waesy.app",
 social_facebook: null,
 social_linkedin: null,
 address: null,
 city: null,
 state: null,
 },
 };
 }
 },
 component: AdminMasterMarcaPage,
});

// design-lint-ignore DL-01 reason:"Tabela canonica de presets de cores da marca no painel master" expiry:"2027-12-31"
const ACCENT_PRESETS = [{ name: "Oficial", hex: "#0066FF", dot: "bg-blue-600" }, { name: "Azul Intenso", hex: "#0070F3", dot: "bg-sky-500" }, { name: "Apple HIG", hex: "#0A84FF", dot: "bg-blue-500" }, { name: "Sky Profundo", hex: "#0284C7", dot: "bg-sky-600" }];

function AdminMasterMarcaPage() {
 const { brand: initialBrand } = ((Route.useLoaderData?.() as any) || {});
 const router = useRouter();

 // Estados dos Campos
 const [platformName, setPlatformName] = useState(initialBrand.platform_name || "Waesy");
 const [showName, setShowName] = useState(initialBrand.show_name !== false);
 const [showLogo, setShowLogo] = useState(initialBrand.show_logo !== false);
 const [logoUrl, setLogoUrl] = useState<string | null>(initialBrand.logo_url || null);
 const [faviconUrl, setFaviconUrl] = useState<string | null>(initialBrand.favicon_url || null);
 // design-lint-ignore DL-01 reason:"Cor padrao de acento azul intermediario no painel master" expiry:"2027-12-31"
 const [accentColor, setAccentColor] = useState(initialBrand.accent_color || "#0066FF");
 const [accentPreviewApplied, setAccentPreviewApplied] = useState(false);
 // design-lint-ignore DL-01 reason:"Cor padrao estrutural neutra preta no painel master" expiry:"2027-12-31"
 const [primaryColor, setPrimaryColor] = useState(initialBrand.primary_color || "#09090b");
 // design-lint-ignore DL-01 reason:"Cor padrao secundaria azul escuro no painel master" expiry:"2027-12-31"
 const [secondaryColor, setSecondaryColor] = useState(initialBrand.secondary_color || "#0052CC");
 const [themeStyle, setThemeStyle] = useState(initialBrand.theme_style || "azure_minimal");

 // Backgrounds de Login
 const [loginBgDesktopUrl, setLoginBgDesktopUrl] = useState<string | null>(
 initialBrand.login_bg_desktop_url || initialBrand.login_split_image_url || null,
 );
 const [loginBgTabletUrl, setLoginBgTabletUrl] = useState<string | null>(
 initialBrand.login_bg_tablet_url || initialBrand.login_split_image_url || null,
 );
 const [loginBgMobileUrl, setLoginBgMobileUrl] = useState<string | null>(
 initialBrand.login_bg_mobile_url || initialBrand.login_split_image_url || null,
 );

 // Canais de Suporte
 const [supportEmail, setSupportEmail] = useState(initialBrand.support_email || "contato@usewaesy.com");
 const [supportWhatsapp, setSupportWhatsapp] = useState(initialBrand.support_whatsapp || "");
 const [supportHours, setSupportHours] = useState(initialBrand.support_hours || "Segunda a Sexta, das 08h às 18h");
 const [socialInstagram, setSocialInstagram] = useState(initialBrand.social_instagram || "");
 const [socialFacebook, setSocialFacebook] = useState(initialBrand.social_facebook || "");
 const [socialLinkedin, setSocialLinkedin] = useState(initialBrand.social_linkedin || "");

 // Estados de Upload
 const [isUploading, setIsUploading] = useState<Record<string, boolean>>({});
 const [isSubmitting, setIsSubmitting] = useState(false);

 // Estado da Aba do Preview ao Vivo
 const [previewTab, setPreviewTab] = useState<"topbar" | "login" | "browser" | "footer">("topbar");
 const [loginBreakpoint, setLoginBreakpoint] = useState<"desktop" | "tablet" | "mobile">("desktop");

 const logoInputRef = useRef<HTMLInputElement>(null);
 const faviconInputRef = useRef<HTMLInputElement>(null);
 const desktopInputRef = useRef<HTMLInputElement>(null);
 const tabletInputRef = useRef<HTMLInputElement>(null);
 const mobileInputRef = useRef<HTMLInputElement>(null);

 // Verificação de Alterações Pendentes (Dirty State)
 const isDirty = useMemo(() => {
 return (
 platformName !== (initialBrand.platform_name || "Waesy") ||
 showName !== (initialBrand.show_name !== false) ||
 showLogo !== (initialBrand.show_logo !== false) ||
 logoUrl !== (initialBrand.logo_url || null) ||
 faviconUrl !== (initialBrand.favicon_url || null) ||
 loginBgDesktopUrl !== (initialBrand.login_bg_desktop_url || initialBrand.login_split_image_url || null) ||
 loginBgTabletUrl !== (initialBrand.login_bg_tablet_url || initialBrand.login_split_image_url || null) ||
 loginBgMobileUrl !== (initialBrand.login_bg_mobile_url || initialBrand.login_split_image_url || null) ||
 supportEmail !== (initialBrand.support_email || "contato@usewaesy.com") ||
 supportWhatsapp !== (initialBrand.support_whatsapp || "") ||
 supportHours !== (initialBrand.support_hours || "Segunda a Sexta, das 08h às 18h") ||
 socialInstagram !== (initialBrand.social_instagram || "") ||
 socialFacebook !== (initialBrand.social_facebook || "") ||
 // design-lint-ignore DL-01 reason:"Comparacao de estado sujo do acento azul no painel master" expiry:"2027-12-31"
 accentColor !== (initialBrand.accent_color || "#0066FF") ||
 // design-lint-ignore DL-01 reason:"Comparacao de estado sujo da cor principal no painel master" expiry:"2027-12-31"
 primaryColor !== (initialBrand.primary_color || "#09090b") ||
 // design-lint-ignore DL-01 reason:"Comparacao de estado sujo da cor secundaria no painel master" expiry:"2027-12-31"
 secondaryColor !== (initialBrand.secondary_color || "#0052CC") ||
 themeStyle !== (initialBrand.theme_style || "azure_minimal") ||
 socialLinkedin !== (initialBrand.social_linkedin || "")
 );
 }, [
 platformName,
 showName,
 showLogo,
 logoUrl,
 faviconUrl,
 loginBgDesktopUrl,
 loginBgTabletUrl,
 loginBgMobileUrl,
 supportEmail,
 supportWhatsapp,
 supportHours,
 socialInstagram,
 socialFacebook,
 socialLinkedin,
 accentColor,
 primaryColor,
 secondaryColor,
 themeStyle,
 initialBrand,
 ]);

 // Upload Handler Universal via Server Function
 const handleUpload = async (
 file: File,
 category: "logo" | "favicon" | "login_desktop" | "login_tablet" | "login_mobile",
 setter: (url: string | null) => void,
 ) => {
 setIsUploading((prev) => ({ ...prev, [category]: true }));
 try {
 const reader = new FileReader();
 const base64Promise = new Promise<string>((resolve, reject) => {
 reader.onload = () => resolve(reader.result as string);
 reader.onerror = reject;
 reader.readAsDataURL(file);
 });

 const base64Data = await base64Promise;
 const res = await uploadBrandAsset({
 data: {
 fileName: file.name,
 fileType: file.type || "image/png",
 base64Data,
 category,
 },
 });

  setter(res.url);

  // Propaga imediatamente logo e favicon para platform_brand_settings + cache global
  if (category === "logo" || category === "favicon") {
    await updatePlatformBrandSettings({
      data: category === "logo" ? { logo_url: res.url, show_logo: true } : { favicon_url: res.url },
    });
    router.invalidate();
    toast.success("Logo enviada e sincronizada em toda a plataforma!");
  } else {
    toast.success("Mídia enviada com sucesso!");
  }
 } catch (err: any) {
 toast.error(err?.message || "Erro ao fazer upload da imagem.");
 } finally {
 setIsUploading((prev) => ({ ...prev, [category]: false }));
 }
 };

 // Salvar Configurações Globais
 const handleSave = async () => {
 setIsSubmitting(true);
 try {
 await updatePlatformBrandSettings({
 data: {
 platform_name: platformName.trim(),
 logo_url: logoUrl,
 favicon_url: faviconUrl,
 show_name: showName,
 show_logo: showLogo,
 support_email: supportEmail.trim() || undefined,
 support_whatsapp: supportWhatsapp.trim() || undefined,
 support_hours: supportHours.trim() || undefined,
 login_split_image_url: loginBgDesktopUrl || undefined,
 login_bg_desktop_url: loginBgDesktopUrl || undefined,
 login_bg_tablet_url: loginBgTabletUrl || undefined,
 login_bg_mobile_url: loginBgMobileUrl || undefined,
 social_instagram: socialInstagram.trim() || undefined,
 social_facebook: socialFacebook.trim() || undefined,
 social_linkedin: socialLinkedin.trim() || undefined,
  primary_color: primaryColor,
  accent_color: accentColor,
  secondary_color: secondaryColor,
  theme_style: themeStyle,
 },
 });
 toast.success("Identidade da marca e configurações propagadas com sucesso!");
 router.invalidate();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao salvar identidade da marca.");
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <div className="space-y-6 pb-28">
 {/* ── Cabeçalho do Editor ── */}
 <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5">
 <div>
 <div className="flex items-center gap-2">
 <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
 Identidade e Marca Global
 </h1>
 <Badge variant="secondary" className="text-2xs font-mono text-primary">
 Propagação Bilateral
 </Badge>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 Identidade visual, branding, favicon e assets da rede
 </p>
 </div>

 {/* Indicador de Status */}
 <div className="flex items-center gap-2">
 {isDirty ? (
 <Badge className="bg-muted border border-border text-warning-strong text-xs font-semibold px-3 py-1">
 Alterações pendentes
 </Badge>
 ) : (
 <Badge className="bg-muted border border-border text-emerald-700 dark:text-emerald-300 text-xs font-semibold px-3 py-1">
 Sincronizado com o sistema
 </Badge>
 )}
 </div>
 </div>

 {/* ── Grid Principal de 2 Colunas: Formulário à Esquerda + Truthful Preview à Direita ── */}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
 {/* Coluna Esquerda: Formulários de Configuração (7 colunas) */}
 <div className="lg:col-span-7 space-y-6">
 {/* 1. Nome & Exibição na Barra Superior */}
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <Type className="size-4" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">Nome e Marca da Cidade</h2>
 <p className="text-2xs text-muted-foreground">
 Título oficial exibido nos cabeçalhos, títulos de página e metadados SEO.
 </p>
 </div>
 </div>

 <div className="space-y-3 pt-1">
 <div className="space-y-2">
 <Label htmlFor="platform-name" className="text-xs font-bold text-foreground">
 Nome da Plataforma
 </Label>
 <Input
 id="platform-name"
 value={platformName}
 onChange={(e) => setPlatformName(e.target.value)}
 placeholder="Ex: Waesy"
 className="rounded-lg h-11 min-h-11 text-sm font-semibold bg-background"
 />
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
 <div className="flex items-center justify-between p-3 rounded-lg bg-muted border border-border">
 <div>
 <p className="text-xs font-semibold text-foreground">Exibir Nome</p>
 <p className="text-2xs text-muted-foreground">Texto na barra superior</p>
 </div>
 <Switch checked={showName} onCheckedChange={setShowName} id="show-name-toggle" />
 </div>

 <div className="flex items-center justify-between p-3 rounded-lg bg-muted border border-border">
 <div>
 <p className="text-xs font-semibold text-foreground">Exibir Logo</p>
 <p className="text-2xs text-muted-foreground">Imagem da marca no topo</p>
 </div>
 <Switch checked={showLogo} onCheckedChange={setShowLogo} id="show-logo-toggle" />
 </div>
 </div>
 </div>
 </div>

 {/* 2. Upload de Logomarca Oficial */}
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <ImageIcon className="size-4" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">Logomarca da Plataforma</h2>
 <p className="text-2xs text-muted-foreground">
 PNG transparente, SVG ou WebP • Altura recomendada: 48px
 </p>
 </div>
 </div>
 {logoUrl && (
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setLogoUrl(null)}
 className="text-xs text-destructive hover:bg-muted h-11 min-h-11 sm:h-9 gap-1 cursor-pointer"
 >
 <Trash2 className="size-3.5" />
 <span>Remover</span>
 </Button>
 )}
 </div>

 <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-lg bg-muted border border-border">
 <div className="size-20 rounded-lg bg-background flex items-center justify-center p-2 shrink-0 overflow-hidden">
 {logoUrl ? (
 <img src={logoUrl} alt="Logo" className="size-full object-contain" />
 ) : (
 <span className="text-2xs font-bold text-muted-foreground text-center">
 Sem Logo
 </span>
 )}
 </div>

 <div className="flex-1 space-y-2 text-center sm:text-left w-full">
 <p className="text-xs font-semibold text-foreground">
 {logoUrl ? "Logomarca personalizada ativa" : "Nenhuma logo enviada"}
 </p>
 <p className="text-2xs text-muted-foreground">
 A logo é aplicada na barra superior, e-mails transacionais e telas de onboarding.
 </p>

 <input
 ref={logoInputRef}
 type="file"
 accept="image/png,image/svg+xml,image/webp,image/jpeg"
 className="hidden"
 onChange={(e) => {
 const file = e.target.files?.[0];
 if (file) handleUpload(file, "logo", setLogoUrl);
 }}
 />

 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => logoInputRef.current?.click()}
 disabled={isUploading.logo}
 className="rounded-lg text-xs font-semibold h-11 min-h-11 sm:h-9 gap-2 cursor-pointer w-full sm:w-auto"
 >
 {isUploading.logo ? (
 <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
 ) : (
 <Upload className="size-3.5" />
 )}
 <span>{isUploading.logo ? "Enviando logo..." : "Selecionar Logomarca"}</span>
 </Button>
 </div>
 </div>
 </div>

 {/* 3. Upload de Favicon */}
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <Palette className="size-4" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">Favicon (Ícone do Navegador)</h2>
 <p className="text-2xs text-muted-foreground">
 ICO, PNG 32×32 ou SVG • Exibido na aba do navegador e favoritos
 </p>
 </div>
 </div>
 {faviconUrl && (
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setFaviconUrl(null)}
 className="text-xs text-destructive hover:bg-muted h-11 min-h-11 sm:h-9 gap-1 cursor-pointer"
 >
 <Trash2 className="size-3.5" />
 <span>Remover</span>
 </Button>
 )}
 </div>

 <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-lg bg-muted border border-border">
 <div className="size-12 rounded-lg bg-background flex items-center justify-center p-2 shrink-0 overflow-hidden">
 {faviconUrl ? (
 <img src={faviconUrl} alt="Favicon" className="size-full object-contain" />
 ) : (
 <Globe className="size-5 text-muted-foreground opacity-40" />
 )}
 </div>

 <div className="flex-1 space-y-2 text-center sm:text-left w-full">
 <p className="text-xs font-semibold text-foreground">
 {faviconUrl ? "Favicon personalizado ativo" : "Favicon padrão da plataforma"}
 </p>

 <input
 ref={faviconInputRef}
 type="file"
 accept="image/png,image/x-icon,image/svg+xml,image/webp"
 className="hidden"
 onChange={(e) => {
 const file = e.target.files?.[0];
 if (file) handleUpload(file, "favicon", setFaviconUrl);
 }}
 />

 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => faviconInputRef.current?.click()}
 disabled={isUploading.favicon}
 className="rounded-lg text-xs font-semibold h-11 min-h-11 sm:h-9 gap-2 cursor-pointer w-full sm:w-auto"
 >
 {isUploading.favicon ? (
 <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
 ) : (
 <Upload className="size-3.5" />
 )}
 <span>{isUploading.favicon ? "Enviando favicon..." : "Selecionar Favicon"}</span>
 </Button>
 </div>
 </div>
 </div>

 {/* 4. Cores Padrão do Site & Identidade Visual (Azul Intermediário Canônico & Preto Estrutural) */}
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <Palette className="size-4" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">
 Cores e Identidade Visual
 </h2>
 <p className="text-2xs text-muted-foreground">
 Preto/cinza para estrutura e acento institucional para foco e assinatura.
 </p>
 </div>
 </div>
 <Badge variant="secondary" className="text-3xs font-mono">
 Token Sync
 </Badge>
 </div>

 {/* Seletor do Tom de Azul Intermediário (Acento / Assinatura) */}
 <div className="p-4 rounded-lg bg-muted border border-border space-y-4">
 <div className="space-y-1">
 <Label htmlFor="accent-color-input" className="text-xs font-bold text-foreground flex items-center gap-2">
 <span>Cor de Destaque Institucional</span>
 <span className="size-3.5 rounded-full shrink-0" /* design-lint-ignore DL-05 reason:"Amostra dinamica de cor de acento customizada" expiry:"2027-12-31" */ style={{ backgroundColor: accentColor }} />
 </Label>
 <p className="text-2xs text-muted-foreground">
 Acento usado em badges, foco, links ativos e micro-indicadores.
 </p>
 </div>

 <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
 <div className="flex items-center gap-2">
 <input
 id="accent-color-picker"
 type="color"
 value={accentColor}
 onChange={(e) => setAccentColor(e.target.value)}
 className="size-11 sm:size-10 rounded-lg cursor-pointer border border-border p-1 bg-background shrink-0"
 title="Selecionar cor de acento"
 />
 <Input
 id="accent-color-input"
 value={accentColor}
 onChange={(e) => setAccentColor(e.target.value)}
 placeholder="Ex: Azul Royal"
 className="w-28 font-mono text-xs font-bold uppercase rounded-lg h-11 sm:h-10 bg-background"
 />
 </div>

 {/* Presets Canônicos de Azul Intermediário */}
 <div className="flex flex-wrap items-center gap-2 flex-1">
 {ACCENT_PRESETS.map((preset) => (
 <Button
 key={preset.name}
 type="button"
 variant="outline"
 size="sm"
 onClick={() => setAccentColor(preset.hex)}
 className={`h-11 min-h-11 sm:h-9 text-2xs font-semibold rounded-lg px-3 gap-2 cursor-pointer ${accentColor.toLowerCase() === preset.hex.toLowerCase() ? "bg-foreground text-background border-foreground font-bold" : ""}`}
 >
 <span className={`size-2 rounded-full ${preset.dot} shrink-0`} />
 <span>{preset.name}</span>
 </Button>
 ))}
 </div>
 </div>
 </div>

 {/* Seletor da Cor Primária Neutra (Preto/Cinza Estrutural) */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="p-3 rounded-lg bg-muted border border-border space-y-2">
 <Label htmlFor="primary-color-input" className="text-xs font-bold text-foreground flex items-center justify-between">
 <span>Cor Estrutural</span>
 <span className="size-3 rounded-full shrink-0" /* design-lint-ignore DL-05 reason:"Amostra dinamica de cor de marca configurada" expiry:"2027-12-31" */ style={{ backgroundColor: primaryColor }} />
 </Label>
 <div className="flex items-center gap-2">
 <input
 id="primary-color-picker"
 type="color"
 value={primaryColor}
 onChange={(e) => setPrimaryColor(e.target.value)}
 className="size-11 sm:size-9 rounded-lg cursor-pointer border border-border p-1 bg-background shrink-0"
 title="Selecionar cor primária"
 />
 <Input
 id="primary-color-input"
 value={primaryColor}
 onChange={(e) => setPrimaryColor(e.target.value)}
 placeholder="Ex: Preto Puro"
 className="font-mono text-xs font-bold uppercase rounded-lg h-11 sm:h-9 bg-background flex-1"
 />
 </div>
 </div>

 <div className="p-3 rounded-lg bg-muted border border-border space-y-2">
 <Label htmlFor="secondary-color-input" className="text-xs font-bold text-foreground flex items-center justify-between">
 <span>Tom Secundário</span>
 <span className="size-3 rounded-full shrink-0" /* design-lint-ignore DL-05 reason:"Amostra dinamica de cor de marca configurada" expiry:"2027-12-31" */ style={{ backgroundColor: secondaryColor }} />
 </Label>
 <div className="flex items-center gap-2">
 <input
 id="secondary-color-picker"
 type="color"
 value={secondaryColor}
 onChange={(e) => setSecondaryColor(e.target.value)}
 className="size-11 sm:size-9 rounded-lg cursor-pointer border border-border p-1 bg-background shrink-0"
 title="Selecionar cor secundária"
 />
 <Input
 id="secondary-color-input"
 value={secondaryColor}
 onChange={(e) => setSecondaryColor(e.target.value)}
 placeholder="Ex: Azul Escuro"
 className="font-mono text-xs font-bold uppercase rounded-lg h-11 sm:h-9 bg-background flex-1"
 />
 </div>
 </div>
 </div>

 <div className="p-3 rounded-lg bg-muted border border-border space-y-2">
 <Label className="text-xs font-bold text-foreground">Estilo de Superfície Global</Label>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
 {[
   { id: "azure_minimal", label: "Azure Minimal" },
   { id: "editorial_mono", label: "Editorial Mono" },
   { id: "surface_matte", label: "Surface Matte" },
 ].map((preset) => (
   <Button
     key={preset.id}
     type="button"
     variant="outline"
     size="sm"
     onClick={() => setThemeStyle(preset.id)}
     className={`h-11 min-h-11 sm:h-9 rounded-lg text-xs font-semibold cursor-pointer ${themeStyle === preset.id ? "bg-foreground text-background border-foreground font-bold" : "bg-background text-foreground"}`}
   >
     {preset.label}
   </Button>
 ))}
 </div>
 </div>

 {/* Amostra em tempo real do acento aplicado */}
 <div className="p-4 rounded-lg bg-muted border border-border space-y-3">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground">
 Amostra do acento
 </span>
 <Badge variant="secondary" className="text-3xs font-mono">
 Cor sólida
 </Badge>
 </div>

 {/* Cartão de demonstração do acento configurado no painel */}
 <div
 className="relative overflow-hidden rounded-xl p-6 text-primary-foreground flex items-center justify-between gap-6"
 /* design-lint-ignore DL-05 reason:"Amostra dinamica do acento configurado" expiry:"2027-12-31" */
 style={{
 backgroundColor: accentColor,
 }}
 >
 <div className="relative z-10 space-y-1">
 <span className="text-3xs font-bold uppercase tracking-wider text-primary-foreground">
 Acento configurado
 </span>
 <p className="text-sm font-bold text-primary-foreground tracking-tight">
 Cor aplicada à prévia
 </p>
 </div>

 <div className="relative z-10 size-16 sm:size-20 rounded-2xl bg-neutral-950/25 flex items-center justify-center text-primary-foreground font-extrabold text-2xl sm:text-3xl shrink-0 select-none">
 4
 </div>
 </div>

 {/* Amostras de Controles Táteis */}
 <div className="flex flex-wrap items-center gap-3 pt-1">
 <Button
 type="button"
 size="sm"
 onClick={() => setAccentPreviewApplied((current) => !current)}
 /* design-lint-ignore DL-05 reason:"Previa interativa de acento dinamico da plataforma" expiry:"2027-12-31" */
 style={{ backgroundColor: accentColor, color: "var(--primary-foreground)" }}
 className="rounded-lg h-11 min-h-11 text-xs font-bold px-4 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
 aria-pressed={accentPreviewApplied}
 >
 {accentPreviewApplied ? "Acento aplicado à prévia" : "Aplicar acento à prévia"}
 </Button>
 <div className="text-xs font-semibold px-3 py-2 rounded-lg bg-background border border-border flex items-center gap-2 text-foreground">
 <span className="size-2 rounded-full shrink-0" /* design-lint-ignore DL-05 reason:"Indicador de amostra de acento" expiry:"2027-12-31" */ style={{ backgroundColor: accentColor }} />
 <span>Badge Secundário de Assinatura</span>
 </div>
 <div className="text-2xs text-muted-foreground ml-auto">
 Propagação global via variáveis CSS :root e .dark
 </div>
 </div>
 </div>
 </div>

 {/* 5. Backgrounds da Tela de Login */}
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <ImageIcon className="size-4" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">
 Imagens da Tela de Login Split
 </h2>
 <p className="text-2xs text-muted-foreground">
 No Desktop a imagem ocupa o painel direito do login dividido; no Tablet/Mobile exibe interface nativa passo a passo limpa.
 </p>
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
 {/* Breakpoint 1: Desktop (16:9) */}
 <div className="p-3 rounded-lg bg-muted border border-border space-y-3 flex flex-col justify-between">
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-1">
 <Monitor className="size-3.5 text-primary" />
 <span>Desktop 16:9</span>
 </span>
 <span className="text-2xs font-mono text-muted-foreground">1920×1080</span>
 </div>
 <div className="relative rounded-lg overflow-hidden bg-background aspect-video flex items-center justify-center">
 {loginBgDesktopUrl ? (
 <img src={loginBgDesktopUrl} alt="Desktop" className="size-full object-cover" />
 ) : (
 <span className="text-2xs text-muted-foreground text-center p-1">Padrão da Cidade</span>
 )}
 </div>
 </div>

 <input
 ref={desktopInputRef}
 type="file"
 accept="image/*"
 className="hidden"
 onChange={(e) => {
 const file = e.target.files?.[0];
 if (file) handleUpload(file, "login_desktop", setLoginBgDesktopUrl);
 }}
 />

 <div className="flex items-center gap-1">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => desktopInputRef.current?.click()}
 disabled={isUploading.login_desktop}
 className="flex-1 rounded-lg text-2xs font-semibold h-11 min-h-11 sm:h-9 gap-1 cursor-pointer"
 >
 {isUploading.login_desktop ? (
 <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
 ) : (
 <Upload className="size-3" />
 )}
 <span>Desktop</span>
 </Button>
 {loginBgDesktopUrl && (
 <Button
 type="button"
 variant="ghost"
 size="icon"
 onClick={() => setLoginBgDesktopUrl(null)}
 className="size-11 rounded-lg text-destructive hover:bg-muted shrink-0"
 >
 <Trash2 className="size-4" />
 </Button>
 )}
 </div>
 </div>

 {/* Breakpoint 2: Tablet (4:3) */}
 <div className="p-3 rounded-lg bg-muted border border-border space-y-3 flex flex-col justify-between">
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-1">
 <Tablet className="size-3.5 text-info" />
 <span>Tablet (4:3)</span>
 </span>
 <span className="text-2xs font-mono text-muted-foreground">1024×768</span>
 </div>
 <div className="relative rounded-lg overflow-hidden bg-background aspect-banner-classic flex items-center justify-center">
 {loginBgTabletUrl ? (
 <img src={loginBgTabletUrl} alt="Tablet" className="size-full object-cover" />
 ) : (
 <span className="text-2xs text-muted-foreground text-center p-1">Padrão da Cidade</span>
 )}
 </div>
 </div>

 <input
 ref={tabletInputRef}
 type="file"
 accept="image/*"
 className="hidden"
 onChange={(e) => {
 const file = e.target.files?.[0];
 if (file) handleUpload(file, "login_tablet", setLoginBgTabletUrl);
 }}
 />

 <div className="flex items-center gap-1">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => tabletInputRef.current?.click()}
 disabled={isUploading.login_tablet}
 className="flex-1 rounded-lg text-2xs font-semibold h-11 min-h-11 sm:h-9 gap-1 cursor-pointer"
 >
 {isUploading.login_tablet ? (
 <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
 ) : (
 <Upload className="size-3" />
 )}
 <span>Tablet</span>
 </Button>
 {loginBgTabletUrl && (
 <Button
 type="button"
 variant="ghost"
 size="icon"
 onClick={() => setLoginBgTabletUrl(null)}
 className="size-11 rounded-lg text-destructive hover:bg-muted shrink-0"
 >
 <Trash2 className="size-4" />
 </Button>
 )}
 </div>
 </div>

 {/* Breakpoint 3: Mobile (9:16) */}
 <div className="p-3 rounded-lg bg-muted border border-border space-y-3 flex flex-col justify-between">
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground flex items-center gap-1">
 <Smartphone className="size-3.5 text-emerald-500" />
 <span>Mobile 9:16</span>
 </span>
 <span className="text-2xs font-mono text-muted-foreground">1080×1920</span>
 </div>
 <div className="relative rounded-lg overflow-hidden bg-background aspect-post-moment max-h-36 mx-auto flex items-center justify-center w-full">
 {loginBgMobileUrl ? (
 <img src={loginBgMobileUrl} alt="Mobile" className="size-full object-cover" />
 ) : (
 <span className="text-2xs text-muted-foreground text-center p-1">Padrão da Cidade</span>
 )}
 </div>
 </div>

 <input
 ref={mobileInputRef}
 type="file"
 accept="image/*"
 className="hidden"
 onChange={(e) => {
 const file = e.target.files?.[0];
 if (file) handleUpload(file, "login_mobile", setLoginBgMobileUrl);
 }}
 />

 <div className="flex items-center gap-1">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => mobileInputRef.current?.click()}
 disabled={isUploading.login_mobile}
 className="flex-1 rounded-lg text-2xs font-semibold h-11 min-h-11 sm:h-9 gap-1 cursor-pointer"
 >
 {isUploading.login_mobile ? (
 <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
 ) : (
 <Upload className="size-3" />
 )}
 <span>Mobile</span>
 </Button>
 {loginBgMobileUrl && (
 <Button
 type="button"
 variant="ghost"
 size="icon"
 onClick={() => setLoginBgMobileUrl(null)}
 className="size-11 rounded-lg text-destructive hover:bg-muted shrink-0"
 >
 <Trash2 className="size-4" />
 </Button>
 )}
 </div>
 </div>
 </div>
 </div>

 {/* 5. Canais Oficiais de Suporte & Atendimento */}
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center gap-3">
 <div className="size-9 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <Globe className="size-4" />
 </div>
 <div>
 <h2 className="text-sm font-bold text-foreground">Canais Oficiais de Suporte</h2>
 <p className="text-2xs text-muted-foreground">
 Exibidos na página pública /contato e nos rodapés institucionais da cidade.
 </p>
 </div>
 </div>

 <div className="space-y-3 pt-1">
 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center gap-2">
 <Mail className="size-3.5 text-muted-foreground" />
 <span>E-mail de Atendimento</span>
 </Label>
 <Input
 value={supportEmail}
 onChange={(e) => setSupportEmail(e.target.value)}
 placeholder="Ex: suporte@usewaesy.com"
 className="rounded-lg h-9 text-xs bg-background"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center gap-2">
 <Phone className="size-3.5 text-muted-foreground" />
 <span>WhatsApp Oficial de Suporte</span>
 </Label>
 <Input
 value={supportWhatsapp}
 onChange={(e) => setSupportWhatsapp(e.target.value)}
 placeholder="Ex: +55 (49) 99999-9999"
 className="rounded-lg h-9 text-xs bg-background"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center gap-2">
 <Clock className="size-3.5 text-muted-foreground" />
 <span>Horário de Atendimento</span>
 </Label>
 <Input
 value={supportHours}
 onChange={(e) => setSupportHours(e.target.value)}
 placeholder="Ex: Segunda a Sexta, das 08h às 18h"
 className="rounded-lg h-9 text-xs bg-background"
 />
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
 <div className="space-y-2">
 <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
 <Instagram className="size-3.5 text-primary" />
 <span>Instagram Oficial</span>
 </Label>
 <Input
 value={socialInstagram}
 onChange={(e) => setSocialInstagram(e.target.value)}
 placeholder="@waesy.app"
 className="rounded-lg h-9 text-xs bg-background"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
 <Linkedin className="size-3.5 text-info" />
 <span>LinkedIn Oficial</span>
 </Label>
 <Input
 value={socialLinkedin}
 onChange={(e) => setSocialLinkedin(e.target.value)}
 placeholder="https://linkedin.com/company/waesy"
 className="rounded-lg h-9 text-xs bg-background"
 />
 </div>
 </div>
 </div>
 </div>
 </div>

 {/* Coluna Direita: Truthful Live Preview Real (5 colunas) */}
 <div className="lg:col-span-5">
 <div className="sticky top-6 space-y-4">
 <div className="p-5 rounded-lg bg-card border border-border space-y-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className="size-8 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
 <Eye className="size-4" />
 </div>
 <div>
 <h3 className="text-sm font-bold text-foreground">Preview em Tempo Real</h3>
 <p className="text-2xs text-muted-foreground">Simulação fiel da interface</p>
 </div>
 </div>

 <Badge variant="secondary" className="text-2xs font-mono">
 Live Sync
 </Badge>
 </div>

 {/* Seletor de Modos de Visualização */}
 <Tabs
 value={previewTab}
 onValueChange={(v) => setPreviewTab(v as any)}
 className="w-full"
 >
 <TabsList className="w-full flex flex-nowrap overflow-x-auto no-scrollbar justify-start min-h-11 h-auto p-1 bg-muted border border-border rounded-lg gap-1">
 <TabsTrigger value="topbar" className="text-2xs rounded-md">
 Barra de Topo
 </TabsTrigger>
 <TabsTrigger value="login" className="text-2xs rounded-md">
 Tela de Login
 </TabsTrigger>
 <TabsTrigger value="browser" className="text-2xs rounded-md">
 Aba e Suporte
 </TabsTrigger>
 </TabsList>

 {/* ── Visualização 1: Barra de Topo Real ── */}
 <TabsContent value="topbar" className="pt-3 space-y-3">
 <div
 data-theme-style={themeStyle}
 style={{
 "--magic-accent-primary": accentColor,
 "--magic-accent-hover": secondaryColor,
 "--brand-primary": primaryColor,
 "--brand-secondary": secondaryColor,
 "--primary": accentColor,
 "--ring": accentColor,
 } as React.CSSProperties}
 className="rounded-lg border border-border bg-background overflow-hidden"
>
 {/* Header TopBar */}
 <div className="px-4 py-3 flex items-center justify-between gap-2">
 {/* Logo + Nome */}
 <div className="flex items-center gap-2 shrink-0">
 {showLogo && logoUrl ? (
 <img
 src={logoUrl}
 alt="Logo"
 className="h-6 max-w-24 object-contain"
 />
 ) : null}
 {(showName || !logoUrl) && (
 <span className="font-display font-black text-base tracking-tight text-foreground">
 {platformName || "Waesy"}
 </span>
 )}
 {!showLogo && !showName && (
 <span className="text-2xs text-muted-foreground italic">
 Identificador oculto
 </span>
 )}
 </div>

 {/* Busca Simulada */}
 <div className="hidden sm:flex flex-1 max-w-35 mx-1">
 <div className="w-full flex items-center gap-2 px-3 py-1 rounded-lg bg-muted border border-border text-2xs text-muted-foreground">
 <Search className="size-3" />
 <span>Buscar produtos...</span>
 </div>
 </div>

 {/* Ícones Canônicos */}
 <div className="flex items-center gap-1 shrink-0">
 <div className="size-7 rounded-lg bg-muted border border-border flex items-center justify-center text-muted-foreground">
 <ShoppingBag className="size-3.5" />
 </div>
 <div className="size-7 rounded-lg bg-muted border border-border flex items-center justify-center text-muted-foreground">
 <Bell className="size-3.5" />
 </div>
 <div className="size-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center text-2xs font-bold">
 {(platformName?.[0] || "W").toUpperCase()}
 </div>
 </div>
 </div>

 {/* Trilho de Chips */}
 {/* design-lint-ignore DL-30 reason:"Trilho horizontal de preview de navegacao com overflow nativo" expiry:"2027-12-31" */}
 <div className="px-3 py-2 bg-muted border-y border-border flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar text-2xs">
 <span className="px-2 py-1 rounded-md bg-background border border-border text-foreground font-medium shrink-0">
 Início
 </span>
 <span className="px-2 py-1 rounded-md bg-background border border-border text-foreground font-medium shrink-0">
 Ofertas
 </span>
 <span className="px-2 py-1 rounded-md bg-background border border-border text-foreground font-medium shrink-0">
 Gastronomia
 </span>
 <span className="px-2 py-1 rounded-md bg-background border border-border text-foreground font-medium shrink-0">
 Mercado
 </span>
 </div>

 <div className="p-3 text-2xs text-muted-foreground text-center bg-card">
 Visualização real da barra superior em todas as páginas públicas.
 </div>
 </div>
 </TabsContent>

 {/* ── Visualização 2: Tela de Login Real (Interativa com Breakpoints) ── */}
 <TabsContent value="login" className="pt-3 space-y-3">
 <div className="flex items-center justify-between pb-1">
 <span className="text-2xs font-bold text-muted-foreground uppercase tracking-wider">
 Breakpoint Simulado
 </span>
 <div className="flex items-center gap-1">
 <Button
 type="button"
 variant={loginBreakpoint === "desktop" ? "default" : "ghost"}
 size="sm"
 onClick={() => setLoginBreakpoint("desktop")}
 className="h-11 min-h-11 sm:h-8 px-3 text-2xs rounded-md"
 >
 Desktop
 </Button>
 <Button
 type="button"
 variant={loginBreakpoint === "tablet" ? "default" : "ghost"}
 size="sm"
 onClick={() => setLoginBreakpoint("tablet")}
 className="h-11 min-h-11 sm:h-8 px-3 text-2xs rounded-md"
 >
 Tablet
 </Button>
 <Button
 type="button"
 variant={loginBreakpoint === "mobile" ? "default" : "ghost"}
 size="sm"
 onClick={() => setLoginBreakpoint("mobile")}
 className="h-11 min-h-11 sm:h-8 px-3 text-2xs rounded-md"
 >
 Mobile
 </Button>
 </div>
 </div>

 {/* Canvas da Tela de Login */}
 <div
 className={`relative rounded-lg overflow-hidden border border-border bg-background mx-auto transition-colors duration-200 ${
 loginBreakpoint === "desktop"
 ? "aspect-video w-full grid grid-cols-2"
 : loginBreakpoint === "tablet"
 ? "aspect-banner-classic w-full grid grid-cols-2"
 : "aspect-post-moment max-h-80 w-44 flex flex-col justify-between p-3"
 }`}
 >
 {loginBreakpoint === "mobile" ? (
 <>
 <div className="flex items-center justify-between border-b border-border/50 pb-2">
 <span className="text-3xs font-bold text-foreground">{platformName || "WAESY"}</span>
 <span className="text-3xs font-mono text-muted-foreground">1/2</span>
 </div>
 <div className="space-y-2 my-auto">
 <p className="text-2xs font-bold text-foreground">Entrar</p>
 <div className="h-6 rounded-md bg-muted px-2 flex items-center text-3xs text-muted-foreground">
 E-mail ou usuário...
 </div>
 <div className="h-6 rounded-md bg-primary text-primary-foreground flex items-center justify-center text-3xs font-semibold">
 Prosseguir
 </div>
 </div>
 <div className="text-3xs text-muted-foreground text-center">Mobile Nativo</div>
 </>
 ) : (
 <>
 <div className="bg-background p-3 flex flex-col justify-between border-r border-border/50">
 <span className="text-3xs font-bold text-foreground">{platformName || "WAESY"}</span>
 <div className="space-y-2 my-auto">
 <p className="text-2xs font-bold text-foreground">Entrar</p>
 <div className="h-6 rounded-md bg-muted px-2 flex items-center justify-between text-3xs text-muted-foreground">
 <span>seu@email.com</span>
 <ArrowRight className="size-2.5 text-foreground" />
 </div>
 <div className="h-6 rounded-md bg-primary text-primary-foreground flex items-center justify-center text-3xs font-semibold">
 Prosseguir
 </div>
 </div>
 <span className="text-3xs text-muted-foreground">Login à Esquerda</span>
 </div>

 <div className="relative bg-muted overflow-hidden flex items-end p-2">
 {(loginBreakpoint === "desktop" ? loginBgDesktopUrl : loginBgTabletUrl || loginBgDesktopUrl) ? (
 <img
 src={(loginBreakpoint === "desktop" ? loginBgDesktopUrl : loginBgTabletUrl || loginBgDesktopUrl)!}
 alt="Painel Direito Login"
 className="absolute inset-0 size-full object-cover"
 />
 ) : (
 <span className="m-auto text-3xs text-muted-foreground text-center">
 Imagem Direita (envie foto)
 </span>
 )}
 </div>
 </>
 )}
 </div>
 </TabsContent>

 {/* ── Visualização 3: Aba do Navegador & Canais de Suporte ── */}
 <TabsContent value="browser" className="pt-3 space-y-4">
 {/* Mock da Aba do Navegador */}
 <div className="space-y-2">
 <p className="text-2xs font-bold text-muted-foreground uppercase tracking-wider">
 Aba do Navegador
 </p>
 <div className="flex items-center gap-2 bg-muted border border-border rounded-lg px-3 py-2 w-full">
 <div className="size-4 rounded overflow-hidden flex items-center justify-center bg-background shrink-0">
 {faviconUrl ? (
 <img src={faviconUrl} alt="favicon" className="size-full object-contain" />
 ) : (
 <Globe className="size-2.5 text-muted-foreground" />
 )}
 </div>
 <span className="text-xs text-foreground font-medium truncate flex-1">
 {platformName || "Waesy"} — Waesy
 </span>
 <span className="text-xs text-muted-foreground ml-1">×</span>
 </div>
 </div>

 {/* Card de Suporte & Rodapé */}
 <div className="space-y-2">
 <p className="text-2xs font-bold text-muted-foreground uppercase tracking-wider">
 Canais no Rodapé
 </p>
 <div className="p-4 rounded-lg bg-background border border-border space-y-3 text-xs">
 <div className="flex items-center gap-2 text-foreground font-semibold">
 <Phone className="size-3.5 text-emerald-500" />
 <span>{supportWhatsapp || "Não informado"}</span>
 </div>
 <div className="flex items-center gap-2 text-muted-foreground">
 <Mail className="size-3.5 text-info" />
 <span>{supportEmail || "Não informado"}</span>
 </div>
 <div className="flex items-center gap-2 text-muted-foreground">
 <Clock className="size-3.5 text-warning-strong" />
 <span>{supportHours || "Não informado"}</span>
 </div>
 {socialInstagram && (
 <div className="flex items-center gap-2 text-muted-foreground">
 <Instagram className="size-3.5 text-primary" />
 <span>{socialInstagram}</span>
 </div>
 )}
 </div>
 </div>
 </TabsContent>
 </Tabs>
 </div>
 </div>
 </div>
 </div>

 {/* ── Barra de Ação Flutuante Sticky (Salvar Alterações) ── */}
 <div className="fixed bottom-0 left-0 md:left-64 right-0 z-30 bg-background border-t border-border p-4 pb-safe">
 <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
 <div className="flex items-center gap-2">
 <span className="text-xs sm:text-sm font-semibold text-foreground">
 Configurações de Identidade Visual e CMS
 </span>
 {isDirty && (
 <span className="text-xs text-warning-strong font-medium hidden sm:inline">
 Alterações prontas
 </span>
 )}
 </div>

 <div className="flex items-center gap-2">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => router.invalidate()}
 disabled={isSubmitting}
 className="rounded-lg text-xs font-semibold h-11 min-h-11 px-4 cursor-pointer"
 >
 Descartar
 </Button>
 <Button
 type="button"
 onClick={handleSave}
 disabled={isSubmitting}
 className="rounded-lg text-xs font-bold h-11 min-h-11 px-6 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
 >
 {isSubmitting ? (
 <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
 ) : (
 <CheckCircle2 className="size-4" />
 )}
 <span>{isSubmitting ? "Propagando..." : "Salvar Alterações"}</span>
 </Button>
 </div>
 </div>
 </div>
 </div>
 );
}
