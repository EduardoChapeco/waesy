import { useRef, useState } from "react";
import { toast } from "sonner";
import { lookupCep, lookupCnpj } from "@/services/public-apis.functions";
import { cleanDocument, validateCnpjMod11 } from "@/lib/document-validator";
import {
  isCompleteValidCnpj,
  normalizeCepAutofillResult,
  normalizeCnpjAutofillResult,
  type DetectedCnaeInfo,
  type NormalizedCepAutofill,
  type NormalizedCnpjAutofill,
} from "@/lib/onboarding/company-autofill";

export interface UseCompanyAutofillOptions {
  onCnpjSuccess: (data: NormalizedCnpjAutofill) => void;
  onCepSuccess: (data: NormalizedCepAutofill) => void;
}

export function useCompanyAutofill({ onCnpjSuccess, onCepSuccess }: UseCompanyAutofillOptions) {
  const [isSearchingCnpj, setIsSearchingCnpj] = useState(false);
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [detectedCnae, setDetectedCnae] = useState<DetectedCnaeInfo | null>(null);
  const [cnpjError, setCnpjError] = useState<string | null>(null);
  const [cepError, setCepError] = useState<string | null>(null);

  const lastQueriedCnpjRef = useRef<string>("");
  const lastQueriedCepRef = useRef<string>("");

  const triggerCnpjLookup = async (rawCnpj: string) => {
    const clean = cleanDocument(rawCnpj);
    if (clean.length !== 14) {
      const msg = "Informe um CNPJ de 14 dígitos.";
      setCnpjError(msg);
      toast.error(msg);
      return null;
    }
    if (!validateCnpjMod11(clean)) {
      const msg = "CNPJ inválido. Verifique os dígitos.";
      setCnpjError(msg);
      toast.error(msg);
      return null;
    }

    lastQueriedCnpjRef.current = clean;
    setCnpjError(null);
    setIsSearchingCnpj(true);
    try {
      const res = await lookupCnpj({ data: { cnpj: clean } });
      const normalized = normalizeCnpjAutofillResult(res);
      if (normalized.cnae) {
        setDetectedCnae(normalized.cnae);
      }
      onCnpjSuccess(normalized);
      toast.success("Dados da empresa importados da Receita Federal.");
      return normalized;
    } catch (err: any) {
      const msg = err?.message || "Erro ao consultar CNPJ.";
      setCnpjError(msg);
      toast.error(msg);
      return null;
    } finally {
      setIsSearchingCnpj(false);
    }
  };

  const triggerCepLookup = async (rawCep: string) => {
    const clean = rawCep.replace(/\D/g, "");
    if (clean.length !== 8) {
      const msg = "Informe um CEP válido de 8 dígitos.";
      setCepError(msg);
      toast.error(msg);
      return null;
    }

    lastQueriedCepRef.current = clean;
    setCepError(null);
    setIsSearchingCep(true);
    try {
      const res = await lookupCep({ data: { cep: clean } });
      const normalized = normalizeCepAutofillResult(res, clean);
      onCepSuccess(normalized);
      toast.success("Endereço localizado via CEP.");
      return normalized;
    } catch (err: any) {
      const msg = err?.message || "Não foi possível localizar o CEP.";
      setCepError(msg);
      toast.error(msg);
      return null;
    } finally {
      setIsSearchingCep(false);
    }
  };

  const maybeAutoLookupCnpj = (formattedValue: string) => {
    setCnpjError(null);
    const clean = cleanDocument(formattedValue);
    if (clean.length === 14) {
      if (!isCompleteValidCnpj(formattedValue)) {
        setCnpjError("CNPJ inválido. Verifique os dígitos.");
        return;
      }
      if (lastQueriedCnpjRef.current !== clean && !isSearchingCnpj) {
        void triggerCnpjLookup(formattedValue);
      }
    }
  };

  const maybeAutoLookupCep = (formattedValue: string) => {
    setCepError(null);
    const clean = formattedValue.replace(/\D/g, "");
    if (clean.length === 8 && lastQueriedCepRef.current !== clean && !isSearchingCep) {
      void triggerCepLookup(formattedValue);
    }
  };

  return {
    isSearchingCnpj,
    isSearchingCep,
    detectedCnae,
    setDetectedCnae,
    cnpjError,
    cepError,
    triggerCnpjLookup,
    triggerCepLookup,
    maybeAutoLookupCnpj,
    maybeAutoLookupCep,
  };
}
