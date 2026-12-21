import React, { useState } from "react";
import { Inbox, LayoutTemplate, Mail, Settings, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CorporateEmailInboxPane } from "./CorporateEmailInboxPane";
import { CorporateEmailAutomationsPane } from "./CorporateEmailAutomationsPane";
import { CorporateEmailSettingsPane } from "./CorporateEmailSettingsPane";
import { EmailTemplatesAndCampaignsPane } from "./EmailTemplatesAndCampaignsPane";

export type CorporateEmailTab = "inbox" | "automations" | "templates" | "settings";

interface CorporateEmailWorkspaceProps {
  storeId?: string;
  initialTab?: CorporateEmailTab;
  initialThreadId?: string;
  initialCompose?: boolean;
  initialComposeSubject?: string;
  initialComposeBody?: string;
}

export function CorporateEmailWorkspace({
  storeId,
  initialTab = "inbox",
  initialThreadId,
  initialCompose,
  initialComposeSubject,
  initialComposeBody,
}: CorporateEmailWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<CorporateEmailTab>(initialTab);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const tabs: Array<{
    id: CorporateEmailTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: "inbox",
      label: "Caixa de Entrada",
      icon: Inbox,
      badge: counts.inboxUnread || undefined,
    },
    {
      id: "automations",
      label: "Automações",
      icon: SlidersHorizontal,
    },
    {
      id: "templates",
      label: "Templates",
      icon: LayoutTemplate,
    },
    {
      id: "settings",
      label: "Configurações",
      icon: Settings,
    },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-background overflow-hidden">
      <header className="px-4 py-2 border-b border-border bg-background flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Mail className="size-4" />
          </div>
          <h1 className="text-sm font-semibold text-foreground leading-tight">
            E-mail Corporativo
          </h1>
        </div>

        <nav
          aria-label="Seções do E-mail Corporativo"
          className="flex items-center gap-1 bg-muted/50 p-1 rounded-xl border border-border"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "h-9 sm:h-9 min-h-11 sm:min-h-9 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-background text-foreground border border-border"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{tab.label}</span>
                {Boolean(tab.badge) && (
                  <Badge variant="default" className="text-xs px-2 py-0 h-4">
                    {tab.badge}
                  </Badge>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {activeTab === "inbox" && (
        <CorporateEmailInboxPane
          storeId={storeId}
          initialThreadId={initialThreadId}
          initialCompose={initialCompose}
          initialComposeSubject={initialComposeSubject}
          initialComposeBody={initialComposeBody}
          onCountsChange={setCounts}
        />
      )}
      {activeTab === "automations" && (
        <CorporateEmailAutomationsPane storeId={storeId} />
      )}
      {activeTab === "templates" && (
        <EmailTemplatesAndCampaignsPane storeId={storeId} />
      )}
      {activeTab === "settings" && (
        <CorporateEmailSettingsPane storeId={storeId} />
      )}
    </div>
  );
}
