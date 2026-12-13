import React from "react";
import { Bus, Car, MapPin, Plus, ShieldCheck, Ticket, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CurrencyField } from "@/components/ui/currency-field";
import { TravelPetsEditor } from "@/components/tourism/shared/TravelPetsEditor";
import type {
  TravelBusSegmentItem,
  TravelCarRentalItem,
  TravelInsuranceItem,
  TravelPackageData,
  TravelTicketItem,
} from "@/types/travel-package";

interface PackageAncillaryServicesSectionProps {
  value: Partial<TravelPackageData>;
  onChange: (next: Partial<TravelPackageData>) => void;
  showTransportExtras?: boolean;
  showPetsAndPassengers?: boolean;
}

export function PackageAncillaryServicesSection({
  value,
  onChange,
  showTransportExtras = true,
  showPetsAndPassengers = false,
}: PackageAncillaryServicesSectionProps) {
  const boardingPoints = Array.isArray(value.boarding_points)
    ? value.boarding_points.map((bp) =>
        typeof bp === "string" ? { city: bp, time: "", location: "" } : bp,
      )
    : [];
  const busSegments: TravelBusSegmentItem[] = Array.isArray(value.bus_segments) ? value.bus_segments : [];
  const tickets: TravelTicketItem[] = Array.isArray(value.tickets) ? value.tickets : [];
  const insurances: TravelInsuranceItem[] = Array.isArray(value.insurances) ? value.insurances : [];
  const carRentals: TravelCarRentalItem[] = Array.isArray(value.car_rentals) ? value.car_rentals : [];
  const fleetConfig = value.bus_fleet_config || {};

  return (
    <div className="space-y-6">
      {showPetsAndPassengers && (
        <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-border/50">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-foreground block">
                Política Pet Friendly & Transporte de Animais
              </span>
              <span className="text-xs text-muted-foreground">
                Configure se o pacote aceita pets e detalhe regras de cabine ou porão.
              </span>
            </div>
            <Switch
              checked={Boolean(value.pet_friendly || (value.pets && value.pets.length > 0))}
              onCheckedChange={(checked) => onChange({ ...value, pet_friendly: checked })}
              aria-label="Pacote aceita pets"
            />
          </div>
          <TravelPetsEditor
            value={Array.isArray(value.pets) ? value.pets : []}
            onChange={(nextPets) =>
              onChange({
                ...value,
                pets: nextPets,
                pet_friendly: nextPets.length > 0 ? true : value.pet_friendly,
              })
            }
          />
        </div>
      )}

      {showTransportExtras && (
        <>
          {/* Pontos de Embarque Estruturados */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <MapPin className="size-4 text-primary" />
                <span>Pontos & Horários de Embarque ({boardingPoints.length})</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...value,
                    boarding_points: [...boardingPoints, { city: "", time: "", location: "" }],
                  })
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Embarque</span>
              </Button>
            </div>

            {boardingPoints.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Adicione cidades, horários e locais exatos de embarque para excursões, transfers ou saídas em grupo.
              </p>
            ) : (
              <div className="space-y-3">
                {boardingPoints.map((bp, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-muted/30 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                  >
                    <div className="space-y-1 sm:col-span-4">
                      <Label className="text-xs font-medium text-foreground">Cidade</Label>
                      <Input
                        placeholder="Ex: São Miguel do Oeste - SC"
                        value={bp.city || ""}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            boarding_points: boardingPoints.map((item, i) =>
                              i === idx ? { ...item, city: e.target.value } : item,
                            ),
                          })
                        }
                        className="h-11 text-xs rounded-lg bg-background"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs font-medium text-foreground">Horário</Label>
                      <Input
                        type="time"
                        value={bp.time || ""}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            boarding_points: boardingPoints.map((item, i) =>
                              i === idx ? { ...item, time: e.target.value } : item,
                            ),
                          })
                        }
                        className="h-11 text-xs rounded-lg bg-background font-mono"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-5">
                      <Label className="text-xs font-medium text-foreground">Local / Ponto de Referência</Label>
                      <Input
                        placeholder="Ex: Terminal Rodoviário / Posto Central"
                        value={bp.location || ""}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            boarding_points: boardingPoints.map((item, i) =>
                              i === idx ? { ...item, location: e.target.value } : item,
                            ),
                          })
                        }
                        className="h-11 text-xs rounded-lg bg-background"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          onChange({
                            ...value,
                            boarding_points: boardingPoints.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label="Remover ponto de embarque"
                        className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Trechos Rodoviários & Configuração de Frota */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Bus className="size-4 text-primary" />
                <span>Trechos Rodoviários & Frota ({busSegments.length})</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...value,
                    bus_segments: [
                      ...busSegments,
                      {
                        id: `pkg-bus-${Date.now()}`,
                        company: fleetConfig.bus_company_name || "",
                        seat_class: "Leito Total",
                        origin: "",
                        destination: value.destination?.name || "",
                        included: true,
                      },
                    ],
                  })
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Trecho Ônibus</span>
              </Button>
            </div>

            <div className="p-3 rounded-lg bg-muted/30 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Viação / Frota</Label>
                <Input
                  placeholder="Ex: Expresso Turismo"
                  value={fleetConfig.bus_company_name || ""}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      bus_fleet_config: { ...fleetConfig, bus_company_name: e.target.value },
                    })
                  }
                  className="h-11 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Configuração / Layout</Label>
                <Input
                  placeholder="Ex: Double Decker 44 lug."
                  value={fleetConfig.vehicle_layout || ""}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      bus_fleet_config: { ...fleetConfig, vehicle_layout: e.target.value },
                    })
                  }
                  className="h-11 text-xs rounded-lg bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Total de Poltronas</Label>
                <Input
                  type="number"
                  min={1}
                  max={80}
                  value={fleetConfig.total_seats ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      bus_fleet_config: {
                        ...fleetConfig,
                        total_seats: e.target.value ? Number(e.target.value) : undefined,
                      },
                    })
                  }
                  placeholder="Ex: 44"
                  className="h-11 text-xs rounded-lg bg-background font-mono"
                />
              </div>
              <div className="flex items-center justify-between p-2 rounded-lg bg-background border border-border h-11">
                <span className="text-xs font-medium text-foreground">Mapa de Assentos</span>
                <Switch
                  checked={Boolean(fleetConfig.seat_map_enabled)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...value,
                      bus_fleet_config: { ...fleetConfig, seat_map_enabled: checked },
                    })
                  }
                  aria-label="Habilitar mapa de assentos"
                />
              </div>
            </div>

            {busSegments.map((seg, idx) => (
              <div key={seg.id || idx} className="p-3 rounded-lg bg-muted/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">Trecho Rodoviário {idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      onChange({ ...value, bus_segments: busSegments.filter((_, i) => i !== idx) })
                    }
                    aria-label="Remover trecho rodoviário"
                    className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <Input
                    placeholder="Viação"
                    value={seg.company || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, company: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    placeholder="Categoria (Ex: Leito Cama)"
                    value={seg.seat_class || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, seat_class: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    placeholder="Origem"
                    value={seg.origin || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, origin: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    placeholder="Destino"
                    value={seg.destination || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, destination: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    type="date"
                    aria-label="Data de embarque"
                    value={seg.departure_date || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, departure_date: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    type="time"
                    aria-label="Hora de embarque"
                    value={seg.departure_time || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, departure_time: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background font-mono"
                  />
                  <Input
                    type="time"
                    aria-label="Hora de chegada"
                    value={seg.arrival_time || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, arrival_time: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background font-mono"
                  />
                  <Input
                    placeholder="Local de embarque"
                    value={seg.boarding_point || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        bus_segments: busSegments.map((b, i) =>
                          i === idx ? { ...b, boarding_point: e.target.value } : b,
                        ),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Ingressos & Parques */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Ticket className="size-4 text-primary" />
                <span>Ingressos, Parques & Atrações ({tickets.length})</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...value,
                    tickets: [
                      ...tickets,
                      { id: `pkg-ticket-${Date.now()}`, title: "", venue: "", included: true, price_cents: 0 },
                    ],
                  })
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Ingresso</span>
              </Button>
            </div>

            {tickets.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Inclua ingressos de parques temáticos, shows, museus ou atrações inclusas/opcionais.
              </p>
            ) : (
              <div className="space-y-3">
                {tickets.map((tk, idx) => (
                  <div key={tk.id || idx} className="p-3 rounded-lg bg-muted/30 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <Input
                        placeholder="Nome do Ingresso / Atração (Ex: Beto Carrero 2 Dias)"
                        value={tk.title}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            tickets: tickets.map((t, i) => (i === idx ? { ...t, title: e.target.value } : t)),
                          })
                        }
                        className="h-11 text-xs rounded-lg bg-background sm:col-span-5"
                      />
                      <Input
                        placeholder="Local / Parque"
                        value={tk.venue || ""}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            tickets: tickets.map((t, i) => (i === idx ? { ...t, venue: e.target.value } : t)),
                          })
                        }
                        className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                      />
                      <div className="sm:col-span-3">
                        <CurrencyField
                          value={Number(tk.price_cents || 0)}
                          onChange={(cents) =>
                            onChange({
                              ...value,
                              tickets: tickets.map((t, i) => (i === idx ? { ...t, price_cents: cents ?? 0 } : t)),
                            })
                          }
                          placeholder="Valor (0 = incluso)"
                          className="h-11 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          onChange({ ...value, tickets: tickets.filter((_, i) => i !== idx) })
                        }
                        aria-label="Remover ingresso"
                        className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer sm:col-span-1 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Seguro Viagem */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <ShieldCheck className="size-4 text-primary" />
                <span>Seguro Viagem & Assistência ({insurances.length})</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...value,
                    insurances: [
                      ...insurances,
                      {
                        id: `pkg-ins-${Date.now()}`,
                        provider: "",
                        plan_name: "",
                        coverage_medical: "",
                        included: true,
                        price_cents: 0,
                      },
                    ],
                  })
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Seguro</span>
              </Button>
            </div>

            {insurances.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Adicione apólices de seguro viagem (ex: Assist Card, GTA, Vital Card) com cobertura médica.
              </p>
            ) : (
              <div className="space-y-3">
                {insurances.map((ins, idx) => (
                  <div key={ins.id || idx} className="p-3 rounded-lg bg-muted/30 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <Input
                      placeholder="Seguradora (Ex: Assist Card)"
                      value={ins.provider}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          insurances: insurances.map((item, i) =>
                            i === idx ? { ...item, provider: e.target.value } : item,
                          ),
                        })
                      }
                      className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                    />
                    <Input
                      placeholder="Plano (Ex: AC 60 Mundo)"
                      value={ins.plan_name}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          insurances: insurances.map((item, i) =>
                            i === idx ? { ...item, plan_name: e.target.value } : item,
                          ),
                        })
                      }
                      className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                    />
                    <Input
                      placeholder="Cobertura Médica (Ex: USD 60.000)"
                      value={ins.coverage_medical || ""}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          insurances: insurances.map((item, i) =>
                            i === idx ? { ...item, coverage_medical: e.target.value } : item,
                          ),
                        })
                      }
                      className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                    />
                    <div className="sm:col-span-2">
                      <CurrencyField
                        value={Number(ins.price_cents || 0)}
                        onChange={(cents) =>
                          onChange({
                            ...value,
                            insurances: insurances.map((item, i) =>
                              i === idx ? { ...item, price_cents: cents ?? 0 } : item,
                            ),
                          })
                        }
                        placeholder="Valor"
                        className="h-11 text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        onChange({ ...value, insurances: insurances.filter((_, i) => i !== idx) })
                      }
                      aria-label="Remover seguro"
                      className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer sm:col-span-1 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Locação de Veículos */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Car className="size-4 text-primary" />
                <span>Locação de Veículos ({carRentals.length})</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...value,
                    car_rentals: [
                      ...carRentals,
                      {
                        id: `pkg-car-${Date.now()}`,
                        company: "",
                        category: "",
                        vehicle_model: "",
                        pickup_location: "",
                        included: true,
                        price_cents: 0,
                      },
                    ],
                  })
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Veículo</span>
              </Button>
            </div>

            {carRentals.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Adicione aluguel de carro (Localiza, Movida, Alamo, Hertz) incluso ou opcional no roteiro.
              </p>
            ) : (
              <div className="space-y-3">
                {carRentals.map((car, idx) => (
                  <div key={car.id || idx} className="p-3 rounded-lg bg-muted/30 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <Input
                      placeholder="Locadora (Ex: Localiza)"
                      value={car.company}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          car_rentals: carRentals.map((c, i) =>
                            i === idx ? { ...c, company: e.target.value } : c,
                          ),
                        })
                      }
                      className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                    />
                    <Input
                      placeholder="Categoria (Ex: SUV / Compacto)"
                      value={car.category}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          car_rentals: carRentals.map((c, i) =>
                            i === idx ? { ...c, category: e.target.value } : c,
                          ),
                        })
                      }
                      className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                    />
                    <Input
                      placeholder="Retirada (Ex: Aeroporto)"
                      value={car.pickup_location || ""}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          car_rentals: carRentals.map((c, i) =>
                            i === idx ? { ...c, pickup_location: e.target.value } : c,
                          ),
                        })
                      }
                      className="h-11 text-xs rounded-lg bg-background sm:col-span-3"
                    />
                    <div className="sm:col-span-2">
                      <CurrencyField
                        value={Number(car.price_cents || 0)}
                        onChange={(cents) =>
                          onChange({
                            ...value,
                            car_rentals: carRentals.map((c, i) =>
                              i === idx ? { ...c, price_cents: cents ?? 0 } : c,
                            ),
                          })
                        }
                        placeholder="Valor"
                        className="h-11 text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        onChange({ ...value, car_rentals: carRentals.filter((_, i) => i !== idx) })
                      }
                      aria-label="Remover locação de veículo"
                      className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer sm:col-span-1 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
