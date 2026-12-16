// Waesy Sync • core.js — regras de negócio puras e testáveis (UMD).
// Fonte única de verdade para: dinheiro em centavos, classificação de status, totais derivados,
// inconsistências e migração do armazenamento. Carregado por content.js, background.js e popup.js.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WaesyCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const SCHEMA_VERSION = 3;

  function stripAccents(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function norm(s) {
    return stripAccents(s).replace(/\s+/g, ' ').trim().toUpperCase();
  }

  // ── Dinheiro: sempre inteiro em centavos; nunca float ──────────────────────
  function parseMoneyToCents(raw) {
    if (raw === null || raw === undefined || raw === '') return 0;
    if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) : 0;
    let s = String(raw).replace(/R\$|\s/g, '').replace(/[^0-9,.\-]/g, '');
    if (!s) return 0;
    const neg = s.startsWith('-');
    s = s.replace(/-/g, '');
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    let intPart = '';
    let frac = '';
    if (lastComma > -1 && lastComma > lastDot) {
      intPart = s.slice(0, lastComma).replace(/[.,]/g, '');
      frac = s.slice(lastComma + 1);
    } else if (lastDot > -1 && lastDot > lastComma) {
      const after = s.slice(lastDot + 1);
      if (after.length <= 2) {
        intPart = s.slice(0, lastDot).replace(/[.,]/g, '');
        frac = after;
      } else {
        intPart = s.replace(/[.,]/g, '');
      }
    } else {
      intPart = s.replace(/[.,]/g, '');
    }
    const cents = parseInt(intPart || '0', 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
    return neg ? -cents : cents;
  }

  function formatCents(cents) {
    const n = Math.round(Number(cents) || 0);
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${sign}${int},${String(abs % 100).padStart(2, '0')}`;
  }
  function formatBrl(cents) {
    return `R$ ${formatCents(cents)}`;
  }

  // ── Classificação de status ────────────────────────────────────────────────
  const RX_CANCEL = /\b(CANCELAD[OA]S?|ESTORNAD[OA]S?|NEGAD[OA]S?|REJEITAD[OA]S?|EXCLUID[OA]S?|DESISTENCIA)\b/;
  const RX_EXPIRED = /\b(EXPIRAD[OA]S?)\b/;
  const RX_CONFIRMED = /\b(CONFIRMAD[OA]S?|EMITID[OA]S?|ISSUED)\b/;
  const RX_PENDING = /\b(PENDENTE|AGUARDANDO|EM ANALISE|ORCAMENTO|RESERVADO|ON REQUEST|SOLICITAD[OA]S?)\b/;

  /**
   * Regra de ouro: o STATUS da reserva (2ª linha da célula Tipo/Status) manda.
   * A linha de pagamento ("CANCELADO"/"PAGO") nunca pode sobrescrever um status "Expirado".
   * Só entra na soma o que for CONFIRMADO, sem conflito de pagamento e com valor > 0.
   */
  function classifyReservation(input) {
    const status = norm(input.statusLabel);
    const pag = norm(input.pagamento);
    const tipo = norm(input.tipo);
    const totalCents = Number(input.totalCents) || 0;
    const isEmptyType = /\bVAZIO\b/.test(tipo);
    let bucket;

    if (RX_EXPIRED.test(status)) bucket = 'expired';
    else if (RX_CANCEL.test(status)) bucket = 'cancelled';
    else if (!status && RX_CANCEL.test(pag)) bucket = 'cancelled';
    else if (isEmptyType && totalCents <= 0) bucket = 'empty';
    else if (RX_CONFIRMED.test(status)) {
      if (RX_CANCEL.test(pag)) bucket = 'inconsistent';
      else if (totalCents <= 0) bucket = 'inconsistent';
      else bucket = 'confirmed';
    } else if (RX_PENDING.test(status)) bucket = 'pending';
    else bucket = 'unknown';

    const countable = bucket === 'confirmed';
    let nivel = 'ok';
    let motivo = '';
    if (bucket === 'expired') {
      const lowSignal = isEmptyType || totalCents <= 0;
      nivel = lowSignal ? 'baixa' : 'atencao';
      motivo = lowSignal
        ? 'Expirada sem valor (carrinho vazio) — provavelmente sem ação necessária.'
        : 'Expirada com valor: conferir se o agente esqueceu de emitir. Não entra na soma de vendas.';
    } else if (bucket === 'cancelled') {
      nivel = 'ignorada';
      motivo = 'Cancelada — fora da soma.';
    } else if (bucket === 'empty') {
      nivel = 'ignorada';
      motivo = 'Registro vazio (R$ 0,00) — fora da soma.';
    } else if (bucket === 'pending') {
      nivel = 'atencao';
      motivo = 'Pendente: ainda não confirmada — fora da soma até confirmar.';
    } else if (bucket === 'inconsistent') {
      nivel = 'atencao';
      motivo =
        totalCents <= 0
          ? 'Confirmada com valor zerado — conferir no portal.'
          : 'Confirmada, mas o pagamento consta como cancelado — conferir no portal.';
    } else if (bucket === 'unknown') {
      nivel = 'atencao';
      motivo = `Status não reconhecido ("${String(input.statusLabel || '').trim() || 'vazio'}") — fora da soma até conferir.`;
    }
    return { bucket, countable, nivel, motivo };
  }

  function parseRowSummary(cells, rawText) {
    const cellList = Array.isArray(cells) ? cells.map((c) => String(c || '').trim()) : [];
    const text = rawText || cellList.join(' ');
    const sanitized = String(text).replace(/\d{2}\/\d{2}\/\d{4}/g, ' ').replace(/R\$\s*[\d.,]+/g, ' ');
    const idMatch = sanitized.match(/\b(\d{6,9})\b/);
    const id = idMatch ? idMatch[1] : '';

    let tipo = '';
    let statusLabel = '';
    let pagamento = '';
    const statusRx = /(CONFIRM|CANCEL|EXPIR|PEND|AGUARD|EMITID|ESTORN|NEGAD)/;
    const statusCell =
      cellList.find((c) => /\n/.test(c) && statusRx.test(norm(c))) || cellList.find((c) => statusRx.test(norm(c)));
    if (statusCell) {
      const lines = statusCell.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (lines.length >= 3) {
        tipo = lines[0];
        statusLabel = lines[1];
        pagamento = lines[2];
      } else if (lines.length === 2) {
        if (statusRx.test(norm(lines[0]))) {
          statusLabel = lines[0];
          pagamento = lines[1];
        } else {
          tipo = lines[0];
          statusLabel = lines[1];
        }
      } else if (lines.length === 1) {
        statusLabel = lines[0];
      }
    }
    if (!statusLabel) {
      const up = norm(text);
      statusLabel = RX_EXPIRED.test(up) ? 'Expirado' : RX_CANCEL.test(up) ? 'Cancelado' : RX_CONFIRMED.test(up) ? 'Confirmado' : RX_PENDING.test(up) ? 'Pendente' : '';
    }
    if (!tipo) {
      const tm = String(text).match(/\b(Pacote\s+a[eé]reo|Pacote|Servi[çc]os|Bilhete\s+a[eé]reo|Hotel|Hospedagem|A[eé]reo|Cruzeiro|Seguro|Transfer|Vazio)\b/i);
      if (tm) tipo = tm[1].trim();
    }

    let totalStr = '';
    for (let i = cellList.length - 1; i >= 0 && !totalStr; i--) {
      const m = cellList[i].match(/R\$\s*(-?[\d.]+,\d{2}|\d+,\d{2})/);
      if (m) totalStr = m[1];
    }
    if (!totalStr) {
      const all = Array.from(String(text).matchAll(/R\$\s*(-?[\d.]+,\d{2}|\d+,\d{2})/g));
      if (all.length) totalStr = all[all.length - 1][1];
    }
    const totalCents = parseMoneyToCents(totalStr);
    const cls = classifyReservation({ tipo, statusLabel, pagamento, totalCents });
    return { id, tipo, statusLabel, pagamento, totalStr, totalCents, ...cls };
  }

  // ── Totais SEMPRE derivados da lista (nunca acumulados à mão) ──────────────
  function isCountableRecord(r) {
    if (!r) return false;
    if (r.classificacao && typeof r.classificacao.countable === 'boolean') return r.classificacao.countable;
    const c = classifyReservation({
      tipo: r.tipoProduto,
      statusLabel: r.statusLista || r.status,
      pagamento: '',
      totalCents: r.totalCents != null ? r.totalCents : parseMoneyToCents(r.valorTotal),
    });
    return c.countable;
  }
  function recordTotalCents(r) {
    return r && r.totalCents != null ? Number(r.totalCents) || 0 : parseMoneyToCents(r && r.valorTotal);
  }
  function identifiedPax(r) {
    return Array.isArray(r && r.passageiros) ? r.passageiros.filter((p) => p && !p.estimado) : [];
  }
  function computeTotals(list) {
    const out = { reservas: 0, vendasCents: 0, comissaoCents: 0, pax: 0, reservasSemPax: 0, incompletas: 0 };
    const seen = new Set();
    for (const r of Array.isArray(list) ? list : []) {
      const id = String((r && r.id) || '').trim();
      if (!id || seen.has(id) || !isCountableRecord(r)) continue;
      seen.add(id);
      out.reservas += 1;
      out.vendasCents += recordTotalCents(r);
      out.comissaoCents += parseMoneyToCents(r.comissao);
      const px = identifiedPax(r).length;
      out.pax += px;
      if (px === 0) out.reservasSemPax += 1;
      if (r.extracaoCompleta !== true) out.incompletas += 1;
    }
    return out;
  }

  // ── Inconsistências de uma reserva extraída ────────────────────────────────
  function buildInconsistencies(rec) {
    const out = [];
    const tableCents = rec.valorTabelaCents || 0;
    const detailCents = rec.valorDetalheCents || 0;
    if (rec.extracaoCompleta !== true) {
      out.push('Detalhe da reserva não foi localizado: dados limitados à tabela de busca (passageiros/hotel/voos ausentes).');
    }
    if (tableCents > 0 && detailCents > 0 && Math.abs(tableCents - detailCents) > 100) {
      out.push(`Divergência de valor: tabela ${formatBrl(tableCents)} vs detalhe ${formatBrl(detailCents)} (valor da tabela foi mantido).`);
    }
    const pax = identifiedPax(rec);
    if (rec.extracaoCompleta === true && pax.length === 0) {
      out.push('Nenhum passageiro identificado no detalhe (tabela de passageiros não localizada).');
    } else if (pax.length > 0) {
      const semDoc = pax.filter((p) => !p.cpf && !p.rg && !p.passaporte).length;
      if (semDoc > 0) out.push(`${semDoc} de ${pax.length} passageiro(s) sem CPF/RG/Passaporte.`);
      if (pax.length === 1 && recordTotalCents(rec) >= 1500000) {
        out.push('Reserva de alto valor (>= R$ 15.000) com apenas 1 passageiro — conferir aba Passageiros.');
      }
    }
    if (rec.extracaoCompleta === true && !rec.checkIn) out.push('Data de embarque/check-in não identificada.');
    if (rec.classificacao && /PENDENTE/.test(norm(rec.statusPagtoLista || ''))) out.push('Pagamento pendente.');
    return out;
  }

  // ── Migração do armazenamento (schema 3) ───────────────────────────────────
  function toAlert(base) {
    return {
      id: String(base.id),
      bucket: base.bucket,
      nivel: base.nivel,
      tipoProduto: base.tipoProduto || '',
      operatorSlug: base.operatorSlug || '',
      totalCents: Number(base.totalCents) || 0,
      status: base.status || '',
      motivo: base.motivo || '',
      detectadoEm: base.detectadoEm || new Date().toISOString(),
    };
  }

  function migrateStore(data) {
    const byId = new Map();
    const alerts = new Map();
    let changed = false;

    for (const a of Array.isArray(data && data.alertasReservas) ? data.alertasReservas : []) {
      if (a && a.id) alerts.set(String(a.id), toAlert(a));
    }
    for (const a of Array.isArray(data && data.alertasExpiradas) ? data.alertasExpiradas : []) {
      if (!a || !a.id) continue;
      changed = true;
      const cents = parseMoneyToCents(a.valorTotal);
      const cls = classifyReservation({ tipo: a.tipoProduto, statusLabel: 'Expirado', pagamento: '', totalCents: cents });
      alerts.set(String(a.id), toAlert({ ...a, ...cls, totalCents: cents, status: 'Expirado' }));
    }

    for (const r of Array.isArray(data && data.reservasColetadas) ? data.reservasColetadas : []) {
      const id = String((r && r.id) || '').trim();
      if (!id) {
        changed = true;
        continue;
      }
      const cents = recordTotalCents(r);
      const cls = r.classificacao || classifyReservation({ tipo: r.tipoProduto, statusLabel: r.statusLista || r.status, pagamento: '', totalCents: cents });
      if (!cls.countable) {
        changed = true;
        alerts.set(id, toAlert({ id, ...cls, tipoProduto: r.tipoProduto, operatorSlug: r.operatorSlug, totalCents: cents, status: r.status }));
        continue;
      }
      const next = { ...r, id, totalCents: cents, classificacao: cls, schemaVersion: r.schemaVersion || 0 };
      if (r.schemaVersion !== SCHEMA_VERSION) {
        next.extracaoCompleta = r.extracaoCompleta === true ? true : false;
        changed = true;
      }
      const prev = byId.get(id);
      if (!prev || (next.extracaoCompleta === true && prev.extracaoCompleta !== true)) byId.set(id, next);
      else changed = true;
    }
    for (const id of byId.keys()) alerts.delete(id);
    return { reservas: Array.from(byId.values()), alertas: Array.from(alerts.values()), changed };
  }

  /** Aplica uma reserva válida (substitui por id) e limpa alerta homônimo. */
  function applyValidRecord(store, rec) {
    const id = String(rec.id).trim();
    const reservas = store.reservas.filter((r) => String(r.id) !== id);
    reservas.push({ ...rec, id });
    return { reservas, alertas: store.alertas.filter((a) => String(a.id) !== id) };
  }
  /** Aplica um alerta (cancelada/expirada/...) removendo a reserva da soma se existir. */
  function applyAlert(store, alert) {
    const id = String(alert.id).trim();
    return {
      reservas: store.reservas.filter((r) => String(r.id) !== id),
      alertas: store.alertas.filter((a) => String(a.id) !== id).concat([toAlert({ ...alert, id })]),
    };
  }

  return {
    SCHEMA_VERSION,
    norm,
    parseMoneyToCents,
    formatCents,
    formatBrl,
    classifyReservation,
    parseRowSummary,
    isCountableRecord,
    recordTotalCents,
    identifiedPax,
    computeTotals,
    buildInconsistencies,
    migrateStore,
    applyValidRecord,
    applyAlert,
    toAlert,
  };
});
