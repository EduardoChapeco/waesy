import { rankFlightsLocal } from "../utils/flight-scorer.js";

const CHECKIN_LINKS = [
  { label: "LATAM Airlines", url: "https://www.latamairlines.com/br/pt/check-in" },
  { label: "GOL Linhas Aéreas", url: "https://b2c.voegol.com.br/check-in/" },
  { label: "Azul Linhas Aéreas", url: "https://checkin.voeazul.com.br/" },
  { label: "TAP Air Portugal", url: "https://www.flytap.com/pt-br/check-in" },
  { label: "Copa Airlines", url: "https://checkin.copaair.com/" },
];

let currentSession = null;

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === btn));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${target}`));
  });
});

async function callWaesyApi(path, options = {}) {
  if (!currentSession?.scopedToken || !currentSession?.apiBaseUrl) {
    return null;
  }
  const resp = await fetch(`${currentSession.apiBaseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${currentSession.scopedToken}`,
      ...(options.headers || {}),
    },
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  return resp.json();
}

function renderCheckinLinks(remoteItems = []) {
  const linksContainer = document.getElementById("checkin-links");
  linksContainer.textContent = "";
  if (Array.isArray(remoteItems) && remoteItems.length > 0) {
    remoteItems.slice(0, 10).forEach((item) => {
      const a = document.createElement("a");
      a.href = item.checkin?.checkinUrl || "https://usewaesy.pages.dev/workspace/turismo/embarques";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "link-btn";
      a.textContent = `${item.title || "Embarque"} · ${item.locatorCode || "PNR"}`;
      linksContainer.appendChild(a);
    });
    return;
  }
  CHECKIN_LINKS.forEach((item) => {
    const a = document.createElement("a");
    a.href = item.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "link-btn";
    a.textContent = item.label;
    linksContainer.appendChild(a);
  });
}

async function refreshSession() {
  const res = await chrome.runtime.sendMessage({ type: "WAESY_EXT_GET_SESSION" });
  const dot = document.getElementById("status-dot");
  const badge = document.getElementById("session-badge");
  const info = document.getElementById("session-info");
  const expiresMs = res?.session?.expiresAt ? Date.parse(res.session.expiresAt) : 0;

  if (res?.session?.scopedToken && (!expiresMs || expiresMs > Date.now())) {
    currentSession = res.session;
    dot.classList.add("online");
    badge.textContent = "Conectado";
    info.textContent = `Loja: ${res.session.storeId}\nExpira: ${res.session.expiresAt}\nEscopos: ${(res.session.scopes || []).join(", ")}`;
    try {
      const queue = await callWaesyApi("/api/v1/extension/checkin-queue", { method: "GET" });
      renderCheckinLinks(queue?.items || []);
    } catch {
      renderCheckinLinks([]);
    }
  } else {
    if (res?.session?.scopedToken && expiresMs && expiresMs <= Date.now()) {
      await chrome.runtime.sendMessage({ type: "WAESY_EXT_CLEAR_SESSION" });
    }
    currentSession = null;
    dot.classList.remove("online");
    badge.textContent = "Desconectado";
    info.textContent = "Nenhuma sessão ativa encontrada.";
    renderCheckinLinks([]);
  }
}

async function queryActiveTabAndMatch(type, outId) {
  const out = document.getElementById(outId);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    out.textContent = "Nenhuma aba ativa encontrada.";
    return;
  }
  try {
    const context = await chrome.tabs.sendMessage(tab.id, { type });
    let crmMatch = null;
    if (currentSession?.scopedToken && (context?.phoneHint || context?.senderEmail)) {
      try {
        crmMatch = await callWaesyApi("/api/v1/extension/match-contact", {
          method: "POST",
          body: JSON.stringify({
            channel: context.channel,
            phone: context.phoneHint || null,
            email: context.senderEmail || null,
          }),
        });
      } catch (apiErr) {
        crmMatch = { error: apiErr.message };
      }
    }
    out.textContent = JSON.stringify({ context, crmMatch }, null, 2);
  } catch {
    out.textContent = "Abra a página correspondente (WhatsApp Web ou Gmail) e tente novamente.";
  }
}

document.getElementById("btn-refresh").addEventListener("click", refreshSession);
document.getElementById("btn-disconnect").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "WAESY_EXT_CLEAR_SESSION" });
  await refreshSession();
});
document.getElementById("btn-read-wa").addEventListener("click", () =>
  queryActiveTabAndMatch("WAESY_READ_WHATSAPP_CONTEXT", "wa-output"),
);
document.getElementById("btn-read-gmail").addEventListener("click", () =>
  queryActiveTabAndMatch("WAESY_READ_GMAIL_CONTEXT", "gmail-output"),
);
document.getElementById("btn-score-demo").addEventListener("click", async () => {
  const sample = [
    { id: "Direto + Bagagem", priceCents: 340000, totalDurationMinutes: 540, stopsCount: 0, checkedBagIncluded: true, refundable: true },
    { id: "1 Parada MIA 65m", priceCents: 310000, totalDurationMinutes: 890, stopsCount: 1, connectionAirports: ["MIA"], minLayoverMinutes: 65 },
  ];
  const out = document.getElementById("scorer-output");
  if (currentSession?.scopedToken) {
    try {
      const serverRes = await callWaesyApi("/api/v1/extension/flight-score", {
        method: "POST",
        body: JSON.stringify({ profile: "balanced", options: sample }),
      });
      out.textContent = JSON.stringify(serverRes?.ranked || [], null, 2);
      return;
    } catch {
      // fallback to local deterministic engine
    }
  }
  out.textContent = JSON.stringify(rankFlightsLocal(sample), null, 2);
});

refreshSession();
