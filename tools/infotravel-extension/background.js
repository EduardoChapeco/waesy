// Waesy Sync • Background Service Worker (Manifest V3) v2.5.0
importScripts("core.js");

const Core = self.WaesyCore;
const MAX_SYNC_LOGS = 200;
const MAX_QUEUE_ITEMS = 200;
const CLOUD_FETCH_TIMEOUT_MS = 15000;
const LOCAL_COLLECTOR_PROBE_TTL_MS = 60000;
let localCollectorState = { available: false, checkedAt: 0 };

async function fetchWithTimeout(url, options = {}, timeoutMs = CLOUD_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function isLocalCollectorAvailable() {
  const now = Date.now();
  if (now - localCollectorState.checkedAt < LOCAL_COLLECTOR_PROBE_TTL_MS) {
    return localCollectorState.available;
  }
  localCollectorState.checkedAt = now;
  try {
    const res = await fetchWithTimeout("http://127.0.0.1:3333/api/status", { method: "GET" }, 1200);
    localCollectorState.available = Boolean(res && res.ok);
  } catch {
    localCollectorState.available = false;
  }
  return localCollectorState.available;
}

let storeWriteChain = Promise.resolve();
function runSerializedStoreOp(fn) {
  const next = storeWriteChain.then(fn);
  storeWriteChain = next.catch(() => {});
  return next;
}

async function loadAndHealStore() {
  const data = await chrome.storage.local.get([
    "reservasColetadas",
    "alertasReservas",
    "alertasExpiradas",
    "autoSyncCloud",
    "waesyToken",
    "waesyServerUrl",
    "schemaVersion",
  ]);
  const migrated = Core.migrateStore(data);
  const totals = Core.computeTotals(migrated.reservas);
  if (migrated.changed || data.schemaVersion !== Core.SCHEMA_VERSION) {
    await chrome.storage.local.set({
      schemaVersion: Core.SCHEMA_VERSION,
      reservasColetadas: migrated.reservas,
      alertasReservas: migrated.alertas,
      alertasExpiradas: [],
      totalPassageiros: totals.pax,
      totalVendas: totals.vendasCents / 100,
      totalVendasCents: totals.vendasCents,
      totalComissao: totals.comissaoCents / 100,
      totalComissaoCents: totals.comissaoCents,
    });
  }
  return { data, reservas: migrated.reservas, alertas: migrated.alertas, totals };
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(
    ["waesyServerUrl", "waesyToken", "autoSyncCloud", "reservasColetadas", "alertasReservas", "alertasExpiradas", "cotacoesRecentes", "pacingMin", "pacingMax"],
    (existing) => {
      const safePacingMin = Math.max(3, Number(existing.pacingMin) || 3);
      const safePacingMax = Math.max(safePacingMin + 5, Number(existing.pacingMax) || 8);
      const migrated = Core.migrateStore(existing);
      const totals = Core.computeTotals(migrated.reservas);
      chrome.storage.local.set({
        schemaVersion: Core.SCHEMA_VERSION,
        waesyServerUrl: existing.waesyServerUrl || "https://waesy.com.br",
        waesyToken: existing.waesyToken || "",
        autoSyncCloud: existing.autoSyncCloud !== undefined ? existing.autoSyncCloud : true,
        reservasColetadas: migrated.reservas,
        alertasReservas: migrated.alertas,
        alertasExpiradas: [],
        cotacoesRecentes: existing.cotacoesRecentes || [],
        pendingSyncQueue: [],
        syncLogs: [],
        totalPassageiros: totals.pax,
        totalVendas: totals.vendasCents / 100,
        totalVendasCents: totals.vendasCents,
        totalComissao: totals.comissaoCents / 100,
        totalComissaoCents: totals.comissaoCents,
        isSyncing: false,
        pacingMin: safePacingMin,
        pacingMax: safePacingMax,
      });
    },
  );
  chrome.alarms.create("waesy_sync_retry", { periodInMinutes: 2 });
  console.log("[Waesy Sync] Extensão v2.4.0 inicializada com WaesyCore.");
});

