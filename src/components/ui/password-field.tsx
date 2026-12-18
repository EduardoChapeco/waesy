import * as React from "react";
import { forwardRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input, type InputProps } from "./input";
import { cn } from "@/lib/utils";

export interface PasswordFieldProps extends Omit<InputProps, "type"> {
  defaultVisible?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
}

/**
 * PasswordField
 * Primitivo canônico Apple HIG para senhas, PINs e chaves secretas.
 * - Alternância acessível de visibilidade (olho) com alvo tátil de 44x44px.
 * - Preserva `autoComplete` e anel `:focus-visible:ring-2`.
 */
export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  (
    {
      className,
      defaultVisible = false,
      onVisibilityChange,
      disabled,
      ...props
    },
    ref
  ) => {
    const [visible, setVisible] = useState(defaultVisible);

    const handleToggle = () => {
      const next = !visible;
      setVisible(next);
      onVisibilityChange?.(next);
    };

    return (
      <div className="relative flex w-full items-center">
        <Input
          ref={ref}
          type={visible ? "text" : "password"}
          disabled={disabled}
          className={cn("pr-12", className)}
          {...props}
        />
        <button
          type="button"
          onClick={handleToggle}
          disabled={disabled}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={visible}
          className={cn(
            "absolute right-0 top-1/2 -translate-y-1/2 flex h-11 w-11 min-h-11 items-center justify-center rounded-r-lg",
            "text-muted-foreground transition-colors hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
            "disabled:pointer-events-none disabled:opacity-50"
          )}
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  }
);

PasswordField.displayName = "PasswordField";
