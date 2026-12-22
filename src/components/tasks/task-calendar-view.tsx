import React, { useState, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  CheckCircle2,
  Circle,
  Star,
  Repeat,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { WorkspaceTask } from "./task-types";

interface TaskCalendarViewProps {
  tasks: WorkspaceTask[];
  onSelectTask: (task: WorkspaceTask) => void;
  onAddTaskOnDate?: (dateStr: string) => void;
  onDropInboxItemOnDate?: (payload: string, dueIso: string) => void;
  onRescheduleTask?: (taskId: string, dueIso: string) => void;
}

interface CalendarEntry {
  task: WorkspaceTask;
  kind: "due" | "expiry";
}

const DAYS_OF_WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const WEEK_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

export function TaskCalendarView({
  tasks,
  onSelectTask,
  onAddTaskOnDate,
  onDropInboxItemOnDate,
  onRescheduleTask,
}: TaskCalendarViewProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [calendarScale, setCalendarScale] = useState<"month" | "week">("month");
  const [dragOverSlot, setDragOverSlot] = useState<string | null>(null);

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  const handlePrevPeriod = () => {
    if (calendarScale === "week") {
      const prev = new Date(currentDate);
      prev.setDate(prev.getDate() - 7);
      setCurrentDate(prev);
      return;
    }
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextPeriod = () => {
    if (calendarScale === "week") {
      const next = new Date(currentDate);
      next.setDate(next.getDate() + 7);
      setCurrentDate(next);
      return;
    }
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  const weekDays = useMemo(() => {
    const start = new Date(currentDate);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    const todayStr = toDateKey(new Date());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = toDateKey(d);
      return {
        date: d,
        dateStr,
        dayName: DAYS_OF_WEEK[d.getDay()],
        dayNumber: d.getDate(),
        isToday: dateStr === todayStr,
      };
    });
  }, [currentDate]);

  const handleSlotDrop = (e: React.DragEvent, dateStr: string, hour?: number) => {
    e.preventDefault();
    setDragOverSlot(null);
    const padHour = String(hour ?? 10).padStart(2, "0");
    const iso = new Date(`${dateStr}T${padHour}:00:00`).toISOString();
    const inboxPayload = e.dataTransfer.getData("text/waesy-inbox-item");
    if (inboxPayload && onDropInboxItemOnDate) {
      onDropInboxItemOnDate(inboxPayload, iso);
      return;
    }
    const taskId = e.dataTransfer.getData("text/waesy-kanban-id") || e.dataTransfer.getData("text/plain");
    if (taskId && onRescheduleTask) {
      onRescheduleTask(taskId, iso);
    }
  };

  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

    const days: Array<{
      date: Date;
      dateStr: string;
      isCurrentMonth: boolean;
      isToday: boolean;
    }> = [];

    const todayStr = toDateKey(new Date());

    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - 1, daysInPrevMonth - i);
      const str = toDateKey(d);
      days.push({ date: d, dateStr: str, isCurrentMonth: false, isToday: str === todayStr });
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const d = new Date(currentYear, currentMonth, i);
      const str = toDateKey(d);
      days.push({ date: d, dateStr: str, isCurrentMonth: true, isToday: str === todayStr });
    }

    const remainingCells = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remainingCells; i++) {
      const d = new Date(currentYear, currentMonth + 1, i);
      const str = toDateKey(d);
      days.push({ date: d, dateStr: str, isCurrentMonth: false, isToday: str === todayStr });
    }

    return days;
  }, [currentYear, currentMonth]);

  // Indexar entregas (due_date) e validades (expires_at)
  const entriesByDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();

    for (const task of tasks) {
      const cf = (task.custom_fields || {}) as Record<string, any>;
      const dueKey = task.due_date ? String(task.due_date).split("T")[0] : null;
      const expiryRaw = task.expires_at || (typeof cf.expires_at === "string" ? cf.expires_at : null);
      const expiryKey = expiryRaw ? String(expiryRaw).split("T")[0] : null;

      if (dueKey) {
        const list = map.get(dueKey) || [];
        list.push({ task, kind: "due" });
        map.set(dueKey, list);
      }

      if (expiryKey && expiryKey !== dueKey) {
        const list = map.get(expiryKey) || [];
        list.push({ task, kind: "expiry" });
        map.set(expiryKey, list);
      }
    }

    return map;
  }, [tasks]);

  return (
    <div className="flex flex-col h-full bg-card rounded-lg border border-border/70 overflow-hidden">
      {/* Barra de Controles do Calendário */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border/60 bg-muted/20 gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="size-5 text-primary" />
            <h2 className="text-base sm:text-lg font-bold text-foreground">
              {MONTH_NAMES[currentMonth]} {currentYear}
            </h2>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleToday}
            className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs rounded-lg cursor-pointer ml-2"
          >
            Hoje
          </Button>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center rounded-lg border border-border/70 bg-background p-1">
            <button
              type="button"
              onClick={() => setCalendarScale("month")}
              className={cn(
                "px-3 h-11 min-h-11 sm:h-7 sm:min-h-0 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                calendarScale === "month"
                  ? "bg-primary/15 text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Mês
            </button>
            <button
              type="button"
              onClick={() => setCalendarScale("week")}
              className={cn(
                "px-3 h-11 min-h-11 sm:h-7 sm:min-h-0 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                calendarScale === "week"
                  ? "bg-primary/15 text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Semana
            </button>
          </div>

          <div className="hidden md:flex items-center gap-3 text-2xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Circle className="size-2 text-primary fill-current" />
              <span>Entrega</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldAlert className="size-3 text-warning-strong" />
              <span>Validade</span>
            </span>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handlePrevPeriod}
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 p-0 rounded-lg cursor-pointer"
              title={calendarScale === "week" ? "Semana anterior" : "Mês anterior"}
              aria-label={calendarScale === "week" ? "Semana anterior" : "Mês anterior"}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleNextPeriod}
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 p-0 rounded-lg cursor-pointer"
              title={calendarScale === "week" ? "Próxima semana" : "Próximo mês"}
              aria-label={calendarScale === "week" ? "Próxima semana" : "Próximo mês"}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {calendarScale === "week" ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-8 border-b border-border/60 bg-muted/10 text-center text-2xs font-bold text-muted-foreground uppercase tracking-wider shrink-0">
            <div className="hidden sm:block py-3 border-r border-border/50">Hora</div>
            {weekDays.map((day) => (
              <div
                key={day.dateStr}
                className={cn(
                  "py-2 flex flex-col items-center justify-center gap-1 border-r border-border/40 last:border-r-0",
                  day.isToday && "bg-primary/5 text-primary",
                )}
              >
                <span>{day.dayName}</span>
                <span
                  className={cn(
                    "size-6 rounded-full inline-flex items-center justify-center font-mono text-xs",
                    day.isToday ? "bg-primary text-primary-foreground font-bold" : "text-foreground",
                  )}
                >
                  {day.dayNumber}
                </span>
              </div>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-waesy divide-y divide-border/50">
            {WEEK_HOURS.map((hour) => (
              <div key={hour} className="grid grid-cols-1 sm:grid-cols-8 min-h-16">
                <div className="px-2 py-2 text-right text-2xs font-mono text-muted-foreground border-r border-border/50 bg-muted/5">
                  {String(hour).padStart(2, "0")}:00
                </div>
                {weekDays.map((day) => {
                  const slotId = `${day.dateStr}:${hour}`;
                  const dayEntries = (entriesByDate.get(day.dateStr) || []).filter(({ task }) => {
                    if (!task.due_date) return false;
                    const dt = new Date(task.due_date);
                    const h = dt.getHours();
                    if (hour === 8) return h <= 8;
                    if (hour === 20) return h >= 20;
                    return h === hour;
                  });

                  return (
                    <div
                      key={slotId}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverSlot !== slotId) setDragOverSlot(slotId);
                      }}
                      onDragLeave={() => {
                        if (dragOverSlot === slotId) setDragOverSlot(null);
                      }}
                      onDrop={(e) => handleSlotDrop(e, day.dateStr, hour)}
                      className={cn(
                        "p-1 border-r border-border/40 last:border-r-0 space-y-1 transition-colors",
                        day.isToday && "bg-primary/5",
                        dragOverSlot === slotId && "bg-primary/15 ring-1 ring-inset ring-primary/50",
                      )}
                    >
                      {dayEntries.map(({ task, kind }) => (
                        <button
                          key={`${task.id}-${kind}`}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/waesy-kanban-id", task.id);
                          }}
                          onClick={() => onSelectTask(task)}
                          className={cn(
                            "w-full text-left px-2 py-1 rounded-md text-2xs font-medium border truncate block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            task.status === "done"
                              ? "bg-muted/50 text-muted-foreground border-border/50 line-through"
                              : task.priority === "urgent"
                                ? "bg-destructive/15 text-destructive border-destructive/30"
                                : "bg-primary/10 text-foreground border-primary/30 hover:bg-primary/15",
                          )}
                        >
                          {task.title}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
      {/* Cabeçalho dos Dias da Semana */}
      <div className="hidden sm:grid sm:grid-cols-7 border-b border-border/60 bg-muted/10 text-center text-2xs font-bold text-muted-foreground uppercase tracking-wider py-3">
        {DAYS_OF_WEEK.map((d, i) => (
          <div key={d} className={cn(i === 0 || i === 6 ? "text-muted-foreground/70" : "")}>
            {d}
          </div>
        ))}
      </div>

      {/* Grade de Células de Dias */}
      <div className="grid grid-cols-1 sm:grid-cols-7 flex-1 auto-rows-fr divide-x divide-y divide-border/50 overflow-y-auto no-scrollbar min-h-138">
        {calendarDays.map((cell) => {
          const dayEntries = entriesByDate.get(cell.dateStr) || [];
          const dayNumber = cell.date.getDate();

          return (
            <div
              key={cell.dateStr}
              onDragOver={(e) => {
                if (!onDropInboxItemOnDate && !onRescheduleTask) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverSlot !== cell.dateStr) setDragOverSlot(cell.dateStr);
              }}
              onDragLeave={() => {
                if (dragOverSlot === cell.dateStr) setDragOverSlot(null);
              }}
              onDrop={(e) => handleSlotDrop(e, cell.dateStr, 14)}
              className={cn(
                "min-h-28 p-2 flex flex-col transition-colors group relative",
                !cell.isCurrentMonth && "bg-muted/10 text-muted-foreground/50 opacity-60",
                cell.isToday && "bg-primary/5",
                dragOverSlot === cell.dateStr && "ring-2 ring-inset ring-primary/50 bg-primary/10",
                "hover:bg-muted/20"
              )}
            >
              {/* Header do Dia */}
              <div className="flex items-center justify-between mb-2">
                <span
                  className={cn(
                    "size-6 flex items-center justify-center rounded-full text-xs font-semibold font-mono tabular-nums",
                    cell.isToday
                      ? "bg-primary text-primary-foreground font-bold"
                      : "text-foreground"
                  )}
                >
                  {dayNumber}
                </span>

                {onAddTaskOnDate && (
                  <button
                    type="button"
                    onClick={() => onAddTaskOnDate(cell.dateStr)}
                    className="size-11 min-h-11 min-w-11 sm:size-6 sm:min-h-0 sm:min-w-0 rounded flex items-center justify-center sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-muted text-muted-foreground hover:text-foreground transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title={`Criar tarefa para ${cell.dateStr}`}
                    aria-label={`Criar tarefa para ${cell.dateStr}`}
                  >
                    <Plus className="size-3" />
                  </button>
                )}
              </div>

              {/* Lista de Chips de Entregas e Validades do Dia */}
              <div className="flex-1 space-y-1 overflow-hidden">
                {dayEntries.slice(0, 3).map(({ task, kind }) => {
                  const isDone = task.status === "done";
                  return (
                    <div
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/waesy-kanban-id", task.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectTask(task);
                        }
                      }}
                      key={`${task.id}-${kind}`}
                      onClick={() => onSelectTask(task)}
                      className={cn(
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        "group/chip flex items-center gap-2 px-2 py-1 rounded-md text-2xs font-medium transition-colors duration-200 cursor-pointer truncate border",
                        isDone
                          ? "bg-muted/40 text-muted-foreground border-border/40 line-through"
                          : kind === "expiry"
                            ? "bg-warning/10 text-warning-strong border-warning/40 hover:bg-warning/20"
                            : task.priority === "urgent"
                              ? "bg-destructive/10 text-destructive border-destructive/30 hover:bg-destructive/20"
                              : task.priority === "high"
                                ? "bg-warning/10 text-warning-strong border-warning/30 hover:bg-warning/20"
                                : "bg-background text-foreground border-border hover:border-primary/40"
                      )}
                      title={`${task.title} (${kind === "expiry" ? "Validade" : "Entrega"})`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="size-3 text-success shrink-0" />
                      ) : kind === "expiry" ? (
                        <ShieldAlert className="size-3 text-warning-strong shrink-0" />
                      ) : (
                        <Circle className="size-2 text-primary shrink-0 fill-current" />
                      )}

                      <span className="truncate flex-1">{task.title}</span>

                      {task.is_my_day && (
                        <Star className="size-3 text-warning-strong fill-warning shrink-0" />
                      )}
                      {task.recurrence && task.recurrence !== "none" && (
                        <Repeat className="size-3 text-primary shrink-0" />
                      )}
                    </div>
                  );
                })}

                {dayEntries.length > 3 && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="text-2xs font-bold text-muted-foreground hover:text-primary px-1 cursor-pointer pt-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        +{dayEntries.length - 3} mais
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-64 p-3 space-y-2">
                      <div className="text-xs font-semibold text-foreground border-b border-border/60 pb-2">
                        {dayNumber} de {MONTH_NAMES[currentMonth]} ({dayEntries.length})
                      </div>
                      <div className="space-y-1 max-h-60 overflow-y-auto">
                        {dayEntries.map(({ task, kind }) => {
                          const isDone = task.status === "done";
                          return (
                            <button
                              key={`pop-${task.id}-${kind}`}
                              type="button"
                              onClick={() => onSelectTask(task)}
                              className={cn(
                                "w-full text-left flex items-center gap-2 px-2 py-2 rounded-md text-xs font-medium border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                isDone
                                  ? "bg-muted/40 text-muted-foreground border-border/40 line-through"
                                  : kind === "expiry"
                                    ? "bg-warning/10 text-warning-strong border-warning/40 hover:bg-warning/20"
                                    : "bg-background text-foreground border-border hover:border-primary/40",
                              )}
                            >
                              {isDone ? (
                                <CheckCircle2 className="size-3.5 text-success shrink-0" />
                              ) : kind === "expiry" ? (
                                <ShieldAlert className="size-3.5 text-warning-strong shrink-0" />
                              ) : (
                                <Circle className="size-2 text-primary shrink-0 fill-current" />
                              )}
                              <span className="truncate flex-1">{task.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
