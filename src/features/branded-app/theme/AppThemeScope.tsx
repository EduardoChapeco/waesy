/**
 * AppThemeScope.tsx — Escopo React de Tema do App Oficial (Root + Portal Container).
 * Garante que todos os Dialogs, Sheets e Popovers do tenant herdem exatamente as CSS vars do app,
 * sem vazar para o Studio e sem herdar cores da plataforma Waesy.
 */

import React, { createContext, useContext, useMemo, useState } from "react";
import type { AppThemeConfig } from "../model/app-document.schema";
import { resolveAppThemeTokens, type ResolvedAppTheme } from "./theme-engine";

interface AppThemeScopeContextValue {
  resolved: ResolvedAppTheme;
  portalContainer: HTMLElement | null;
}

const AppThemeScopeContext = createContext<AppThemeScopeContextValue | null>(null);

export function useAppThemeScope(): AppThemeScopeContextValue | null {
  return useContext(AppThemeScopeContext);
}

export function AppThemeScope({
  theme,
  className,
  children,
}: {
  theme: AppThemeConfig;
  className?: string;
  children: React.ReactNode;
}) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const resolved = useMemo(() => resolveAppThemeTokens(theme), [theme]);
  const ctxValue = useMemo(() => ({ resolved, portalContainer }), [resolved, portalContainer]);

  return (
    <AppThemeScopeContext.Provider value={ctxValue}>
      <div
        {...resolved.dataAttributes}
        style={resolved.cssVars as React.CSSProperties}
        className={className}
      >
        {children}
        <div
          ref={setPortalContainer}
          data-app-portal-root="true"
          className="relative z-50"
        />
      </div>
    </AppThemeScopeContext.Provider>
  );
}
