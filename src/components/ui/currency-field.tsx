import React, { useState, useEffect, forwardRef } from "react";
import { Input } from "./input";
import { cn } from "@/lib/utils";
import { formatCentsToBRL, parseBRLToCents, parseReaisToCents } from "@/lib/money";

export interface CurrencyFieldProps
 extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
 value?: number | null; // Valor em centavos inteiros (ex: 80000 = R$ 800,00)
 onChange?: (value: number | undefined) => void;
 currencySymbol?: string | null;
 allowZero?: boolean;
 entryMode?: "progressive" | "free";
 onEnter?: () => void;
 compact?: boolean;
}

/**
 * CurrencyField
 * Componente canônico de entrada monetária em BRL (Real Brasileiro).
 * - Digitação 100% livre com máscara progressiva em tempo real.
 * - Suporte a colar valores (ex: "R$ 1.500,00", "1500.50", "1500,50").
 * - Armazena e emite o valor sempre como número inteiro em centavos.
 * - Suporta modo compacto para tabelas e matrizes de preços.
 */
export const CurrencyField = forwardRef<HTMLInputElement, CurrencyFieldProps>(
 (
 {
 className,
 value,
 onChange,
 currencySymbol = "R$",
 allowZero = true,
 entryMode = "progressive",
 onEnter,
 compact = false,
 onBlur,
 onFocus,
 onKeyDown,
 placeholder = "0,00",
 ...props
 },
 ref
 ) => {
 const [displayValue, setDisplayValue] = useState("");
 const [isFocused, setIsFocused] = useState(false);

 // Sincroniza o valor externo (centavos) para a máscara visual
 useEffect(() => {
 if (entryMode === "free" && isFocused) return;
 if (value === undefined || value === null || isNaN(value)) {
 setDisplayValue("");
 } else if (value === 0) {
 setDisplayValue(allowZero ? "0,00" : "");
 } else {
 setDisplayValue(formatCentsToBRL(value));
 }
 }, [value, allowZero, entryMode, isFocused]);

 const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
 setIsFocused(true);
 onFocus?.(e);
 };

 const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
 setIsFocused(false);
 if (entryMode === "free") {
 const trimmed = displayValue.trim();
 if (!trimmed) {
 setDisplayValue(allowZero ? "0,00" : "");
 onChange?.(allowZero ? 0 : undefined);
 } else {
 const cents = parseReaisToCents(trimmed);
 if (cents === null) {
 setDisplayValue(value ? formatCentsToBRL(value) : allowZero ? "0,00" : "");
 } else {
 setDisplayValue(cents === 0 && !allowZero ? "" : formatCentsToBRL(cents));
 onChange?.(cents === 0 && !allowZero ? undefined : cents);
 }
 }
 }
 onBlur?.(e);
 };

 const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
 const rawInput = e.target.value;

 if (entryMode === "free") {
 const cleaned = rawInput.replace(/[^0-9.,]/g, "");
 setDisplayValue(cleaned);
 if (!cleaned.trim()) {
 onChange?.(allowZero ? 0 : undefined);
 return;
 }
 const cents = parseReaisToCents(cleaned);
 if (cents !== null) {
 onChange?.(cents === 0 && !allowZero ? undefined : cents);
 }
 return;
 }

 // Extrai apenas os dígitos numéricos (modo progressivo)
 const rawDigits = rawInput.replace(/\D/g, "");

 if (!rawDigits) {
 setDisplayValue("");
 onChange?.(allowZero ? 0 : undefined);
 return;
 }

 const cents = parseInt(rawDigits, 10);
 if (isNaN(cents)) {
 setDisplayValue("");
 onChange?.(allowZero ? 0 : undefined);
 return;
 }

 if (cents === 0) {
 setDisplayValue("0,00");
 onChange?.(0);
 return;
 }

 const formatted = formatCentsToBRL(cents);
 setDisplayValue(formatted);
 onChange?.(cents);
 };

 const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
 const pasted = e.clipboardData?.getData("text") || "";
 if (!pasted) return;
 if (/[.,]/.test(pasted)) {
 e.preventDefault();
 const parsedCents = parseBRLToCents(pasted);
 if (parsedCents === 0 && !allowZero) {
 setDisplayValue("");
 onChange?.(undefined);
 return;
 }
 setDisplayValue(formatCentsToBRL(parsedCents));
 onChange?.(parsedCents);
 }
 };

 const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
 if (e.key === "Enter" && onEnter) {
 e.preventDefault();
 onEnter();
 }
 onKeyDown?.(e);
 };

 if (currencySymbol === null || currencySymbol === "") {
 return (
 <Input
 ref={ref}
 type="text"
 inputMode={entryMode === "free" ? "decimal" : "numeric"}
 placeholder={placeholder}
 className={cn(
 "font-mono font-semibold",
 compact && "h-8 px-2 text-right text-xs",
 className
 )}
 value={displayValue}
 onChange={handleChange}
 onPaste={handlePaste}
 onKeyDown={handleKeyDown}
 onBlur={handleBlur}
 onFocus={handleFocus}
 {...props}
 />
 );
 }

 return (
 <div className={cn("relative flex items-center", compact && "w-full")}>
 <span
 className={cn(
 "absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground pointer-events-none select-none",
 compact && "left-2 text-2xs"
 )}
 >
 {currencySymbol}
 </span>
 <Input
 ref={ref}
 type="text"
 inputMode={entryMode === "free" ? "decimal" : "numeric"}
 placeholder={placeholder}
 className={cn(
 "pl-9 font-mono font-semibold",
 compact && "h-8 pl-7 pr-2 text-right text-xs",
 className
 )}
 value={displayValue}
 onChange={handleChange}
 onPaste={handlePaste}
 onKeyDown={handleKeyDown}
 onBlur={handleBlur}
 onFocus={handleFocus}
 {...props}
 />
 </div>
 );
 }
);

CurrencyField.displayName = "CurrencyField";
