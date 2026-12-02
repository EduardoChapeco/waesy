/**
 * hotels-resorts-catalog.ts — Banco Central de Hotéis, Resorts e Pousadas
 * Dados estruturados de resorts renomados do Brasil e redes mundiais.
 */

export interface HotelRecord {
  id?: string;
  name: string;
  city: string;
  state: string;
  country: string;
  stars: number;
  regime_options: string[];
  description: string;
  bio_bullets: string[];
  badges: string[];
  airport_distance?: string;
  website?: string;
  phone?: string;
  internal_rating: number;
  cover_photo_url: string;
  photos: string[];
  room_categories: Array<{
    id: string;
    name: string;
    description: string;
    capacity_adults: number;
    capacity_children: number;
    max_guests: number;
    bedding: string;
    size_m2: number;
    amenities: string[];
    cover_photo_url?: string;
  }>;
  policies: {
    check_in: string;
    check_out: string;
    children_policy: string;
    pet_friendly: boolean;
    cancellation: string;
    voltage: string;
  };
  structure: {
    water_park: boolean;
    heated_pool: boolean;
    beachfront: boolean;
    kids_club: boolean;
    spa: boolean;
    gym: boolean;
    all_inclusive: boolean;
    tennis_court: boolean;
  };
}

export const GLOBAL_HOTELS_RESORTS_CATALOG: HotelRecord[] = [
  {
    name: "Salinas do Maragogi All Inclusive Resort",
    city: "Maragogi",
    state: "AL",
    country: "Brasil",
    stars: 5,
    regime_options: ["All Inclusive"],
    description: "Eleito um dos melhores resorts all inclusive do mundo. Localizado à beira-mar na paradisíaca Costa dos Corais em Alagoas, conta com estrutura completa cortada pelo Rio Maragogi.",
    bio_bullets: [
      "All Inclusive com comidas e bebidas 24 horas",
      "Complexo aquático de 1.500m² com piscinas e toboáguas",
      "Pé na areia com mar calmo e águas mornas cristalinas",
      "Clubinho infantil com monitores das 9h às 21h",
      "Centro náutico com caiaque e stand-up paddle inclusos",
    ],
    badges: ["All Inclusive", "Pé na Areia", "Familiar", "Eco-friendly"],
    airport_distance: "125 km do Aeroporto de Maceió (MCZ) / 130 km do Recife (REC)",
    website: "https://www.salinas.com.br/maragogi",
    internal_rating: 4.9,
    cover_photo_url: "",
    photos: [
      "",
      "",
      "",
    ],
    room_categories: [
      {
        id: "salinas-std",
        name: "Apartamento Standard",
        description: "Acomodação confortável voltada para jardins tropicais com varanda e rede.",
        capacity_adults: 2,
        capacity_children: 2,
        max_guests: 4,
        bedding: "1 Cama Queen ou 2 Camas de Casal",
        size_m2: 29,
        amenities: ["Ar Condicionado", "Frigobar Abastecido", "TV Smart 43\"", "Cofre Digital", "Wi-Fi Grátis", "Varanda com Rede"],
      },
      {
        id: "salinas-frente-mar",
        name: "Apartamento Frente Mar",
        description: "Vista privilegiada para o mar de Maragogi com acesso direto aos gramados da praia.",
        capacity_adults: 3,
        capacity_children: 1,
        max_guests: 4,
        bedding: "1 Cama King + 1 Sofá Cama",
        size_m2: 38,
        amenities: ["Vista Mar Panorâmica", "Máquina Nespresso", "Frigobar Premium", "Roupões", "Smart TV 55\""],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "Até 2 crianças de até 12 anos gratuitas no mesmo quarto dos pais",
      pet_friendly: false,
      cancellation: "Cancelamento gratuito até 15 dias antes do check-in",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: false,
      beachfront: true,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: true,
      tennis_court: true,
    },
  },
  {
    name: "Costão do Santinho Resort Golf & Spa",
    city: "Florianópolis",
    state: "SC",
    country: "Brasil",
    stars: 5,
    regime_options: ["All Inclusive", "Pensão Completa"],
    description: "Um dos resorts mais premiados do Brasil, localizado entre dunas, morros e o mar preservado da Praia do Santinho em Florianópolis.",
    bio_bullets: [
      "All Inclusive VIP com 6 restaurantes temáticos",
      "Parque aquático com piscinas aquecidas cobertas e abertas",
      "Reserva arqueológica particular e trilhas ecológicas",
      "Espetáculos teatrais noturnos e recreação premiada",
      "Spa Costão com tratamentos holísticos e hidroterapia",
    ],
    badges: ["All Inclusive", "Pé na Areia", "Spa", "Golfe", "Piscinas Aquecidas"],
    airport_distance: "42 km do Aeroporto de Florianópolis (FLN)",
    website: "https://www.costao.com.br",
    internal_rating: 4.8,
    cover_photo_url: "",
    photos: [
      "",
      "",
    ],
    room_categories: [
      {
        id: "costao-apartamento-vila",
        name: "Apartamento Vila Portuguesa",
        description: "Charme açoriano com sala integrada, sacada e vista para a natureza preservada.",
        capacity_adults: 2,
        capacity_children: 2,
        max_guests: 4,
        bedding: "1 Cama Casal King + Bicama",
        size_m2: 45,
        amenities: ["Sala de Estar", "Cozinha de Apoio", "Ar Condicionado", "Sacada", "Cofre"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "11:00",
      children_policy: "Cortesia para 1 criança de até 3 anos no mesmo apartamento",
      pet_friendly: false,
      cancellation: "Cancelamento reembolsável conforme regras de tarifa",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: true,
      beachfront: true,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: true,
      tennis_court: true,
    },
  },
  {
    name: "Beach Park Acqua Resort",
    city: "Aquiraz / Fortaleza",
    state: "CE",
    country: "Brasil",
    stars: 5,
    regime_options: ["Café da Manhã", "Meia Pensão"],
    description: "Resort anexo ao maior parque aquático da América Latina, com a famosa piscina Acqualink que leva os hóspedes diretamente ao parque flutuando.",
    bio_bullets: [
      "Acesso ilimitado e exclusivo ao Beach Park Aqua Park",
      "Piscina Acqualink com correnteza até a entrada do parque",
      "Espaço Kids Club com recreação especializada",
      "Pé na areia na paradisíaca Praia Porto das Dunas",
    ],
    badges: ["Parque Aquático", "Pé na Areia", "Família", "Lazer Radical"],
    airport_distance: "26 km do Aeroporto de Fortaleza (FOR)",
    website: "https://www.beachpark.com.br",
    internal_rating: 4.8,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "acqua-suite-junior",
        name: "Suíte Júnior",
        description: "Ampla suíte familiar com varanda e vista para as piscinas.",
        capacity_adults: 3,
        capacity_children: 1,
        max_guests: 4,
        bedding: "1 Cama Casal Queen + 1 Sofá-Cama",
        size_m2: 53,
        amenities: ["Varanda Ampla", "Micro-ondas", "Frigobar", "Wi-Fi", "Ar Split"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "Até 2 crianças de até 12 anos gratuitas no quarto dos responsáveis",
      pet_friendly: false,
      cancellation: "Cancelamento até 7 dias úteis antes sem custo",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: false,
      beachfront: true,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Rio Quente Resorts - Hotel Pousada",
    city: "Rio Quente",
    state: "GO",
    country: "Brasil",
    stars: 4,
    regime_options: ["Meia Pensão"],
    description: "Pioneiro no turismo de águas termais naturais correntes no Brasil, com acesso irrestrito ao Hot Park e à Praia do Cerrado.",
    bio_bullets: [
      "Acesso ilimitado ao Hot Park e Parque das Fontes 24h",
      "Águas termais naturais renovadas constantemente a 37,5°C",
      "Praia artificial de águas quentes no coração do cerrado",
      "Gastronomia goiana e internacional inclusa no buffet",
    ],
    badges: ["Águas Termais", "Hot Park", "Parque Aquático", "Natureza"],
    airport_distance: "27 km do Aeroporto de Caldas Novas (CAL) / 170 km de Goiânia (GYN)",
    website: "https://www.rioquente.com.br",
    internal_rating: 4.7,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "hotel-pousada-std",
        name: "Apartamento Standard",
        description: "Quarto clássico aconchegante ao lado do Parque das Fontes.",
        capacity_adults: 2,
        capacity_children: 2,
        max_guests: 4,
        bedding: "2 Camas de Casal",
        size_m2: 32,
        amenities: ["Ar Condicionado", "Frigobar", "TV a Cabo", "Cofre"],
      },
    ],
    policies: {
      check_in: "14:00",
      check_out: "10:00",
      children_policy: "Crianças de até 11 anos não pagam quando acomodadas com 2 adultos",
      pet_friendly: false,
      cancellation: "Conforme regras da tarifa",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: true,
      beachfront: false,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Wish Foz do Iguaçu Resort",
    city: "Foz do Iguaçu",
    state: "PR",
    country: "Brasil",
    stars: 5,
    regime_options: ["Café da Manhã", "Meia Pensão"],
    description: "Resort sofisticado em formato de vila americana, com campo de golfe profissional de 18 buracos e a poucos minutos das Cataratas do Iguaçu.",
    bio_bullets: [
      "Campo de Golfe profissional de 18 buracos assinado por Erik Larsen",
      "Vilas arborizadas com piscinas privativas para cada conjunto",
      "Restaurantes de alta gastronomia: Forneria di Como e The Grill",
      "Proximidade com a Tríplice Fronteira e Cataratas",
    ],
    badges: ["Golfe", "Luxo", "Gastronomia", "Perto das Cataratas"],
    airport_distance: "6 km do Aeroporto Internacional de Foz do Iguaçu (IGU)",
    website: "https://www.wishhotels.com.br/wish-foz-do-iguacu",
    internal_rating: 4.8,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "wish-premier",
        name: "Apartamento Premier",
        description: "Espaço sofisticado com varanda e vista para o campo de golfe ou jardins.",
        capacity_adults: 2,
        capacity_children: 1,
        max_guests: 3,
        bedding: "1 Cama King ou 2 Queen",
        size_m2: 36,
        amenities: ["Varanda Privativa", "Enxoval Trussardi", "Ar Split", "Smart TV 50\""],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "1 criança de até 12 anos grátis",
      pet_friendly: true,
      cancellation: "Cancelamento sem penalidade até 48 horas antes",
      voltage: "110V e 220V",
    },
    structure: {
      water_park: false,
      heated_pool: true,
      beachfront: false,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Nannai Muro Alto Resort",
    city: "Ipojuca / Porto de Galinhas",
    state: "PE",
    country: "Brasil",
    stars: 5,
    regime_options: ["Meia Pensão"],
    description: "Referência máxima de luxo e exclusividade no Nordeste. Bangalôs sobre espelhos d'água na praia de Muro Alto com piscina natural formada por arrecifes.",
    bio_bullets: [
      "Bangalôs sobre a água com piscina privativa",
      "Paredão de arrecifes com piscinas naturais de águas calmas",
      "Gastronomia premiada com frutos do mar refinados",
      "Nannai SPA by L'Occitane com terapias exclusivas",
      "Chá da tarde cortesia servido diariamente",
    ],
    badges: ["Super Luxo", "Casais & Lua de Mel", "Pé na Areia", "Spa L'Occitane"],
    airport_distance: "55 km do Aeroporto Internacional do Recife (REC)",
    website: "https://www.nannai.com.br",
    internal_rating: 5.0,
    cover_photo_url: "",
    photos: [
      "",
      "",
    ],
    room_categories: [
      {
        id: "nannai-bangalo-master",
        name: "Bangalô Master Beira-Mar",
        description: "Bangalô exclusivo de 2 andares em madeira nobre, hidromassagem e piscina privativa debruçada na praia.",
        capacity_adults: 2,
        capacity_children: 0,
        max_guests: 2,
        bedding: "1 Cama King Size com Dossel",
        size_m2: 120,
        amenities: ["Piscina Privativa", "Hidromassagem Dupla", "Café Servido no Bangalô", "Adega Climatizada"],
      },
    ],
    policies: {
      check_in: "14:00",
      check_out: "12:00",
      children_policy: "Aceita crianças apenas a partir de 12 anos em períodos determinados",
      pet_friendly: false,
      cancellation: "Consulte regras de alta temporada",
      voltage: "220V",
    },
    structure: {
      water_park: false,
      heated_pool: false,
      beachfront: true,
      kids_club: false,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Tivoli Ecoresort Praia do Forte",
    city: "Mata de São João / Praia do Forte",
    state: "BA",
    country: "Brasil",
    stars: 5,
    regime_options: ["Meia Pensão"],
    description: "Um ecoresort paradisíaco inserido em 300 hectares de mata atlântica preservada e 12 km de praias de areia branca protegidas por recifes de corais.",
    bio_bullets: [
      "Arquitetura integrada à natureza e sustentabilidade",
      "Clube infantil Caretta Caretta com biólogos e monitores",
      "Anantara Spa com massagens ayurvédicas e rituais tailandeses",
      "8 piscinas, sendo 1 com borda infinita debruçada no mar",
      "Observatório de baleias jubarte e Projeto Tamar ao lado",
    ],
    badges: ["Ecoresort", "Família & Crianças", "Spa Anantara", "Praia do Forte"],
    airport_distance: "57 km do Aeroporto Internacional de Salvador (SSA)",
    website: "https://www.tivolihotels.com",
    internal_rating: 4.9,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "tivoli-premium-ocean",
        name: "Apartamento Premium Vista Mar",
        description: "Quarto contemporâneo com varanda e rede tradicional baiana de frente para o mar.",
        capacity_adults: 2,
        capacity_children: 1,
        max_guests: 3,
        bedding: "1 Cama King ou 2 Queen",
        size_m2: 44,
        amenities: ["Varanda com Rede", "Vista Panorâmica do Mar", "Máquina Nespresso"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "Até 2 crianças de até 11 anos grátis",
      pet_friendly: false,
      cancellation: "Cancelamento flexível até 7 dias antes",
      voltage: "220V",
    },
    structure: {
      water_park: false,
      heated_pool: false,
      beachfront: true,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Transamerica Resort Comandatuba",
    city: "Una / Ilha de Comandatuba",
    state: "BA",
    country: "Brasil",
    stars: 5,
    regime_options: ["All Inclusive"],
    description: "Um resort all inclusive instalado em uma ilha privativa no sul da Bahia com aeroporto próprio na ilha, praia semi-deserta e mais de 80 opções de lazer.",
    bio_bullets: [
      "Aeroporto próprio no resort capaz de receber jatos comerciais",
      "Ilha privativa com 21 km de praias intocadas",
      "All Inclusive Premium com marcas consagradas",
      "Campo de Golfe Ocean Course de 18 buracos",
      "Parque náutico com esqui aquático e passeios de lancha",
    ],
    badges: ["All Inclusive", "Ilha Privativa", "Aeroporto Próprio", "Golfe"],
    airport_distance: "Aeroporto de Comandatuba (aeroporto privativo a 10 min de balsa)",
    website: "https://www.transamericacomandatuba.com.br",
    internal_rating: 4.8,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "transamerica-bangalo-praia",
        name: "Bangalô Praia",
        description: "Bangalô exclusivo no coqueiral a poucos passos da areia da praia.",
        capacity_adults: 2,
        capacity_children: 2,
        max_guests: 4,
        bedding: "1 Cama King + 2 Camas de Solteiro",
        size_m2: 52,
        amenities: ["Deck em Madeira", "Ar Central", "Frigobar All Inclusive Abastecido Diariamente"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "2 crianças de até 12 anos grátis",
      pet_friendly: true,
      cancellation: "Cancelamento até 15 dias antes sem custo",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: false,
      beachfront: true,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: true,
      tennis_court: true,
    },
  },
  {
    name: "Fazzenda Park Resort",
    city: "Gaspar / Blumenau",
    state: "SC",
    country: "Brasil",
    stars: 4,
    regime_options: ["Pensão Completa"],
    description: "Eleito o melhor hotel-fazenda do Brasil. Uma imensa propriedade no Vale Europeu com piscinas aquecidas, passeios a cavalo e gastronomia típica colonial.",
    bio_bullets: [
      "Maior piscina de espelho d'água aquecida da América do Sul",
      "Passeios a cavalo, charrete e pedalinho no lago inclusos",
      "5 refeições diárias no padrão colonial germânico-italiano",
      "Monitores e programação do amanhecer ao anoitecer",
      "Localização privilegiada no Vale Europeu Catarinense",
    ],
    badges: ["Hotel Fazenda", "Família", "Piscina Aquecida", "Gastronomia Colonial"],
    airport_distance: "40 km do Aeroporto de Navegantes (NVT)",
    website: "https://www.fazzenda.com.br",
    internal_rating: 4.9,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "fazzenda-suite-luxo",
        name: "Suíte Luxo Vale",
        description: "Quarto aconchegante com vista para as colinas verdes e lagos do resort.",
        capacity_adults: 2,
        capacity_children: 2,
        max_guests: 4,
        bedding: "1 Cama King + Bicama",
        size_m2: 38,
        amenities: ["Vista Panorâmica", "Ar Condicionado", "TV a Cabo", "Cofre"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "11:00",
      children_policy: "Crianças de até 12 anos têm tarifas especiais promocionais",
      pet_friendly: false,
      cancellation: "Cancelamento até 7 dias da data de check-in",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: true,
      beachfront: false,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Costão do Santinho Resort All Inclusive",
    city: "Florianópolis",
    state: "SC",
    country: "Brasil",
    stars: 5,
    regime_options: ["All Inclusive VIP"],
    description: "Um dos resorts all inclusive mais premiados do Brasil, localizado na paradisíaca Praia do Santinho com dunas, mata atlântica preservada e inscrições rupestres de 5 mil anos.",
    bio_bullets: [
      "Sistema All Inclusive VIP com 6 restaurantes temáticos e bebidas premium",
      "Complexo com 9 piscinas aquecidas internas e externas",
      "Costão SPA by L'Occitane com terapias holísticas",
      "Trilhas arqueológicas guiadas no Morro das Aranhas",
      "Acesso direto e exclusivo à praia do Santinho com serviço de praia",
    ],
    badges: ["All Inclusive", "Pé na Areia", "Spa L'Occitane", "Florianópolis"],
    airport_distance: "42 km do Aeroporto Internacional de Florianópolis (FLN)",
    website: "https://www.costao.com.br",
    internal_rating: 4.9,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "costao-apartamento-superior",
        name: "Apartamento Superior Vila Portuguesa",
        description: "Suíte ampla decorada no estilo açoriano com varanda e vista para os jardins ou mar.",
        capacity_adults: 2,
        capacity_children: 2,
        max_guests: 4,
        bedding: "1 Cama King + Bicama Solteiro",
        size_m2: 45,
        amenities: ["Varanda", "Ar Condicionado", "Frigobar All Inclusive", "Smart TV"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "11:00",
      children_policy: "Até 2 crianças de até 3 anos cortesia",
      pet_friendly: false,
      cancellation: "Cancelamento grátis até 14 dias antes do check-in",
      voltage: "220V",
    },
    structure: {
      water_park: true,
      heated_pool: true,
      beachfront: true,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: true,
      tennis_court: true,
    },
  },
  {
    name: "Ponta dos Ganchos Exclusive Resort",
    city: "Governador Celso Ramos",
    state: "SC",
    country: "Brasil",
    stars: 5,
    regime_options: ["Café da Manhã Degustação 10 Passos"],
    description: "Referência máxima em hotelaria de luxo e hospitalidade da chancela Relais & Châteaux na América Latina. Exclusividade e privacidade em uma península particular com praia de águas esmeralda.",
    bio_bullets: [
      "Membro da prestigiosa associação Relais & Châteaux",
      "Península particular com 25 bangalôs debruçados sobre o mar",
      "Café da manhã sem horário servido em menu degustação de 10 tempos",
      "Piscina interna aquecida com borda infinita e cinema privativo",
      "Spa Sisley Paris em tendas exclusivas na ponta da praia",
    ],
    badges: ["Relais & Châteaux", "Adults Only", "Ultra Luxo", "Península Privada"],
    airport_distance: "60 km do Aeroporto Internacional de Florianópolis (FLN)",
    website: "https://www.pontadosganchos.com.br",
    internal_rating: 5.0,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "ganchos-bangalo-especial",
        name: "Bangalô Especial Esmeralda",
        description: "310m² com piscina privativa aquecida com borda infinita para o mar, sauna com vista panorâmica e adega climatizada.",
        capacity_adults: 2,
        capacity_children: 0,
        max_guests: 2,
        bedding: "1 Cama King Size com Lençóis de Algodão Egípcio 600 Fios",
        size_m2: 310,
        amenities: ["Piscina Privativa Aquecida", "Sauna Seca com Vista Mar", "Adega de Vinhos", "Deck Panorâmico"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "Hotel exclusivo para adultos e jovens a partir de 18 anos",
      pet_friendly: false,
      cancellation: "Cancelamento até 30 dias de antecedência",
      voltage: "220V",
    },
    structure: {
      water_park: false,
      heated_pool: true,
      beachfront: true,
      kids_club: false,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
  {
    name: "Carmel Taíba Exclusive Resort",
    city: "São Gonçalo do Amarante / Taíba",
    state: "CE",
    country: "Brasil",
    stars: 5,
    regime_options: ["Café da Manhã Gourmet Incluso"],
    description: "Erguido sobre uma falésia na Praia da Taíba, o resort alia arquitetura tropical contemporânea, vilas com piscinas privativas e a autêntica gastronomia dos pescadores cearenses.",
    bio_bullets: [
      "Arquitetura assinada por Marcelo Franco e paisagismo de Alex Hanazaki",
      "Vilas suspensas na falésia com piscina privativa e hidromassagem externa",
      "Piscina principal de borda infinita em formato orgânico de frente para o mar",
      "Spa Carmel by Caudalie com rituais de vinoterapia francesa",
      "Experiência de pesca artesanal e frutos do mar na brasa",
    ],
    badges: ["Design & Arquitetura", "Praia Secreta", "Spa Caudalie", "Ceará"],
    airport_distance: "75 km do Aeroporto Internacional de Fortaleza (FOR)",
    website: "https://www.carmelresorts.com.br",
    internal_rating: 4.9,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "carmel-vila-falesia",
        name: "Vila Falésia com Piscina Privativa",
        description: "Espaço intimista com piscina privativa aquecida, deck em madeira nobre e vista deslumbrante das ondas da Taíba.",
        capacity_adults: 2,
        capacity_children: 1,
        max_guests: 3,
        bedding: "1 Cama King Size",
        size_m2: 120,
        amenities: ["Piscina Privativa", "Amenities Caudalie", "Máquina Nespresso", "Soundbar Marshall"],
      },
    ],
    policies: {
      check_in: "15:00",
      check_out: "12:00",
      children_policy: "Crianças bem-vindas com supervisão dos pais",
      pet_friendly: false,
      cancellation: "Cancelamento até 15 dias do check-in",
      voltage: "220V",
    },
    structure: {
      water_park: false,
      heated_pool: true,
      beachfront: true,
      kids_club: false,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: false,
    },
  },
  {
    name: "Wish Serrano Resort & Convention",
    city: "Gramado",
    state: "RS",
    country: "Brasil",
    stars: 5,
    regime_options: ["Café da Manhã Colonial"],
    description: "Um resort icônico no coração de Gramado cercado por um bosque de araucárias nativas. Piscinas térmicas, gastronomia internacional e tradição serrana.",
    bio_bullets: [
      "Localizado no centro de Gramado a poucos passos da Rua Coberta",
      "Parque termal com piscinas aquecidas cobertas e hidromassagens",
      "Restaurante Forneria di Serrano e tradicional parrilla gaúcha",
      "Espaço Kids exclusivo com equipe de entretenimento",
      "Spa completo com saunas seca e úmida",
    ],
    badges: ["Serra Gaúcha", "Piscina Térmica", "Centro de Gramado", "Tradição"],
    airport_distance: "115 km do Aeroporto Internacional de Porto Alegre (POA) / 70 km de Caxias (CXJ)",
    website: "https://www.wishhotels.com",
    internal_rating: 4.8,
    cover_photo_url: "",
    photos: [
      "",
    ],
    room_categories: [
      {
        id: "wish-suite-araucaria",
        name: "Suíte Luxo Araucária",
        description: "Quarto aconchegante com calefação central, banheira de imersão e vista para o bosque nativo.",
        capacity_adults: 2,
        capacity_children: 1,
        max_guests: 3,
        bedding: "1 Cama King",
        size_m2: 38,
        amenities: ["Calefação", "Banheira de Imersão", "Smart TV", "Frigobar"],
      },
    ],
    policies: {
      check_in: "14:00",
      check_out: "12:00",
      children_policy: "Até 1 criança de até 10 anos cortesia acompanhada de 2 adultos",
      pet_friendly: true,
      cancellation: "Cancelamento até 7 dias da data de check-in",
      voltage: "220V",
    },
    structure: {
      water_park: false,
      heated_pool: true,
      beachfront: false,
      kids_club: true,
      spa: true,
      gym: true,
      all_inclusive: false,
      tennis_court: true,
    },
  },
];


/**
 * Normaliza o nome do hotel para indexação fonética e deduplicação
 */
export function normalizeHotelName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Gera slug canônico determinístico para URLs de hotéis (/turismo/hoteis/$slug)
 */
export function slugifyHotelName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Busca de hotéis no catálogo estático SSOT com suporte a nome, cidade, estado e badges
 */
export function searchHotelsCatalog(query: string, limit = 20): HotelRecord[] {
  const normalized = normalizeHotelName(query);
  if (!normalized) return GLOBAL_HOTELS_RESORTS_CATALOG.slice(0, limit);

  const tokens = normalized.split(" ").filter((t) => t.length > 1);

  return GLOBAL_HOTELS_RESORTS_CATALOG.filter((hotel) => {
    const hotelNorm = normalizeHotelName(hotel.name);
    const cityNorm = normalizeHotelName(hotel.city);
    const stateNorm = normalizeHotelName(hotel.state);
    const countryNorm = normalizeHotelName(hotel.country);

    if (
      hotelNorm.includes(normalized) ||
      cityNorm.includes(normalized) ||
      stateNorm.includes(normalized)
    ) {
      return true;
    }

    const combined = `${hotelNorm} ${cityNorm} ${stateNorm} ${countryNorm}`;
    return tokens.every((token) => combined.includes(token));
  }).slice(0, limit);
}

/**
 * Busca hotel canônico por nome exato ou slug aproximado
 */
export function getHotelByNameOrSlug(identifier: string): HotelRecord | undefined {
  const norm = normalizeHotelName(identifier.replace(/-/g, " "));
  return GLOBAL_HOTELS_RESORTS_CATALOG.find((hotel) => {
    const hotelNorm = normalizeHotelName(hotel.name);
    const slug = hotelNorm.replace(/\s+/g, "-");
    return hotelNorm === norm || slug === norm || hotel.id === identifier;
  });
}
