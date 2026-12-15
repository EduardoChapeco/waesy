import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listVehicleLayouts } from "@/services/vehicle-layouts.functions";
import { createGroupTour } from "@/services/group-tours.functions";
import { uploadMediaUniversal } from "@/services/storage.functions";
import { X, Check, ChevronRight, ChevronLeft, Map, Plane, Plus, Trash2, Upload, Hotel, Star, Video, BedDouble, DollarSign, Info, Layers, MapPin } from "lucide-react";
import { TravelAiImporterBanner } from "@/components/tourism/promotional-flyer/travel-ai-importer-banner";
import type { ExtractedTravelAdDTO } from "@/services/travel-ai-extractor.functions";
import { Field } from "@/components/ui/field";
import { FormInput as Input } from "@/components/ui/input";
import { NativeSelect as Select } from "@/components/ui/select";
import { FormTextarea as Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { formatDate, formatCurrency } from "@/lib/formatters";
import { slugify } from "@/lib/slug-utils";
import { SheetPage } from "@/components/ui/sheet-page";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

const STEPS = [
  "Essencial",
  "Data & Vagas",
  "Hospedagem & Vídeo",
  "Tarifas & Opcionais",
  "Valores & Inclusos",
  "Itinerário",
  "Revisão",
];

type ItineraryDay = { day_number: number; title: string; description: string };

const tourWizardSchema = z
  .object({
    title: z.string().min(3, "Título deve ter no mínimo 3 caracteres"),
    destination: z.string().min(2, "Destino é obrigatório"),
    transportType: z.string().default("air"),
    slug: z.string().min(2, "Slug inválido ou curto"),
    departure: z.string().min(1, "Data de saída é obrigatória"),
    ret: z.string().optional().nullable(),
    regDeadline: z.string().optional().nullable(),
    seats: z.number({ invalid_type_error: "Deve ser um número" }).min(1, "Mínimo 1 vaga"),
    busLayout: z.string().optional().nullable(),
    seatSelectionMode: z.enum(["free", "paid", "paid_by_category", "disabled"]).default("free"),
    seatFeeReais: z.number().min(0).default(0),
    requirePaymentToSelectSeat: z.boolean().default(true),
    seatHoldMinutes: z.number().int().min(5).max(30).default(15),
    price: z
      .number({ invalid_type_error: "Insira um valor válido" })
      .min(0, "O preço base não pode ser negativo"),
    includes: z.array(z.string()).default([]),
    excludes: z.array(z.string()).default([]),
    hasFlights: z.boolean().default(false),
    departureCity: z.string().optional(),
    departureTime: z.string().optional(),
    returnTime: z.string().optional(),
    coverUrl: z.string().optional().nullable(),
    itinerary: z
      .array(
        z.object({
          day_number: z.number(),
          title: z.string(),
          description: z.string(),
        }),
      )
      .default([]),
    isPublic: z.boolean().default(false),
    status: z.string().default("draft"),
    // Novos campos premium:
    hotelName: z.string().optional(),
    hotelStars: z.number().min(1).max(5).default(3),
    hotelCheckIn: z.string().optional(),
    hotelCheckOut: z.string().optional(),
    hotelAmenities: z.array(z.string()).default([]),
    hotelDescription: z.string().optional(),
    hotelGallery: z.array(z.string()).default([]),
    youtubeUrl: z.string().optional(),
    pricingTiers: z
      .array(
        z.object({
          name: z.string().min(1, "Nome da tarifa é obrigatório"),
          price: z.number().min(0, "Preço inválido"),
          description: z.string().optional(),
        }),
      )
      .default([]),
    extraOptions: z
      .array(
        z.object({
          name: z.string().min(1, "Nome do opcional é obrigatório"),
          price: z.number().min(0, "Preço inválido"),
          description: z.string().optional(),
        }),
      )
      .default([]),
    // Condições Comerciais & Pagamento
    acceptsPix: z.boolean().default(true),
    pixDiscountPercent: z.number().min(0).max(50).default(5),
    acceptsCard: z.boolean().default(true),
    maxInstallments: z.number().min(1).max(36).default(12),
    feeFreeInstallments: z.number().min(1).max(36).default(12),
    acceptsBoleto: z.boolean().default(false),
    boletoInstallments: z.number().min(1).max(36).default(10),
    applyDepositRule: z.boolean().default(false),
    depositPercent: z.number().min(0).max(100).default(0),
    fullPaymentBeforeDeparture: z.boolean().default(true),
    allowOnlineGatewayPayment: z.boolean().default(false),
    paymentGatewayUrl: z.string().optional(),
    paymentTermsText: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.departure && data.ret) {
        return new Date(data.ret) >= new Date(data.departure);
      }
      return true;
    },
    {
      message: "Retorno deve ser posterior ou igual à saída",
      path: ["ret"],
    },
  )
  .refine(
    (data) => {
      if (data.departure && data.regDeadline) {
        return new Date(data.regDeadline) <= new Date(data.departure);
      }
      return true;
    },
    {
      message: "Prazo de inscrição deve ser anterior ou igual à saída",
      path: ["regDeadline"],
    },
  );

type TourWizardFormData = z.infer<typeof tourWizardSchema>;

