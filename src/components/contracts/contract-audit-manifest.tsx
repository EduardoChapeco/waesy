import React from "react";
import { ShieldCheck, Lock, Hash, Clock, CheckCircle2, ExternalLink, QrCode, FileCheck2, Camera, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/datetime";
import { getSignerRoleLabel } from "@/lib/contracts/signer-roles";
import { generateQrCodeDataUri } from "@/lib/qr-code";

export interface ManifestSignerInfo {
  name: string;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  role: string;
  status: "pending" | "viewed" | "signed";
  viewedAt?: string | null;
  signedAt?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  geoLatitude?: number | null;
  geoLongitude?: number | null;
  screenResolution?: string | null;
  timezone?: string | null;
  signatureImageUrl?: string | null;
  facialBiometricsHash?: string | null;
  livenessVideoHash?: string | null;
  livenessVideoUrl?: string | null;
  authLevel?: string;
}

interface ContractAuditManifestProps {
  documentTitle: string;
  category: string;
  verificationCode: string;
  hashSha256?: string | null;
  sealedAt?: string | null;
  signers: ManifestSignerInfo[];
  observers?: Array<{ name: string; email: string; role?: string }>;
  appOrigin?: string;
  className?: string;
  isSettled?: boolean;
  dischargeHash?: string | null;
  dischargeIssuedAt?: string | null;
}

export function ContractAuditManifest({
  documentTitle,
  category,
  verificationCode,
  hashSha256,
  sealedAt,
  signers,
  observers = [],
  appOrigin = "https://waesy.com",
  className = "",
  isSettled = false,
  dischargeHash,
  dischargeIssuedAt,
}: ContractAuditManifestProps) {
  const verifyUrl = `${appOrigin}/verify/document/${verificationCode}`;
  const qrImageUrl = generateQrCodeDataUri(verifyUrl);

  return (
    <div
      id="contract-audit-manifest-sheet"
      className={`waesy-cert-frame w-full bg-card text-card-foreground rounded-lg p-6 sm:p-8 space-y-6 print:border-none print:shadow-none ${className}`}
    >
      {/* Cabeçalho Oficial Holográfico do Certificado */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-border/70">
        <div className="flex items-center gap-4">
          <div className="waesy-holo-seal size-14 rounded-full text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="size-7" />
          </div>
          <div>
            <p className="text-2xs font-mono font-bold uppercase tracking-widest text-primary">
              Certificado Digital · MP 2.200-2/2001 &amp; Lei 14.063/2020
            </p>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
              Protocolo Holográfico de Assinatura e Auditoria
            </h2>
            <p className="text-xs text-muted-foreground">
              Registro Criptográfico Imutável emitido pela Infraestrutura Waesy
            </p>
          </div>
        </div>

        <Badge variant="outline" className="waesy-holo-seal text-2xs font-mono text-foreground px-3 py-1">
          AUTÊNTICO · SHA-256
        </Badge>
      </div>

      {/* Selo e Certificado Oficial de Quitação (Se Aplicável) */}
      {isSettled && (
        <div className="p-4 sm:p-5 rounded-lg bg-emerald-500/10 border-2 border-emerald-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-bold text-sm text-emerald-800 dark:text-emerald-300">
                Termo de Quitação e Extinção de Obrigações Financeiras
              </span>
            </div>
            <Badge className="bg-emerald-600 text-foreground font-mono text-2xs px-2 py-1">
              QUITADO · SEM PENDÊNCIAS
            </Badge>
          </div>
          <p className="text-xs text-foreground/80 leading-relaxed">
            Certificamos que as obrigações financeiras pactuadas neste instrumento foram integralmente adimplidas, conferindo-se quitação plena, geral, irrevogável e irretratável.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-2xs pt-1">
            {dischargeIssuedAt && (
              <p className="text-muted-foreground">
                <strong>Data de Liquidação:</strong> {formatDate(dischargeIssuedAt)}
              </p>
            )}
            {dischargeHash && (
              <p className="text-muted-foreground font-mono break-all" title={dischargeHash}>
                <strong>Hash de Quitação:</strong> {dischargeHash}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Metadados de Autenticidade & Hash SHA-256 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-muted/30 p-4 rounded-lg border border-border/60">
        <div className="space-y-2 min-w-0">
          <p className="text-muted-foreground font-medium">Documento:</p>
          <p className="font-semibold text-foreground text-sm break-words">{documentTitle}</p>
          <p className="text-2xs text-muted-foreground break-words">
            Código Verificador: <span className="font-mono font-bold text-foreground">{verificationCode}</span>
          </p>
        </div>

        <div className="space-y-2 min-w-0">
          <p className="text-muted-foreground font-medium flex items-center gap-2">
            <Hash className="size-3.5 text-primary" />
            Hash Criptográfico do Arquivo (SHA-256):
          </p>
          <p className="font-mono text-2xs break-all bg-background/80 p-2 rounded-lg border border-border/60 text-foreground select-all">
            {hashSha256 || "Hash ainda não disponível"}
          </p>
          {sealedAt && (
            <p className="text-2xs text-muted-foreground flex items-center gap-1">
              <Clock className="size-3" />
              Carimbo de Tempo: {formatDate(sealedAt)} (UTC-3)
            </p>
          )}
        </div>
      </div>

      {/* Tabela Forense de Signatários & Evidências */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <FileCheck2 className="size-4 text-primary" />
          Trilha de Auditoria e Signatários (Audit Trail)
        </h3>

        <div className="space-y-3">
          {signers.map((signer, idx) => {
            const isSigned = signer.status === "signed";
            return (
              <div
                key={idx}
                className="p-4 rounded-lg border border-border/70 bg-card hover:bg-muted/20 transition-colors duration-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground text-sm break-words">{signer.name}</span>
                    <Badge
                      variant={isSigned ? "default" : signer.status === "viewed" ? "outline" : "secondary"}
                      className="text-2xs h-5"
                    >
                      {isSigned ? "Assinado" : signer.status === "viewed" ? "Visualizado" : "Pendente"}
                    </Badge>
                    <span className="text-2xs text-muted-foreground">
                      ({getSignerRoleLabel(signer.role)})
                    </span>
                  </div>

                  <p className="text-muted-foreground text-2xs">
                    {signer.document ? `CPF/Doc: ${signer.document} · ` : ""}
                    {signer.email || signer.phone || "Contato verificado"}
                    {!isSigned && signer.viewedAt ? ` · Aberto em ${formatDate(signer.viewedAt)}` : ""}
                  </p>

                  {isSigned && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground pt-1">
                      {signer.signedAt && (
                        <span>Data/Hora: {formatDate(signer.signedAt)}</span>
                      )}
                      {signer.ipAddress && (
                        <span className="font-mono">IP: {signer.ipAddress}</span>
                      )}
                      {signer.geoLatitude != null && signer.geoLongitude != null && (
                        <span className="font-mono">
                          GPS: {signer.geoLatitude.toFixed(4)}, {signer.geoLongitude.toFixed(4)}
                        </span>
                      )}
                      {signer.screenResolution && (
                        <span className="font-mono">Tela: {signer.screenResolution}</span>
                      )}
                      {signer.livenessVideoHash && (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                          <Camera className="size-3" />
                          Vídeo 3D Selado ({signer.livenessVideoHash.slice(0, 12)}…)
                        </span>
                      )}
                      {signer.facialBiometricsHash && !signer.livenessVideoHash && (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Camera className="size-3" />
                          Biometria Facial Verificada
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Exibição da Assinatura Gráfica */}
                {isSigned && signer.signatureImageUrl && (
                  <div className="shrink-0 bg-card p-2 rounded-lg border border-border/60">
                    <img
                      src={signer.signatureImageUrl}
                      alt={`Assinatura de ${signer.name}`}
                      className="h-9 max-w-35 object-contain"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Lista de Observadores (Se houver) */}
      {observers.length > 0 && (
        <div className="space-y-2 pt-2">
          <h4 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground">
            Observadores Notificados (Cópia da Auditoria)
          </h4>
          <div className="flex flex-wrap gap-2">
            {observers.map((obs, i) => (
              <Badge key={i} variant="outline" className="text-2xs py-1 px-3">
                {obs.name} ({obs.email})
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Bloco de Verificação Universal com QR Code */}
      <div className="p-4 sm:p-5 rounded-lg bg-muted/40 border border-border/70 flex flex-col sm:flex-row items-center justify-between gap-5">
        <div className="space-y-2 text-left max-w-md min-w-0">
          <div className="flex items-center gap-2 font-bold text-foreground text-sm">
            <QrCode className="size-4 text-primary shrink-0" />
            Validação Pública Instantânea
          </div>
          <p className="text-2xs text-muted-foreground leading-relaxed">
            Aponte a câmera do seu celular para o QR Code ao lado ou acesse o endereço abaixo para consultar a integridade do arquivo e o certificado digital original.
          </p>
          <a
            href={verifyUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 text-xs font-semibold text-primary hover:underline pt-1 break-all"
          >
            {verifyUrl}
            <ExternalLink className="size-3 shrink-0" />
          </a>
        </div>

        <div className="shrink-0 bg-card p-3 rounded-lg border border-border/80 shadow-2xs">
          <img
            src={qrImageUrl}
            alt="QR Code para validação pública do contrato"
            className="size-24 object-contain"
          />
        </div>
      </div>

      {/* Rodapé Legal & Fundamentação Jurídica */}
      <div className="border-t border-border/50 pt-4 text-2xs text-muted-foreground space-y-1 leading-normal">
        <p>
          <strong>Nota jurídica:</strong> A eficácia do documento depende do método de assinatura, da integridade da versão e dos requisitos legais aplicáveis.
        </p>
        <p>
          {hashSha256
            ? "O hash SHA-256 apresentado permite comparar a integridade da versão selada consultada."
            : "A integridade da versão ainda não pode ser confirmada por hash SHA-256."}
        </p>
      </div>
    </div>
  );
}
