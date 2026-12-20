// Waesy Sync • Popup Controller v2.5.0
document.addEventListener("DOMContentLoaded", async () => {
  const Core = window.WaesyCore;
  const Exporters = window.WaesyExporters;

  function sendRuntimeSafe(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (resp) => {
          const err = chrome.runtime.lastError;
          if (err) {
            resolve({ ok: false, error: err.message });
            return;
          }
          resolve(resp || null);
        });
      } catch (e) {
        resolve({ ok: false, error: e?.message || "Erro de comunicação" });
      }
    });
  }

  async function sendTabMessageWithAutoInject(tabId, payload) {
    const trySend = () =>
      new Promise((resolve) => {
        try {
          chrome.tabs.sendMessage(tabId, payload, (resp) => {
            const err = chrome.runtime.lastError;
            if (err) {
              resolve({ ok: false, error: err.message, resp: null });
              return;
            }
            resolve({ ok: true, error: null, resp: resp || null });
          });
        } catch (e) {
          resolve({ ok: false, error: e?.message || "Falha ao comunicar com aba", resp: null });
        }
      });

    let result = await trySend();
    if (!result.ok && /Receiving end does not exist|Could not establish connection/i.test(result.error || "")) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          files: ["core.js", "content.js"],
        });
        await new Promise((r) => setTimeout(r, 250));
        result = await trySend();
      } catch {
        // Permissão de host ainda não concedida
      }
    }
    return result;
  }

  // Elementos de UI
  const statusBadge = document.getElementById("statusBadge");
  const inlineBanner = document.getElementById("inlineBanner");
  const operatorPill = document.getElementById("operatorPill");
  const activatePortalBtn = document.getElementById("activatePortalBtn");
  const statReservas = document.getElementById("statReservas");
  const statReservasSub = document.getElementById("statReservasSub");
  const statPassageiros = document.getElementById("statPassageiros");
  const statPassageirosSub = document.getElementById("statPassageirosSub");
  const statVendas = document.getElementById("statVendas");
  const statComissao = document.getElementById("statComissao");
  const alertsCard = document.getElementById("alertsCard");
  const alertsSummaryBadge = document.getElementById("alertsSummaryBadge");
  const alertsList = document.getElementById("alertsList");
  const pacingSlider = document.getElementById("pacingSlider");
  const pacingLabel = document.getElementById("pacingLabel");
  const toggleSyncBtn = document.getElementById("toggleSyncBtn");
  const toggleSyncText = document.getElementById("toggleSyncText");
  const dashExportXlsxBtn = document.getElementById("dashExportXlsxBtn");
  const dashExportMdBtn = document.getElementById("dashExportMdBtn");
  const syncReservationsBtn = document.getElementById("syncReservationsBtn");
  const syncCrmBtn = document.getElementById("syncCrmBtn");
  const clearQuotesBtn = document.getElementById("clearQuotesBtn");
  const quotesListContainer = document.getElementById("quotesListContainer");
  const quotesBadgeCount = document.getElementById("quotesBadgeCount");
  const tabQuotesCount = document.getElementById("tabQuotesCount");
  const waesyServerUrlInput = document.getElementById("waesyServerUrlInput");
  const waesyTokenInput = document.getElementById("waesyTokenInput");
  const autoSyncCheckbox = document.getElementById("autoSyncCheckbox");
  const saveConfigBtn = document.getElementById("saveConfigBtn");
  const testConnectionBtn = document.getElementById("testConnectionBtn");
  const testConnResult = document.getElementById("testConnResult");
  const exportXlsxBtn = document.getElementById("exportXlsxBtn");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const exportMdBtn = document.getElementById("exportMdBtn");
  const exportJsonBtn = document.getElementById("exportJsonBtn");
  const exportDiagBtn = document.getElementById("exportDiagBtn");
  const clearLogsBtn = document.getElementById("clearLogsBtn");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");
  const logBox = document.getElementById("logBox");

  let isSyncing = false;
  let portalDetected = false;
  let clearConfirmArmed = false;
  let clearHistoryArmed = false;

  // Auto-saneamento do storage legado ao abrir o popup (dedup + remoção de canceladas/expiradas da soma)
  await sendRuntimeSafe({ type: "MIGRATE_AND_HEAL_STORE" });

  // 1. Gerenciamento de Abas
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabButtons.forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      tabPanels.forEach((p) => p.classList.remove("active"));

      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      const targetId = btn.getAttribute("data-tab");
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) {
        targetPanel.classList.add("active");
      }
    });
  });

  function showBanner(message, level = "info") {
    if (!inlineBanner) return;
    inlineBanner.className = `inline-banner show ${level}`;
    inlineBanner.textContent = message;
  }

  function formatBrl(centsOrFloat) {
    const val = typeof centsOrFloat === "number" ? centsOrFloat : 0;
    return val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function appendLog(text, type = "info", customTime) {
    if (!logBox) return;
    const line = document.createElement("div");
    line.className = `log-line ${type}`;
    const time = customTime || new Date().toLocaleTimeString("pt-BR");
    line.textContent = `[${time}] ${text}`;
    logBox.appendChild(line);
    logBox.scrollTop = logBox.scrollHeight;
  }

  function detectOperatorFromUrl(url) {
    const lower = String(url || "").toLowerCase();
    if (lower.includes("orinter")) return "orinter";
    if (lower.includes("incomum")) return "incomum";
    if (lower.includes("frt")) return "frt";
    if (lower.includes("schultz")) return "schultz";
    if (lower.includes("infotravel")) return "infotravel";
    return "portal_web";
  }

  // 2. Carrega estado inicial do Storage (KPIs sempre derivados via WaesyCore.computeTotals!)
  async function loadNormalizedStore() {
    const data = await chrome.storage.local.get([
      "isSyncing",
      "reservasColetadas",
      "alertasReservas",
      "alertasExpiradas",
      "pacingMin",
      "pacingMax",
      "cotacoesRecentes",
      "waesyServerUrl",
      "waesyToken",
      "autoSyncCloud",
      "autoSyncReservas",
      "syncLogs",
    ]);
    const migrated = Core.migrateStore(data);
    const totals = Core.computeTotals(migrated.reservas);
    return { data, reservas: migrated.reservas, alertas: migrated.alertas, totals };
  }

  async function refreshState() {
    const { data, alertas, totals } = await loadNormalizedStore();

    isSyncing = Boolean(data.isSyncing);
    const cotacoes = data.cotacoesRecentes || [];

    if (statReservas) statReservas.textContent = String(totals.reservas);
    if (statReservasSub) {
      statReservasSub.textContent =
        totals.incompletas > 0
          ? `${totals.incompletas} pendente(s) de detalhe`
          : "Somente confirmadas";
      statReservasSub.className = totals.incompletas > 0 ? "kpi-sub warn" : "kpi-sub";
    }
    if (statPassageiros) statPassageiros.textContent = String(totals.pax);
    if (statPassageirosSub) {
      statPassageirosSub.textContent =
        totals.reservasSemPax > 0
          ? `${totals.reservasSemPax} reserva(s) sem pax`
          : "Identificados no detalhe";
      statPassageirosSub.className = totals.reservasSemPax > 0 ? "kpi-sub warn" : "kpi-sub";
    }
    if (statVendas) statVendas.textContent = Core.formatBrl(totals.vendasCents);
    if (statComissao) statComissao.textContent = Core.formatBrl(totals.comissaoCents);

    if (alertsCard && alertsList && alertsSummaryBadge) {
      const attention = alertas.filter((a) => a.nivel === "atencao" || a.nivel === "baixa");
      const ignored = alertas.filter((a) => a.nivel === "ignorada");
      if (attention.length > 0 || ignored.length > 0) {
        alertsCard.classList.add("show");
        alertsSummaryBadge.textContent = `${attention.length} atenção · ${ignored.length} cancel.`;
        alertsList.innerHTML = "";
        attention.slice(0, 8).forEach((a) => {
          const row = document.createElement("div");
          row.className = `alert-row${a.nivel === "baixa" ? " low" : ""}`;
          const left = document.createElement("span");
          left.textContent = `#${a.id} · ${a.status || a.bucket} (${a.tipoProduto || "Reserva"})`;
          const right = document.createElement("span");
          right.textContent = Core.formatBrl(a.totalCents || 0);
          row.appendChild(left);
          row.appendChild(right);
          alertsList.appendChild(row);
        });
        if (attention.length === 0 && ignored.length > 0) {
          const row = document.createElement("div");
          row.className = "alert-row low";
          row.textContent = `${ignored.length} reserva(s) cancelada(s)/vazia(s) ignorada(s) fora da soma.`;
          alertsList.appendChild(row);
        }
      } else {
        alertsCard.classList.remove("show");
      }
    }

    if (tabQuotesCount) tabQuotesCount.textContent = String(cotacoes.length);
    if (quotesBadgeCount) quotesBadgeCount.textContent = `${cotacoes.length} orçamento(s)`;

    if (data.waesyServerUrl && waesyServerUrlInput) {
      waesyServerUrlInput.value = data.waesyServerUrl;
    }
    if (data.waesyToken && waesyTokenInput) {
      waesyTokenInput.value = data.waesyToken;
    }
    if (autoSyncCheckbox) {
      const effectiveAutoSync =
        data.autoSyncCloud !== undefined ? data.autoSyncCloud : data.autoSyncReservas !== false;
      autoSyncCheckbox.checked = Boolean(effectiveAutoSync);
    }

    if (pacingSlider && pacingLabel) {
      const safeMin = Math.max(3, Number(data.pacingMin) || 3);
      const safeMax = Math.max(safeMin + 5, Number(data.pacingMax) || safeMin + 5);
      pacingSlider.value = String(safeMin);
      pacingLabel.textContent = `${safeMin}.0s a ${safeMax}.0s`;
      if (data.pacingMin !== safeMin || data.pacingMax !== safeMax) {
        chrome.storage.local.set({ pacingMin: safeMin, pacingMax: safeMax });
      }
    }

    if (toggleSyncBtn && toggleSyncText) {
      if (isSyncing) {
        toggleSyncBtn.className = "btn-action btn-danger";
        toggleSyncText.textContent = "Pausar Sincronização";
      } else {
        toggleSyncBtn.className = "btn-action btn-primary";
        toggleSyncText.textContent = "Iniciar Sincronização em 2º Plano";
      }
    }

    if (Array.isArray(data.syncLogs) && logBox && logBox.childElementCount === 0) {
      data.syncLogs.slice(-50).forEach((entry) => {
        appendLog(entry.text, entry.logType || entry.type || "info", entry.time);
      });
    }

    renderQuotesList(cotacoes);
  }

  function renderQuotesList(cotacoes) {
    if (!quotesListContainer) return;
    quotesListContainer.innerHTML = "";

    if (cotacoes.length === 0) {
      quotesListContainer.innerHTML =
        '<div class="empty-state">Nenhuma cotação capturada na sessão atual.<br>Navegue por pesquisas de voos, hotéis ou carrinho nas operadoras.</div>';
      return;
    }

    cotacoes.slice(0, 30).forEach((q) => {
      const item = document.createElement("div");
      item.className = "quote-item";

      const left = document.createElement("div");
      const dest = document.createElement("div");
      dest.className = "quote-dest";
      dest.textContent = `${q.destinationCity || "Destino"} (${q.operatorSlug || "infotravel"})`;

      const dates = document.createElement("div");
      dates.className = "quote-dates";
      dates.textContent = `${q.startDate || ""} ${q.endDate ? "até " + q.endDate : ""} • ${q.adultsCount || 1} ADT`;

      left.appendChild(dest);
      left.appendChild(dates);

      const right = document.createElement("div");
      right.className = "quote-price";
      right.textContent = formatBrl((q.totalCents || 0) / 100);

      item.appendChild(left);
      item.appendChild(right);
      quotesListContainer.appendChild(item);
    });
  }

  // 3. Slider de Ritmo Humano (piso conservador >= 3s para evitar rate-limit Cloud Armor)
  if (pacingSlider && pacingLabel) {
    pacingSlider.addEventListener("input", (e) => {
      const val = Math.max(3, parseInt(e.target.value, 10) || 3);
      const min = val;
      const max = val + 5;
      pacingLabel.textContent = `${min}.0s a ${max}.0s`;
      chrome.storage.local.set({ pacingMin: min, pacingMax: max });
    });
  }

  // 4. Salvar Configurações de Conexão
  if (saveConfigBtn) {
    saveConfigBtn.addEventListener("click", async () => {
      const serverUrl = (waesyServerUrlInput?.value || "").trim().replace(/\/+$/, "");
      const token = (waesyTokenInput?.value || "").trim();
      const autoSync = Boolean(autoSyncCheckbox ? autoSyncCheckbox.checked : true);

      await chrome.storage.local.set({
        waesyServerUrl: serverUrl || "https://waesy.com.br",
        waesyToken: token,
        autoSyncCloud: autoSync,
        autoSyncReservas: autoSync,
      });

      appendLog(`Configurações salvas: Servidor ${serverUrl || "https://waesy.com.br"}`, "success");
      showBanner("Configurações de conexão salvas com sucesso.", "success");
    });
  }

  // 5. Validar Token e Conexão com o Servidor Waesy
  if (testConnectionBtn) {
    testConnectionBtn.addEventListener("click", async () => {
      const serverUrl = (waesyServerUrlInput?.value || "https://waesy.com.br").trim().replace(/\/+$/, "");
      const token = (waesyTokenInput?.value || "").trim();
      if (!token) {
        testConnResult.textContent = "Informe o Token wae_... gerado no painel Turismo > Operadoras Infotravel.";
        testConnResult.style.color = "#f59e0b";
        showBanner("Token Waesy obrigatório para autenticar no servidor.", "warn");
        return;
      }

      await chrome.storage.local.set({ waesyServerUrl: serverUrl, waesyToken: token });
      testConnResult.textContent = "Validando token e permissões...";
      testConnResult.style.color = "#58a6ff";

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const res = await fetch(`${serverUrl}/api/v1/ingest/whoami`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        const payload = await res.json().catch(() => ({}));
        if (res.ok && payload.entitlement) {
          const storeName = payload.storeInfo?.name || payload.store || "Agência Conectada";
          testConnResult.textContent = `Conectado: ${storeName} (${(payload.scopes || []).join(", ")})`;
          testConnResult.style.color = "#3fb950";
          appendLog(`Token autenticado para ${storeName}`, "success");
          showBanner(`Conectado à loja ${storeName}.`, "success");
        } else {
          const msg = payload.error || `Falha HTTP ${res.status}`;
          testConnResult.textContent = `Não autorizado: ${msg}`;
          testConnResult.style.color = "#f85149";
          appendLog(`Falha na autenticação (${res.status}): ${msg}`, "error");
          showBanner(`Falha na validação do token: ${msg}`, "error");
        }
      } catch {
        testConnResult.textContent = "Falha de rede ao conectar ao servidor.";
        testConnResult.style.color = "#f85149";
        appendLog(`Erro de rede conectando a ${serverUrl}`, "error");
        showBanner("Erro de rede ao acessar o servidor Waesy.", "error");
      }
    });
  }

  // 6. Verificar Aba Ativa (DOM Infotravel ou URL conhecida + Ativação em qualquer domínio Infotravel)
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

  async function probeActivePortal() {
    if (!activeTab || !activeTab.id || !activeTab.url || activeTab.url.startsWith("chrome")) {
      return false;
    }
    const { ok, resp } = await sendTabMessageWithAutoInject(activeTab.id, { action: "PING_INFOTRAVEL" });
    if (ok && resp && resp.isInfotravel) {
      if (operatorPill) operatorPill.textContent = (resp.operatorSlug || detectOperatorFromUrl(activeTab.url)).toUpperCase();
      return true;
    }
    return false;
  }

  function updatePortalBadge(detected, url) {
    portalDetected = detected;
    if (detected) {
      if (statusBadge) {
        statusBadge.className = "status-badge online";
        statusBadge.innerHTML = '<span class="pulse-dot"></span><span>Portal Detectado</span>';
      }
      if (activatePortalBtn) activatePortalBtn.style.display = "none";
      if (operatorPill && (operatorPill.textContent === "Detectando..." || !operatorPill.textContent)) {
        operatorPill.textContent = detectOperatorFromUrl(url).toUpperCase();
      }
      appendLog("Sessão Infotravel ativa e pronta para extração.", "success");
    } else {
      if (statusBadge) {
        statusBadge.className = "status-badge offline";
        statusBadge.innerHTML = '<span class="pulse-dot"></span><span>Aguardando Portal</span>';
      }
      if (operatorPill) operatorPill.textContent = detectOperatorFromUrl(url).toUpperCase();
      if (activatePortalBtn && activeTab && activeTab.url && /^https:\/\//i.test(activeTab.url)) {
        activatePortalBtn.style.display = "inline-block";
      }
      appendLog("Abra um portal Infotravel (Orinter, FRT, Incomum, Schultz ou clique em Ativar neste Portal).", "warn");
    }
  }

  const probed = await probeActivePortal();
  updatePortalBadge(probed, activeTab?.url || "");

  if (activatePortalBtn) {
    activatePortalBtn.addEventListener("click", async () => {
      if (!activeTab?.id || !activeTab?.url) return;
      try {
        const parsed = new URL(activeTab.url);
        const originPattern = `${parsed.origin}/*`;
        const granted = await chrome.permissions.request({ origins: [originPattern] });
        if (!granted) {
          showBanner("Permissão negada para este domínio.", "warn");
          return;
        }
        await chrome.scripting.executeScript({
          target: { tabId: activeTab.id, allFrames: true },
          files: ["core.js", "content.js"],
        });
        const ok = await probeActivePortal();
        updatePortalBadge(ok, activeTab.url);
        if (ok) {
          showBanner("Portal Infotravel ativado nesta aba com sucesso!", "success");
        } else {
          showBanner("Script injetado, mas os elementos do Infotravel não foram detectados nesta tela.", "warn");
        }
      } catch (err) {
        appendLog(`Falha ao ativar portal customizado: ${err.message}`, "error");
        showBanner("Não foi possível ativar neste domínio.", "error");
      }
    });
  }

  await refreshState();

  // 7. Alternar Sincronização em 2º Plano
  if (toggleSyncBtn) {
    toggleSyncBtn.addEventListener("click", async () => {
      if (!portalDetected || !activeTab?.id) {
        showBanner("Abra uma tela de Reservas Infotravel ou clique em 'Ativar neste Portal'.", "warn");
        return;
      }

      isSyncing = !isSyncing;
      await chrome.storage.local.set({ isSyncing });

      const safeMin = Math.max(3, parseInt(pacingSlider?.value || "3", 10) || 3);
      const safeMax = safeMin + 5;

      const { ok, error, resp: response } = await sendTabMessageWithAutoInject(activeTab.id, {
        action: isSyncing ? "START_SYNC" : "STOP_SYNC",
        pacingMin: safeMin,
        pacingMax: safeMax,
      });

      if (!ok) {
        isSyncing = false;
        await chrome.storage.local.set({ isSyncing: false });
        const msg =
          /Receiving end does not exist|Could not establish/i.test(error || "")
            ? "Abra a tela 'Buscar reservas' e pesquise o período antes de sincronizar."
            : "Falha na comunicação com a página: " + error;
        appendLog(msg, "warn");
        showBanner(msg, "warn");
      } else if (response && response.status) {
        appendLog(response.status, "success");
        showBanner(response.status, "info");
      } else if (isSyncing) {
        isSyncing = false;
        await chrome.storage.local.set({ isSyncing: false });
        const msg = "Nenhuma tabela de reservas ativa encontrada. Clique em 'Pesquisar' no portal e tente novamente.";
        appendLog(msg, "warn");
        showBanner(msg, "warn");
      }

      await refreshState();
    });
  }

  // 7b. Enviar todas as reservas em memória para o Waesy CRM
  if (syncReservationsBtn) {
    syncReservationsBtn.addEventListener("click", async () => {
      syncReservationsBtn.disabled = true;
      syncReservationsBtn.textContent = "Enviando reservas ao CRM...";
      chrome.runtime.sendMessage({ type: "SYNC_RESERVATIONS_CLOUD" }, (res) => {
        syncReservationsBtn.disabled = false;
        syncReservationsBtn.textContent = "Enviar Reservas Coletadas ao Waesy CRM";
        if (chrome.runtime.lastError || !res || !res.ok) {
          const msg = res?.error || chrome.runtime.lastError?.message || "Erro ao sincronizar reservas";
          showBanner(msg, "error");
          appendLog(msg, "error");
        } else {
          const summaryMsg = `CRM atualizado: ${res.totalSent || 0} reservas enviadas (Viagens +${res.reconciledTripsCount || 0}/${res.updatedTripsCount || 0} atualiz., Viajantes: ${res.totalPax || 0}, Leads: ${res.reconciledLeadsCount || 0}, Boletos: ${res.boletosUpserted || 0}, Docs: ${res.documentsUpserted || 0}).`;
          showBanner(summaryMsg, "success");
          appendLog(summaryMsg, "success");
        }
      });
    });
  }

  // 8. Sincronizar cotações com o Waesy CRM & Radar
  if (syncCrmBtn) {
    syncCrmBtn.addEventListener("click", async () => {
      const data = await chrome.storage.local.get(["cotacoesRecentes", "waesyServerUrl", "waesyToken"]);
      const cotacoes = data.cotacoesRecentes || [];
      const serverUrl = (data.waesyServerUrl || "https://waesy.com.br").replace(/\/+$/, "");

      if (!data.waesyToken) {
        showBanner("Configure seu Token wae_... na aba 'Conexão Waesy' primeiro.", "warn");
        return;
      }

      if (cotacoes.length === 0) {
        showBanner("Nenhuma cotação capturada. Pesquise voos ou hotéis no portal.", "warn");
        return;
      }

      syncCrmBtn.disabled = true;
      syncCrmBtn.textContent = "Transmitindo...";
      appendLog(`Transmitindo ${cotacoes.length} cotações para ${serverUrl}...`, "info");

      let successCount = 0;
      let oppTotal = 0;

      for (const q of cotacoes) {
        try {
          const payload = {
            operatorSlug: q.operatorSlug || "infotravel",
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

          const res = await fetch(`${serverUrl}/api/v1/ingest/infotravel-quotes`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${data.waesyToken}`,
            },
            body: JSON.stringify(payload),
          });

          if (res.ok) {
            const resData = await res.json();
            successCount++;
            oppTotal += resData.opportunitiesGenerated || 0;
          }
        } catch (err) {
          console.warn("[Waesy Sync] Falha ao enviar cotação:", err);
        }
      }

      syncCrmBtn.disabled = false;
      syncCrmBtn.textContent = "Transmitir ao Waesy CRM & Radar";
      const doneMsg = `Transmissão finalizada: ${successCount}/${cotacoes.length} cotações gravadas, ${oppTotal} oportunidades no radar.`;
      appendLog(doneMsg, "success");
      showBanner(doneMsg, "success");
    });
  }

  // 9. Limpar cotações (confirmação em 2 etapas inline, sem confirm())
  if (clearQuotesBtn) {
    clearQuotesBtn.addEventListener("click", async () => {
      if (!clearConfirmArmed) {
        clearConfirmArmed = true;
        clearQuotesBtn.textContent = "Clique novamente para confirmar limpeza";
        setTimeout(() => {
          clearConfirmArmed = false;
          if (clearQuotesBtn) clearQuotesBtn.textContent = "Limpar Memória de Cotações";
        }, 4000);
        return;
      }
      clearConfirmArmed = false;
      clearQuotesBtn.textContent = "Limpar Memória de Cotações";
      await chrome.storage.local.set({ cotacoesRecentes: [] });
      await refreshState();
      appendLog("Memória de cotações limpa.", "info");
      showBanner("Memória de cotações limpa.", "info");
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function runExportXlsx() {
    const store = await loadNormalizedStore();
    if (store.reservas.length === 0 && store.alertas.length === 0) {
      showBanner("Nenhuma reserva coletada ainda para gerar planilha.", "warn");
      return;
    }
    const sheets = Exporters.buildSheets(store);
    const bytes = Exporters.buildXlsx(sheets);
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const dateTag = new Date().toISOString().slice(0, 10);
    triggerDownload(blob, `planilha_reservas_waesy_${dateTag}.xlsx`);
    appendLog(
      `Planilha Excel (.xlsx) gerada: ${store.totals.reservas} reservas (${Core.formatBrl(store.totals.vendasCents)}), ${store.totals.pax} pax, ${store.alertas.length} alertas.`,
      "success",
    );
    showBanner("Planilha Excel (.xlsx) baixada com 4 abas (Resumo, Reservas, Passageiros, Atenção).", "success");
  }

  async function runExportMd() {
    const store = await loadNormalizedStore();
    if (store.reservas.length === 0 && store.alertas.length === 0) {
      showBanner("Nenhuma reserva coletada ainda para exportar.", "warn");
      return;
    }
    const mdText = Exporters.buildMarkdown(store);
    const blob = new Blob([mdText], { type: "text/markdown;charset=utf-8;" });
    triggerDownload(blob, `reservas_waesy_sync_${new Date().toISOString().slice(0, 10)}.md`);
    appendLog(
      `Markdown (.md) exportado (${store.totals.reservas} válidas / ${store.totals.pax} pax / ${store.alertas.length} alertas).`,
      "success",
    );
    showBanner("Relatório Markdown (.md) baixado com sucesso.", "success");
  }

  if (exportXlsxBtn) exportXlsxBtn.addEventListener("click", runExportXlsx);
  if (dashExportXlsxBtn) dashExportXlsxBtn.addEventListener("click", runExportXlsx);
  if (exportMdBtn) exportMdBtn.addEventListener("click", runExportMd);
  if (dashExportMdBtn) dashExportMdBtn.addEventListener("click", runExportMd);

  // 10. Exportar CSV (schema canonico 36 colunas via WaesyExporters)
  if (exportCsvBtn) {
    exportCsvBtn.addEventListener("click", async () => {
      const store = await loadNormalizedStore();
      if (store.reservas.length === 0) {
        showBanner("Nenhuma reserva confirmada coletada para exportar em CSV.", "warn");
        return;
      }
      const csvContent = Exporters.buildLegacyCsv(store.reservas);
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      triggerDownload(blob, `reservas_waesy_sync_${new Date().toISOString().slice(0, 10)}.csv`);
      appendLog(`CSV exportado (${store.reservas.length} reservas confirmadas) para Downloads.`, "success");
      showBanner("CSV (Excel BR) exportado com sucesso.", "success");
    });
  }

  // 11. Exportar JSON completo
  if (exportJsonBtn) {
    exportJsonBtn.addEventListener("click", async () => {
      const store = await loadNormalizedStore();
      const payload = {
        schemaVersion: Core.SCHEMA_VERSION,
        geradoEm: new Date().toISOString(),
        totais: store.totals,
        reservasColetadas: store.reservas,
        alertasReservas: store.alertas,
        cotacoesRecentes: store.data.cotacoesRecentes || [],
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      triggerDownload(blob, `dados_waesy_sync_${new Date().toISOString().slice(0, 10)}.json`);
      appendLog("JSON completo exportado com sucesso.", "success");
      showBanner("JSON completo exportado com sucesso.", "success");
    });
  }

  // 11b. Exportar Diagnóstico Técnico (sem PII)
  if (exportDiagBtn) {
    exportDiagBtn.addEventListener("click", async () => {
      const store = await loadNormalizedStore();
      const diag = Exporters.buildDiagnostics(store);
      const blob = new Blob([JSON.stringify(diag, null, 2)], { type: "application/json" });
      triggerDownload(blob, `diagnostico_waesy_sync_${new Date().toISOString().slice(0, 10)}.json`);
      appendLog("Diagnóstico técnico (sem PII) exportado.", "info");
      showBanner("Diagnóstico técnico (sem PII) baixado.", "info");
    });
  }

  // 12. Limpar Logs
  if (clearLogsBtn) {
    clearLogsBtn.addEventListener("click", async () => {
      if (logBox) logBox.innerHTML = "";
      await chrome.storage.local.set({ syncLogs: [] });
      showBanner("Terminal de logs limpo.", "info");
    });
  }

  // 12b. Limpar Histórico de Reservas e Alertas (confirmação em 2 etapas)
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener("click", async () => {
      if (!clearHistoryArmed) {
        clearHistoryArmed = true;
        clearHistoryBtn.textContent = "Confirmar Limpeza?";
        setTimeout(() => {
          clearHistoryArmed = false;
          if (clearHistoryBtn) clearHistoryBtn.textContent = "Limpar Histórico";
        }, 4000);
        return;
      }
      clearHistoryArmed = false;
      clearHistoryBtn.textContent = "Limpar Histórico";
      chrome.runtime.sendMessage({ type: "CLEAR_RESERVATIONS_HISTORY" }, async () => {
        await refreshState();
        appendLog("Histórico de reservas e alertas zerado.", "info");
        showBanner("Histórico de reservas e alertas limpo com sucesso.", "success");
      });
    });
  }

  // 13. Escuta eventos em tempo real do background / content script
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === "SYNC_LOG") {
      const text = msg.text || msg.payload?.text;
      const level = msg.logType || msg.payload?.type || "info";
      const time = msg.time || msg.payload?.time;
      if (text) appendLog(text, level, time);
    } else if (msg.type === "SYNC_STATE_CHANGED" || msg.type === "RESERVATIONS_UPDATED") {
      refreshState();
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.isSyncing || changes.reservasColetadas || changes.alertasReservas || changes.cotacoesRecentes) {
      refreshState();
    }
  });
});