export function NewGroupTourWizard({
  agencyId,
  onClose,
  onCreated,
}: {
  agencyId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Aux state for adding elements
  const [newInclude, setNewInclude] = useState("");
  const [newExclude, setNewExclude] = useState("");

  // Aux states for new pricing & extras
  const [newTierName, setNewTierName] = useState("");
  const [newTierPrice, setNewTierPrice] = useState<number | "">("");
  const [newTierDesc, setNewTierDesc] = useState("");
  const [newExtraName, setNewExtraName] = useState("");
  const [newExtraPrice, setNewExtraPrice] = useState<number | "">("");
  const [newExtraDesc, setNewExtraDesc] = useState("");

  const [boardingPoints, setBoardingPoints] = useState<Array<{ city: string; time: string; location: string }>>([]);
  const [extraHotels, setExtraHotels] = useState<Array<{ id: string; hotel_name: string; destination?: string; board_basis?: string; stars?: number }>>([]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    formState: { errors },
  } = useForm<TourWizardFormData>({
    resolver: zodResolver(tourWizardSchema) as any,
    defaultValues: {
      title: "",
      destination: "",
      transportType: "air",
      slug: "",
      departure: "",
      ret: "",
      regDeadline: "",
      seats: 20,
      busLayout: "",
      seatSelectionMode: "free",
      seatFeeReais: 0,
      requirePaymentToSelectSeat: true,
      seatHoldMinutes: 15,
      price: 0,
      includes: [],
      excludes: [],
      hasFlights: false,
      coverUrl: "",
      itinerary: [],
      isPublic: false,
      status: "draft",
      hotelName: "",
      hotelStars: 0,
      hotelCheckIn: "",
      hotelCheckOut: "",
      hotelAmenities: [],
      hotelDescription: "",
      hotelGallery: [],
      youtubeUrl: "",
      pricingTiers: [],
      extraOptions: [],
    },
  });

  const watchTitle = watch("title");
  const watchDestination = watch("destination");
  const watchTransportType = watch("transportType");
  const watchSlug = watch("slug");
  const watchDeparture = watch("departure");
  const watchRet = watch("ret");
  const watchRegDeadline = watch("regDeadline");
  const watchSeats = watch("seats");
  const watchBusLayout = watch("busLayout");
  const watchPrice = watch("price");
  const watchIncludes = watch("includes");
  const watchExcludes = watch("excludes");
  const watchHasFlights = watch("hasFlights");
  const watchCoverUrl = watch("coverUrl");
  const watchItinerary = watch("itinerary");
  const watchIsPublic = watch("isPublic");
  const watchStatus = watch("status");
  const watchHotelName = watch("hotelName");
  const watchHotelStars = watch("hotelStars");
  const watchHotelCheckIn = watch("hotelCheckIn");
  const watchHotelCheckOut = watch("hotelCheckOut");
  const watchHotelAmenities = watch("hotelAmenities");
  const watchHotelDescription = watch("hotelDescription");
  const watchYoutubeUrl = watch("youtubeUrl");
  const watchPricingTiers = watch("pricingTiers");
  const watchExtraOptions = watch("extraOptions");
  const watchMaxInstallments = watch("maxInstallments") || 12;
  const watchFeeFreeInstallments = watch("feeFreeInstallments") || 12;
  const watchPixDiscountPercent = watch("pixDiscountPercent") ?? 5;
  const watchAcceptsBoleto = watch("acceptsBoleto") ?? false;
  const watchBoletoInstallments = watch("boletoInstallments") || 10;
  const watchApplyDepositRule = watch("applyDepositRule") ?? false;
  const watchDepositPercent = watch("depositPercent") ?? 0;
  const watchFullPaymentBeforeDeparture = watch("fullPaymentBeforeDeparture") ?? true;
  const watchAllowOnlineGatewayPayment = watch("allowOnlineGatewayPayment") ?? false;
  const watchPaymentGatewayUrl = watch("paymentGatewayUrl") || "";
  const watchPaymentTermsText = watch("paymentTermsText");

  const busesQ = useQuery({
    queryKey: ["bus-layouts", agencyId],
    queryFn: async () => {
      if (!agencyId) return [];
      const data = await listVehicleLayouts({ data: { store_id: agencyId } });
      return data ?? [];
    },
    enabled: Boolean(agencyId),
  });

  const generateSlug = () => {
    if (!watchTitle) return;
    setValue("slug", slugify(watchTitle) + "-" + crypto.randomUUID(), {
      shouldValidate: true,
    });
  };

  const handleNext = async () => {
    let fieldsToValidate: Array<keyof TourWizardFormData> = [];
    if (step === 0) {
      fieldsToValidate = ["title", "destination", "transportType", "slug"];
      if (!watchSlug) generateSlug();
    } else if (step === 1) {
      fieldsToValidate = ["departure", "ret", "regDeadline", "seats", "busLayout"];
    } else if (step === 2) {
      fieldsToValidate = [
        "hotelName",
        "hotelStars",
        "hotelCheckIn",
        "hotelCheckOut",
        "youtubeUrl",
        "hotelDescription",
        "hotelAmenities",
      ];
    } else if (step === 3) {
      fieldsToValidate = ["pricingTiers", "extraOptions"];
    } else if (step === 4) {
      fieldsToValidate = ["price", "includes", "excludes", "hasFlights"];
    } else if (step === 5) {
      fieldsToValidate = ["coverUrl", "itinerary"];
    }

    const isValid = await trigger(fieldsToValidate);
    if (isValid) {
      setStep((s) => Math.min(s + 1, STEPS.length - 1));
    }
  };

  const handleBack = () => setStep((s) => Math.max(s - 1, 0));

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploading(true);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64Data = reader.result as string;
          const res = await uploadMediaUniversal({
            data: {
              fileName: file.name,
              fileType: file.type,
              base64Data,
              bucket: "post-media",
              folder: `${agencyId || "tours"}/tours`,
            },
          });
          setValue("coverUrl", res.url, { shouldValidate: true });
          toast.success("Imagem carregada com sucesso!");
        } catch (uploadErr: any) {
          toast.error(uploadErr?.message || "Erro ao fazer upload da imagem.");
        } finally {
          setUploading(false);
        }
      };
      reader.onerror = () => {
        toast.error("Erro ao ler arquivo local.");
        setUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (error: any) {
      toast.error("Erro ao processar upload da imagem.");
      console.error(error);
      setUploading(false);
    }
  }

  async function onSubmit(data: TourWizardFormData) {
    setSubmitting(true);
    try {
      const payParts: string[] = [];
      if (data.allowOnlineGatewayPayment) {
        payParts.push("Pagamento online via gateway seguro");
      }
      if (data.maxInstallments) {
        payParts.push(
          `Até ${data.maxInstallments}x no cartão${data.feeFreeInstallments && data.feeFreeInstallments >= data.maxInstallments ? " sem juros" : ""}`,
        );
      }
      if (data.pixDiscountPercent && data.pixDiscountPercent > 0) {
        payParts.push(`${data.pixDiscountPercent}% de desconto à vista via PIX`);
      }
      if (data.acceptsBoleto && data.boletoInstallments) {
        payParts.push(`Boleto bancário em até ${data.boletoInstallments}x`);
      }
      if (data.applyDepositRule && data.depositPercent && data.depositPercent > 0) {
        payParts.push(`Entrada mínima de ${data.depositPercent}%`);
        if (data.fullPaymentBeforeDeparture) {
          payParts.push("Quitação total até a data do embarque");
        }
      }
      if (data.paymentTermsText && data.paymentTermsText.trim()) {
        payParts.push(data.paymentTermsText.trim());
      }
      const paymentConditions = payParts.join(" · ") || undefined;

      await createGroupTour({
        data: {
          title: data.title,
          slug: data.slug || slugify(data.title) + "-" + crypto.randomUUID(),
          destination: data.destination || "Destino",
          departureCity: (data.departureCity || "").trim() || "A Definir",
          departureDate: data.departure || new Date().toISOString(),
          departureTime: (data.departureTime || "").trim() || "06:00",
          returnDate: data.ret || new Date().toISOString(),
          returnTime: (data.returnTime || "").trim() || "20:00",
          totalSeats: data.seats || 46,
          priceCents: Math.round((data.price || 0) * 100),
          paymentConditions,
          applyDepositRule: Boolean(data.applyDepositRule),
          depositPercent: data.applyDepositRule ? Number(data.depositPercent || 10) : 0,
          fullPaymentBeforeDeparture: Boolean(data.applyDepositRule && data.fullPaymentBeforeDeparture),
          includedItems: data.includes || [],
          excludedItems: data.excludes || [],
          notes: data.hotelDescription || undefined,
          coverImageUrl: data.coverUrl || undefined,
          vehicleLayoutId: data.busLayout || undefined,
          vehicleLayoutName: busesQ.data?.find((b: any) => b.id === data.busLayout)?.name || undefined,
          transportMode:
            data.transportType === "cruise"
              ? "cruise"
              : data.transportType === "air"
                ? "flight"
                : data.transportType === "mixed"
                  ? "mixed"
                  : "bus",
          seatSelectionMode: data.seatSelectionMode || "free",
          defaultSeatFeeCents: Math.round((Number(data.seatFeeReais) || 0) * 100),
          requirePaymentToSelectSeat: data.requirePaymentToSelectSeat !== false,
          seatHoldMinutes: Number(data.seatHoldMinutes || 15),
          hotelDetails: {
            name: data.hotelName || "",
            stars: Number(data.hotelStars),
            check_in: data.hotelCheckIn || "14:00",
            check_out: data.hotelCheckOut || "12:00",
            amenities: data.hotelAmenities || [],
            description: data.hotelDescription || "",
            gallery: data.hotelGallery || [],
          },
          promoMedia: {
            youtube_url: data.youtubeUrl || "",
          },
          boardingPoints: boardingPoints.filter((bp) => bp.city.trim() || bp.location.trim()),
          hotels: [
            ...(data.hotelName
              ? [
                  {
                    id: "wizard-hotel-1",
                    hotel_name: data.hotelName,
                    stars: Number(data.hotelStars || 3),
                    checkin_date: data.hotelCheckIn || undefined,
                    checkout_date: data.hotelCheckOut || undefined,
                    amenities: data.hotelAmenities || [],
                    images: data.hotelGallery || [],
                  },
                ]
              : []),
            ...extraHotels
              .filter((h) => h.hotel_name.trim())
              .map((h) => ({
                id: h.id,
                hotel_name: h.hotel_name,
                destination: h.destination || data.destination || "",
                board_basis: h.board_basis || "Café da Manhã",
                stars: Number(h.stars || 4),
                images: [],
              })),
          ],
          media: [
            ...(data.coverUrl
              ? [{ id: "wizard-cover", url: data.coverUrl, type: "image" as const, order: 0 }]
              : []),
            ...(data.youtubeUrl
              ? [{ id: "wizard-video", url: data.youtubeUrl, type: "video" as const, order: 1 }]
              : []),
          ],
          pricingTiers: data.pricingTiers || [],
          extraOptions: data.extraOptions || [],
          itinerary: data.itinerary.map((item) => ({
            ...item,
            description_md: item.description,
            description: item.description,
          })),
          isPublic: data.isPublic,
          status: data.status as any,
        },
      });
      toast.success("Excursão criada com sucesso!");
      onCreated();
    } catch (err: any) {
      toast.error(err.message || "Erro ao criar excursão.");
    } finally {
      setSubmitting(false);
    }
  }

  const populateDefaultPricingTiers = () => {
    const baseVal = watchPrice || 1000;
    const defaults = [
      {
        name: "Quarto Duplo (Double) - por pessoa",
        price: baseVal,
        description: "Acomodação compartilhada para 2 adultos",
      },
      {
        name: "Quarto Individual (Single)",
        price: Math.round(baseVal * 1.4),
        description: "Acomodação privativa em quarto individual",
      },
      {
        name: "Quarto Triplo (Triple) - por pessoa",
        price: Math.round(baseVal * 0.9),
        description: "Acomodação compartilhada para 3 adultos",
      },
      {
        name: "Tarifa Infantil (Child)",
        price: Math.round(baseVal * 0.5),
        description: "Para crianças de 2 a 11 anos no mesmo quarto",
      },
    ];
    setValue("pricingTiers", defaults, { shouldValidate: true });
    toast.success("Tarifas sugeridas adicionadas!");
  };

  const AMENITIES_LIST = [
    "Wi-Fi",
    "Piscina",
    "Ar-condicionado",
    "Café da manhã",
    "Restaurante",
    "Academia",
    "Estacionamento",
    "Spa",
    "Pet Friendly",
    "Serviço de Quarto",
  ];

  return (
    <SheetPage
      isOpen={true}
      onClose={onClose}
      title="Nova Excursão em Grupo"
      contentClassName="flex flex-col flex-1 min-h-0 overflow-hidden"
    >
      <div className="px-6 pt-4 pb-2 shrink-0">
        <p className="text-xs text-muted-foreground">
          Configure as informações do seu pacote passo a passo.
        </p>
      </div>

      {/* Mobile progress indicator */}
      <div className="md:hidden flex items-center justify-between border-b border-border bg-surface px-6 py-3 shrink-0">
        <span className="ds-meta font-bold text-muted-foreground uppercase tracking-wider">
          Passo {step + 1} de {STEPS.length}
        </span>
        <span className="text-xs font-black text-brand uppercase tracking-widest">
          {STEPS[step]}
        </span>
      </div>

      {/* Desktop progress indicator (scrollable, never clipped) */}
      <div className="hidden md:flex items-center gap-2 border-b border-border bg-surface px-6 py-2 shrink-0 waesy-tab-strip">
        {STEPS.map((s, i) => (
          <div key={i} className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setStep(i)}
              className={`flex items-center gap-2 min-h-11 px-2 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${i === step ? "opacity-100" : "opacity-60 hover:opacity-100"}`}
            >
              <div
                className={`flex size-6 shrink-0 items-center justify-center rounded-full ds-meta font-bold ${
                  i < step
                    ? "bg-success text-success-foreground"
                    : i === step
                      ? "bg-brand text-brand-foreground"
                      : "bg-surface-alt text-muted-foreground"
                }`}
              >
                {i < step ? <Check className="size-3.5" /> : i + 1}
              </div>
              <span
                className={`text-xs font-semibold uppercase tracking-wider whitespace-nowrap ${
                  i < step ? "text-success" : i === step ? "text-brand" : "text-muted-foreground"
                }`}
              >
                {s}
              </span>
            </button>
            {i < STEPS.length - 1 && (
              <ChevronRight className="size-4 text-muted-foreground/40 mx-1 shrink-0" />
            )}
          </div>
        ))}
      </div>

      {/* Content Area */}
      <form
        onSubmit={handleSubmit(onSubmit as any)}
        className="flex-1 flex flex-col overflow-hidden"
      >
        <div className="flex-1 overflow-y-auto p-6 bg-surface/30 min-h-0">
          <div className="mx-auto max-w-2xl space-y-6">
            {/* STEP 0: ESSENTIALS */}
            {step === 0 && (
              <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                <TravelAiImporterBanner
                  onExtracted={(extracted: ExtractedTravelAdDTO) => {
                    if (extracted.title) {
                      setValue("title", extracted.title, { shouldValidate: true });
                      setValue("slug", slugify(extracted.title), { shouldValidate: true });
                    }
                    if (extracted.destination_city) {
                      const dest = [extracted.destination_city, extracted.destination_state]
                        .filter(Boolean)
                        .join(", ");
                      setValue("destination", dest, { shouldValidate: true });
                    }
                    if (extracted.departure_city) {
                      setValue("departureCity", extracted.departure_city);
                    }
                    if (extracted.departure_date) {
                      setValue("departure", extracted.departure_date);
                    }
                    if (extracted.return_date) {
                      setValue("ret", extracted.return_date);
                    }
                    if (extracted.price_cents && extracted.price_cents > 0) {
                      setValue("price", Math.round(extracted.price_cents) / 100);
                    }
                    if (extracted.max_installments) {
                      setValue("maxInstallments", extracted.max_installments);
                    }
                    const transportMap: Record<string, string> = {
                      airplane: "air",
                      bus: "bus",
                      cruise: "cruise",
                      combo: "mixed",
                    };
                    if (extracted.transport_type && transportMap[extracted.transport_type]) {
                      setValue("transportType", transportMap[extracted.transport_type]);
                    }
                    const primaryHotel = extracted.hotel_name || extracted.hotels?.[0]?.hotel_name;
                    if (primaryHotel) {
                      setValue("hotelName", primaryHotel);
                    }
                    if (Array.isArray(extracted.hotels) && extracted.hotels.length > 1) {
                      setExtraHotels(
                        extracted.hotels.slice(1).map((h, idx) => ({
                          id: `ocr-ex-hotel-${Date.now()}-${idx}`,
                          hotel_name: h.hotel_name,
                          destination: h.city || extracted.destination_city || "",
                          board_basis: h.board_basis || extracted.meal_plan || "Café da Manhã",
                          stars: 4,
                        })),
                      );
                    }
                    if (Array.isArray(extracted.inclusions) && extracted.inclusions.length > 0) {
                      setValue("includes", extracted.inclusions);
                    }
                    if (Array.isArray(extracted.itinerary_days) && extracted.itinerary_days.length > 0) {
                      setValue(
                        "itinerary",
                        extracted.itinerary_days.map((d) => ({
                          day_number: d.day_number,
                          title: d.city ? `${d.city} — ${d.title}` : d.title,
                          description: d.description || "",
                        })),
                      );
                    }
                  }}
                />
                <Field label="Título do Pacote *" error={errors.title?.message}>
                  <Input
                    {...register("title")}
                    placeholder="Ex: Réveillon Mágico em Gramado 2027"
                    className="text-lg font-medium"
                    autoFocus
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Destino Principal *" error={errors.destination?.message}>
                    <Input {...register("destination")} placeholder="Ex: Gramado, RS" />
                  </Field>
                  <Field label="Meio de Transporte" error={errors.transportType?.message}>
                    <Select {...register("transportType")}>
                      <option value="air">Aéreo</option>
                      <option value="bus">Rodoviário</option>
                      <option value="cruise">Marítimo / Cruzeiro</option>
                      <option value="train">Trem</option>
                      <option value="mixed">Misto</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Slug (URL Amigável)" error={errors.slug?.message}>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground bg-surface-alt px-3 h-11 sm:h-9 inline-flex items-center rounded-lg border border-border/70 text-xs font-mono">
                      /tour/
                    </span>
                    <Input {...register("slug")} placeholder="reveillon-gramado-2027" />
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={generateSlug}
                      className="shrink-0 h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border-border/70"
                    >
                      Gerar
                    </Button>
                  </div>
                </Field>
              </div>
            )}

            {/* STEP 1: DATES & SEATS */}
            {step === 1 && (
              <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Data de Saída *" error={errors.departure?.message}>
                    <Input type="date" {...register("departure")} />
                  </Field>
                  <Field label="Data de Retorno" error={errors.ret?.message}>
                    <Input type="date" {...register("ret")} />
                  </Field>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Prazo limite p/ inscrição" error={errors.regDeadline?.message}>
                    <Input type="date" {...register("regDeadline")} />
                  </Field>
                  <Field label="Total de Vagas *" error={errors.seats?.message}>
                    <Input type="number" min={1} {...register("seats", { valueAsNumber: true })} />
                  </Field>
                </div>
                {watchTransportType === "bus" && (
                  <Field
                    label="Mapa de Assentos (Frota de Ônibus)"
                    error={errors.busLayout?.message}
                  >
                    <Select {...register("busLayout")}>
                      <option value="">Sem ônibus atrelado (Não controlar mapa)</option>
                      {busesQ.data?.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                    <p className="ds-meta text-muted-foreground mt-1">
                      Ao atrelar um ônibus da Frota 2D, o croqui completo (2+1, DD, WC, Escada) será aplicado automaticamente.
                    </p>
                  </Field>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <Field label="Marcação de Assento">
                    <Select {...register("seatSelectionMode")}>
                      <option value="free">Gratuita</option>
                      <option value="paid">Paga (Taxa Fixa)</option>
                      <option value="paid_by_category">Paga por Categoria</option>
                      <option value="disabled">Desativada online</option>
                    </Select>
                  </Field>
                  <Field label="Taxa de Assento (R$)">
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      {...register("seatFeeReais", { valueAsNumber: true })}
                      placeholder="0.00"
                    />
                  </Field>
                  <Field label="Tempo de Hold (min)">
                    <Input
                      type="number"
                      min={5}
                      max={30}
                      {...register("seatHoldMinutes", { valueAsNumber: true })}
                    />
                  </Field>
                </div>

                <label className="flex items-center gap-3 p-3 rounded-lg border border-border bg-muted/20 cursor-pointer">
                  <input
                    type="checkbox"
                    {...register("requirePaymentToSelectSeat")}
                    className="size-4 rounded border-border"
                  />
                  <span className="text-xs font-semibold text-foreground">
                    Restringir confirmação da poltrona somente a quem efetivar o pagamento dentro do hold de 15 min
                  </span>
                </label>

                <div className="border-t border-border pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <MapPin className="size-4 text-brand" />
                      <span>Pontos de Embarque & Horários ({boardingPoints.length})</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setBoardingPoints((prev) => [...prev, { city: "", time: "06:00", location: "" }])
                      }
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-4" />
                      <span>Ponto de Embarque</span>
                    </Button>
                  </div>
                  {boardingPoints.map((bp, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-lg border border-border bg-card">
                      <Input
                        placeholder="Cidade (Ex: São Miguel do Oeste)"
                        value={bp.city}
                        onChange={(e) =>
                          setBoardingPoints((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, city: e.target.value } : item)),
                          )
                        }
                        className="h-11 text-xs rounded-lg"
                      />
                      <Input
                        type="time"
                        value={bp.time}
                        onChange={(e) =>
                          setBoardingPoints((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, time: e.target.value } : item)),
                          )
                        }
                        className="h-11 text-xs rounded-lg font-mono"
                      />
                      <Input
                        placeholder="Local (Ex: Rodoviária / Posto)"
                        value={bp.location}
                        onChange={(e) =>
                          setBoardingPoints((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, location: e.target.value } : item)),
                          )
                        }
                        className="h-11 text-xs rounded-lg"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setBoardingPoints((prev) => prev.filter((_, i) => i !== idx))}
                        className="h-11 min-h-11 rounded-lg text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4 mr-1" />
                        <span>Remover</span>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 2: HOTEL & PROMO VIDEO */}
            {step === 2 && (
              <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="flex items-center gap-2 pb-2 border-b border-border">
                  <Hotel className="h-5 w-5 text-brand" />
                  <h3 className="font-semibold text-base">Hospedagem Principal</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <Field
                      label="Nome da Hospedagem (Hotel / Pousada)"
                      error={errors.hotelName?.message}
                    >
                      <Input {...register("hotelName")} placeholder="Ex: Hotel Majestic Gramado" />
                    </Field>
                  </div>
                  <div>
                    <Field label="Categoria (Estrelas)" error={errors.hotelStars?.message}>
                      <Select {...register("hotelStars", { valueAsNumber: true })}>
                        <option value={1}>1 Estrela</option>
                        <option value={2}>2 Estrelas</option>
                        <option value={3}>3 Estrelas</option>
                        <option value={4}>4 Estrelas</option>
                        <option value={5}>5 Estrelas</option>
                      </Select>
                    </Field>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Horário de Check-in" error={errors.hotelCheckIn?.message}>
                    <Input {...register("hotelCheckIn")} placeholder="Ex: 14:00" />
                  </Field>
                  <Field label="Horário de Check-out" error={errors.hotelCheckOut?.message}>
                    <Input {...register("hotelCheckOut")} placeholder="Ex: 12:00" />
                  </Field>
                </div>

                <Field label="Descrição da Hospedagem" error={errors.hotelDescription?.message}>
                  <Textarea
                    {...register("hotelDescription")}
                    placeholder="Descreva a acomodação, sua localização, diferenciais e quartos..."
                    rows={3}
                  />
                </Field>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground block">
                    Facilidades / Amenidades
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {AMENITIES_LIST.map((amenity) => {
                      const selected = watchHotelAmenities?.includes(amenity);
                      return (
                        <Button
                          key={amenity}
                          type="button"
                          variant="outline"
                          onClick={() => {
                            const current = watchHotelAmenities || [];
                            const next = selected
                              ? current.filter((x) => x !== amenity)
                              : [...current, amenity];
                            setValue("hotelAmenities", next, { shouldValidate: true });
                          }}
                          className={`px-3 py-2 h-11 min-h-11 sm:h-8 sm:min-h-8 rounded-lg text-xs font-medium border transition-colors duration-200 cursor-pointer ${
                            selected
                              ? "bg-brand/10 border-brand text-brand shadow-brand/10"
                              : "bg-surface-alt/55 border-border/70 text-muted-foreground hover:border-muted-foreground/30"
                          }`}
                        >
                          {amenity}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-border">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <Hotel className="size-4 text-brand" />
                      <span>Hotéis Adicionais / Circuito Split Stay ({extraHotels.length})</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setExtraHotels((prev) => [
                          ...prev,
                          { id: `ex-hotel-${Date.now()}`, hotel_name: "", destination: watchDestination || "", board_basis: "Café da Manhã", stars: 4 },
                        ])
                      }
                      className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-4" />
                      <span>Hotel Adicional</span>
                    </Button>
                  </div>
                  {extraHotels.map((eh, hIdx) => (
                    <div key={eh.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-lg border border-border bg-card">
                      <Input
                        placeholder="Nome do Hotel"
                        value={eh.hotel_name}
                        onChange={(e) =>
                          setExtraHotels((prev) => prev.map((item, i) => (i === hIdx ? { ...item, hotel_name: e.target.value } : item)))
                        }
                        className="h-11 text-xs rounded-lg sm:col-span-2"
                      />
                      <Input
                        placeholder="Cidade / Etapa"
                        value={eh.destination || ""}
                        onChange={(e) =>
                          setExtraHotels((prev) => prev.map((item, i) => (i === hIdx ? { ...item, destination: e.target.value } : item)))
                        }
                        className="h-11 text-xs rounded-lg"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setExtraHotels((prev) => prev.filter((_, i) => i !== hIdx))}
                        className="h-11 min-h-11 rounded-lg text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4 mr-1" />
                        <span>Remover</span>
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-3 pb-2 border-b border-border">
                  <Video className="h-5 w-5 text-brand" />
                  <h3 className="font-semibold text-base">Vídeo Promocional</h3>
                </div>

                <Field label="Link do Vídeo (YouTube)" error={errors.youtubeUrl?.message}>
                  <Input
                    {...register("youtubeUrl")}
                    placeholder="Ex: https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                  />
                  <p className="ds-meta text-muted-foreground mt-1">
                    Insira a URL de um vídeo promocional para ser incorporado na página de vendas
                    B2C.
                  </p>
                </Field>
              </div>
            )}

            {/* STEP 3: PRICING TIERS & EXTRA OPTIONS */}
            {step === 3 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="flex items-center justify-between pb-2 border-b border-border">
                  <div className="flex items-center gap-2">
                    <BedDouble className="h-5 w-5 text-brand" />
                    <h3 className="font-semibold text-base">Acomodações</h3>
                  </div>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={populateDefaultPricingTiers}
                    className="h-8 text-xs text-brand border border-brand/20 hover:bg-brand/5 min-h-11 sm:min-h-0"
                  >
                    Gerar Tarifas Padrão
                  </Button>
                </div>

                {/* Form to add a new pricing tier */}
                <div className="p-4 rounded-card border border-border bg-surface-alt/10 space-y-4">
                  <h4 className="ds-label-caps tracking-wider text-muted-foreground">
                    Nova Tarifa
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <Input
                        placeholder="Nome da acomodação (ex: Quarto Individual)"
                        value={newTierName}
                        onChange={(e) => setNewTierName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Input
                        type="number"
                        placeholder="Preço (R$)"
                        value={newTierPrice}
                        onChange={(e) =>
                          setNewTierPrice(e.target.value === "" ? "" : Number(e.target.value))
                        }
                        className="font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Descrição complementar (ex: Privativo para 1 adulto)"
                      value={newTierDesc}
                      onChange={(e) => setNewTierDesc(e.target.value)}
                      className="flex-1"
                    />
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => {
                        if (!newTierName.trim() || newTierPrice === "") {
                          toast.error("Preencha nome e preço da tarifa.");
                          return;
                        }
                        const current = watchPricingTiers || [];
                        setValue(
                          "pricingTiers",
                          [
                            ...current,
                            {
                              name: newTierName.trim(),
                              price: Number(newTierPrice),
                              description: newTierDesc.trim(),
                            },
                          ],
                          { shouldValidate: true },
                        );
                        setNewTierName("");
                        setNewTierPrice("");
                        setNewTierDesc("");
                        toast.success("Tarifa adicionada!");
                      }}
                      className="h-9 text-xs border border-border px-3 shrink-0 min-h-11 sm:min-h-0"
                    >
                      <Plus className="h-4 w-4 mr-1" /> Adicionar
                    </Button>
                  </div>
                </div>

                {/* List of pricing tiers */}
                <div className="space-y-2">
                  {watchPricingTiers && watchPricingTiers.length > 0 ? (
                    watchPricingTiers.map((tier, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-3 rounded-lg border border-border bg-surface text-xs"
                      >
                        <div>
                          <strong className="text-sm font-semibold">{tier.name}</strong>
                          {tier.description && (
                            <p className="text-muted-foreground mt-1">{tier.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-brand text-sm">
                            {formatCurrency(tier.price)}
                          </span>
                          <Button
                            type="button"
                            onClick={() => {
                              setValue(
                                "pricingTiers",
                                watchPricingTiers.filter((_, i) => i !== idx),
                                { shouldValidate: true },
                              );
                            }}
                            className="text-muted-foreground hover:text-danger p-1"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-4 border border-dashed border-border rounded-lg text-xs text-muted-foreground">
                      Nenhuma tarifa adicionada. Clientes usarão o preço base do pacote.
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-4 pb-2 border-b border-border">
                  <Layers className="h-5 w-5 text-brand" />
                  <h3 className="font-semibold text-base">Serviços Extras</h3>
                </div>

                {/* Form to add a new extra option */}
                <div className="p-4 rounded-card border border-border bg-surface-alt/10 space-y-4">
                  <h4 className="ds-label-caps tracking-wider text-muted-foreground">
                    Novo Opcional
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <Input
                        placeholder="Nome do opcional (ex: Seguro Viagem Premium)"
                        value={newExtraName}
                        onChange={(e) => setNewExtraName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Input
                        type="number"
                        placeholder="Preço (R$)"
                        value={newExtraPrice}
                        onChange={(e) =>
                          setNewExtraPrice(e.target.value === "" ? "" : Number(e.target.value))
                        }
                        className="font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Descrição complementar (ex: Cobertura médica nacional)"
                      value={newExtraDesc}
                      onChange={(e) => setNewExtraDesc(e.target.value)}
                      className="flex-1"
                    />
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => {
                        if (!newExtraName.trim() || newExtraPrice === "") {
                          toast.error("Preencha nome e preço do opcional.");
                          return;
                        }
                        const current = watchExtraOptions || [];
                        setValue(
                          "extraOptions",
                          [
                            ...current,
                            {
                              name: newExtraName.trim(),
                              price: Number(newExtraPrice),
                              description: newExtraDesc.trim(),
                            },
                          ],
                          { shouldValidate: true },
                        );
                        setNewExtraName("");
                        setNewExtraPrice("");
                        setNewExtraDesc("");
                        toast.success("Serviço opcional adicionado!");
                      }}
                      className="h-9 text-xs border border-border px-3 shrink-0 min-h-11 sm:min-h-0"
                    >
                      <Plus className="h-4 w-4 mr-1" /> Adicionar
                    </Button>
                  </div>
                </div>

                {/* List of extra options */}
                <div className="space-y-2">
                  {watchExtraOptions && watchExtraOptions.length > 0 ? (
                    watchExtraOptions.map((ext, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-3 rounded-lg border border-border bg-surface text-xs"
                      >
                        <div>
                          <strong className="text-sm font-semibold">{ext.name}</strong>
                          {ext.description && (
                            <p className="text-muted-foreground mt-1">{ext.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-success text-sm">
                            +{formatCurrency(ext.price)}
                          </span>
                          <Button
                            type="button"
                            onClick={() => {
                              setValue(
                                "extraOptions",
                                watchExtraOptions.filter((_, i) => i !== idx),
                                { shouldValidate: true },
                              );
                            }}
                            className="text-muted-foreground hover:text-danger p-1"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-4 border border-dashed border-border rounded-lg text-xs text-muted-foreground">
                      Nenhum serviço opcional cadastrado.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: VALUES & INCLUSIONS (originally Step 2) */}
            {step === 4 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                <Field label="Preço Base por Pessoa (R$) *" error={errors.price?.message}>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    {...register("price", { valueAsNumber: true })}
                    className="text-lg font-mono text-brand"
                  />
                </Field>
                <label className="flex items-center gap-2 text-sm mt-8">
                  <Input
                    type="checkbox"
                    {...register("hasFlights")}
                    className="rounded text-brand focus:ring-brand"
                  />
                  Incluir Voos no Pacote Base
                </label>

                {/* Condições Comerciais & Pagamento Unificadas */}
                <div className="p-5 rounded-2xl bg-card border border-border space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-border">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                      <DollarSign className="size-4 text-primary" />
                      <span>Condições Comerciais & Pagamento</span>
                    </div>
                    {(watchPrice || 0) > 0 && (
                      <span className="text-xs font-mono font-bold text-primary">
                        Até {watchMaxInstallments}x de R${" "}
                        {((watchPrice || 0) / watchMaxInstallments).toLocaleString("pt-BR", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Field label={`Parcelamento no Cartão (${watchMaxInstallments}x)`}>
                        <input
                          type="range"
                          min={1}
                          max={24}
                          step={1}
                          value={watchMaxInstallments}
                          onChange={(e) =>
                            setValue("maxInstallments", Number(e.target.value), {
                              shouldValidate: true,
                            })
                          }
                          className="w-full h-2 rounded-full accent-primary cursor-pointer mt-3"
                          aria-label="Máximo de parcelas no cartão"
                        />
                      </Field>
                    </div>

                    <div className="space-y-1">
                      <Field label="Parcelas Sem Juros">
                        <Input
                          type="number"
                          min={1}
                          max={watchMaxInstallments}
                          value={watchFeeFreeInstallments}
                          onChange={(e) =>
                            setValue("feeFreeInstallments", Number(e.target.value), {
                              shouldValidate: true,
                            })
                          }
                          className="h-11 text-xs font-mono"
                        />
                      </Field>
                    </div>

                    <div className="space-y-1">
                      <Field label="Desconto à Vista no PIX (%)">
                        <Input
                          type="number"
                          min={0}
                          max={50}
                          value={watchPixDiscountPercent}
                          onChange={(e) =>
                            setValue("pixDiscountPercent", Number(e.target.value), {
                              shouldValidate: true,
                            })
                          }
                          className="h-11 text-xs font-mono"
                        />
                      </Field>
                    </div>

                    <div className="space-y-2 sm:col-span-3 p-3 rounded-lg bg-muted/20 border border-border/50">
                      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none min-h-11">
                        <input
                          type="checkbox"
                          checked={watchApplyDepositRule}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setValue("applyDepositRule", checked, { shouldValidate: true });
                            if (checked && watchDepositPercent <= 0) {
                              setValue("depositPercent", 10, { shouldValidate: true });
                            } else if (!checked) {
                              setValue("depositPercent", 0, { shouldValidate: true });
                            }
                          }}
                          className="rounded size-4 text-primary focus:ring-primary"
                        />
                        <span>Aplicar Regra de Sinal Antecipado + Saldo neste grupo</span>
                      </label>

                      {watchApplyDepositRule && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/30">
                          <Field label="Sinal Mínimo de Entrada (%)">
                            <Input
                              type="number"
                              min={5}
                              max={90}
                              value={watchDepositPercent || 10}
                              onChange={(e) =>
                                setValue("depositPercent", Math.min(90, Math.max(5, Number(e.target.value) || 10)), {
                                  shouldValidate: true,
                                })
                              }
                              className="h-11 text-xs font-mono"
                            />
                          </Field>
                          <div className="flex items-end">
                            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none min-h-11 px-3 rounded-lg border border-border/60 bg-background w-full">
                              <input
                                type="checkbox"
                                checked={watchFullPaymentBeforeDeparture}
                                onChange={(e) =>
                                  setValue("fullPaymentBeforeDeparture", e.target.checked, { shouldValidate: true })
                                }
                                className="rounded size-4 text-primary focus:ring-primary"
                              />
                              <span>Quitação total até a data do embarque</span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-border">
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={watchAcceptsBoleto}
                        onChange={(e) =>
                          setValue("acceptsBoleto", e.target.checked, { shouldValidate: true })
                        }
                        className="rounded size-4 text-primary focus:ring-primary"
                      />
                      <span>Aceita Boleto Bancário Parcelado</span>
                    </label>
                    {watchAcceptsBoleto && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <Field label="Máximo de Parcelas no Boleto">
                          <Input
                            type="number"
                            min={1}
                            max={24}
                            value={watchBoletoInstallments}
                            onChange={(e) =>
                              setValue("boletoInstallments", Number(e.target.value), {
                                shouldValidate: true,
                              })
                            }
                            className="h-11 text-xs font-mono"
                          />
                        </Field>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-border">
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={watchAllowOnlineGatewayPayment}
                        onChange={(e) =>
                          setValue("allowOnlineGatewayPayment", e.target.checked, { shouldValidate: true })
                        }
                        className="rounded size-4 text-primary focus:ring-primary"
                      />
                      <span>Habilitar Pagamento Online via Gateway (Cartão / PIX)</span>
                    </label>
                    {watchAllowOnlineGatewayPayment && (
                      <div className="pt-1">
                        <Field label="Link / URL de Pagamento Direto (Opcional)">
                          <Input
                            type="url"
                            value={watchPaymentGatewayUrl}
                            onChange={(e) =>
                              setValue("paymentGatewayUrl", e.target.value, { shouldValidate: true })
                            }
                            placeholder="https://seguro.agencia.com.br/checkout/..."
                            className="h-11 text-xs font-mono"
                          />
                        </Field>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Includes */}
                  <div className="space-y-3">
                    <Field label="O que está incluso" error={errors.includes?.message}>
                      <div className="flex gap-2">
                        <Input
                          value={newInclude}
                          onChange={(e) => setNewInclude(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (newInclude.trim()) {
                                setValue("includes", [...watchIncludes, newInclude.trim()], {
                                  shouldValidate: true,
                                });
                                setNewInclude("");
                              }
                            }
                          }}
                          placeholder="Ex: Café da manhã"
                        />
                        <Button
                          variant="ghost"
                          type="button"
                          onClick={() => {
                            if (newInclude.trim()) {
                              setValue("includes", [...watchIncludes, newInclude.trim()], {
                                shouldValidate: true,
                              });
                              setNewInclude("");
                            }
                          }}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </Field>
                    <div className="flex flex-col gap-2">
                      {watchIncludes.map((inc, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between bg-success/10 text-success text-xs py-2 px-3 rounded-full border border-success/20"
                        >
                          <span className="flex items-center gap-2">
                            <Check className="h-3 w-3" /> {inc}
                          </span>
                          <Button
                            type="button"
                            onClick={() =>
                              setValue(
                                "includes",
                                watchIncludes.filter((_, idx) => idx !== i),
                                { shouldValidate: true },
                              )
                            }
                            className="hover:text-danger"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                      {watchIncludes.length === 0 && (
                        <div className="text-xs text-muted-foreground italic">
                          Nenhum item adicionado.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Excludes */}
                  <div className="space-y-3">
                    <Field label="O que NÃO está incluso" error={errors.excludes?.message}>
                      <div className="flex gap-2">
                        <Input
                          value={newExclude}
                          onChange={(e) => setNewExclude(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (newExclude.trim()) {
                                setValue("excludes", [...watchExcludes, newExclude.trim()], {
                                  shouldValidate: true,
                                });
                                setNewExclude("");
                              }
                            }
                          }}
                          placeholder="Ex: Taxa de turismo"
                        />
                        <Button
                          variant="ghost"
                          type="button"
                          onClick={() => {
                            if (newExclude.trim()) {
                              setValue("excludes", [...watchExcludes, newExclude.trim()], {
                                shouldValidate: true,
                              });
                              setNewExclude("");
                            }
                          }}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </Field>
                    <div className="flex flex-col gap-2">
                      {watchExcludes.map((exc, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between bg-danger/10 text-danger text-xs py-2 px-3 rounded-full border border-danger/20"
                        >
                          <span className="flex items-center gap-2">
                            <X className="h-3 w-3" /> {exc}
                          </span>
                          <Button
                            type="button"
                            onClick={() =>
                              setValue(
                                "excludes",
                                watchExcludes.filter((_, idx) => idx !== i),
                                { shouldValidate: true },
                              )
                            }
                            className="hover:text-danger/70"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                      {watchExcludes.length === 0 && (
                        <div className="text-xs text-muted-foreground italic">
                          Nenhum item adicionado.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: ITINERARY (originally Step 3) */}
            {step === 5 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                <Field label="Imagem de Capa (Banner)" error={errors.coverUrl?.message}>
                  {watchCoverUrl ? (
                    <div className="relative w-full h-40 rounded-card border border-border overflow-hidden group">
                      <img src={watchCoverUrl} alt="Cover" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-background/80 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Button
                          type="button"
                          onClick={() => setValue("coverUrl", "", { shouldValidate: true })}
                          className="text-danger flex items-center gap-2 text-sm font-bold bg-surface px-4 py-2 rounded-lg border border-danger/30 hover:bg-danger hover:text-foreground transition-colors"
                        >
                          <Trash2 className="h-4 w-4" /> Remover Imagem
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative">
                      <Input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        disabled={uploading}
                        className="hidden"
                        id="cover-upload"
                      />
                      <label
                        htmlFor="cover-upload"
                        className="flex flex-col items-center justify-center w-full h-40 rounded-card border-2 border-dashed border-border/60 bg-surface hover:border-brand/50 hover:bg-surface-alt/50 cursor-pointer transition-colors"
                      >
                        {uploading ? (
                          <div className="h-6 w-6 animate-spin motion-reduce:animate-none rounded-full border-2 border-brand border-t-transparent mb-2" />
                        ) : (
                          <Upload className="h-8 w-8 text-muted-foreground/50 mb-2" />
                        )}
                        <span className="text-sm font-semibold text-muted-foreground">
                          {uploading ? "Enviando..." : "Clique para fazer upload da capa"}
                        </span>
                        <span className="ds-meta text-muted-foreground mt-1 uppercase tracking-widest">
                          Recomendado: 1200x800px
                        </span>
                      </label>
                    </div>
                  )}
                </Field>

                <div className="border-t border-border pt-5">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-semibold text-sm">Itinerário Dia-a-Dia</h4>
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() =>
                        setValue(
                          "itinerary",
                          [
                            ...watchItinerary,
                            { day_number: watchItinerary.length + 1, title: "", description: "" },
                          ],
                          { shouldValidate: true },
                        )
                      }
                      className="h-8 text-xs gap-2 border border-border min-h-11 sm:min-h-0"
                    >
                      <Plus className="h-3.5 w-3.5" /> Adicionar Dia
                    </Button>
                  </div>

                  <div className="space-y-4">
                    {watchItinerary.map((day, idx) => (
                      <div
                        key={idx}
                        className="flex gap-4 p-4 rounded-card border border-border/60 bg-surface-alt/20"
                      >
                        <div className="flex flex-col items-center gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/10 text-brand font-bold text-xs">
                            {idx + 1}
                          </div>
                          <Button
                            type="button"
                            onClick={() =>
                              setValue(
                                "itinerary",
                                watchItinerary
                                  .filter((_, i) => i !== idx)
                                  .map((d, i) => ({ ...d, day_number: i + 1 })),
                                { shouldValidate: true },
                              )
                            }
                            className="text-muted-foreground/50 hover:text-danger mt-auto pb-1"
                            title="Remover dia"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="flex-1 space-y-3">
                          <Input
                            placeholder={`Título do Dia ${idx + 1} (ex: Chegada em Gramado)`}
                            value={day.title}
                            onChange={(e) =>
                              setValue(
                                "itinerary",
                                watchItinerary.map((d, i) =>
                                  i === idx ? { ...d, title: e.target.value } : d,
                                ),
                                { shouldValidate: true },
                              )
                            }
                            className="font-semibold"
                          />
                          <Textarea
                            placeholder="Descrição rica das atividades do dia..."
                            rows={3}
                            value={day.description}
                            onChange={(e) =>
                              setValue(
                                "itinerary",
                                watchItinerary.map((d, i) =>
                                  i === idx ? { ...d, description: e.target.value } : d,
                                ),
                                { shouldValidate: true },
                              )
                            }
                          />
                        </div>
                      </div>
                    ))}
                    {watchItinerary.length === 0 && (
                      <div className="text-center py-6 border border-dashed border-border/50 rounded-card text-xs text-muted-foreground">
                        Nenhum dia adicionado ao itinerário.
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-border">
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={watchAllowOnlineGatewayPayment}
                        onChange={(e) =>
                          setValue("allowOnlineGatewayPayment", e.target.checked, { shouldValidate: true })
                        }
                        className="rounded size-4 text-primary focus:ring-primary"
                      />
                      <span>Habilitar Pagamento Online via Gateway (Cartão / PIX)</span>
                    </label>
                    {watchAllowOnlineGatewayPayment && (
                      <div className="pt-1">
                        <Field label="Link / URL de Pagamento Direto (Opcional)">
                          <Input
                            type="url"
                            value={watchPaymentGatewayUrl}
                            onChange={(e) =>
                              setValue("paymentGatewayUrl", e.target.value, { shouldValidate: true })
                            }
                            placeholder="https://seguro.agencia.com.br/checkout/..."
                            className="h-11 text-xs font-mono"
                          />
                        </Field>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 6: REVIEW & PUBLISH (originally Step 4) */}
            {step === 6 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="rounded-card border border-border bg-surface-alt/20 p-6 flex flex-col sm:flex-row gap-6">
                  {watchCoverUrl ? (
                    <img
                      src={watchCoverUrl}
                      alt="Cover"
                      className="w-full h-40 sm:w-32 sm:h-32 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-full h-40 sm:w-32 sm:h-32 rounded-lg bg-surface flex items-center justify-center border border-dashed border-border shrink-0">
                      <Map className="h-8 w-8 text-muted-foreground/30" />
                    </div>
                  )}
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-foreground">
                      {watchTitle || "Sem título"}
                    </h3>
                    <p className="text-sm text-muted-foreground mb-3">
                      {watchDestination || "Destino não informado"}
                    </p>

                    <div className="grid grid-cols-2 gap-y-2 text-xs">
                      <div className="flex flex-col col-span-2">
                        <span className="text-muted-foreground">Hospedagem:</span>
                        <strong>
                          {watchHotelName ? (
                            <span className="flex items-center gap-1">
                              {watchHotelName} ({watchHotelStars}{" "}
                              <Star className="h-3 w-3 fill-warning text-warning-strong inline" />)
                            </span>
                          ) : (
                            "Sem hospedagem cadastrada"
                          )}
                        </strong>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-muted-foreground">Preço Base:</span>
                        <strong className="text-brand font-mono text-sm">
                          R$ {watchPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </strong>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-muted-foreground">Condição Comercial:</span>
                        <strong className="text-xs">
                          Até {watchMaxInstallments}x{" "}
                          {watchPixDiscountPercent > 0 ? `· ${watchPixDiscountPercent}% OFF no PIX` : ""}
                        </strong>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-muted-foreground">Vagas:</span>
                        <strong>{watchSeats} pessoas</strong>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-muted-foreground">Saída:</span>
                        <strong>
                          {watchDeparture
                            ? new Date(watchDeparture + "T00:00:00").toLocaleDateString("pt-BR")
                            : "A definir"}
                        </strong>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-muted-foreground">Retorno:</span>
                        <strong>
                          {watchRet
                            ? new Date(watchRet + "T00:00:00").toLocaleDateString("pt-BR")
                            : "A definir"}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {watchPricingTiers && watchPricingTiers.length > 0 && (
                  <div className="space-y-2 rounded-card border border-border bg-surface p-5">
                    <h4 className="ds-label-caps text-muted-foreground mb-2 flex items-center gap-2">
                      <BedDouble className="h-4 w-4" /> Tarifas de Acomodação (
                      {watchPricingTiers.length})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {watchPricingTiers.map((t, idx) => (
                        <div
                          key={idx}
                          className="bg-surface-alt/40 p-3 rounded-lg flex justify-between items-center"
                        >
                          <span>{t.name}</span>
                          <strong className="font-mono text-brand">
                            {formatCurrency(t.price)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {watchExtraOptions && watchExtraOptions.length > 0 && (
                  <div className="space-y-2 rounded-card border border-border bg-surface p-5">
                    <h4 className="ds-label-caps text-muted-foreground mb-2 flex items-center gap-2">
                      <Layers className="h-4 w-4" /> Opcionais Cadastrados (
                      {watchExtraOptions.length})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {watchExtraOptions.map((e, idx) => (
                        <div
                          key={idx}
                          className="bg-surface-alt/40 p-3 rounded-lg flex justify-between items-center"
                        >
                          <span>{e.name}</span>
                          <strong className="font-mono text-success">
                            +{formatCurrency(e.price)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-4 rounded-card border border-border bg-surface p-5">
                  <h4 className="ds-label-caps text-muted-foreground">Opções de Publicação</h4>

                  <div className="flex items-center gap-3">
                    <Input type="checkbox" id="isPublic" {...register("isPublic")} />
                    <label
                      htmlFor="isPublic"
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                    >
                      Publicar no Portal B2C
                    </label>
                  </div>
                  <p className="text-xs text-muted-foreground pl-7">
                    Se marcado, esta excursão ficará visível publicamente no site da agência para
                    clientes comprarem online.
                  </p>

                  <div className="pt-2">
                    <Field label="Status Operacional" error={errors.status?.message}>
                      <Select {...register("status")} className="max-w-xs">
                        <option value="draft">Rascunho (Não iniciada)</option>
                        <option value="open">Abertas inscrições</option>
                        <option value="confirmed">Confirmada / Lotada</option>
                      </Select>
                    </Field>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-border bg-surface-alt/30 px-6 py-4 shrink-0">
          <Button
            variant="ghost"
            type="button"
            onClick={handleBack}
            disabled={step === 0}
            className="gap-2 w-28"
          >
            <ChevronLeft className="h-4 w-4" /> Voltar
          </Button>

          <div className="flex gap-3">
            <Button variant="ghost" type="button" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            {step < STEPS.length - 1 ? (
              <Button variant="default" type="button" onClick={handleNext} className="gap-2 w-32">
                Próximo <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                variant="outline"
                type="submit"
                disabled={submitting}
                className="w-40 font-bold tracking-wider"
              >
                {submitting ? "SALVANDO..." : "CRIAR EXCURSÃO"}
              </Button>
            )}
          </div>
        </div>
      </form>
    </SheetPage>
  );
}
