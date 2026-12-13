import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, CheckCircle2, Clock, FileText, UserCheck, Hash, AlertTriangle, ArrowLeft, Calendar, Lock, Download } from "lucide-react";

import { verifyDocumentPublic } from "@/services/contracts.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/datetime";
import { ContractAuditManifest } from "@/components/contracts/contract-audit-manifest";
import { downloadSignedContractPackagePdf } from "@/lib/contracts/contract-pdf-download";
import { formatContractStatusLabel } from "@/lib/contracts/contract-vault-rules";

export const Route = createFileRoute("/verify/document/$code")({
  head: ({ loaderData }: { loaderData?: { result: any; error: string | null } }) => ({
    meta: [
      {
        title: loaderData?.result?.title
          ? `Verificação: ${loaderData.result.title} | Waesy`
          : "Verificação de Documento | Waesy",
      },
    ],
  }),
  loader: async ({ params }): Promise<{ result: any; error: string | null }> => {
    try {
      const result = await verifyDocumentPublic({ data: params.code });
      return { result, error: null };
    } catch (err: any) {
      return { result: null, error: err?.message || "Documento não encontrado." };
    }
  },
  errorComponent: VerifyDocumentErrorComponent,
  component: DocumentVerificationPage,
});

function VerifyDocumentErrorComponent({ error, reset }: { error: any; reset: () => void }) {
  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full border border-destructive/30 bg-destructive/5 rounded-lg p-6 text-center space-y-4">
        <div className="size-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="size-6" />
        </div>
        <h1 className="text-lg font-bold text-foreground">Instabilidade na Verificação</h1>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {error?.message || "Ocorreu uma instabilidade ao validar o código deste documento."}
        </p>
        <div className="flex items-center justify-center gap-3 mt-2">
          <Button onClick={reset} size="sm" className="rounded-lg font-bold">
            Tentar Novamente
          </Button>
          <Button asChild variant="outline" size="sm" className="rounded-lg">
            <Link to="/">Voltar ao Início</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

const CATEGORY_LABELS: Record<string, string> = {
  tourism: "Contrato de Prestação de Serviços Turísticos",
  tourism_package: "Contrato de Prestação de Serviços Turísticos",
  real_estate_rental: "Contrato de Locação Imobiliária",
  real_estate_sale: "Contrato de Compra e Venda de Imóvel",
  vehicle_sale: "Contrato de Compra e Venda de Veículo",
  vehicle_consignation: "Autorização de Venda em Consignação",
  service_agreement: "Prestação de Serviços Profissionais",
  legal_retainer: "Honorários Advocatícios & Mandato",
  medical_aesthetic_consent: "Termo de Consentimento Livre e Esclarecido",
  employment: "Contrato de Trabalho / Parceria",
  general_deal: "Acordo / Transação Geral",
};

function DocumentVerificationPage() {
  const { result, error } = ((Route.useLoaderData?.() as any) || {});

  if (error || !result) {
    return (
      <div className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full border border-destructive/30 bg-destructive/5 rounded-lg p-6 text-center space-y-4">
          <div className="size-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
            <AlertTriangle className="size-6" />
          </div>
          <h1 className="text-lg font-bold text-foreground">Documento Não Reconhecido</h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            O código ou hash informado não corresponde a nenhum documento selado ou emitido na
            plataforma oficial e segura da Waesy.
          </p>
          <Button asChild variant="outline" size="sm" className="rounded-lg mt-2">
            <Link to="/">
              <ArrowLeft className="size-4 mr-2" />
              Voltar ao Início
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const sealed = result.sealedVersion;
  const signers = (sealed?.envelopes || []).map((env: any) => {
    const ev = Array.isArray(env.evidence) ? env.evidence[0] : env.evidence;
    const manifest = (ev?.evidence_manifest && typeof ev.evidence_manifest === "object"
      ? ev.evidence_manifest
      : {}) as Record<string, any>;
    return {
      name: env.signer_name || "Signatário",
      role: env.signer_role || "party",
      status: (env.status === "signed"
        ? "signed"
        : env.status === "viewed" || env.viewed_at
          ? "viewed"
          : "pending") as "signed" | "viewed" | "pending",
      viewedAt: env.viewed_at || null,
      signedAt: env.signed_at || null,
      authLevel: env.auth_level,
      ipAddress: ev?.ip_address || null,
      screenResolution: ev?.screen_resolution || null,
      timezone: ev?.timezone || null,
      geoLatitude: typeof ev?.geo_latitude === "number" ? ev.geo_latitude : null,
      geoLongitude: typeof ev?.geo_longitude === "number" ? ev.geo_longitude : null,
      facialBiometricsHash: ev?.facial_biometrics_hash || null,
      livenessVideoHash: manifest.liveness_video_hash || null,
      signatureImageUrl: manifest.signature_image || null,
    };
  });

  const handleDownloadPackage = () => {
    void downloadSignedContractPackagePdf({
      title: result.title || "Documento Oficial",
      categoryLabel: CATEGORY_LABELS[result.category] || result.category || "Contrato",
      statusLabel: formatContractStatusLabel(result.status),
      contentMarkdown: "",
      verificationCode: result.verificationCode || null,
      hashSha256: isAuthentic ? sealed?.hash_sha256 || null : null,
      sealedAt: isAuthentic ? sealed?.sealed_at || null : null,
      signers,
    });
  };
  const isFullySigned = result.isFullySigned === true;
  const isAuthentic = result.isAuthentic === true;
  const VerificationIcon = isFullySigned ? ShieldCheck : Clock;
  const verificationTitle = isFullySigned
    ? "Documento autêntico; assinaturas concluídas"
    : !isAuthentic
      ? "Verificação pendente; versão ainda não selada"
      : result.pendingReason === "legacy"
        ? "Registo autêntico; conclusão pendente de reconciliação"
        : result.pendingReason === "completion"
          ? "Registo autêntico; conclusão pendente"
          : "Registo autêntico; assinatura pendente";
  const verificationDescription = isFullySigned
    ? "O hash da versão selada foi validado e todas as assinaturas exigidas estão registadas no estado completed."
    : !isAuthentic
      ? "O registo foi localizado, mas ainda não há uma versão selada com hash válido. A verificação permanece pendente, não falhada."
      : result.pendingReason === "legacy"
        ? "O documento foi localizado com sucesso; a finalização aguarda confirmação com o servidor de assinaturas."
        : result.pendingReason === "completion"
          ? "As assinaturas estão registadas, mas a conclusão do contrato ainda não foi confirmada."
          : "O registo e a versão selada são autênticos; pelo menos uma assinatura continua pendente.";

  return (
    <div className="min-h-dvh bg-background text-foreground py-8 px-0 sm:px-4 md:px-0 flex flex-col justify-center items-center animate-in fade-in duration-200">
      <div className="max-w-3xl w-full space-y-6">
        {/* Estado de autenticidade e conclusão de assinaturas */}
        <div className="bg-card border border-border/80 rounded-lg p-6 md:p-8 space-y-4 shadow-2xs text-center">
          <div className="size-14 rounded-lg bg-muted text-primary flex items-center justify-center mx-auto border border-border/70">
            <VerificationIcon className="size-8" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              {verificationTitle}
            </h1>
            <p className="text-xs text-muted-foreground">
              {verificationDescription}
            </p>
          </div>
        </div>

        {/* Banner de Quitação Plena (Se Aplicável) */}
        {isAuthentic && result.isSettled && (
          <div className="bg-emerald-500/10 border-2 border-emerald-500/30 rounded-lg p-6 space-y-3 text-center sm:text-left flex flex-col sm:flex-row items-center gap-5 shadow-2xs">
            <div className="size-14 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
              <CheckCircle2 className="size-8" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                <h2 className="text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-300">
                  Termo de Quitação Plena
                </h2>
                <Badge className="bg-emerald-600 text-foreground font-mono text-xs">
                  OBRIGAÇÃO EXTINTA
                </Badge>
              </div>
              <p className="text-xs text-foreground/80 leading-relaxed">
                Todas as parcelas e contraprestações financeiras deste contrato foram integralmente liquidadas. O credor confere quitação plena, geral e irrevogável quanto ao valor contratado.
              </p>
              {result.dischargeIssuedAt && (
                <p className="text-2xs text-muted-foreground pt-1 flex items-center gap-2 justify-center sm:justify-start">
                  <Calendar className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  Data da Baixa de Quitação: {formatDate(result.dischargeIssuedAt)}
                </p>
              )}
              {result.dischargeHash && (
                <div className="pt-1">
                  <p className="text-2xs text-muted-foreground font-mono break-all bg-emerald-500/5 p-2 rounded-lg border border-emerald-500/20">
                    Hash SHA-256 da Quitação: {result.dischargeHash}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Protocolo Completo com SHA-256 e QR Code */}
        <ContractAuditManifest
          documentTitle={result.title}
          category={CATEGORY_LABELS[result.category] || result.category}
          verificationCode={result.verificationCode}
          hashSha256={isAuthentic ? sealed?.hash_sha256 : null}
          sealedAt={isAuthentic ? sealed?.sealed_at : null}
          signers={signers}
          isSettled={isAuthentic && result.isSettled}
          dischargeHash={result.dischargeHash}
          dischargeIssuedAt={result.dischargeIssuedAt}
        />

        {/* Ações Inferiores */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button asChild variant="outline" size="sm" className="rounded-lg text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-4">
            <Link to="/">
              <ArrowLeft className="size-4 mr-2" />
              Voltar ao Início
            </Link>
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadPackage}
              className="rounded-lg text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-4"
            >
              <Download className="size-4 mr-2" />
              Baixar PDF &amp; Manifesto
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="rounded-lg text-xs h-11 min-h-11 sm:h-9 sm:min-h-0 px-4"
            >
              <Download className="size-4 mr-2" />
              Imprimir Certificado
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
