// Waesy Sync • Content Script Universal Infotravel (Orinter, FRT, Incomum, Schultz & Portais)

(() => {
  if (window.__waesyInfotravelContentLoaded) return;
  window.__waesyInfotravelContentLoaded = true;

  console.log('[Waesy Sync] Content script ativo na página da operadora.');

  let isSyncRunning = false;
  let pacingMinSeconds = 3;
  let pacingMaxSeconds = 8;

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
    try {
      chrome.runtime.sendMessage({
        type: 'SYNC_LOG',
        text,
        logType,
      });
    } catch {
      // Popup fechado
    }
  }

  function setSyncState(running) {
    isSyncRunning = running;
    try {
      chrome.storage.local.set({ isSyncing: running });
      chrome.runtime.sendMessage({ type: 'SYNC_STATE_CHANGED', isSyncing: running });
    } catch {
      // ignore
    }
  }

  window.addEventListener('beforeunload', () => {
    if (isSyncRunning) {
      chrome.storage.local.set({ isSyncing: false });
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

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === 'PING_INFOTRAVEL') {
      const hasRows = isCurrentFrameActiveInTop() && findReservationRows().length > 0;
      sendResponse({
        isInfotravel: isInfotravelDom(),
        operatorSlug: detectOperatorSlug(),
        isSyncRunning,
        hasTable: hasRows,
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
    const upper = normalizeTextKey(text);
    const totalMatch = text.match(/R\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})/i);
    const rowTotal = totalMatch ? totalMatch[1] : '';
    const rowTotalCents = parseCurrencyCents(rowTotal);

    const isCancelled = /\b(CANCELAD[OA]|ESTORNAD[OA]|NEGAD[OA]|REJEITAD[OA]|EXCLUID[OA])\b/.test(upper);
    const isExpired = /\b(EXPIRAD[OA])\b/.test(upper);
    const isEmptyType = /\bVAZIO\b/.test(upper);
    const isZeroValue = rowTotal !== '' && rowTotalCents === 0;

    let rowTipo = '';
    const tipoMatch = text.match(/\b(Pacote\s+a[eé]reo|Pacote|Servi[çc]os|Bilhete\s+a[eé]reo|Hotel|Hospedagem|A[eé]reo|Cruzeiro|Seguro|Transfer|Vazio)\b/i);
    if (tipoMatch) rowTipo = tipoMatch[1].trim();

    let rowStatus = '';
    if (/\bCONFIRMADO|CONFIRMADA\b/.test(upper)) rowStatus = 'Confirmado';
    else if (isExpired) rowStatus = 'Expirado';
    else if (isCancelled) rowStatus = 'Cancelado';
    else if (/\bPENDENTE|AGUARDANDO\b/.test(upper)) rowStatus = 'Pendente';

    let rowStatusPagto = '';
    if (/\bPAGO|LIQUIDADO|QUITADO\b/.test(upper)) rowStatusPagto = 'Pago';
    else if (/\bCANCELADO\b/.test(upper)) rowStatusPagto = 'Cancelado';
    else if (/\bPENDENTE\b/.test(upper)) rowStatusPagto = 'Pendente';

    const skipReason = isExpired
      ? 'ATENÇÃO: Expirado (não conta em vendas — verificar se esqueceu de emitir)'
      : isCancelled
        ? `Cancelado (${rowTipo || 'Reserva'})`
        : isEmptyType && isZeroValue
          ? 'Registro Vazio (R$ 0,00)'
          : '';

    return {
      rowTipo,
      rowStatus,
      rowStatusPagto,
      rowTotal,
      rowTotalCents,
      isExpired,
      skipReason,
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
      const sanitized = text.replace(/\d{2}\/\d{2}\/\d{4}/g, ' ').replace(/R\$\s*[\d.,]+/g, ' ');
      const matchId = sanitized.match(/\b(\d{6,9})\b/);
      if (matchId && !seenIds.has(matchId[1])) {
        seenIds.add(matchId[1]);
        const rowMeta = parseRowSummaryMeta(tr);
        if (rowMeta.skipReason) {
          skippedRows.push({
            id: matchId[1],
            reason: rowMeta.skipReason,
            rowTotal: rowMeta.rowTotal,
            rowTipo: rowMeta.rowTipo,
            isExpired: rowMeta.isExpired,
          });
          continue;
        }
        validRows.push({
          id: matchId[1],
          element: tr,
          rowMeta,
        });
      }
    }
    validRows._skippedRows = skippedRows;
    return validRows;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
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

  function getIframeDetailRootFromTop(resId) {
    const topDoc = getTopDocumentSafe();
    const panels = Array.from(topDoc.querySelectorAll('#tabs .tab-iframes, #tabs .ui-tabs-panel, .tab-iframes'));
    const tabHeaders = Array.from(topDoc.querySelectorAll('#tabs .ui-tabs-nav li, .ui-tabs-nav li'));

    // 1. Tenta achar aba cujo cabeçalho ou painel menciona resId ou é a aba ativa diferente da busca
    const orderedPanels = [...panels].sort((a, b) => {
      const aActive = a.getAttribute('aria-hidden') === 'false' && isElementVisible(a) ? 0 : 1;
      const bActive = b.getAttribute('aria-hidden') === 'false' && isElementVisible(b) ? 0 : 1;
      return aActive - bActive;
    });

    for (const panel of orderedPanels) {
      if (panel.getAttribute('aria-hidden') === 'true') continue;
      const iframe = panel.querySelector('iframe');
      if (!iframe) continue;
      try {
        const iDoc = iframe.contentDocument;
        if (!iDoc || !iDoc.body) continue;
        // Ignora o próprio iframe da tabela de busca
        if (iDoc === document) continue;
        const txt = iDoc.body.innerText || '';
        const hasResId = resId && txt.includes(resId);
        const isNotSearchTable = !iDoc.querySelector('.ui-datatable-data') || /Passageir|H[oó]sped|Total da compra|Valor Total|Servi[çc]os|Localizador/i.test(txt);
        const matchingHeader = tabHeaders.find(
          (li) => li.getAttribute('aria-controls') === panel.id && (li.innerText || '').includes(resId),
        );
        if (matchingHeader || (hasResId && isNotSearchTable) || (txt.trim().length > 120 && isNotSearchTable)) {
          return { doc: iDoc, root: iDoc.body, panelId: panel.id, isExternalIframe: true };
        }
      } catch {
        // cross-origin iframe
      }
    }
    return null;
  }

  function getActiveReservationRoot(resId) {
    // 0. Prioridade máxima no Infotravel 3.0 (FRT/Orinter/Incomum/Schultz): nova aba com <iframe> no window.top
    const iframeHit = getIframeDetailRootFromTop(resId);
    if (iframeHit) {
      return iframeHit.root;
    }

    const dialogs = Array.from(document.querySelectorAll('.ui-dialog'));
    for (const dlg of dialogs) {
      if (isElementVisible(dlg) && (dlg.innerText || '').includes(resId)) {
        return dlg;
      }
    }

    const panels = Array.from(document.querySelectorAll('.ui-tabs-panel, .tab-pane'));
    for (const panel of panels) {
      if (!panel.classList.contains('ui-helper-hidden') && isElementVisible(panel) && (panel.innerText || '').includes(resId) && !panel.querySelector('.ui-datatable-data')) {
        return panel;
      }
    }

    for (const panel of panels) {
      if (!panel.classList.contains('ui-helper-hidden') && isElementVisible(panel) && !panel.querySelector('.ui-datatable-data')) {
        return panel;
      }
    }

    return document.body;
  }

  async function waitForReservationPanel(resId, maxMs = 12000) {
    const started = Date.now();
    while (Date.now() - started < maxMs) {
      const iframeHit = getIframeDetailRootFromTop(resId);
      if (iframeHit) {
        const iDoc = iframeHit.doc;
        const ready = iDoc.readyState === 'complete';
        const txt = iframeHit.root?.innerText || '';
        const ajaxBusy = Boolean(
          iDoc.querySelector('.ui-blockui:not([style*="display: none"]), .ajax-loading:not([style*="display: none"])'),
        );
        if (ready && !ajaxBusy && txt.trim().length > 80 && (txt.includes(resId) || /Passageir|H[oó]sped|Total|Reserva|Localizador/i.test(txt))) {
          return iframeHit.root;
        }
      }

      const root = getActiveReservationRoot(resId);
      if (root && root !== document.body) {
        const ownerDoc = root.ownerDocument || document;
        const txt = root.innerText || '';
        const ajaxBusy = Boolean(
          ownerDoc.querySelector('.ui-blockui:not([style*="display: none"]), .ajax-loading:not([style*="display: none"])'),
        );
        if (!ajaxBusy && txt.trim().length > 80) {
          return root;
        }
      }
      await waitDelay(300);
    }
    return getActiveReservationRoot(resId);
  }

  async function startExtractionLoop() {
    const processedData = await chrome.storage.local.get(['reservasColetadas']);
    const processedSet = new Set((processedData.reservasColetadas || []).map((r) => String(r.id)));

    notifyLog(`Total de reservas já no histórico: ${processedSet.size}`, 'info');

    while (isSyncRunning) {
      const validRows = findReservationRows();

      if (validRows._skippedRows && validRows._skippedRows.length > 0) {
        const expiredList = validRows._skippedRows.filter((s) => s.isExpired);
        const cancelledList = validRows._skippedRows.filter((s) => !s.isExpired);
        if (expiredList.length > 0) {
          chrome.storage.local.get(['alertasExpiradas'], (st) => {
            const prev = Array.isArray(st.alertasExpiradas) ? st.alertasExpiradas : [];
            const map = new Map(prev.map((x) => [String(x.id), x]));
            for (const ex of expiredList) {
              map.set(String(ex.id), {
                id: String(ex.id),
                operatorSlug: detectOperatorSlug(),
                tipoProduto: ex.rowTipo || 'Reserva',
                valorTotal: ex.rowTotal || '0,00',
                motivo: 'Reserva expirada — atenção: verificar se o agente esqueceu de emitir.',
                detectadoEm: new Date().toISOString(),
              });
            }
            chrome.storage.local.set({ alertasExpiradas: Array.from(map.values()) });
          });
          notifyLog(
            `⚠ ATENÇÃO (${expiredList.length} expirada(s) — fora da soma de vendas): ${expiredList.map((s) => `#${s.id}`).join(', ')} — conferir se o agente esqueceu de emitir.`,
            'warn',
          );
        }
        if (cancelledList.length > 0) {
          notifyLog(
            `Ignoradas ${cancelledList.length} reserva(s) cancelada(s)/vazia(s) (fora da soma): ${cancelledList.map((s) => `#${s.id} (${s.reason})`).join(', ')}`,
            'info',
          );
        }
      }

      if (validRows.length === 0) {
        notifyLog('Nenhuma reserva válida (ativa/confirmada) visível na página atual.', 'warn');
        await waitDelay(3000);
        continue;
      }

      for (const item of validRows) {
        if (!isSyncRunning) break;
        if (processedSet.has(item.id)) continue;

        notifyLog(
          `Acessando reserva #${item.id} (${item.rowMeta?.rowTipo || 'Reserva'} | ${item.rowMeta?.rowStatus || 'Ativa'} | R$ ${item.rowMeta?.rowTotal || '...'})...`,
          'info',
        );

        const actionBtn = item.element.querySelector(
          '.ui-icon-search, .fa-search, .lucide-search, .fa-eye, [title*="Visualizar"], [title*="Detalhe"], [title*="Abrir"], a, button',
        );

        if (actionBtn) {
          actionBtn.click();
        } else {
          const firstTd = item.element.querySelector('td');
          if (firstTd) firstTd.click();
        }

        const rootEl = await waitForReservationPanel(item.id, 12000);
        const loadDelay = getRandomHumanDelay(pacingMinSeconds, pacingMaxSeconds);
        await waitDelay(loadDelay);

        const reservationData = await extractReservationDetailsComplete(item.id, rootEl, item.rowMeta);

        // Pula também se dentro do detalhe a reserva constar como Cancelada/Expirada
        if (/cancelad|expirad|estornad/i.test(String(reservationData.status || ''))) {
          processedSet.add(item.id);
          notifyLog(`Ignorada reserva #${item.id} (detalhe retornou status "${reservationData.status}").`, 'warn');
          closeCurrentReservationTab(item.id);
          await waitDelay(getRandomHumanDelay(pacingMinSeconds, pacingMaxSeconds));
          continue;
        }

        chrome.runtime.sendMessage({
          type: 'NEW_RESERVATION_DATA',
          data: reservationData,
        });

        processedSet.add(item.id);

        const alertTag =
          reservationData.inconsistencias && reservationData.inconsistencias.length > 0
            ? ` | ⚠ ${reservationData.inconsistencias.length} alerta(s)`
            : '';
        notifyLog(
          `✓ Reserva ${item.id} gravada (+${reservationData.passageiros?.length || 1} pax, ${reservationData.boletos?.length || 0} boletos, ${reservationData.documentos?.length || 0} docs) | R$ ${reservationData.valorTotal || '0,00'}${alertTag}`,
          reservationData.inconsistencias?.length ? 'warn' : 'success',
        );

        closeCurrentReservationTab(item.id);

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

  function extractPassengersFromScope(scopeEl, bodyText, contato) {
    const byKey = new Map();

    const upsertPassenger = (raw) => {
      const nome = String(raw.nome || '').replace(/\s+/g, ' ').trim();
      if (!nome || nome.length < 3) return;
      if (/^(ADT|CHD|INF|ADULTO|CRIAN|BEB|TOTAL|VALOR|STATUS|RESERVA|PAGAMENTO|BOLETO|HOTEL|QUARTO)/i.test(nome)) {
        return;
      }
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
      });
    };

    // 1. Leitura estruturada de tabelas DOM (cada <tr> isolado evita vazamento de CPF entre passageiros)
    if (scopeEl) {
      const tables = Array.from(scopeEl.querySelectorAll('table'));
      for (const table of tables) {
        const headerCells = Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((th) =>
          normalizeTextKey(th.innerText || ''),
        );
        const tableText = table.innerText || '';
        const looksLikePaxTable =
          headerCells.some((h) => /PASSAGEIR|HOSPED|VIAJANT|NOME|PAX/.test(h)) ||
          /\b(ADT|CHD|INF)\b/i.test(tableText);
        if (!looksLikePaxTable) continue;

        const findCol = (rx) => headerCells.findIndex((h) => rx.test(h));
        const cNome = findCol(/NOME|PASSAGEIR|HOSPED|VIAJANT/);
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
          const rowTxt = (row.innerText || '').trim();
          if (!rowTxt) continue;
          const cells = Array.from(row.querySelectorAll('td')).map((td) => (td.innerText || '').trim());
          if (cells.length === 0) continue;

          const nomeFromCol = cNome >= 0 ? cells[cNome] : '';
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

          upsertPassenger({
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
          });
        }
      }
    }

    // 2. Fallback textual segmentado por passageiro (sem cruzar fronteira entre passageiros!)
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

      upsertPassenger({
        nome: cur.raw[1].trim(),
        tipo,
        nasc: cur.raw[3],
        cpf: cpfMatch ? cpfMatch[1] : '',
        rg: rgMatch ? rgMatch[1] : '',
        passaporte: passMatch ? passMatch[1] : '',
        email: emailMatch ? emailMatch[1] : '',
        telefone: telMatch ? telMatch[0] : '',
        titular: i === 0,
      });
    }

    const list = Array.from(byKey.values());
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

  async function extractReservationDetailsComplete(resId, rootEl, rowMeta = null) {
    const scopeEl = rootEl || getActiveReservationRoot(resId);
    const mergedTexts = [];
    const mergedPassengers = new Map();
    const mergedBoletos = [];
    const mergedDocs = [];
    const seenDocUrls = new Set();
    const seenBoletoKeys = new Set();

    const collectSnapshot = (el) => {
      if (!el) return;
      const txt = el.innerText || '';
      if (txt) mergedTexts.push(txt);

      const snapPax = extractPassengersFromScope(el, txt, '');
      for (const p of snapPax) {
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
    };

    // Expande accordions/linhas recolhidas dentro do detalhe da reserva (Infotravel 3.0)
    if (scopeEl && scopeEl !== document.body) {
      const togglers = Array.from(
        scopeEl.querySelectorAll('.ui-row-toggler:not(.ui-icon-circle-triangle-s), .ui-accordion-header[aria-expanded="false"], .ui-fieldset-toggler'),
      ).slice(0, 12);
      for (const btn of togglers) {
        try {
          btn.click();
          await waitDelay(250);
        } catch {
          // ignore
        }
      }
    }

    collectSnapshot(scopeEl);

    // Percorre sub-abas internas do detalhe da reserva (Passageiros, Serviços, Pagamentos/Boletos, Documentos/Contratos)
    if (scopeEl && scopeEl !== document.body) {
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

    const base = extractReservationDetails(resId, scopeEl, mergedTexts.join('\n'), rowMeta);
    if (mergedPassengers.size > 0) {
      base.passageiros = Array.from(mergedPassengers.values());
      if (!base.passageiros.some((p) => p.titular)) {
        base.passageiros[0].titular = true;
      }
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

    // Diagnóstico determinístico de inconsistências da extração
    const inconsistencias = [];
    const detailCents = parseCurrencyCents(base.valorTotal);
    const tableCents = rowMeta?.rowTotalCents || 0;
    if (detailCents === 0 && tableCents > 0) {
      base.valorTotal = rowMeta.rowTotal;
      inconsistencias.push('Valor total preenchido pela tabela de busca (não localizado no detalhe).');
    } else if (detailCents > 0 && tableCents > 0 && Math.abs(detailCents - tableCents) > 100) {
      inconsistencias.push(`Divergência de valor: tabela R$ ${rowMeta.rowTotal} vs detalhe R$ ${base.valorTotal}.`);
    } else if (detailCents === 0 && tableCents === 0) {
      inconsistencias.push('Valor total zerado (R$ 0,00) em reserva ativa.');
    }
    if (!base.passageiros || base.passageiros.length === 0) {
      inconsistencias.push('Nenhum passageiro estruturado identificado no detalhe.');
    } else {
      const missingDocsCount = base.passageiros.filter((p) => !p.cpf && !p.rg && !p.passaporte).length;
      if (missingDocsCount > 0) {
        inconsistencias.push(`${missingDocsCount} de ${base.passageiros.length} passageiro(s) sem CPF/RG/Passaporte.`);
      }
      if (base.passageiros.length === 1 && Math.max(detailCents, tableCents) >= 1500000) {
        inconsistencias.push('Reserva de alto valor (>= R$ 15.000) com apenas 1 passageiro extraído — conferir aba Passageiros.');
      }
    }
    if (!base.checkIn) {
      inconsistencias.push('Data de embarque/check-in não identificada.');
    }
    base.tipoProduto = rowMeta?.rowTipo || base.tipoProduto || '';
    base.inconsistencias = inconsistencias;

    return base;
  }

  function extractReservationDetails(resId, rootEl, extraMergedText = '', rowMeta = null) {
    const scopeEl = rootEl || getActiveReservationRoot(resId);
    const bodyText = [scopeEl?.innerText || document.body.innerText || '', extraMergedText].filter(Boolean).join('\n');
    const operatorSlug = detectOperatorSlug();

    const getMatch = (regex) => {
      const m = bodyText.match(regex);
      return m ? m[1].trim() : '';
    };

    const status =
      getMatch(/Status[:\s]+([^\n\r]+)/i) ||
      getMatch(/Tipo\/Status[:\s]+([^\n\r]+)/i) ||
      getMatch(/Situa[çc][ãa]o[:\s]+([^\n\r]+)/i);
    const criacao =
      getMatch(/Cria[çc][ãa]o[:\s]+([^\n\r]+)/i) ||
      getMatch(/Data da Reserva[:\s]+([^\n\r]+)/i);
    const checkIn =
      getMatch(/(?:Check-?in|Entrada|Embarque|In[íi]cio)[:\s]+(\d{2}\/\d{2}\/\d{4})/i) || '';
    const checkOut =
      getMatch(/(?:Check-?out|Sa[íi]da|Retorno|T[ée]rmino)[:\s]+(\d{2}\/\d{2}\/\d{4})/i) || '';
    const localizador =
      getMatch(/Localizador[:\s]+([A-Z0-9-]{4,20})/i) ||
      getMatch(/PNR[:\s]+([A-Z0-9-]{4,20})/i) ||
      resId;

    const valorTotal =
      getMatch(/Total da compra[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Total Geral[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Valor Total(?:\s+da\s+Reserva)?[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Total Bruto[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Valor da Reserva[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Total[:\s]*R\$\s*([0-9.,]+)/i);
    const taxas = getMatch(/Taxas?[:\s]*R\$\s*([0-9.,]+)/i) || '0,00';
    const impostos = getMatch(/Impostos?[:\s]*R\$\s*([0-9.,]+)/i) || '0,00';
    const comissao =
      getMatch(/Comiss[ãa]o(?:\s+Ag[êe]ncia)?[:\s]*R\$\s*([0-9.,]+)/i) ||
      getMatch(/Over[:\s]*R\$\s*([0-9.,]+)/i) ||
      '0,00';
    const contato =
      getMatch(/(?:Contato|Solicitante|Pagador|Cliente)[:\s]+([^\n\r]+)/i);
    const email = getMatch(/E-?mail[:\s]+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
    const telefone = getMatch(/(?:Telefone|Celular|WhatsApp|Fone)[:\s]+([0-9()+\s-]{8,22})/i);
    const hotel =
      getMatch(/Hotel[:\s]+([^\n\r]+)/i) ||
      getMatch(/Servi[çc]o[:\s]+([^\n\r]+)/i) ||
      getMatch(/Destino[:\s]+([^\n\r]+)/i);
    const destino = getMatch(/Destino[:\s]+([^\n\r]+)/i) || hotel;
    const acomodacao =
      getMatch(/Acomoda[çc][ãa]o[:\s]+([^\n\r]+)/i) ||
      getMatch(/Apartamento[:\s]+([^\n\r]+)/i) ||
      getMatch(/Quarto[:\s]+([^\n\r]+)/i) ||
      'Standard';
    const regimeAlimentar =
      getMatch(/Regime(?:\s+Alimentar)?[:\s]+([^\n\r]+)/i) ||
      getMatch(/Pens[aã]o[:\s]+([^\n\r]+)/i) ||
      '';
    const vendedor =
      getMatch(/(?:Atendente|Vendedor|Consultor|Emissor)[:\s]+([^\n\r]+)/i) || '';
    const unidade =
      getMatch(/(?:Unidade|Filial|Ag[êe]ncia)[:\s]+([^\n\r]+)/i) || '';
    const observacoes =
      getMatch(/Observa[çc][õo]es?[:\s]+([^\n\r]{3,300})/i) || '';
    const emergencia24h =
      getMatch(/(?:Emerg[êe]ncia|Plant[aã]o\s*24h)[:\s]+([0-9()+\s-]{8,25})/i) || '';
    const regrasCancelamento =
      getMatch(/(?:Pol[íi]tica\s+de\s+Cancelamento|Cancelamento|Multa)[:\s]+([^\n\r]{5,350})/i) || '';
    const formaPagto =
      getMatch(/Forma de Pagamento[:\s]+([^\n\r]+)/i) ||
      getMatch(/Pagamento[:\s]+([^\n\r]+)/i) ||
      'Faturado / Operadora';
    const parcelamento = getMatch(/Parcelamento[:\s]+([^\n\r]+)/i) || '1x';

    let statusPagto = 'Aprovado';
    if (/negad|recusad|cancelad/i.test(bodyText)) {
      statusPagto = 'Negado';
    } else if (/pendente|aguardando/i.test(bodyText)) {
      statusPagto = 'Pendente';
    } else if (/liquidado|pago|quitado/i.test(bodyText)) {
      statusPagto = 'Liquidado';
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

  function closeCurrentReservationTab(targetId) {
    // 0. Fecha a aba do detalhe aberta no window.top (Infotravel 3.0 FRT/Orinter usa <span class="lucide-x" title="Fechar (Alt+W)">)
    const topDoc = getTopDocumentSafe();
    if (topDoc && topDoc !== document) {
      const topTabs = Array.from(topDoc.querySelectorAll('#tabs .ui-tabs-nav li, .ui-tabs-nav li'));
      for (const tab of topTabs) {
        const label = (tab.innerText || '').trim();
        const isSearchTab = /Buscar reservas|Pesquisar reservas/i.test(label);
        if (isSearchTab) continue;
        if (label.includes(targetId) || tab.classList.contains('ui-tabs-active') || tab.classList.contains('ui-state-active')) {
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
let quoteObserveTimer = null;

function parseCurrencyCents(raw) {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^\d,\.]/g, '').trim();
  if (!cleaned) return 0;
  if (cleaned.includes(',')) {
    const norm = cleaned.replace(/\./g, '').replace(',', '.');
    return Math.round(parseFloat(norm) * 100) || 0;
  }
  return Math.round(parseFloat(cleaned) * 100) || 0;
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
  notifyLog(`Cotacao (${operatorSlug}): ${data.destinationCity} por R$ ${(data.totalCents / 100).toFixed(2)}`, 'info');

  chrome.runtime.sendMessage({
    type: 'QUOTE_CAPTURED',
    payload: enrichedPayload
  });
}

function scheduleQuoteInspection() {
  if (quoteObserveTimer) clearTimeout(quoteObserveTimer);
  quoteObserveTimer = setTimeout(() => {
    inspectAndCaptureInfotravelQuotes();
  }, 450);
}

const domObserver = new MutationObserver(() => {
  scheduleQuoteInspection();
});

if (document.body && !isAuthOrLoginPage()) {
  domObserver.observe(document.body, {
    childList: true,
    subtree: true
  });
  scheduleQuoteInspection();
}
})();