chrome.runtime.onStartup.addListener(() => {
  void runSerializedStoreOp(async () => {
    await loadAndHealStore();
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "waesy_sync_retry") {
    void flushPendingQueue();
  }
});

async function appendPersistedLog(text, logType = "info") {
  try {
    const data = await chrome.storage.local.get(["syncLogs"]);
    const logs = Array.isArray(data.syncLogs) ? data.syncLogs : [];
    const time = new Date().toLocaleTimeString("pt-BR");
    logs.push({ time, text, logType });
    if (logs.length > MAX_SYNC_LOGS) {
      logs.splice(0, logs.length - MAX_SYNC_LOGS);
    }
    await chrome.storage.local.set({ syncLogs: logs });
  } catch {
    // ignore
  }
}

async function enqueuePendingItem(entry) {
  try {
    const data = await chrome.storage.local.get(["pendingSyncQueue"]);
    const queue = Array.isArray(data.pendingSyncQueue) ? data.pendingSyncQueue : [];
    queue.push({ ...entry, queuedAt: new Date().toISOString() });
    if (queue.length > MAX_QUEUE_ITEMS) {
      queue.splice(0, queue.length - MAX_QUEUE_ITEMS);
    }
    await chrome.storage.local.set({ pendingSyncQueue: queue });
  } catch {
    // ignore
  }
}

async function postJsonAuthenticated(path, body, retries = 1) {
  const data = await chrome.storage.local.get(["waesyServerUrl", "waesyToken"]);
  const serverUrl = (data.waesyServerUrl || "https://waesy.com.br").replace(/\/+$/, "");
  const token = (data.waesyToken || "").trim();

  if (!token) {
    return { ok: false, skipped: true, status: 401, error: "Token de ingestão não configurado." };
  }

  let lastResult = { ok: false, status: 0, error: "Erro de rede" };
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(
        `${serverUrl}${path}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        },
        CLOUD_FETCH_TIMEOUT_MS,
      );
      const json = await res.json().catch(() => ({}));
      lastResult = { ok: res.ok, status: res.status, data: json, error: json?.error };
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return lastResult;
      }
    } catch (err) {
      const msg = err?.name === "AbortError" ? "Tempo limite de conexão esgotado (15s)" : err?.message || "Erro de rede";
      lastResult = { ok: false, status: 0, error: msg };
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  return lastResult;
}

async function flushPendingQueue() {
  const data = await chrome.storage.local.get(["pendingSyncQueue", "waesyToken"]);
  const queue = Array.isArray(data.pendingSyncQueue) ? data.pendingSyncQueue : [];
  if (queue.length === 0 || !(data.waesyToken || "").trim()) return { flushed: 0, remaining: queue.length };

  const remaining = [];
  let flushed = 0;

  for (const entry of queue) {
    const res = await postJsonAuthenticated(entry.path, entry.body);
    if (res.ok) {
      flushed++;
    } else if (res.status === 0 || res.status >= 500) {
      remaining.push(entry);
    }
  }

  await chrome.storage.local.set({ pendingSyncQueue: remaining });
  if (flushed > 0) {
    await appendPersistedLog(`Fila offline sincronizada: ${flushed} item(ns) enviados.`, "success");
  }
  return { flushed, remaining: remaining.length };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "SYNC_LOG") {
    void appendPersistedLog(message.text, message.logType || "info");
    return false;
  }

  if (message.type === "NEW_RESERVATION_DATA") {
    handleNewReservation(message.data)
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (message.type === "RECORD_ALERT_ROWS") {
    handleRecordAlerts(message.alerts || [])
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (message.type === "CLEAR_RESERVATIONS_HISTORY") {
    runSerializedStoreOp(async () => {
      await chrome.storage.local.set({
        schemaVersion: Core.SCHEMA_VERSION,
        reservasColetadas: [],
        alertasReservas: [],
        alertasExpiradas: [],
        totalPassageiros: 0,
        totalVendas: 0,
        totalVendasCents: 0,
        totalComissao: 0,
        totalComissaoCents: 0,
      });
      try {
        chrome.runtime.sendMessage({ type: "RESERVATIONS_UPDATED" }).catch(() => {});
      } catch {
        // popup fechado
      }
      return { cleared: true };
    })
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (message.type === "MIGRATE_AND_HEAL_STORE") {
    runSerializedStoreOp(async () => {
      const state = await loadAndHealStore();
      return { totals: state.totals, reservasCount: state.reservas.length, alertasCount: state.alertas.length };
    })
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (message.type === "QUOTE_CAPTURED") {
    handleQuoteCaptured(message.payload)
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (message.type === "SYNC_RESERVATIONS_CLOUD") {
    syncAllStoredReservationsToCloud(message.reservations)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || "Falha ao sincronizar" }));
    return true;
  }

  if (message.type === "FLUSH_SYNC_QUEUE") {
    flushPendingQueue()
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }
});

async function handleQuoteCaptured(q) {
  try {
    const data = await chrome.storage.local.get(["cotacoesRecentes", "autoSyncCloud", "waesyToken"]);
    const list = data.cotacoesRecentes || [];
    const key = `${q.operatorSlug || "generic"}:${q.sourcePage}:${q.destinationCity}:${q.startDate}:${q.totalCents}`;
    const existsIdx = list.findIndex(
      (item) =>
        `${item.operatorSlug || "generic"}:${item.sourcePage}:${item.destinationCity}:${item.startDate}:${item.totalCents}` ===
        key,
    );
    if (existsIdx >= 0) {
      list[existsIdx] = q;
    } else {
      list.unshift(q);
      if (list.length > 50) list.pop();
    }
    await chrome.storage.local.set({ cotacoesRecentes: list });

    if (data.autoSyncCloud === false || !(data.waesyToken || "").trim()) {
      return { stored: true, synced: false };
    }

    const payload = {
      operatorSlug: q.operatorSlug || "generic",
      sourcePage: q.sourcePage || "carrinho",
      originCity: q.originCity || null,
      destinationCity: q.destinationCity,
      startDate: q.startDate,
      endDate: q.endDate || null,
      adultsCount: q.adultsCount || 1,
      childrenCount: q.childrenCount || 0,
      currency: q.currency || "BRL",
      totalCents: q.totalCents,
      perAdultCents: q.perAdultCents || null,
      taxesCents: q.taxesCents || 0,
      items: q.items || [],
      rawPayloadJson: q,
    };

    const res = await postJsonAuthenticated("/api/v1/ingest/infotravel-quotes", payload);
    if (!res.ok && !res.skipped) {
      await enqueuePendingItem({ path: "/api/v1/ingest/infotravel-quotes", body: payload });
      await appendPersistedLog(
        `Cotação ${q.destinationCity} enfileirada para retry (${res.error || "HTTP " + res.status}).`,
        "warn",
      );
      return { stored: true, synced: false, queued: true };
    }

    if (res.ok) {
      await appendPersistedLog(
        `Cotação ${q.destinationCity} enviada ao Radar (${res.data?.opportunitiesGenerated || 0} oportunidades).`,
        "success",
      );
    }
    return { stored: true, synced: res.ok, data: res.data };
  } catch (err) {
    return { stored: false, synced: false, error: err?.message };
  }
}

function buildReservationPayloadItem(r) {
  return {
    id: String(r.id),
    operatorSlug: r.operatorSlug || "generic",
    status: r.status || "Confirmada",
    criacao: r.criacao || "",
    checkIn: r.checkIn || "",
    checkOut: r.checkOut || "",
    valorTotal: r.valorTotal || "0,00",
    taxas: r.taxas || "0,00",
    impostos: r.impostos || "0,00",
    comissao: r.comissao || "0,00",
    contato: r.contato || "",
    email: r.email || "",
    telefone: r.telefone || "",
    hotel: r.hotel || r.destino || "",
    destino: r.destino || r.hotel || "",
    localizador: r.localizador || String(r.id),
    acomodacao: r.acomodacao || "Standard",
    regimeAlimentar: r.regimeAlimentar || "",
    vendedor: r.vendedor || "",
    unidade: r.unidade || "",
    observacoes: r.observacoes || "",
    emergencia24h: r.emergencia24h || "",
    regrasCancelamento: r.regrasCancelamento || "",
    formaPagto: r.formaPagto || "Faturado",
    statusPagto: r.statusPagto || "Aprovado",
    scoreConfianca: Number(r.scoreConfianca) || 75,
    bancoEmissor: r.bancoEmissor || "Operadora Direto",
    parcelamento: r.parcelamento || "1x",
    passageiros: (r.passageiros || []).map((p) => ({
      nome: p.nome || "Passageiro",
      tipo: p.tipo || "ADT",
      birthDate: p.nasc || p.birthDate || "",
      nasc: p.nasc || p.birthDate || "",
      idade: p.idade || "",
      cpf: p.cpf || "",
      rg: p.rg || "",
      passaporte: p.passaporte || "",
      validadeDocumento: p.validadeDocumento || "",
      email: p.email || "",
      telefone: p.telefone || "",
      nacionalidade: p.nacionalidade || "",
      quarto: p.quarto || "",
      assento: p.assento || "",
      titular: Boolean(p.titular),
    })),
    voos: Array.isArray(r.voos) ? r.voos : [],
    hoteis: Array.isArray(r.hoteis) ? r.hoteis : [],
    transfers: Array.isArray(r.transfers) ? r.transfers : [],
    passeios: Array.isArray(r.passeios) ? r.passeios : [],
    seguros: Array.isArray(r.seguros) ? r.seguros : [],
    boletos: Array.isArray(r.boletos) ? r.boletos : [],
    documentos: Array.isArray(r.documentos) ? r.documentos : [],
  };
}

async function syncAllStoredReservationsToCloud(explicitList) {
  const data = await chrome.storage.local.get(["reservasColetadas", "waesyToken"]);
  if (!(data.waesyToken || "").trim()) {
    return { ok: false, error: "Configure o Token de Ingestão na aba Conexão Waesy." };
  }
  const rawList = Array.isArray(explicitList) ? explicitList : data.reservasColetadas || [];
  const list = rawList.filter((r) => Core.isCountableRecord(r));
  if (list.length === 0) {
    return {
      ok: true,
      totalSent: 0,
      newProcessed: 0,
      reconciledTripsCount: 0,
      updatedTripsCount: 0,
      reconciledCustomersCount: 0,
      reconciledLeadsCount: 0,
      boletosUpserted: 0,
      documentsUpserted: 0,
      totalPax: 0,
    };
  }

  let newProcessed = 0;
  let reconciledTripsCount = 0;
  let updatedTripsCount = 0;
  let reconciledCustomersCount = 0;
  let reconciledLeadsCount = 0;
  let boletosUpserted = 0;
  let documentsUpserted = 0;
  let totalPax = 0;
  const CHUNK = 40;

  for (let i = 0; i < list.length; i += CHUNK) {
    const slice = list.slice(i, i + CHUNK).map(buildReservationPayloadItem);
    const operatorCode = slice[0]?.operatorSlug || "generic";
    const res = await postJsonAuthenticated("/api/v1/ingest/infotravel-reservations", {
      operatorCode,
      sourceKind: "browser_extension",
      items: slice,
    });
    if (!res.ok) {
      return { ok: false, error: res.error || `HTTP ${res.status}` };
    }
    newProcessed += res.data?.newProcessed || 0;
    reconciledTripsCount += res.data?.reconciledTripsCount || 0;
    updatedTripsCount += res.data?.updatedTripsCount || 0;
    reconciledCustomersCount += res.data?.reconciledCustomersCount || 0;
    reconciledLeadsCount += res.data?.reconciledLeadsCount || 0;
    boletosUpserted += res.data?.boletosUpserted || 0;
    documentsUpserted += res.data?.documentsUpserted || 0;
    totalPax += res.data?.totalPax || 0;
  }

  return {
    ok: true,
    totalSent: list.length,
    newProcessed,
    reconciledTripsCount,
    updatedTripsCount,
    reconciledCustomersCount,
    reconciledLeadsCount,
    boletosUpserted,
    documentsUpserted,
    totalPax,
  };
}

function handleRecordAlerts(incomingAlerts) {
  return runSerializedStoreOp(async () => {
    const state = await loadAndHealStore();
    let store = { reservas: state.reservas, alertas: state.alertas };
    for (const a of Array.isArray(incomingAlerts) ? incomingAlerts : []) {
      if (!a || !a.id) continue;
      store = Core.applyAlert(store, a);
    }
    const totals = Core.computeTotals(store.reservas);
    await chrome.storage.local.set({
      schemaVersion: Core.SCHEMA_VERSION,
      reservasColetadas: store.reservas,
      alertasReservas: store.alertas,
      totalPassageiros: totals.pax,
      totalVendas: totals.vendasCents / 100,
      totalVendasCents: totals.vendasCents,
      totalComissao: totals.comissaoCents / 100,
      totalComissaoCents: totals.comissaoCents,
    });
    try {
      chrome.runtime.sendMessage({ type: "RESERVATIONS_UPDATED" }).catch(() => {});
    } catch {
      // popup fechado
    }
    return { alertasCount: store.alertas.length, totals };
  });
}

function handleNewReservation(reservation) {
  return runSerializedStoreOp(() => _handleNewReservationSerial(reservation));
}

async function _handleNewReservationSerial(reservation) {
  const state = await loadAndHealStore();
  const data = state.data;
  const incomingId = String(reservation?.id || "").trim();
  if (!incomingId) return { cloudSynced: false };

  const totalCents =
    reservation.totalCents != null
      ? Number(reservation.totalCents) || 0
      : Core.parseMoneyToCents(reservation.valorTotal);
  const classificacao =
    reservation.classificacao ||
    Core.classifyReservation({
      tipo: reservation.tipoProduto,
      statusLabel: reservation.statusLista || reservation.status,
      pagamento: reservation.statusPagtoLista || "",
      totalCents,
    });

  let store = { reservas: state.reservas, alertas: state.alertas };
  if (!classificacao.countable) {
    store = Core.applyAlert(store, {
      id: incomingId,
      ...classificacao,
      tipoProduto: reservation.tipoProduto || "",
      operatorSlug: reservation.operatorSlug || "",
      totalCents,
      status: reservation.statusLista || reservation.status || "",
    });
  } else {
    store = Core.applyValidRecord(store, {
      ...reservation,
      id: incomingId,
      totalCents,
      valorTotal: Core.formatCents(totalCents),
      classificacao,
      schemaVersion: Core.SCHEMA_VERSION,
    });
  }

  const totals = Core.computeTotals(store.reservas);

  await chrome.storage.local.set({
    schemaVersion: Core.SCHEMA_VERSION,
    reservasColetadas: store.reservas,
    alertasReservas: store.alertas,
    alertasExpiradas: [],
    totalPassageiros: totals.pax,
    totalVendas: totals.vendasCents / 100,
    totalVendasCents: totals.vendasCents,
    totalComissao: totals.comissaoCents / 100,
    totalComissaoCents: totals.comissaoCents,
  });

  try {
    chrome.runtime.sendMessage({ type: "RESERVATIONS_UPDATED" }).catch(() => {});
  } catch {
    // popup fechado
  }

  if (!classificacao.countable) {
    return { cloudSynced: false, alertRecorded: true };
  }

  let cloudSynced = false;
  if (data.autoSyncCloud !== false && (data.waesyToken || "").trim()) {
    const cloudPayload = {
      operatorCode: reservation.operatorSlug || "generic",
      sourceKind: "browser_extension",
      items: [buildReservationPayloadItem(reservation)],
    };
    const cloudRes = await postJsonAuthenticated("/api/v1/ingest/infotravel-reservations", cloudPayload);
    if (cloudRes.ok) {
      cloudSynced = true;
    } else if (!cloudRes.skipped) {
      await enqueuePendingItem({
        path: "/api/v1/ingest/infotravel-reservations",
        body: cloudPayload,
      });
    }
  }

  try {
    if (await isLocalCollectorAvailable()) {
      await fetchWithTimeout(
        "http://127.0.0.1:3333/salvar",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            resId: reservation.id,
            operatorSlug: reservation.operatorSlug,
            status: reservation.status,
            criacao: reservation.criacao,
            checkIn: reservation.checkIn,
            checkOut: reservation.checkOut,
            contato: reservation.contato,
            email: reservation.email,
            telefone: reservation.telefone,
            hotel: reservation.hotel || reservation.destino,
            destino: reservation.destino || reservation.hotel,
            acomodacao: reservation.acomodacao,
            localizador: reservation.localizador || reservation.id,
            regimeAlimentar: reservation.regimeAlimentar || "",
            vendedor: reservation.vendedor || "",
            unidade: reservation.unidade || "",
            observacoes: reservation.observacoes || "",
            emergencia24h: reservation.emergencia24h || "",
            regrasCancelamento: reservation.regrasCancelamento || "",
            totalCompra: reservation.valorTotal,
            taxas: reservation.taxas,
            impostos: reservation.impostos,
            formaPagto: reservation.formaPagto,
            statusPagto: reservation.statusPagto,
            scoreConfianca: reservation.scoreConfianca,
            bancoEmissor: reservation.bancoEmissor,
            parcelamento: reservation.parcelamento,
            comissaoTotal: reservation.comissao,
            passageiros: reservation.passageiros,
            voos: reservation.voos || [],
            hoteis: reservation.hoteis || [],
            transfers: reservation.transfers || [],
            passeios: reservation.passeios || [],
            seguros: reservation.seguros || [],
            boletos: reservation.boletos || [],
            documentos: reservation.documentos || [],
          }),
        },
        3000,
      ).catch(() => {
        localCollectorState.available = false;
      });
    }
  } catch {
    // Coletor local opcional indisponível
  }

  return { cloudSynced };
}
