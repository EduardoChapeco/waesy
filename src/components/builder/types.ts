/**
 * @fileoverview Tipos e definições de componentes para o Omni-Builder (Waesy BigTech).
 * Schemas e DTOs canônicos residem em @/types/omni-builder.
 */

import React from "react";
import type { SiteBlockCategory, OmniBlockStyling, BlockCapabilities, BlockDataBinding } from "@/types/omni-builder";

export * from "@/types/omni-builder";

export interface SiteBuilderBlockDefinition<T = any> {
  id: string;
  version?: string;
  name: string;
  category: SiteBlockCategory;
  description: string;
  capabilities?: BlockCapabilities | Array<"responsive" | "cms" | "motion" | "media" | "form" | "commerce">;
  supportsDataBinding?: boolean;
  sourceOfTruth?: "waesy" | "external";
  component: React.ComponentType<{
    id: string;
    data: T;
    styling?: OmniBlockStyling;
    className?: string;
    isEditing?: boolean;
    products?: any[];
    categories?: any[];
    collections?: any[];
    storeData?: any;
    newsArticles?: any[];
    sponsors?: any[];
    resolvedReviews?: any[];
    classifieds?: any[];
    posts?: any[];
    flyers?: any[];
    events?: any[];
    jobs?: any[];
    stores?: any[];
    banners?: any[];
    hotpages?: any[];
    navigationMenus?: any[];
    cmsCollections?: any[];
    cmsItems?: any[];
    activeCmsCollection?: any;
    activeSubstate?: string;
    onUpdateInlineText?: (fieldPath: string, newValue: string) => void;
  }>;
  defaultProps: T;
  defaultStyling?: OmniBlockStyling;
  dataRequirements?: Partial<BlockDataBinding>;
  editorConfig?: Record<string, any>;
}
