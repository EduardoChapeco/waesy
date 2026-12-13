// Waesy Sync • Content Script Universal Infotravel (Orinter, FRT, Incomum, Schultz & Portais)

(() => {
  const CONTENT_VERSION = '2.5.0';
  if (window.__waesyInfotravelVersion === CONTENT_VERSION && typeof chrome !== 'undefined' && chrome.runtime?.id) {
    return;
  }
  if (typeof window.__waesyTeardown === 'function') {
    try {
      window.__waesyTeardown();
    } catch {
      // ignore teardown of previous version
    }
  }
  window.__waesyInfotravelVersion = CONTENT_VERSION;
  window.__waesyInfotravelContentLoaded = true;

  const Core = window.WaesyCore;
  if (!Core) {
    console.warn('[Waesy Sync] WaesyCore indisponível neste frame.');
    return;
  }
  console.log(`[Waesy Sync] Content script v${CONTENT_VERSION} ativo na página da operadora.`);

  let isSyncRunning = false;
  let pacingMinSeconds = 3;
  let pacingMaxSeconds = 8;
  let quoteObserveTimer = null;
  let domObserver = null;

  function isContextAlive() {
    try {
      return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function teardownExtensionContext() {
    isSyncRunning = false;
    if (quoteObserveTimer) {
      clearTimeout(quoteObserveTimer);
      quoteObserveTimer = null;
    }
    if (domObserver) {
      try {
        domObserver.disconnect();
      } catch {
        // ignore
      }
      domObserver = null;
    }
  }
  window.__waesyTeardown = teardownExtensionContext;

  function safeSendMessage(payload) {
    if (!isContextAlive()) {
      teardownExtensionContext();
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (resp) => {
          try {
            const err = chrome.runtime.lastError;
            if (err && /invalidated/i.test(err.message || '')) {
              teardownExtensionContext();
            }
          } catch {
            teardownExtensionContext();
          }
          resolve(resp || null);
        });
      } catch {
        teardownExtensionContext();
        resolve(null);
      }
    });
  }

  function safeStorageGet(keys) {
    if (!isContextAlive()) {
      teardownExtensionContext();
      return Promise.resolve({});
    }
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, (res) => {
          try {
            if (chrome.runtime.lastError) {
              resolve({});
              return;
            }
          } catch {
            teardownExtensionContext();
            resolve({});
            return;
          }
          resolve(res || {});
        });
      } catch {
        teardownExtensionContext();
        resolve({});
      }
    });
  }

  function safeStorageSet(obj) {
    if (!isContextAlive()) {
      teardownExtensionContext();
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(obj, () => {
          try {
            if (chrome.runtime.lastError) {
              resolve(false);
              return;
            }
          } catch {
            teardownExtensionContext();
            resolve(false);
            return;
          }
          resolve(true);
        });
      } catch {
        teardownExtensionContext();
        resolve(false);
      }
    });
  }

  function isAuthOrLoginPage() {
    const pathname = (window.location.pathname || '').toLowerCase();
    return /\/(login|auth|redirectlogin|esqueceu|recuperar)(\.xhtml)?$/.test(pathname);
  }

  function detectOperatorSlug() {
    const host = (window.location.hostname || '').toLowerCase();
    const title = (document.title || '').toLowerCase();
    const combined = `${host} ${title}`;
    if (combined.includes('orinter')) return 'orinter';
    if (combined.includes('frt')) return 'frt';
    if (combined.includes('incomum')) return 'incomum';
    if (combined.includes('schultz')) return 'schultz';
    if (combined.includes('newage') || combined.includes('new age')) return 'new_age';
    if (combined.includes('personal')) return 'personal';
    if (combined.includes('visual')) return 'visual';
    if (combined.includes('trend')) return 'trend';
    if (combined.includes('ancoradouro')) return 'ancoradouro';
    return 'generic';
  }

  function isInfotravelDom() {
    const url = (window.location.href || '').toLowerCase();
    if (
      url.includes('infotravel') ||
      url.includes('orinter.com.br') ||
      url.includes('incomumviagens.com.br') ||
      url.includes('frt.com.br') ||
      url.includes('schultz.com.br') ||
      url.includes('newage.tur.br') ||
      url.includes('personalbrasil.com.br') ||
      url.includes('visualturismo.com.br') ||
      url.includes('trendoperadora.com.br') ||
      url.includes('ancoradouro.com.br')
    ) {
      return true;
    }
    return Boolean(
      document.querySelector('#frmCarrinhoView, #frmResultadoProduto, .ui-datatable, .ui-tabs-nav') ||
        document.title.toLowerCase().includes('infotravel') ||
        document.body?.innerHTML?.toLowerCase().includes('primefaces'),
    );
  }

  function waitDelay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function getRandomHumanDelay(minSec, maxSec) {
    const safeMin = Math.max(3, Number(minSec) || 3);
    const safeMax = Math.max(safeMin + 2, Number(maxSec) || 8);
    const min = safeMin * 1000;
    const max = safeMax * 1000;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function notifyLog(text, logType = 'info') {
    console.log(`[Waesy Sync] ${text}`);
    void safeSendMessage({
      type: 'SYNC_LOG',
      text,
      logType,
    });
  }

  function setSyncState(running) {
    isSyncRunning = running;
    void safeStorageSet({ isSyncing: running });
    void safeSendMessage({ type: 'SYNC_STATE_CHANGED', isSyncing: running });
  }

  window.addEventListener('beforeunload', () => {
    if (isSyncRunning) {
      void safeStorageSet({ isSyncing: false });
    }
  });

  function isCurrentFrameActiveInTop() {
    if (window === window.top) return true;
    try {
      const fe = window.frameElement;
      if (!fe) return true;
      const panel = fe.closest('.tab-iframes, .ui-tabs-panel');
      if (panel && panel.getAttribute('aria-hidden') === 'true') return false;
      const style = window.top.getComputedStyle(panel || fe);
      return style.display !== 'none' && style.visibility !== 'hidden';
    } catch {
      return true;
    }
  }

  function hasReservationTableInAnyChildFrame() {
    if (window !== window.top) return false;
    const frames = Array.from(document.querySelectorAll('iframe'));
    for (const f of frames) {
      try {
        if (f.contentDocument && f.contentDocument.querySelector('.ui-datatable-data tr, table tbody tr')) {
          return true;
        }
      } catch {
        // cross-origin
      }
    }
    return false;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isContextAlive()) {
      teardownExtensionContext();
      return false;
    }
    if (message.action === 'PING_INFOTRAVEL') {
      const hasRows =
        (isCurrentFrameActiveInTop() && findReservationRows().length > 0) ||
        hasReservationTableInAnyChildFrame();
      sendResponse({
        isInfotravel: isInfotravelDom(),
        operatorSlug: detectOperatorSlug(),
        isSyncRunning,
        hasTable: hasRows,
        version: CONTENT_VERSION,
      });
      return true;
    }

    if (message.action === 'START_SYNC') {
      if (isAuthOrLoginPage()) {
        sendResponse({ status: 'Faça login no portal antes de iniciar a sincronização.' });
        return true;
      }
      // Só o iframe ATIVO que contém a tabela de busca inicia o loop (evita execução duplicada em 2 abas "Buscar reservas")
      if (!isCurrentFrameActiveInTop() || findReservationRows().length === 0) {
        return false;
      }
      if (isSyncRunning) {
        sendResponse({ status: 'Sincronização já está em andamento.' });
        return true;
      }
      setSyncState(true);
      pacingMinSeconds = Math.max(3, Number(message.pacingMin) || 3);
      pacingMaxSeconds = Math.max(pacingMinSeconds + 2, Number(message.pacingMax) || 8);
      notifyLog(
        `Iniciando varredura (${detectOperatorSlug().toUpperCase()}) com jitter conservador de ${pacingMinSeconds}s a ${pacingMaxSeconds}s...`,
        'info',
      );
      startExtractionLoop();
      sendResponse({ status: 'Sincronização iniciada com sucesso!' });
      return true;
    }

    if (message.action === 'STOP_SYNC') {
      setSyncState(false);
      notifyLog('Sincronização pausada pelo usuário.', 'warn');
      sendResponse({ status: 'Sincronização pausada.' });
      return true;
    }
  });

  function parseRowSummaryMeta(tr) {
    const text = (tr.innerText || '').trim();
    const cells = Array.from(tr.querySelectorAll('td')).map((td) => (td.innerText || '').trim());
    const parsed = Core.parseRowSummary(cells, text);
    return {
      id: parsed.id,
      rowTipo: parsed.tipo,
      rowStatus: parsed.statusLabel,
      rowStatusPagto: parsed.pagamento,
      rowTotal: parsed.totalStr,
      rowTotalCents: parsed.totalCents,
      bucket: parsed.bucket,
      countable: parsed.countable,
      nivel: parsed.nivel,
      motivo: parsed.motivo,
      isExpired: parsed.bucket === 'expired',
      skipReason: parsed.countable ? '' : parsed.motivo || parsed.bucket,
      cellsCount: cells.length,
    };
  }

  function findReservationRows() {
    const tableRows = Array.from(document.querySelectorAll('.ui-datatable-data tr, table tbody tr'));
    const validRows = [];
    const skippedRows = [];
    const seenIds = new Set();

    for (const tr of tableRows) {
      if (tr.offsetParent === null) continue;
      const text = (tr.innerText || '').trim();
      if (!text) continue;
      const rowMeta = parseRowSummaryMeta(tr);
      if (!rowMeta.id || seenIds.has(rowMeta.id)) continue;
      seenIds.add(rowMeta.id);

      if (!rowMeta.countable) {
        skippedRows.push({
          id: rowMeta.id,
          bucket: rowMeta.bucket,
          nivel: rowMeta.nivel,
          motivo: rowMeta.motivo,
          reason: rowMeta.skipReason,
          rowTotal: rowMeta.rowTotal,
          totalCents: rowMeta.rowTotalCents,
          rowTipo: rowMeta.rowTipo,
          status: rowMeta.rowStatus,
          isExpired: rowMeta.isExpired,
        });
        continue;
      }
      validRows.push({
        id: rowMeta.id,
        element: tr,
        rowMeta,
      });
    }
    validRows._skippedRows = skippedRows;
    return validRows;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const win = el.ownerDocument?.defaultView || window;
    const style = win.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null;
  }

  function getTopDocumentSafe() {
    try {
      if (window.top && window.top.document) return window.top.document;
    } catch {
      // cross-origin fallback
    }
    return document;
  }

  function captureBeforeOpenSnapshot() {
    const topDoc = getTopDocumentSafe();
    const topPanels = Array.from(topDoc.querySelectorAll('#tabs .tab-iframes, #tabs .ui-tabs-panel, .tab-iframes'));
    const topDialogs = Array.from(topDoc.querySelectorAll('.ui-dialog')).filter(isElementVisible);
    const localDialogs = Array.from(document.querySelectorAll('.ui-dialog')).filter(isElementVisible);
    return {
      topPanelIds: new Set(topPanels.map((p) => p.id).filter(Boolean)),
      topTabCount: topDoc.querySelectorAll('#tabs .ui-tabs-nav li, .ui-tabs-nav li').length,
      visibleDialogIds: new Set([...topDialogs, ...localDialogs].map((d) => d.id).filter(Boolean)),
      searchUrl: window.location.href,
      hadSearchTable: Boolean(document.querySelector('.ui-datatable-data')),
    };
  }

  function findRowOpenTrigger(tr) {
    // 1. Ícone de lupa/visualizar (sobe para o <a>/<button> pai se o ícone for <i>/<span>)
    const icon = tr.querySelector('.lucide-search, .ui-icon-search, .fa-search, .fa-eye, [title*="Visualizar"], [title*="Detalhe"], [title*="Abrir"]');
    if (icon) {
      return icon.closest('a, button, [role="button"], [onclick]') || icon;
    }
    // 2. Última célula (coluna de ações na tabela FRT/Orinter)
    const tds = Array.from(tr.querySelectorAll('td'));
    const lastTd = tds[tds.length - 1];
    if (lastTd) {
      const actionInLast = lastTd.querySelector('a, button, [role="button"], [onclick], i, span');
      if (actionInLast) return actionInLast.closest('a, button, [role="button"], [onclick]') || actionInLast;
    }
    // 3. Qualquer link/botão na linha ou primeira célula
    return tr.querySelector('a[onclick], button[onclick], a, button') || tds[0] || null;
  }

  function findOpenedReservationDetail(resId, beforeSnap) {
    const topDoc = getTopDocumentSafe();
    const panels = Array.from(topDoc.querySelectorAll('#tabs .tab-iframes, #tabs .ui-tabs-panel, .tab-iframes'));
    const tabHeaders = Array.from(topDoc.querySelectorAll('#tabs .ui-tabs-nav li, .ui-tabs-nav li'));

    // 1. Nova aba/iframe no window.top (Infotravel 3.0 FRT/Orinter/Incomum/Schultz)
    const candidatePanels = panels.filter((panel) => {
      if (panel.getAttribute('aria-hidden') === 'true') return false;
      const isNew = beforeSnap?.topPanelIds && panel.id && !beforeSnap.topPanelIds.has(panel.id);
      const header = tabHeaders.find((li) => li.getAttribute('aria-controls') === panel.id);
      const headerTxt = (header?.innerText || '').trim();
      const headerMatchesRes = resId && headerTxt.includes(resId);
      const headerIsNotSearch = headerTxt && !/^(Buscar reservas|Pesquisar reservas)$/i.test(headerTxt);
      return isNew || headerMatchesRes || headerIsNotSearch;
    });

    for (const panel of candidatePanels) {
      const iframe = panel.querySelector('iframe');
      if (!iframe) continue;
      try {
        const iDoc = iframe.contentDocument;
        if (!iDoc || !iDoc.body || iDoc === document) continue;
        const iframeUrl = String(iDoc.location?.href || iframe.getAttribute('src') || '');
        if (!iframeUrl || iframeUrl === 'about:blank') continue;
        return {
          root: iDoc.body,
          ownerDoc: iDoc,
          detailFound: true,
          openMode: 'top_iframe_tab',
          panelId: panel.id || '',
          iframeUrl,
        };
      } catch {
        // cross-origin
      }
    }

    // 2. Novo diálogo PrimeFaces (.ui-dialog) no document atual ou no window.top
    const allDialogs = [
      ...Array.from(document.querySelectorAll('.ui-dialog')),
      ...(topDoc !== document ? Array.from(topDoc.querySelectorAll('.ui-dialog')) : []),
    ];
    for (const dlg of allDialogs) {
      if (!isElementVisible(dlg)) continue;
      const isNewDlg = !beforeSnap?.visibleDialogIds || !dlg.id || !beforeSnap.visibleDialogIds.has(dlg.id);
      const txt = dlg.innerText || '';
      if (txt.includes(resId) || (isNewDlg && /Passageir|H[oó]sped|Localizador|Total|Reserva/i.test(txt))) {
        return {
          root: dlg,
          ownerDoc: dlg.ownerDocument || document,
          detailFound: true,
          openMode: 'dialog',
          panelId: dlg.id || '',
          iframeUrl: window.location.href,
        };
      }
    }

    // 3. Navegação in-place dentro do próprio iframe (tabela de busca sumiu ou URL mudou)
    const searchTableStillHere = Boolean(document.querySelector('.ui-datatable-data'));
    const urlChanged = beforeSnap?.searchUrl && window.location.href !== beforeSnap.searchUrl;
    if ((beforeSnap?.hadSearchTable && !searchTableStillHere) || urlChanged) {
      return {
        root: document.body,
        ownerDoc: document,
        detailFound: true,
        openMode: 'in_place',
        panelId: '',
        iframeUrl: window.location.href,
      };
    }

    return null;
  }

  async function waitForReservationPanel(resId, beforeSnap, maxMs = 14000) {
    const started = Date.now();
    let lastCandidate = null;
    while (Date.now() - started < maxMs) {
      const hit = findOpenedReservationDetail(resId, beforeSnap);
      if (hit) {
        lastCandidate = hit;
        const ownerDoc = hit.ownerDoc || document;
        const ready = ownerDoc.readyState === 'complete';
        const txt = (hit.root?.innerText || '').trim();
        const inputsCount = hit.root ? hit.root.querySelectorAll('input, select').length : 0;
        const ajaxBusy = Boolean(
          ownerDoc.querySelector('.ui-blockui:not([style*="display: none"]), .ajax-loading:not([style*="display: none"]), #j_idt300_start:not([style*="display: none"])'),
        );
        if (ready && !ajaxBusy && (txt.length > 60 || inputsCount > 4)) {
          return hit;
        }
      }
      await waitDelay(300);
    }
    if (lastCandidate) return lastCandidate;
    return {
      root: null,
      ownerDoc: document,
      detailFound: false,
      openMode: 'not_found',
      panelId: '',
      iframeUrl: window.location.href,
    };
  }

  async function startExtractionLoop() {
    const processedData = await safeStorageGet(['reservasColetadas']);
    // Só pula reservas já extraídas com completude no schema atual (força reextração de incompletas!)
    const processedSet = new Set(
      (processedData.reservasColetadas || [])
        .filter((r) => r && r.extracaoCompleta === true && r.schemaVersion === Core.SCHEMA_VERSION)
        .map((r) => String(r.id)),
    );

    notifyLog(`Reservas já completas no histórico: ${processedSet.size}`, 'info');

    while (isSyncRunning && isContextAlive()) {
      const validRows = findReservationRows();

      if (validRows._skippedRows && validRows._skippedRows.length > 0) {
        const alertsPayload = validRows._skippedRows.map((s) => ({
          id: String(s.id),
          bucket: s.bucket,
          nivel: s.nivel,
          tipoProduto: s.rowTipo || '',
          operatorSlug: detectOperatorSlug(),
          totalCents: s.totalCents || 0,
          status: s.status || s.bucket,
          motivo: s.motivo || s.reason || '',
          detectadoEm: new Date().toISOString(),
        }));
        await safeSendMessage({ type: 'RECORD_ALERT_ROWS', alerts: alertsPayload });

        const attentionList = alertsPayload.filter((a) => a.nivel === 'atencao' || a.bucket === 'expired');
        const ignoredList = alertsPayload.filter((a) => a.nivel === 'ignorada');
        if (attentionList.length > 0) {
          notifyLog(
            `⚠ ATENÇÃO (${attentionList.length} fora da soma de vendas): ${attentionList.map((a) => `#${a.id} (${a.status} · ${Core.formatBrl(a.totalCents)})`).join(', ')}`,
            'warn',
          );
        }
        if (ignoredList.length > 0) {
          notifyLog(
            `Ignoradas ${ignoredList.length} cancelada(s)/vazia(s) (fora da soma): ${ignoredList.map((a) => `#${a.id}`).join(', ')}`,
            'info',
          );
        }
      }

      if (validRows.length === 0) {
        notifyLog('Nenhuma reserva confirmada/válida visível na página atual.', 'warn');
        await waitDelay(3000);
        continue;
      }

      for (const item of validRows) {
        if (!isSyncRunning) break;
        if (processedSet.has(item.id)) continue;

        notifyLog(
          `Abrindo reserva #${item.id} (${item.rowMeta?.rowTipo || 'Reserva'} | ${item.rowMeta?.rowStatus || 'Confirmado'} | ${Core.formatBrl(item.rowMeta?.rowTotalCents || 0)})...`,
          'info',
        );

        const beforeSnap = captureBeforeOpenSnapshot();
        const actionBtn = findRowOpenTrigger(item.element);
        if (actionBtn) {
          actionBtn.click();
        }

        const openResult = await waitForReservationPanel(item.id, beforeSnap, 14000);
        const loadDelay = getRandomHumanDelay(pacingMinSeconds, pacingMaxSeconds);
        await waitDelay(loadDelay);

        const reservationData = await extractReservationDetailsComplete(item.id, openResult, item.rowMeta);

        await safeSendMessage({
          type: 'NEW_RESERVATION_DATA',
          data: reservationData,
        });

        processedSet.add(item.id);

        const paxReal = Core.identifiedPax(reservationData).length;
        const alertTag =
          reservationData.inconsistencias && reservationData.inconsistencias.length > 0
            ? ` | ⚠ ${reservationData.inconsistencias.length} alerta(s)`
            : '';
        notifyLog(
          `✓ Reserva #${item.id} [${openResult.openMode}] (${paxReal} pax reais, ${reservationData.boletos?.length || 0} boletos, ${reservationData.documentos?.length || 0} docs) | ${Core.formatBrl(reservationData.totalCents || 0)}${alertTag}`,
          reservationData.extracaoCompleta && paxReal > 0 ? 'success' : 'warn',
        );

        if (openResult.detailFound) {
          closeCurrentReservationTab(item.id, openResult.panelId);
        }

        const nextDelay = getRandomHumanDelay(pacingMinSeconds, pacingMaxSeconds);
        await waitDelay(nextDelay);
      }

      if (isSyncRunning) {
        const nextPaginatorBtn = document.querySelector(
          '.ui-paginator-next:not(.ui-state-disabled), [aria-label="Next Page"]:not([disabled])',
        );

        if (nextPaginatorBtn && isElementVisible(nextPaginatorBtn)) {
          notifyLog('Avançando para a próxima página de resultados...', 'info');
          nextPaginatorBtn.click();
          await waitDelay(getRandomHumanDelay(pacingMinSeconds, pacingMaxSeconds));
        } else {
          notifyLog('Todas as páginas disponíveis foram varridas e concluídas!', 'success');
          setSyncState(false);
          break;
        }
      }
    }
  }

  function computeAgeFromBrDate(brDate) {
    if (!brDate) return '';
    const m = String(brDate).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) return '';
    const birth = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    if (Number.isNaN(birth.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const md = today.getMonth() - birth.getMonth();
    if (md < 0 || (md === 0 && today.getDate() < birth.getDate())) age--;
    return age >= 0 && age <= 125 ? String(age) : '';
  }

  function normalizeTextKey(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  function toAbsoluteUrl(rawHref) {
    if (!rawHref) return '';
    const trimmed = String(rawHref).trim();
    if (!trimmed || /^javascript:/i.test(trimmed) || trimmed === '#') return '';
    try {
      return new URL(trimmed, window.location.href).href;
    } catch {
      return '';
    }
  }

  function classifyOfficialDocCategory(label, url) {
    const combined = `${label || ''} ${url || ''}`.toLowerCase();
    if (/contrat|termo|ades[aã]o/.test(combined)) return 'signed_contract';
    if (/voucher.*hotel|hospedag|hotel.*voucher/.test(combined)) return 'hotel_voucher';
    if (/e-?ticket|bilhete|a[eé]reo|passagem|voo|localizador/.test(combined)) return 'flight_eticket';
    if (/transfer|traslado/.test(combined)) return 'transfer_voucher';
    if (/seguro|ap[oó]lice|assist[eê]ncia/.test(combined)) return 'insurance_policy';
    if (/recibo|comprovante|nota\s*fiscal|nfse|pagamento/.test(combined)) return 'payment_receipt';
    return 'operator_confirmation';
  }

  function getNodeTextWithInputs(node) {
    if (!node) return '';
    const baseText = (node.innerText || '').trim();
    const vals = [];
    const fields = node.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, select');
    for (const f of fields) {
      let v = '';
      if (f.tagName === 'SELECT') {
        v = f.options?.[f.selectedIndex]?.text || f.value || '';
      } else {
        v = f.value || f.getAttribute('value') || '';
      }
      v = String(v).trim();
      if (v && !baseText.includes(v)) vals.push(v);
    }
    return [baseText, ...vals].filter(Boolean).join(' ').trim();
  }

  function extractPassengersFromScope(scopeEl, bodyText, contato, diagCounter = null) {
    const byKey = new Map();
    const strategyHits = { table: 0, primefacesInputs: 0, cards: 0, regex: 0 };

    const upsertPassenger = (raw, sourceStrategy) => {
      const nome = String(raw.nome || '').replace(/\s+/g, ' ').trim();
      if (!nome || nome.length < 3) return;
      if (/^(ADT|CHD|INF|ADULTO|CRIAN|BEB|TOTAL|VALOR|STATUS|RESERVA|PAGAMENTO|BOLETO|HOTEL|QUARTO|CONFIRMADO|CANCELADO|EXPIRADO|PAGO|VAZIO|PACOTE|SERVI[ÇC]OS)/i.test(nome)) {
        return;
      }
      if (/^\d+$/.test(nome.replace(/\s+/g, ''))) return;
      const cleanCpf = String(raw.cpf || '').replace(/\D/g, '');
      const validCpf = cleanCpf.length === 11 ? cleanCpf : '';
      const key = validCpf || normalizeTextKey(nome);
      const nasc = String(raw.nasc || raw.birthDate || '').trim();
      const idade = String(raw.idade || '').trim() || computeAgeFromBrDate(nasc);

      const existing = byKey.get(key);
      if (existing) {
        if (!existing.cpf && validCpf) existing.cpf = validCpf;
        if (!existing.rg && raw.rg) existing.rg = String(raw.rg).trim();
        if (!existing.passaporte && raw.passaporte) existing.passaporte = String(raw.passaporte).trim();
        if (!existing.validadeDocumento && raw.validadeDocumento) {
          existing.validadeDocumento = String(raw.validadeDocumento).trim();
        }
        if (!existing.nasc && nasc) {
          existing.nasc = nasc;
          existing.birthDate = nasc;
        }
        if (!existing.idade && idade) existing.idade = idade;
        if (!existing.email && raw.email) existing.email = String(raw.email).trim();
        if (!existing.telefone && raw.telefone) existing.telefone = String(raw.telefone).trim();
        if (!existing.quarto && raw.quarto) existing.quarto = String(raw.quarto).trim();
        if (!existing.assento && raw.assento) existing.assento = String(raw.assento).trim();
        if (raw.titular) existing.titular = true;
        return;
      }

      if (sourceStrategy && strategyHits[sourceStrategy] !== undefined) {
        strategyHits[sourceStrategy]++;
      }

      byKey.set(key, {
        nome,
        tipo: raw.tipo || 'ADT',
        nasc,
        birthDate: nasc,
        idade,
        cpf: validCpf,
        rg: String(raw.rg || '').trim(),
        passaporte: String(raw.passaporte || '').trim(),
        validadeDocumento: String(raw.validadeDocumento || '').trim(),
        email: String(raw.email || '').trim(),
        telefone: String(raw.telefone || '').trim(),
        nacionalidade: String(raw.nacionalidade || '').trim(),
        quarto: String(raw.quarto || '').trim(),
        assento: String(raw.assento || '').trim(),
        titular: Boolean(raw.titular || byKey.size === 0),
        estimado: false,
      });
    };

    // 1. Leitura estruturada de tabelas DOM (suporta texto E <input>/<select> dentro das células)
    if (scopeEl) {
      const tables = Array.from(scopeEl.querySelectorAll('table'));
      for (const table of tables) {
        const headerCells = Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((th) =>
          normalizeTextKey(th.innerText || ''),
        );
        const tableText = getNodeTextWithInputs(table);
        const looksLikePaxTable =
          headerCells.some((h) => /PASSAGEIR|HOSPED|VIAJANT|NOME|PAX|SOBRENOME/.test(h)) ||
          /\b(ADT|CHD|INF)\b/i.test(tableText);
        if (!looksLikePaxTable) continue;

        const findCol = (rx) => headerCells.findIndex((h) => rx.test(h));
        const cNome = findCol(/NOME|PASSAGEIR|HOSPED|VIAJANT/);
        const cSobrenome = findCol(/SOBRENOME|LAST\s*NAME/);
        const cTipo = findCol(/TIPO|FAIXA|CAT/);
        const cNasc = findCol(/NASC|BIRTH|DATA\s*DE\s*NASC/);
        const cCpf = findCol(/CPF/);
        const cDoc = findCol(/DOC|RG|PASSAPORT/);
        const cVal = findCol(/VALID|EXPIR/);
        const cEmail = findCol(/MAIL/);
        const cTel = findCol(/TEL|CEL|FONE|WHATS/);
        const cQuarto = findCol(/QUART|APART|ACOMOD|ROOM/);
        const cAssento = findCol(/ASSENT|POLTRON|SEAT/);

        const rows = Array.from(table.querySelectorAll('tbody tr'));
        for (const row of rows) {
          const rowTxt = getNodeTextWithInputs(row);
          if (!rowTxt) continue;
          const cells = Array.from(row.querySelectorAll('td')).map((td) => getNodeTextWithInputs(td));
          if (cells.length === 0) continue;

          const firstPart = cNome >= 0 ? cells[cNome] : '';
          const lastPart = cSobrenome >= 0 && cSobrenome !== cNome ? cells[cSobrenome] : '';
          const nomeFromCol = [firstPart, lastPart].filter(Boolean).join(' ').trim();
          const fallbackName = cells.find(
            (c) =>
              /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.-]{3,70}$/.test(c) &&
              !/^(ADT|CHD|INF|Adulto|Crian|Beb|Confirmad|Cancelad|Pendente|Pago|Sim|N[aã]o)$/i.test(c),
          );
          const nome = (nomeFromCol || fallbackName || '').replace(/\s+(ADT|CHD|INF)\b.*$/i, '').trim();
          if (!nome) continue;

          const cpfRaw =
            (cCpf >= 0 ? cells[cCpf] : '') ||
            (rowTxt.match(/CPF[:\s]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})/i)?.[1] ||
              rowTxt.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/)?.[1] ||
              '');
          const docRaw = cDoc >= 0 ? cells[cDoc] : '';
          const rgMatch =
            rowTxt.match(/RG[:\s]*([A-Z0-9.-]{5,18})/i)?.[1] ||
            (/^\d{5,10}[-.]?[A-Z0-9]?$/i.test(docRaw) && docRaw.replace(/\D/g, '').length !== 11 ? docRaw : '');
          const passaporteMatch =
            rowTxt.match(/Passaporte[:\s]*([A-Z]{1,3}\d{5,9})/i)?.[1] ||
            (/^[A-Z]{2}\d{6}$/i.test(docRaw) ? docRaw : '');
          const nascRaw =
            (cNasc >= 0 ? cells[cNasc] : '') || (rowTxt.match(/(\d{2}\/\d{2}\/\d{4})/)?.[1] || '');
          const validadeRaw = cVal >= 0 ? cells[cVal] : '';
          const emailRaw =
            (cEmail >= 0 ? cells[cEmail] : '') ||
            (rowTxt.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/)?.[1] || '');
          const telRaw =
            (cTel >= 0 ? cells[cTel] : '') ||
            (rowTxt.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}-?\d{4}/)?.[0] || '');
          const tipoSrc = (cTipo >= 0 ? cells[cTipo] : '') || rowTxt;
          const tipo = /\bCHD\b|Crian[çc]a/i.test(tipoSrc)
            ? 'CHD'
            : /\bINF\b|Beb[êe]|Colo/i.test(tipoSrc)
              ? 'INF'
              : 'ADT';

          upsertPassenger(
            {
              nome,
              tipo,
              nasc: nascRaw,
              cpf: cpfRaw,
              rg: rgMatch,
              passaporte: passaporteMatch,
              validadeDocumento: validadeRaw,
              email: emailRaw,
              telefone: telRaw,
              quarto: cQuarto >= 0 ? cells[cQuarto] : '',
              assento: cAssento >= 0 ? cells[cAssento] : '',
              titular: /titular|pagador|principal|respons[áa]vel/i.test(rowTxt),
            },
            'table',
          );
        }
      }

      // 2. Inputs indexados do PrimeFaces (ex.: frmReserva:dtPax:0:nome, frmReserva:dtPax:1:sobrenome, :0:cpf)
      const groupedInputs = new Map();
      const allFields = Array.from(scopeEl.querySelectorAll('input:not([type="hidden"]), select'));
      for (const field of allFields) {
        const keyAttr = String(field.id || field.name || '');
        const idxMatch = keyAttr.match(/^(.*:\d+):([^:]+)$/);
        if (!idxMatch) continue;
        const prefix = idxMatch[1];
        const leaf = idxMatch[2].toLowerCase();
        const val =
          field.tagName === 'SELECT'
            ? String(field.options?.[field.selectedIndex]?.text || field.value || '').trim()
            : String(field.value || field.getAttribute('value') || '').trim();
        if (!val) continue;
        if (!groupedInputs.has(prefix)) groupedInputs.set(prefix, {});
        const bucket = groupedInputs.get(prefix);
        if (/sobrenome|lastname/.test(leaf)) bucket.sobrenome = val;
        else if (/nome|pax|passageiro|hospede/.test(leaf) && !/hotel|produto|empresa|agencia/.test(leaf)) bucket.nome = val;
        else if (/cpf/.test(leaf)) bucket.cpf = val;
        else if (/nasc|birth/.test(leaf)) bucket.nasc = val;
        else if (/passap/.test(leaf)) bucket.passaporte = val;
        else if (/\brg\b|doc/.test(leaf)) bucket.rg = val;
        else if (/email|mail/.test(leaf)) bucket.email = val;
        else if (/tel|cel|fone/.test(leaf)) bucket.telefone = val;
        else if (/tipo|faixa/.test(leaf)) bucket.tipo = val;
      }
      for (const grp of groupedInputs.values()) {
        const fullName = [grp.nome, grp.sobrenome].filter(Boolean).join(' ').trim();
        if (fullName.length >= 3 && (grp.cpf || grp.nasc || grp.sobrenome || grp.rg || grp.passaporte)) {
          const tipo = /CHD|CRIAN/i.test(grp.tipo || '') ? 'CHD' : /INF|BEB/i.test(grp.tipo || '') ? 'INF' : 'ADT';
          upsertPassenger({ ...grp, nome: fullName, tipo }, 'primefacesInputs');
        }
      }

      // 3. Cards / blocos repetidos de passageiros (Tailwind / PrimeFaces DataList / DataGrid / Panels)
      const cardNodes = Array.from(
        scopeEl.querySelectorAll('.ui-datalist-item, .ui-datagrid-column, .ui-panel-content, [class*="pax"], [class*="passageir"], [class*="hosped"]'),
      ).slice(0, 120);
      for (const card of cardNodes) {
        if (card.querySelector('table')) continue;
        const cardTxt = getNodeTextWithInputs(card);
        if (!cardTxt || cardTxt.length > 900) continue;
        if (!/(?:CPF|Nascimento|Passaporte|\bADT\b|\bCHD\b|\bINF\b|Passageiro\s*\d|H[oó]spede\s*\d)/i.test(cardTxt)) continue;
        const nomeMatch =
          cardTxt.match(/(?:Nome(?:\s+Completo)?|Passageiro\s*\d*|H[oó]spede\s*\d*)[:\s]+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.-]{3,65})/i);
        if (!nomeMatch) continue;
        const cpfM = cardTxt.match(/CPF[:\s]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})/i) || cardTxt.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
        const nascM = cardTxt.match(/(?:Nasc(?:imento)?|Data\s*de\s*Nasc)[:\s]*(\d{2}\/\d{2}\/\d{4})/i) || cardTxt.match(/(\d{2}\/\d{2}\/\d{4})/);
        const rgM = cardTxt.match(/RG[:\s]*([A-Z0-9.-]{5,18})/i);
        const passM = cardTxt.match(/Passaporte[:\s]*([A-Z]{1,3}\d{5,9})/i);
        const emailM = cardTxt.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
        const telM = cardTxt.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}-?\d{4}/);
        const tipo = /\bCHD\b|Crian[çc]a/i.test(cardTxt) ? 'CHD' : /\bINF\b|Beb[êe]/i.test(cardTxt) ? 'INF' : 'ADT';
        upsertPassenger(
          {
            nome: nomeMatch[1].split(/\r?\n/)[0].trim(),
            tipo,
            cpf: cpfM ? cpfM[1] : '',
            nasc: nascM ? nascM[1] : '',
            rg: rgM ? rgM[1] : '',
            passaporte: passM ? passM[1] : '',
            email: emailM ? emailM[1] : '',
            telefone: telM ? telM[0] : '',
            titular: /titular|pagador|principal/i.test(cardTxt),
          },
          'cards',
        );
      }
    }

    // 4. Fallback textual segmentado por passageiro (sem cruzar fronteira entre passageiros!)
    const paxRegex = /([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.-]{3,55})\s+(ADT|CHD|INF|Adulto|Crian[çc]a|Beb[êe])\s+(\d{2}\/\d{2}\/\d{4})/gi;
    const matches = [];
    let m;
    while ((m = paxRegex.exec(bodyText)) !== null) {
      matches.push({ index: m.index, raw: m });
    }
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const nextIdx = i + 1 < matches.length ? matches[i + 1].index : cur.index + 240;
      const slice = bodyText.substring(cur.index, Math.min(nextIdx, cur.index + 240));
      const cpfMatch = slice.match(/CPF[:\s]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{11})/i);
      const rgMatch = slice.match(/RG[:\s]*([A-Z0-9.-]{5,18})/i);
      const passMatch = slice.match(/Passaporte[:\s]*([A-Z]{1,3}\d{5,9})/i);
      const emailMatch = slice.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
      const telMatch = slice.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}-?\d{4}/);
      const rawTipo = cur.raw[2].toUpperCase();
      const tipo = rawTipo.startsWith('CH') || rawTipo.startsWith('CR')
        ? 'CHD'
        : rawTipo.startsWith('IN') || rawTipo.startsWith('BE')
          ? 'INF'
          : 'ADT';

      upsertPassenger(
        {
          nome: cur.raw[1].trim(),
          tipo,
          nasc: cur.raw[3],
          cpf: cpfMatch ? cpfMatch[1] : '',
          rg: rgMatch ? rgMatch[1] : '',
          passaporte: passMatch ? passMatch[1] : '',
          email: emailMatch ? emailMatch[1] : '',
          telefone: telMatch ? telMatch[0] : '',
          titular: i === 0,
        },
        'regex',
      );
    }

    if (diagCounter) {
      diagCounter.table = (diagCounter.table || 0) + strategyHits.table;
      diagCounter.primefacesInputs = (diagCounter.primefacesInputs || 0) + strategyHits.primefacesInputs;
      diagCounter.cards = (diagCounter.cards || 0) + strategyHits.cards;
      diagCounter.regex = (diagCounter.regex || 0) + strategyHits.regex;
    }

    const list = Array.from(byKey.values());
    // Honestidade: se nenhum passageiro real foi identificado, marca o titular como estimado (NÃO infla KPI de PAX!)
    if (list.length === 0 && contato) {
      list.push({
        nome: contato,
        tipo: 'ADT',
        nasc: '',
        birthDate: '',
        idade: '',
        cpf: '',
        rg: '',
        passaporte: '',
        validadeDocumento: '',
        email: '',
        telefone: '',
        nacionalidade: '',
        quarto: '',
        assento: '',
        titular: true,
        estimado: true,
      });
    }
    if (list.length > 0 && !list.some((p) => p.titular)) {
      list[0].titular = true;
    }
    return list;
  }

  function extractServicesFromScope(bodyText, hotel, destino, checkIn, checkOut, acomodacao, regimeAlimentar, localizador) {
    const voos = [];
    const hoteis = [];
    const transfers = [];
    const passeios = [];
    const seguros = [];

    const flightRx = /\b([A-Z]{2}\s?\d{3,4}|LATAM|GOL|AZUL|COPA|AMERICAN|IBERIA|TAP|AIR\s+FRANCE)\b[^\n\r]{0,90}\b([A-Z]{3})\s*(?:[-–>\/]|para)\s*([A-Z]{3})\b[^\n\r]{0,80}/gi;
    const seenFlights = new Set();
    let fm;
    while ((fm = flightRx.exec(bodyText)) !== null) {
      const line = fm[0].trim();
      const key = `${fm[1].replace(/\s+/g, '')}:${fm[2]}:${fm[3]}`;
      if (seenFlights.has(key)) continue;
      seenFlights.add(key);
      const dates = line.match(/\d{2}\/\d{2}\/\d{4}/g) || [];
      const times = line.match(/\b\d{2}:\d{2}\b/g) || [];
      voos.push({
        companhia: fm[1].trim(),
        origem: fm[2],
        destino: fm[3],
        data: dates[0] || checkIn || '',
        horarioSaida: times[0] || '',
        horarioChegada: times[1] || '',
        localizador: localizador || '',
        resumo: line.slice(0, 180),
      });
    }

    if (hotel) {
      hoteis.push({
        nome: hotel,
        destino: destino || hotel,
        checkIn: checkIn || '',
        checkOut: checkOut || '',
        acomodacao: acomodacao || 'Standard',
        regime: regimeAlimentar || '',
        confirmacao: localizador || '',
      });
    }

    const lines = bodyText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (/^(?:transfer|traslado)\b/i.test(line) && transfers.length < 10) {
        transfers.push({ titulo: line.slice(0, 180) });
      } else if (/^(?:passeio|ingresso|tour|excurs[aã]o|city\s*tour)\b/i.test(line) && passeios.length < 15) {
        passeios.push({ titulo: line.slice(0, 180) });
      } else if (/^(?:seguro\s+viagem|assist[eê]ncia\s+viagem|ap[oó]lice)\b/i.test(line) && seguros.length < 5) {
        seguros.push({ titulo: line.slice(0, 180) });
      }
    }

    return { voos, hoteis, transfers, passeios, seguros };
  }

  function extractBoletosFromScope(scopeEl, bodyText, operatorSlug, bancoEmissor, formaPagto) {
    const boletos = [];
    const seen = new Set();

    const pushBoleto = (b) => {
      const key = `${b.numeroParcela || 0}|${b.vencimento || ''}|${b.valor || ''}|${b.linhaDigitavel || ''}|${b.pdfUrl || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      boletos.push(b);
    };

    if (scopeEl) {
      const rows = Array.from(scopeEl.querySelectorAll('table tbody tr'));
      for (const row of rows) {
        const txt = (row.innerText || '').trim();
        if (!txt) continue;
        const looksLikeInstallment =
          /boleto|parcela|vencimento|fatura|duplicata|\d+\s*\/\s*\d+/i.test(txt) &&
          /(?:R\$\s*[0-9.,]+|\d{2}\/\d{2}\/\d{4})/.test(txt);
        if (!looksLikeInstallment) continue;

        const parcMatch = txt.match(/(?:parcela\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
        const dateMatch = txt.match(/(\d{2}\/\d{2}\/\d{4})/);
        const valMatch = txt.match(/R\$\s*([0-9.,]+)/i);
        const lineMatch = txt.match(/(\d{5}\.?\d{5}\s+\d{5}\.?\d{6}\s+\d{5}\.?\d{6}\s+\d\s+\d{14}|\b\d{47,48}\b)/);
        const pixMatch = txt.match(/(000201[0-9A-Za-z._\-+@:/=* ]{30,})/);
        const linkEl = row.querySelector('a[href*="boleto"], a[href*=".pdf"], a[title*="Boleto"], a[title*="Imprimir"], a[href*="pag"]');
        const pdfUrl = linkEl ? toAbsoluteUrl(linkEl.getAttribute('href')) : '';

        let status = 'pending';
        if (/pago|liquidado|quitado|baixado/i.test(txt)) status = 'reconciled';
        else if (/vencid|atrasad/i.test(txt)) status = 'overdue';
        else if (/cancelad|estornad|isent/i.test(txt)) status = 'waived';

        pushBoleto({
          numeroParcela: parcMatch ? Number(parcMatch[1]) : boletos.length + 1,
          totalParcelas: parcMatch ? Number(parcMatch[2]) : 0,
          vencimento: dateMatch ? dateMatch[1] : '',
          valor: valMatch ? valMatch[1] : '0,00',
          linhaDigitavel: lineMatch ? lineMatch[1].replace(/\s+/g, ' ').trim() : '',
          pixCopiaECola: pixMatch ? pixMatch[1].trim() : '',
          pdfUrl,
          linkPagamento: pdfUrl,
          status,
          bancoEmissor: bancoEmissor || '',
          canalPagamento: /pix/i.test(txt)
            ? 'agency_pix'
            : /cart[aã]o/i.test(txt || formaPagto)
              ? 'credit_card'
              : operatorSlug === 'orinter'
                ? 'orinter_portal'
                : operatorSlug === 'frt'
                  ? 'frt_funpay'
                  : 'boleto_bancario',
        });
      }
    }

    // Fallback: linhas digitáveis ou links de boleto soltos na página
    const freeLines = bodyText.match(/\d{5}\.?\d{5}\s+\d{5}\.?\d{6}\s+\d{5}\.?\d{6}\s+\d\s+\d{14}/g) || [];
    for (const fl of freeLines) {
      if (!boletos.some((b) => b.linhaDigitavel === fl.replace(/\s+/g, ' ').trim())) {
        pushBoleto({
          numeroParcela: boletos.length + 1,
          totalParcelas: freeLines.length,
          vencimento: '',
          valor: '0,00',
          linhaDigitavel: fl.replace(/\s+/g, ' ').trim(),
          pixCopiaECola: '',
          pdfUrl: '',
          linkPagamento: '',
          status: 'pending',
          bancoEmissor: bancoEmissor || '',
          canalPagamento: 'boleto_bancario',
        });
      }
    }

    if (boletos.length > 0) {
      const total = Math.max(boletos.length, ...boletos.map((b) => b.totalParcelas || 0));
      boletos.forEach((b, idx) => {
        if (!b.numeroParcela) b.numeroParcela = idx + 1;
        b.totalParcelas = total;
      });
    }

    return boletos;
  }

  function extractDocumentsFromScope(scopeEl, localizador) {
    if (!scopeEl) return [];
    const docs = [];
    const seenUrls = new Set();

    const anchors = Array.from(scopeEl.querySelectorAll('a[href], [data-pdf-url], [data-download-url]'));
    for (const el of anchors) {
      const rawHref = el.getAttribute('href') || el.getAttribute('data-pdf-url') || el.getAttribute('data-download-url') || '';
      const url = toAbsoluteUrl(rawHref);
      if (!url || seenUrls.has(url)) continue;

      const label = (el.innerText || el.getAttribute('title') || el.getAttribute('aria-label') || '').trim();
      const combined = `${label} ${url}`.toLowerCase();
      const isDocumentLink =
        /\.pdf(\?|$)/i.test(url) ||
        /voucher|contrat|recibo|comprovante|bilhete|e-?ticket|confirma[çc][aã]o|ap[oó]lice|itiner[áa]rio|boleto|fatura|impress[aã]o|download|documento/i.test(combined);
      if (!isDocumentLink) continue;

      seenUrls.add(url);
      docs.push({
        categoria: classifyOfficialDocCategory(label, url),
        titulo: (label || 'Documento da Reserva').slice(0, 180),
        url,
        codigoConfirmacao: localizador || '',
      });
    }

    return docs;
  }

  async function extractReservationDetailsComplete(resId, openResult, rowMeta = null) {
    const detailFound = Boolean(openResult && openResult.detailFound && openResult.root);
    const scopeEl = detailFound ? openResult.root : null;
    const mergedTexts = [];
    const mergedPassengers = new Map();
    const mergedBoletos = [];
    const mergedDocs = [];
    const seenDocUrls = new Set();
    const seenBoletoKeys = new Set();
    const paxStrategies = { table: 0, primefacesInputs: 0, cards: 0, regex: 0 };
    const subTabsClicked = [];

    const collectSnapshot = (el) => {
      if (!el) return;
      const txt = getNodeTextWithInputs(el);
      if (txt) mergedTexts.push(txt);

      const snapPax = extractPassengersFromScope(el, txt, '', paxStrategies);
      for (const p of snapPax) {
        if (p.estimado) continue;
        const key = (p.cpf && p.cpf.length === 11 ? p.cpf : '') || normalizeTextKey(p.nome);
        const cur = mergedPassengers.get(key);
        if (!cur) {
          mergedPassengers.set(key, p);
        } else {
          Object.keys(p).forEach((k) => {
            if (!cur[k] && p[k]) cur[k] = p[k];
          });
          if (p.titular) cur.titular = true;
        }
      }

      const snapDocs = extractDocumentsFromScope(el, '');
      for (const d of snapDocs) {
        if (!seenDocUrls.has(d.url)) {
          seenDocUrls.add(d.url);
          mergedDocs.push(d);
        }
      }

      const snapBoletos = extractBoletosFromScope(el, txt, detectOperatorSlug(), '', '');
      for (const b of snapBoletos) {
        const key = `${b.numeroParcela}|${b.vencimento}|${b.valor}|${b.linhaDigitavel}|${b.pdfUrl}`;
        if (!seenBoletoKeys.has(key)) {
          seenBoletoKeys.add(key);
          mergedBoletos.push(b);
        }
      }

      // Varre iframes aninhados de mesma origem dentro do detalhe
      const nestedIframes = Array.from(el.querySelectorAll('iframe'));
      for (const nf of nestedIframes) {
        try {
          if (nf.contentDocument?.body && nf.contentDocument !== el.ownerDocument) {
            const nestedTxt = getNodeTextWithInputs(nf.contentDocument.body);
            if (nestedTxt) mergedTexts.push(nestedTxt);
            const nestedPax = extractPassengersFromScope(nf.contentDocument.body, nestedTxt, '', paxStrategies);
            for (const p of nestedPax) {
              if (p.estimado) continue;
              const key = (p.cpf && p.cpf.length === 11 ? p.cpf : '') || normalizeTextKey(p.nome);
              if (!mergedPassengers.has(key)) mergedPassengers.set(key, p);
            }
          }
        } catch {
          // cross-origin nested iframe
        }
      }
    };

    if (scopeEl) {
      // Expande accordions/linhas recolhidas dentro do detalhe da reserva (Infotravel 3.0)
      const togglers = Array.from(
        scopeEl.querySelectorAll('.ui-row-toggler:not(.ui-icon-circle-triangle-s), .ui-accordion-header[aria-expanded="false"], .ui-fieldset-toggler'),
      ).slice(0, 16);
      for (const btn of togglers) {
        try {
          btn.click();
          await waitDelay(250);
        } catch {
          // ignore
        }
      }

      collectSnapshot(scopeEl);

      // Percorre sub-abas internas do detalhe da reserva (Passageiros, Serviços, Pagamentos/Boletos, Documentos/Contratos)
      const ownerDoc = scopeEl.ownerDocument || document;
      const subTabs = Array.from(scopeEl.querySelectorAll('.ui-tabs-nav li a, .nav-tabs a, [role="tab"]')).filter((tab) => {
        const label = (tab.innerText || '').trim();
        return /passageir|h[oó]sped|pax|servi[çc]|voo|a[eé]reo|hotel|financeir|pagament|boleto|fatura|document|contrat|voucher|anexo|recibo|comiss|resumo/i.test(
          label,
        );
      });

      for (const tab of subTabs) {
        if (!isSyncRunning) break;
        try {
          subTabsClicked.push((tab.innerText || '').trim().slice(0, 40));
          tab.click();
          await waitDelay(900 + Math.floor(Math.random() * 600));
          const busy = ownerDoc.querySelector('.ui-blockui:not([style*="display: none"]), .ajax-loading:not([style*="display: none"])');
          if (busy) await waitDelay(700);
          collectSnapshot(scopeEl);
        } catch {
          // Segue para próxima aba
        }
      }
    }

    const base = extractReservationDetails(resId, scopeEl, mergedTexts.join('\n'), rowMeta, detailFound);
    if (mergedPassengers.size > 0) {
      base.passageiros = Array.from(mergedPassengers.values());
      if (!base.passageiros.some((p) => p.titular)) {
        base.passageiros[0].titular = true;
      }
    } else if (!detailFound) {
      base.passageiros = [];
    }

    if (mergedBoletos.length > 0) {
      base.boletos = mergedBoletos.map((b, idx) => ({
        ...b,
        numeroParcela: b.numeroParcela || idx + 1,
        totalParcelas: Math.max(mergedBoletos.length, b.totalParcelas || 0),
        bancoEmissor: b.bancoEmissor || base.bancoEmissor,
      }));
    }
    if (mergedDocs.length > 0) {
      base.documentos = mergedDocs.map((d) => ({
        ...d,
        codigoConfirmacao: d.codigoConfirmacao || base.localizador,
      }));
    }

    // Valor soberano: se a tabela já trouxe o valor oficial da reserva, preserva-o e audita divergência
    const detailCents = detailFound ? Core.parseMoneyToCents(base.valorDetalheRaw || '') : 0;
    const tableCents = rowMeta?.rowTotalCents || 0;
    const chosenCents = tableCents > 0 ? tableCents : detailCents;
    base.valorTabelaCents = tableCents;
    base.valorDetalheCents = detailCents;
    base.totalCents = chosenCents;
    base.valorTotal = Core.formatCents(chosenCents);
    base.fonteValor = tableCents > 0 ? 'tabela' : detailCents > 0 ? 'detalhe' : 'ausente';
    base.tipoProduto = rowMeta?.rowTipo || base.tipoProduto || '';
    base.statusLista = rowMeta?.rowStatus || base.status || '';
    base.statusPagtoLista = rowMeta?.rowStatusPagto || '';
    base.extracaoCompleta = detailFound;
    base.schemaVersion = Core.SCHEMA_VERSION;
    base.classificacao = Core.classifyReservation({
      tipo: base.tipoProduto,
      statusLabel: base.statusLista || base.status,
      pagamento: base.statusPagtoLista,
      totalCents: chosenCents,
    });
    base.inconsistencias = Core.buildInconsistencies(base);
    base.diag = {
      openMode: openResult?.openMode || 'not_found',
      detailFound,
      iframePath: openResult?.iframeUrl ? String(openResult.iframeUrl).replace(/^https?:\/\/[^/]+/, '').slice(0, 120) : '',
      tablesFound: scopeEl ? scopeEl.querySelectorAll('table').length : 0,
      inputsFound: scopeEl ? scopeEl.querySelectorAll('input:not([type="hidden"]), select').length : 0,
      subTabsClicked,
      paxStrategies,
      textLength: mergedTexts.join('\n').length,
    };

    return base;
  }

  function extractFieldMapFromScope(scopeEl) {
    const pairs = [];
    if (!scopeEl) return pairs;

    const pushPair = (rawLabel, rawVal) => {
      const label = String(rawLabel || '').replace(/[:*\s]+$/g, '').replace(/\s+/g, ' ').trim();
      const value = String(rawVal || '').replace(/\s+/g, ' ').trim();
      if (!label || !value || label.length > 60 || value.length > 350) return;
      if (label.toLowerCase() === value.toLowerCase()) return;
      pairs.push({ label, normLabel: normalizeTextKey(label), value });
    };

    // 1. <label for="..."> ou <label> seguido de <input>/<select>/<span>/<div>
    const labels = Array.from(scopeEl.querySelectorAll('label, dt')).slice(0, 220);
    for (const lb of labels) {
      const lbText = (lb.innerText || '').trim();
      if (!lbText) continue;
      const forId = lb.getAttribute('for');
      let target = forId ? lb.ownerDocument?.getElementById(forId) : null;
      if (!target) target = lb.nextElementSibling;
      if (target) {
        pushPair(lbText, getNodeTextWithInputs(target));
      }
    }

    // 2. Pares adjacentes em tabelas (<th>/<td> chave → <td> valor)
    const rows = Array.from(scopeEl.querySelectorAll('table tr')).slice(0, 240);
    for (const tr of rows) {
      const cells = Array.from(tr.children).filter((c) => c.tagName === 'TH' || c.tagName === 'TD');
      if (cells.length === 2 || cells.length === 4) {
        for (let i = 0; i + 1 < cells.length; i += 2) {
          pushPair(cells[i].innerText, getNodeTextWithInputs(cells[i + 1]));
        }
      }
    }

    return pairs;
  }

  function extractReservationDetails(resId, rootEl, extraMergedText = '', rowMeta = null, detailFound = true) {
    const scopeEl = detailFound ? rootEl : null;
    const bodyText = detailFound
      ? [scopeEl ? getNodeTextWithInputs(scopeEl) : '', extraMergedText].filter(Boolean).join('\n')
      : '';
    const operatorSlug = detectOperatorSlug();
    const fieldPairs = extractFieldMapFromScope(scopeEl);

    const getFromDom = (labelRx) => {
      const hit = fieldPairs.find((p) => labelRx.test(p.normLabel));
      return hit ? hit.value : '';
    };

    const getMatch = (regex) => {
      const m = bodyText.match(regex);
      return m ? m[1].trim() : '';
    };

    const status =
      getFromDom(/^(STATUS|SITUACAO|TIPO\/STATUS)$/) ||
      getMatch(/Status[:\s]+([^\n\r]+)/i) ||
      getMatch(/Tipo\/Status[:\s]+([^\n\r]+)/i) ||
      getMatch(/Situa[çc][ãa]o[:\s]+([^\n\r]+)/i);
    const criacao =
      getFromDom(/^(CRIACAO|DATA DA RESERVA|DATA INCLUSAO|INCLUSAO)$/) ||
      getMatch(/Cria[çc][ãa]o[:\s]+([^\n\r]+)/i) ||
      getMatch(/Data da Reserva[:\s]+([^\n\r]+)/i);

    const rangeMatch = bodyText.match(/(\d{2}\/\d{2}\/\d{4})\s*(?:a|at[ée]|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i);
    let checkIn =
      (getFromDom(/^(CHECK-?IN|ENTRADA|EMBARQUE|INICIO|IDA|DATA IDA)$/).match(/\d{2}\/\d{2}\/\d{4}/)?.[0] || '') ||
      getMatch(/(?:Check-?in|Entrada|Embarque|In[íi]cio|Ida)[:\s]+(\d{2}\/\d{2}\/\d{4})/i) ||
      (rangeMatch ? rangeMatch[1] : '');
    let checkOut =
      (getFromDom(/^(CHECK-?OUT|SAIDA|RETORNO|TERMINO|VOLTA|DATA VOLTA)$/).match(/\d{2}\/\d{2}\/\d{4}/)?.[0] || '') ||
      getMatch(/(?:Check-?out|Sa[íi]da|Retorno|T[ée]rmino|Volta)[:\s]+(\d{2}\/\d{2}\/\d{4})/i) ||
      (rangeMatch ? rangeMatch[2] : '');

    const rawLoc =
      getFromDom(/^(LOCALIZADOR|PNR|CODIGO DA RESERVA|CONFIRMACAO|COD\.?\s*FORNECEDOR)$/) ||
      getMatch(/(?:Localizador|PNR|C[óo]digo\s+da\s+Reserva|Confirma[çc][ãa]o)[:\s]+([A-Z0-9-]{4,20})/i);
    const localizador = rawLoc && !/^(DATA|STATUS|VALOR|TOTAL|HOTEL)$/i.test(rawLoc) ? rawLoc : resId;

    const extractMoneyFrom = (str) => {
      const m = String(str || '').match(/(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})/);
      return m ? m[1] : '';
    };

    const valorTotal =
      extractMoneyFrom(getFromDom(/^(TOTAL DA COMPRA|TOTAL GERAL|VALOR TOTAL|VALOR TOTAL DA RESERVA|TOTAL BRUTO|VALOR DA RESERVA|TOTAL)$/)) ||
      getMatch(/Total da compra[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Total Geral[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Valor Total(?:\s+da\s+Reserva)?[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Total Bruto[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Valor da Reserva[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Total[:\s]*R\$\s*([0-9.,]+)/i);
    const taxas =
      extractMoneyFrom(getFromDom(/^TAXAS?$/)) ||
      getMatch(/Taxas?[:\s]*R\$\s*([0-9.,]+)/i) ||
      '0,00';
    const impostos =
      extractMoneyFrom(getFromDom(/^IMPOSTOS?$/)) ||
      getMatch(/Impostos?[:\s]*R\$\s*([0-9.,]+)/i) ||
      '0,00';
    const comissao =
      extractMoneyFrom(getFromDom(/^(COMISSAO|COMISSAO AGENCIA|OVER|FEE|REMUNERACAO)$/)) ||
      getMatch(/Comiss[ãa]o(?:\s+Ag[êe]ncia)?[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/(?:Over|Fee|Remunera[çc][ãa]o)[:\s]*R\$\s*([0-9.,]+)/i) ||
      '0,00';
    const contato =
      getFromDom(/^(CONTATO|SOLICITANTE|PAGADOR|CLIENTE|TITULAR)$/) ||
      getMatch(/(?:Contato|Solicitante|Pagador|Cliente|Titular)[:\s]+([^\n\r]+)/i);
    const email =
      (getFromDom(/^E-?MAIL$/).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0] || '') ||
      getMatch(/E-?mail[:\s]+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
    const telefone =
      getFromDom(/^(TELEFONE|CELULAR|WHATSAPP|FONE)$/) ||
      getMatch(/(?:Telefone|Celular|WhatsApp|Fone)[:\s]+([0-9()+\s-]{8,22})/i);
    const hotel =
      getFromDom(/^(HOTEL|HOSPEDAGEM|RESORT|SERVICO|PRODUTO)$/) ||
      getMatch(/Hotel[:\s]+([^\n\r]+)/i) ||
      getMatch(/Servi[çc]o[:\s]+([^\n\r]+)/i) ||
      getMatch(/Destino[:\s]+([^\n\r]+)/i);
    const destino =
      getFromDom(/^(DESTINO|CIDADE|LOCALIDADE)$/) ||
      getMatch(/Destino[:\s]+([^\n\r]+)/i) ||
      hotel;
    const acomodacao =
      getFromDom(/^(ACOMODACAO|APARTAMENTO|QUARTO|CATEGORIA)$/) ||
      getMatch(/Acomoda[çc][ãa]o[:\s]+([^\n\r]+)/i) ||
      getMatch(/Apartamento[:\s]+([^\n\r]+)/i) ||
      getMatch(/Quarto[:\s]+([^\n\r]+)/i) ||
      'Standard';
    const regimeAlimentar =
      getFromDom(/^(REGIME|REGIME ALIMENTAR|PENSAO|ALIMENTACAO)$/) ||
      getMatch(/Regime(?:\s+Alimentar)?[:\s]+([^\n\r]+)/i) ||
      getMatch(/Pens[aã]o[:\s]+([^\n\r]+)/i) ||
      '';
    const vendedor =
      getFromDom(/^(ATENDENTE|VENDEDOR|CONSULTOR|EMISSOR|USUARIO)$/) ||
      getMatch(/(?:Atendente|Vendedor|Consultor|Emissor)[:\s]+([^\n\r]+)/i) ||
      '';
    const unidade =
      getFromDom(/^(UNIDADE|FILIAL|AGENCIA)$/) ||
      getMatch(/(?:Unidade|Filial|Ag[êe]ncia)[:\s]+([^\n\r]+)/i) ||
      '';
    const observacoes =
      getFromDom(/^OBSERVACOES?$/) ||
      getMatch(/Observa[çc][õo]es?[:\s]+([^\n\r]{3,300})/i) ||
      '';
    const emergencia24h =
      getMatch(/(?:Emerg[êe]ncia|Plant[aã]o\s*24h)[:\s]+([0-9()+\s-]{8,25})/i) || '';
    const regrasCancelamento =
      getMatch(/(?:Pol[íi]tica\s+de\s+Cancelamento|Cancelamento|Multa)[:\s]+([^\n\r]{5,350})/i) || '';
    const formaPagto =
      getFromDom(/^(FORMA DE PAGAMENTO|PAGAMENTO|MEIO DE PAGAMENTO)$/) ||
      getMatch(/Forma de Pagamento[:\s]+([^\n\r]+)/i) ||
      getMatch(/Pagamento[:\s]+([^\n\r]+)/i) ||
      'Faturado / Operadora';
    const parcelamento =
      getFromDom(/^(PARCELAMENTO|PARCELAS)$/) ||
      getMatch(/Parcelamento[:\s]+([^\n\r]+)/i) ||
      '1x';

    // Status de pagamento restrito ao campo real (nunca varre bodyText por "cancelad" de política de cancelamento!)
    const rawPayStatus = [rowMeta?.rowStatusPagto || '', getFromDom(/^(STATUS PAGAMENTO|SITUACAO PAGAMENTO)$/), formaPagto].join(' ');
    let statusPagto = 'Aprovado';
    if (/liquidado|pago|quitado/i.test(rawPayStatus)) {
      statusPagto = 'Liquidado';
    } else if (/negad|recusad|cancelad/i.test(rawPayStatus)) {
      statusPagto = 'Negado';
    } else if (/pendente|aguardando/i.test(rawPayStatus)) {
      statusPagto = 'Pendente';
    }

    let bancoEmissor = 'Operadora Direto';
    if (/itau|itaú/i.test(bodyText)) bancoEmissor = 'Itaú Unibanco';
    else if (/santander/i.test(bodyText)) bancoEmissor = 'Santander';
    else if (/bradesco/i.test(bodyText)) bancoEmissor = 'Bradesco';
    else if (/banco do brasil|\bbb\b/i.test(bodyText)) bancoEmissor = 'Banco do Brasil';
    else if (/caixa/i.test(bodyText)) bancoEmissor = 'Caixa Econômica';

    let scoreConfianca = 75;
    const isBoleto = /boleto|faturad/i.test(formaPagto) || /boleto/i.test(bodyText);
    if (isBoleto && statusPagto !== 'Negado') {
      scoreConfianca = 95;
    } else if (statusPagto === 'Negado') {
      scoreConfianca = 20;
    } else if (/cart[aã]o/i.test(formaPagto)) {
      scoreConfianca = 80;
    }

    const passageiros = extractPassengersFromScope(scopeEl, bodyText, contato);
    const { voos, hoteis, transfers, passeios, seguros } = extractServicesFromScope(
      bodyText,
      hotel,
      destino,
      checkIn,
      checkOut,
      acomodacao,
      regimeAlimentar,
      localizador,
    );
    const boletos = extractBoletosFromScope(scopeEl, bodyText, operatorSlug, bancoEmissor, formaPagto);
    const documentos = extractDocumentsFromScope(scopeEl, localizador);

    return {
      id: resId,
      operatorSlug,
      tipoProduto: rowMeta?.rowTipo || '',
      status: status || rowMeta?.rowStatus || 'Confirmada',
      criacao,
      checkIn,
      checkOut,
      localizador,
      valorTotal: valorTotal || rowMeta?.rowTotal || '0,00',
      valorDetalheRaw: valorTotal || '',
      taxas,
      impostos,
      comissao,
      contato,
      email,
      telefone,
      hotel,
      destino,
      acomodacao,
      regimeAlimentar,
      vendedor,
      unidade,
      observacoes,
      emergencia24h,
      regrasCancelamento,
      formaPagto,
      statusPagto,
      scoreConfianca,
      bancoEmissor,
      parcelamento,
      passageiros,
      voos,
      hoteis,
      transfers,
      passeios,
      seguros,
      boletos,
      documentos,
    };
  }

  function closeCurrentReservationTab(targetId, panelId = '') {
    // 0. Fecha a aba do detalhe aberta no window.top (Infotravel 3.0 FRT/Orinter usa <span class="lucide-x" title="Fechar (Alt+W)">)
    const topDoc = getTopDocumentSafe();
    if (topDoc && topDoc !== document) {
      const topTabs = Array.from(topDoc.querySelectorAll('#tabs .ui-tabs-nav li, .ui-tabs-nav li'));
      for (const tab of topTabs) {
        const label = (tab.innerText || '').trim();
        const isSearchTab = /^(Buscar reservas|Pesquisar reservas)$/i.test(label);
        if (isSearchTab) continue;
        const matchesPanel = panelId && tab.getAttribute('aria-controls') === panelId;
        if (matchesPanel || label.includes(targetId) || tab.classList.contains('ui-tabs-active') || tab.classList.contains('ui-state-active')) {
          const closeBtn = tab.querySelector('.lucide-x, .ui-icon-close, .close, .fa-times, [title*="Fechar"]');
          if (closeBtn) {
            closeBtn.click();
            return;
          }
        }
      }
      // Garante retorno visual à aba "Buscar reservas"
      for (const tab of topTabs) {
        if (/Buscar reservas|Pesquisar/i.test(tab.innerText || '')) {
          const anchor = tab.querySelector('a') || tab;
          anchor.click();
          return;
        }
      }
    }

    const visibleDialogs = Array.from(document.querySelectorAll('.ui-dialog'));
    for (const dlg of visibleDialogs) {
      if (isElementVisible(dlg) && (dlg.innerText || '').includes(targetId)) {
        const closeIcon = dlg.querySelector('.ui-dialog-titlebar-close, .ui-icon-closethick, button[title*="Fechar"]');
        if (closeIcon) {
          closeIcon.click();
          return;
        }
      }
    }

    const tabs = Array.from(document.querySelectorAll('.ui-tabs-nav li, .nav-tabs li, [role="tab"]'));
    for (const tab of tabs) {
      if ((tab.innerText || '').includes(targetId)) {
        const closeBtn = tab.querySelector('.ui-icon-close, .close, .fa-times, [title*="Fechar"]');
        if (closeBtn) {
          closeBtn.click();
          return;
        }
      }
    }

    const voltarBtn = document.querySelector('button[title*="Voltar"], a[title*="Voltar"], .ui-icon-arrowreturnthick-1-w');
    if (voltarBtn) {
      voltarBtn.click();
      return;
    }

    for (const tab of tabs) {
      const label = tab.innerText || '';
      if (label.includes('Buscar') || label.includes('Pesquisar') || label.includes('Reservas')) {
        tab.click();
        return;
      }
    }
  }

// ============================================================================
// MODULO: Captura Inteligente e Passiva de Cotacoes & Carrinho (Infotravel Quote Watcher)
// NORMAS: SPEC-INFOTRAVEL-QUOTE-CAPTURE-AND-OPPORTUNITY-RADAR
// ============================================================================

let lastCapturedHash = null;

function parseCurrencyCents(raw) {
  return Core.parseMoneyToCents(raw);
}

function parseDateIso(raw) {
  if (!raw) return new Date().toISOString().split('T')[0];
  const dmy = String(raw).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  return new Date().toISOString().split('T')[0];
}

function extractDestinationFromFlightNode(flightNode) {
  if (!flightNode) return '';
  const allBold = Array.from(flightNode.querySelectorAll('.font-bold, strong, h3, h4'))
    .map((e) => (e.innerText || '').trim())
    .filter(Boolean);
  const routeMatch = allBold.find((b) => /[A-Z]{3}\s*[-–>]\s*[A-Z]{3}/.test(b) || b.includes(' - '));
  if (routeMatch) {
    const parts = routeMatch.split(/[-–>]/).map((s) => s.trim()).filter(Boolean);
    return parts[parts.length - 1] || routeMatch;
  }
  return allBold[0] || '';
}

function inspectAndCaptureInfotravelQuotes() {
  if (!isInfotravelDom()) return;
  try {
    // 1. Deteccao do Carrinho Aberto / Monte Seu Pacote (#frmCarrinhoView / #pnlCarrinho)
    const carrinhoForm = document.getElementById('frmCarrinhoView') || document.querySelector('.frmCarrinhoView');
    if (carrinhoForm && isElementVisible(carrinhoForm)) {
      const pnlCarrinho = carrinhoForm.querySelector('#pnlCarrinho') || carrinhoForm;
      const productCards = pnlCarrinho.querySelectorAll('.product-card');

      if (productCards && productCards.length > 0) {
        let totalCents = 0;
        let dest = 'Destino em Cotacao';
        let startDate = null;
        let endDate = null;
        const items = [];

        productCards.forEach((card) => {
          const descEl = card.querySelector('.product-card__description-text') || card;
          const descText = descEl ? descEl.innerText : '';

          const totalCol = card.querySelector('.TexAlRight:last-of-type, .price_text_important');
          const lineTotal = totalCol ? parseCurrencyCents(totalCol.innerText) : 0;
          totalCents += lineTotal;

          const dateMatch = descText.match(/(\d{2}\/\d{2}\/\d{4})/g);
          if (dateMatch && dateMatch.length > 0) {
            if (!startDate) startDate = parseDateIso(dateMatch[0]);
            if (dateMatch.length > 1) endDate = parseDateIso(dateMatch[dateMatch.length - 1]);
          }

          const destMatch = descText.match(/([A-Z]{3})\s*\(([^)]+)\)/g);
          if (destMatch && destMatch.length > 0) {
            const lastDest = destMatch[destMatch.length - 1];
            const cleanDest = lastDest.match(/\(([^)]+)\)/);
            if (cleanDest) dest = cleanDest[1];
          }

          items.push({
            itemType: descText.includes('Voo') || descText.includes('Aereo') || card.querySelector('.lucide-plane-takeoff') ? 'flight' : 'hotel',
            title: (descText.split('\n')[0] || 'Item de Turismo').trim().slice(0, 180),
            totalAmountCents: lineTotal
          });
        });

        if (totalCents > 0) {
          emitQuoteCapture({
            sourcePage: 'carrinho',
            destinationCity: dest,
            startDate: startDate || new Date().toISOString().split('T')[0],
            endDate,
            totalCents,
            items
          });
          return;
        }
      }
    }

    // 2. Deteccao de Resultado de Busca de Aereo (*:pnlResultadoAereo)
    const pnlAereo = document.getElementById('frmResultadoProduto:pnlResultadoAereo') ||
      document.querySelector('[id$=":pnlResultadoAereo"], [id*="pnlResultadoAereo"]');
    if (pnlAereo && isElementVisible(pnlAereo)) {
      const firstFlight = pnlAereo.querySelector('.flight-search-container, .ui-dataview-row, .product-card');
      if (firstFlight) {
        const priceTotalEl = firstFlight.querySelector('.price_total_container .price_text_important, .price_text_important');
        const pricePerPersonEl = firstFlight.querySelector('.price_per_person');

        const totalCents = priceTotalEl ? parseCurrencyCents(priceTotalEl.innerText) : 0;
        const perAdultCents = pricePerPersonEl ? parseCurrencyCents(pricePerPersonEl.innerText) : 0;
        const dest = extractDestinationFromFlightNode(firstFlight) || 'Destino Aereo';

        const dateEl = firstFlight.querySelector('.text-xs, .flight-date');
        const dateText = dateEl ? dateEl.innerText : '';

        if (totalCents > 0) {
          emitQuoteCapture({
            sourcePage: 'aereo_resultado',
            destinationCity: dest,
            startDate: parseDateIso(dateText),
            totalCents,
            perAdultCents,
            items: [
              {
                itemType: 'flight',
                title: `Voo ${dest} - ${priceTotalEl?.innerText || ''}`.trim(),
                totalAmountCents: totalCents
              }
            ]
          });
          return;
        }
      }
    }

    // 3. Deteccao de Resultado de Busca de Hotel / Pacote
    const pnlHotel = document.querySelector('[id$=":pnlResultadoHotel"], [id$=":pnlResultadoPacote"], [id*="pnlResultadoHospedagem"]');
    if (pnlHotel && isElementVisible(pnlHotel)) {
      const firstHotel = pnlHotel.querySelector('.hotel-search-container, .package-search-container, .product-card, .ui-dataview-row');
      if (firstHotel) {
        const priceEl = firstHotel.querySelector('.price_total_container .price_text_important, .price_text_important');
        const totalCents = priceEl ? parseCurrencyCents(priceEl.innerText) : 0;
        const titleEl = firstHotel.querySelector('h2, h3, h4, .hotel-name, .product-title, .font-bold');
        const hotelName = titleEl ? titleEl.innerText.trim() : 'Hospedagem / Pacote';
        const cityEl = firstHotel.querySelector('.hotel-city, .city-name, .location');
        const dest = cityEl ? cityEl.innerText.trim() : hotelName;
        const dateText = firstHotel.innerText || '';
        const dates = dateText.match(/(\d{2}\/\d{2}\/\d{4})/g) || [];

        if (totalCents > 0) {
          emitQuoteCapture({
            sourcePage: 'hotel_resultado',
            destinationCity: dest.slice(0, 120),
            startDate: parseDateIso(dates[0]),
            endDate: dates[1] ? parseDateIso(dates[1]) : null,
            totalCents,
            items: [
              {
                itemType: 'hotel',
                title: hotelName.slice(0, 180),
                totalAmountCents: totalCents
              }
            ]
          });
        }
      }
    }
  } catch (err) {
    console.warn('[Waesy Sync] Falha defensiva no observador de cotacoes:', err);
  }
}

function emitQuoteCapture(data) {
  if (!isContextAlive()) {
    teardownExtensionContext();
    return;
  }
  const operatorSlug = detectOperatorSlug();
  const hash = `${operatorSlug}:${data.sourcePage}:${data.destinationCity}:${data.startDate}:${data.totalCents}`;
  if (lastCapturedHash === hash) return;
  lastCapturedHash = hash;

  const enrichedPayload = {
    ...data,
    operatorSlug,
    portalHost: window.location.hostname,
    capturedAt: new Date().toISOString()
  };

  console.log('[Waesy Sync] Nova cotacao/orcamento detectado no Infotravel:', enrichedPayload);
  notifyLog(`Cotacao (${operatorSlug}): ${data.destinationCity} por ${Core.formatBrl(data.totalCents)}`, 'info');

  void safeSendMessage({
    type: 'QUOTE_CAPTURED',
    payload: enrichedPayload
  });
}

function scheduleQuoteInspection() {
  if (!isContextAlive()) {
    teardownExtensionContext();
    return;
  }
  if (quoteObserveTimer) clearTimeout(quoteObserveTimer);
  quoteObserveTimer = setTimeout(() => {
    if (!isContextAlive()) {
      teardownExtensionContext();
      return;
    }
    inspectAndCaptureInfotravelQuotes();
  }, 450);
}

domObserver = new MutationObserver(() => {
  scheduleQuoteInspection();
});

if (document.body && !isAuthOrLoginPage() && isContextAlive()) {
  domObserver.observe(document.body, {
    childList: true,
    subtree: true
  });
  scheduleQuoteInspection();
}
})();
