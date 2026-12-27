import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { NicheKanbanCardData } from "@/components/workspace/kanban/niche-kanban-board";

interface CrmLeadsCalendarViewProps {
  leads: NicheKanbanCardData[];
  search?: string;
  onSelectLead: (lead: NicheKanbanCardData) => void;
}

const WEEKDAY_HEADERS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function CrmLeadsCalendarView({
  leads,
  search = "",
  onSelectLead,
}: CrmLeadsCalendarViewProps) {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (l) =>
        (l.title || "").toLowerCase().includes(q) ||
        (l.contactName || "").toLowerCase().includes(q) ||
        (l.contactPhone || "").toLowerCase().includes(q),
    );
  }, [leads, search]);

  const { leadsByDay, unscheduled } = useMemo(() => {
    const map = new Map<string, NicheKanbanCardData[]>();
    const noDate: NicheKanbanCardData[] = [];
    for (const lead of filteredLeads) {
      if (!lead.followUpAt) {
        noDate.push(lead);
        continue;
      }
      const d = new Date(lead.followUpAt);
      if (Number.isNaN(d.getTime())) {
        noDate.push(lead);
        continue;
      }
      const key = toDateKey(d);
      const bucket = map.get(key) || [];
      bucket.push(lead);
      map.set(key, bucket);
    }
    return { leadsByDay: map, unscheduled: noDate };
  }, [filteredLeads]);

  const calendarDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: Date | null; key: string }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ date: null, key: `empty-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      cells.push({ date, key: toDateKey(date) });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ date: null, key: `tail-${cells.length}` });
    }
    return cells;
  }, [cursor]);

  const todayKey = toDateKey(new Date());
  const monthLabel = cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  return (
    <div className="space-y-4">
      {/* Navegação mensal */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground capitalize">{monthLabel}</h2>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const now = new Date();
              setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
          >
            Hoje
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
            aria-label="Mês anterior"
            className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
            aria-label="Próximo mês"
            className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Grade mensal */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="hidden sm:grid sm:grid-cols-7 border-b border-border bg-muted/30">
          {WEEKDAY_HEADERS.map((label) => (
            <div
              key={label}
              className="py-2 px-2 text-center text-xs font-semibold text-muted-foreground"
            >
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-7 divide-y sm:divide-x sm:divide-y divide-border/60">
          {calendarDays.map((cell) => {
            if (!cell.date) {
              return <div key={cell.key} className="hidden sm:block sm:min-h-24 bg-muted/10" />;
            }
            const dayLeads = leadsByDay.get(cell.key) || [];
            const isToday = cell.key === todayKey;
            if (dayLeads.length === 0) {
              return (
                <div key={cell.key} className="hidden sm:block sm:min-h-24 p-2 space-y-1">
                  <span
                    className={cn(
                      "inline-flex items-center justify-center size-6 rounded-full text-xs font-mono font-semibold",
                      isToday ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                    )}
                  >
                    {cell.date.getDate()}
                  </span>
                </div>
              );
            }
            return (
              <div key={cell.key} className="sm:min-h-24 p-3 sm:p-2 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      "inline-flex items-center justify-center size-6 rounded-full text-xs font-mono font-semibold",
                      isToday ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                    )}
                  >
                    {cell.date.getDate()}
                  </span>
                  <Badge variant="secondary" className="text-xs font-mono px-1">
                    {dayLeads.length}
                  </Badge>
                </div>

                <div className="space-y-1">
                  {dayLeads.slice(0, 2).map((lead) => (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => onSelectLead(lead)}
                      className="w-full min-h-11 sm:min-h-0 text-left px-2 py-1 rounded bg-primary/10 text-primary text-xs font-medium truncate hover:bg-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {lead.title || lead.contactName || "Lead"}
                    </button>
                  ))}
                  {dayLeads.length > 2 && (
                    <p className="text-xs text-muted-foreground px-1">
                      +{dayLeads.length - 2} mais
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Leads sem follow-up agendado */}
      {unscheduled.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span>Sem follow-up agendado</span>
            <Badge variant="secondary" className="text-xs font-mono">
              {unscheduled.length}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {unscheduled.slice(0, 12).map((lead) => (
              <button
                key={lead.id}
                type="button"
                onClick={() => onSelectLead(lead)}
                className="inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg border border-border bg-card text-xs font-medium text-foreground hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate max-w-44">{lead.title || lead.contactName || "Lead"}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
