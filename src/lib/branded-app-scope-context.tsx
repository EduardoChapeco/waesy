import React, { createContext, useContext } from "react";

export interface BrandedAppScopeContextValue {
  isBrandedApp: boolean;
  storeId: string | null;
  storeSlug: string | null;
  onInspectProduct?: (product: any) => void;
  onInspectClassified?: (classified: any) => void;
  onInspectEvent?: (eventItem: any) => void;
  onInspectJob?: (job: any) => void;
  onOpenPortalModule?: (moduleKey: string) => void;
  onOpenCatalog?: (categoryId?: string | null) => void;
  onOpenDirectChat?: () => void;
  onBookService?: (service: any) => void;
  onNavigateTab?: (tabId: string) => void;
}

const DEFAULT_BRANDED_APP_SCOPE: BrandedAppScopeContextValue = {
  isBrandedApp: false,
  storeId: null,
  storeSlug: null,
};

const BrandedAppScopeContext = createContext<BrandedAppScopeContextValue>(
  DEFAULT_BRANDED_APP_SCOPE,
);

export function BrandedAppScopeProvider({
  value,
  children,
}: {
  value: BrandedAppScopeContextValue;
  children: React.ReactNode;
}) {
  return (
    <BrandedAppScopeContext.Provider value={value}>
      {children}
    </BrandedAppScopeContext.Provider>
  );
}

export function useBrandedAppScope(): BrandedAppScopeContextValue {
  return useContext(BrandedAppScopeContext);
}
