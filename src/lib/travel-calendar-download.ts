import {
  generateTripIcsContent,
  type TripCalendarExportData,
} from "@/services/travel-calendar-export";

/**
 * Utilitário client-only para disparo de download do arquivo .ics no navegador.
 * Isolado em src/lib/ para preservar pureza SSR/BFF em src/services/.
 */
export function triggerBrowserIcsDownload(data: TripCalendarExportData): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const content = generateTripIcsContent(data);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const safeCode = (data.reservationCode || "reserva").replace(/[^a-zA-Z0-9_-]/g, "");
  link.download = `viagem-${safeCode}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
