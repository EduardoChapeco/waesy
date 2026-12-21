export interface TripStatusMeta {
  label: string;
  className: string;
}

const TRIP_STATUS_META_MAP: Record<string, TripStatusMeta> = {
  pending_review: {
    label: "Em Revisão",
    className: "bg-warning/10 text-warning-strong border-warning/20",
  },
  confirmed: {
    label: "Confirmada",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  },
  in_progress: {
    label: "Em Andamento",
    className: "bg-warning/10 text-warning-strong border-warning/20",
  },
  completed: {
    label: "Concluída",
    className: "bg-sky-500/10 text-sky-600 border-sky-500/20",
  },
  cancelled: {
    label: "Cancelada",
    className:
      "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800",
  },
};

export function normalizeTripStatus(status?: string | null): string {
  return String(status || "").trim().toLowerCase();
}

export function getTripStatusMeta(status?: string | null): TripStatusMeta {
  const normalized = normalizeTripStatus(status);
  return (
    TRIP_STATUS_META_MAP[normalized] || {
      label: status ? String(status) : "Sem status",
      className: "bg-muted text-muted-foreground border-border",
    }
  );
}

export function hasActiveListFilters(status?: string | null, query?: string | null): boolean {
  const normalizedStatus = normalizeTripStatus(status);
  return Boolean(
    (normalizedStatus && normalizedStatus !== "all") ||
      (query && query.trim().length > 0),
  );
}

export interface FilterableTripItem {
  status?: string | null;
  trip_number?: string | null;
  title?: string | null;
  destination_city?: string | null;
  client_name?: string | null;
  operator_name?: string | null;
}

export function filterTourismTrips<T extends FilterableTripItem>(
  trips: T[],
  filters: { status?: string | null; query?: string | null },
): T[] {
  const targetStatus = normalizeTripStatus(filters.status);
  const q = String(filters.query || "").trim().toLowerCase();

  return trips.filter((trip) => {
    if (targetStatus && targetStatus !== "all") {
      if (normalizeTripStatus(trip.status) !== targetStatus) return false;
    }
    if (q) {
      const haystack = [
        trip.trip_number,
        trip.title,
        trip.destination_city,
        trip.client_name,
        trip.operator_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}
