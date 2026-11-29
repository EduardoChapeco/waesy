import { cn } from "@/lib/utils";
import type { BrandedAppTemplateId } from "@/types/branded-app";

export interface BrandedAppTemplateOption {
  id: BrandedAppTemplateId;
  label: string;
  tag: string;
}

export const BRANDED_APP_TEMPLATE_OPTIONS: BrandedAppTemplateOption[] = [
  {
    id: "tourism_cvc",
    label: "Turismo & Viagens",
    tag: "CVC / Decolar",
  },
  {
    id: "delivery_ifood",
    label: "Delivery & Cardápio",
    tag: "iFood",
  },
  {
    id: "events_sympla",
    label: "Eventos & Ingressos",
    tag: "Sympla",
  },
  {
    id: "services_agenda",
    label: "Serviços & Agenda",
    tag: "Booking",
  },
  {
    id: "ecommerce_retail",
    label: "Loja & Varejo",
    tag: "E-commerce",
  },
  {
    id: "standard_catalog",
    label: "Catálogo Digital",
    tag: "Universal",
  },
];

export function TemplateWireframePreview({
  id,
  selected,
}: {
  id: BrandedAppTemplateId;
  selected: boolean;
}) {
  const accentBar = selected ? "bg-primary/35" : "bg-foreground/20";
  const softBlock = selected ? "bg-primary/15" : "bg-muted";

  if (id === "tourism_cvc") {
    return (
      <div aria-hidden="true" className="rounded-lg bg-muted/40 p-2 space-y-2">
        <div className="flex items-center gap-1">
          <div className={cn("h-5 flex-1 rounded", accentBar)} />
          <div className={cn("h-5 flex-1 rounded", softBlock)} />
          <div className={cn("h-5 flex-1 rounded", softBlock)} />
          <div className={cn("h-5 flex-1 rounded", softBlock)} />
        </div>
        <div className="rounded bg-background/90 p-1 flex items-center justify-between gap-1">
          <div className="h-2 w-16 rounded bg-foreground/20" />
          <div className={cn("h-3 w-8 rounded", accentBar)} />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div className="rounded bg-background/90 p-1 space-y-1">
            <div className={cn("h-6 w-full rounded", softBlock)} />
            <div className="h-2 w-10 rounded bg-foreground/20" />
          </div>
          <div className="rounded bg-background/90 p-1 space-y-1">
            <div className={cn("h-6 w-full rounded", softBlock)} />
            <div className="h-2 w-10 rounded bg-foreground/20" />
          </div>
        </div>
      </div>
    );
  }

  if (id === "delivery_ifood") {
    return (
      <div aria-hidden="true" className="rounded-lg bg-muted/40 p-2 space-y-2">
        <div className={cn("h-5 w-full rounded", accentBar)} />
        <div className="flex items-center gap-1">
          <div className={cn("h-3 w-10 rounded-full", accentBar)} />
          <div className={cn("h-3 w-10 rounded-full", softBlock)} />
          <div className={cn("h-3 w-10 rounded-full", softBlock)} />
        </div>
        <div className="space-y-1">
          <div className="rounded bg-background/90 p-1 flex items-center justify-between gap-2">
            <div className="space-y-1 flex-1">
              <div className="h-2 w-14 rounded bg-foreground/25" />
              <div className="h-2 w-8 rounded bg-primary/40" />
            </div>
            <div className={cn("size-6 rounded shrink-0", softBlock)} />
          </div>
          <div className="rounded bg-background/90 p-1 flex items-center justify-between gap-2">
            <div className="space-y-1 flex-1">
              <div className="h-2 w-12 rounded bg-foreground/25" />
              <div className="h-2 w-8 rounded bg-primary/40" />
            </div>
            <div className={cn("size-6 rounded shrink-0", softBlock)} />
          </div>
        </div>
      </div>
    );
  }

  if (id === "events_sympla") {
    return (
      <div aria-hidden="true" className="rounded-lg bg-muted/40 p-2 space-y-2">
        <div className={cn("h-9 w-full rounded p-1 flex items-end justify-between", accentBar)}>
          <div className="h-3 w-8 rounded bg-background/90" />
          <div className="h-3 w-12 rounded bg-background/80" />
        </div>
        <div className="rounded bg-background/90 p-1 flex items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="h-2 w-14 rounded bg-foreground/25" />
            <div className="h-2 w-10 rounded bg-foreground/15" />
          </div>
          <div className={cn("h-4 w-10 rounded", accentBar)} />
        </div>
      </div>
    );
  }

  if (id === "services_agenda") {
    return (
      <div aria-hidden="true" className="rounded-lg bg-muted/40 p-2 space-y-2">
        <div className="flex items-center gap-1">
          <div className={cn("h-4 flex-1 rounded", accentBar)} />
          <div className={cn("h-4 flex-1 rounded", softBlock)} />
          <div className={cn("h-4 flex-1 rounded", softBlock)} />
        </div>
        <div className="space-y-1">
          <div className="rounded bg-background/90 p-1 flex items-center justify-between gap-2">
            <div className="h-2 w-16 rounded bg-foreground/25" />
            <div className={cn("h-4 w-10 rounded", accentBar)} />
          </div>
          <div className="rounded bg-background/90 p-1 flex items-center justify-between gap-2">
            <div className="h-2 w-14 rounded bg-foreground/25" />
            <div className={cn("h-4 w-10 rounded", softBlock)} />
          </div>
        </div>
      </div>
    );
  }

  if (id === "ecommerce_retail") {
    return (
      <div aria-hidden="true" className="rounded-lg bg-muted/40 p-2 space-y-2">
        <div className="h-4 w-full rounded bg-background/90" />
        <div className="grid grid-cols-2 gap-1">
          <div className="rounded bg-background/90 p-1 space-y-1">
            <div className={cn("h-7 w-full rounded", softBlock)} />
            <div className={cn("h-2 w-8 rounded", accentBar)} />
          </div>
          <div className="rounded bg-background/90 p-1 space-y-1">
            <div className={cn("h-7 w-full rounded", softBlock)} />
            <div className={cn("h-2 w-8 rounded", accentBar)} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="rounded-lg bg-muted/40 p-2 space-y-2">
      <div className="flex items-center gap-1">
        <div className={cn("h-3 w-12 rounded-full", accentBar)} />
        <div className={cn("h-3 w-12 rounded-full", softBlock)} />
      </div>
      <div className="grid grid-cols-2 gap-1">
        <div className="rounded bg-background/90 p-1 space-y-1">
          <div className={cn("h-7 w-full rounded", softBlock)} />
          <div className="h-2 w-10 rounded bg-foreground/20" />
        </div>
        <div className="rounded bg-background/90 p-1 space-y-1">
          <div className={cn("h-7 w-full rounded", softBlock)} />
          <div className="h-2 w-10 rounded bg-foreground/20" />
        </div>
      </div>
    </div>
  );
}
