import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  filterTourismTrips,
  getTripStatusMeta,
  hasActiveListFilters,
} from "@/lib/tourism/trip-list-helpers";

const TRIPS_INDEX = path.resolve(
  process.cwd(),
  "src/routes/workspace.turismo.viagens.index.tsx",
);
const GROUPS_INDEX = path.resolve(
  process.cwd(),
  "src/routes/workspace.turismo.grupos.index.tsx",
);

const FIXTURE_TRIPS = [
  {
    id: "trip-1",
    trip_number: "TRP-2026-0001",
    title: "Gramado Inverno",
    destination_city: "Gramado",
    client_name: "Ana Teste",
    operator_name: "Operadora A",
    status: "PENDING_REVIEW",
    adults_count: 2,
    children_count: 1,
  },
  {
    id: "trip-2",
    trip_number: "TRP-2026-0002",
    title: "Maceió Sol",
    destination_city: "Maceió",
    client_name: "Carlos Teste",
    operator_name: "Operadora B",
    status: "pending_review",
    adults_count: 2,
    children_count: 0,
  },
];

describe("Regressões /workspace/turismo/viagens e /workspace/turismo/grupos", () => {
  const tripsSource = fs.readFileSync(TRIPS_INDEX, "utf8");
  const groupsSource = fs.readFileSync(GROUPS_INDEX, "utf8");

  it("viagens aplica filtro real por status/busca sem initialData contaminando filtros em Cards e Lista", () => {
    expect(tripsSource).not.toContain("initialData: safeInitialTrips,");
    expect(tripsSource).toContain("filterTourismTrips");
    expect(tripsSource).toContain("mergedCsSheetRows");

    // Reproduz caso real: nenhuma viagem confirmada/em andamento -> vazio
    expect(filterTourismTrips(FIXTURE_TRIPS, { status: "confirmed", query: "" })).toEqual([]);
    expect(filterTourismTrips(FIXTURE_TRIPS, { status: "in_progress", query: "" })).toEqual([]);
    // Reproduz busca inexistente TESTE_INEXISTENTE_XYZ -> vazio
    expect(filterTourismTrips(FIXTURE_TRIPS, { status: "all", query: "TESTE_INEXISTENTE_XYZ" })).toEqual([]);
    // Busca por número da viagem funciona
    expect(filterTourismTrips(FIXTURE_TRIPS, { status: "all", query: "TRP-2026-0002" })).toHaveLength(1);
    // Sem filtro mantém os 2 registros
    expect(filterTourismTrips(FIXTURE_TRIPS, { status: "all", query: "" })).toHaveLength(2);
  });

  it("viagens traduz PENDING_REVIEW / pending_review para 'Em Revisão' e esclarece headcount previsto", () => {
    expect(tripsSource).toContain("getTripStatusMeta");
    expect(tripsSource).toContain("pax previstos");

    expect(getTripStatusMeta("PENDING_REVIEW").label).toBe("Em Revisão");
    expect(getTripStatusMeta("pending_review").label).toBe("Em Revisão");
    expect(getTripStatusMeta("confirmed").label).toBe("Confirmada");
    expect(getTripStatusMeta("in_progress").label).toBe("Em Andamento");
    expect(hasActiveListFilters("all", "")).toBe(false);
    expect(hasActiveListFilters("confirmed", "")).toBe(true);
    expect(hasActiveListFilters("all", "TESTE_INEXISTENTE_XYZ")).toBe(true);
  });

  it("grupos distingue vazio filtrado de vazio absoluto (não mostra 'Criar Primeira Excursão' com filtro ativo)", () => {
    expect(groupsSource).toContain("hasActiveFilters");
    expect(groupsSource).toContain("Limpar filtros");
    expect(groupsSource).toContain("Nenhuma excursão corresponde aos filtros");
  });
});
