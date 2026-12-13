// Waesy Sync • exporters.js — planilha XLSX real, CSV (schema legado), Markdown e diagnóstico (UMD, sem dependências).
(function (root, factory) {
  const api = factory(typeof require === 'function' && typeof module === 'object' ? require('./core.js') : root.WaesyCore);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WaesyExporters = api;
})(typeof self !== 'undefined' ? self : this, function (Core) {
  // ── Estruturas tabulares ───────────────────────────────────────────────────
  function paxOf(r) {
    if (Array.isArray(r.passageiros) && r.passageiros.length > 0) return r.passageiros;
    return [];
  }
  const NIVEL_LABEL = { atencao: 'ATENÇÃO', baixa: 'Baixa', ignorada: 'Ignorada', ok: 'OK' };
  const BUCKET_LABEL = {
    expired: 'Expirada',
    cancelled: 'Cancelada',
    empty: 'Vazia',
    pending: 'Pendente',
    inconsistent: 'Inconsistente',
    unknown: 'Status desconhecido',
    confirmed: 'Confirmada',
  };

  function buildSheets(store) {
    const reservas = (store.reservas || []).filter((r) => Core.isCountableRecord(r));
    const alertas = store.alertas || [];
    const totals = Core.computeTotals(reservas);

    const resumo = [
      ['Indicador', 'Valor'],
      ['Gerado em', new Date().toLocaleString('pt-BR')],
      ['Reservas válidas (confirmadas)', totals.reservas],
      ['Passageiros identificados (PAX)', totals.pax],
      ['Reservas sem passageiros identificados', totals.reservasSemPax],
      ['Reservas com extração incompleta', totals.incompletas],
      ['Volume total de vendas (somente confirmadas)', { money: totals.vendasCents }],
      ['Comissão estimada', { money: totals.comissaoCents }],
      ['Alertas de ATENÇÃO (fora da soma)', alertas.filter((a) => a.nivel === 'atencao').length],
      ['Canceladas/vazias ignoradas', alertas.filter((a) => a.nivel === 'ignorada').length],
    ];

    const reservasSheet = [
      [
        'ID Reserva', 'Tipo', 'Status', 'Operadora', 'Localizador', 'Check-in', 'Check-out', 'Destino / Hotel',
        'Titular / Contato', 'E-mail', 'Telefone', 'Qtd PAX identificados', 'Valor Total (R$)', 'Taxas (R$)',
        'Impostos (R$)', 'Comissão (R$)', 'Forma de Pagamento', 'Parcelamento', 'Vendedor', 'Unidade',
        'Extração completa?', 'Origem do valor', 'Alertas',
      ],
    ];
    for (const r of reservas) {
      reservasSheet.push([
        r.id, r.tipoProduto || '', r.statusLista || r.status || '', (r.operatorSlug || '').toUpperCase(),
        r.localizador || r.id, r.checkIn || '', r.checkOut || '', r.hotel || r.destino || '',
        r.contato || '', r.email || '', r.telefone || '', Core.identifiedPax(r).length,
        { money: Core.recordTotalCents(r) }, { money: Core.parseMoneyToCents(r.taxas) },
        { money: Core.parseMoneyToCents(r.impostos) }, { money: Core.parseMoneyToCents(r.comissao) },
        r.formaPagto || '', r.parcelamento || '', r.vendedor || '', r.unidade || '',
        r.extracaoCompleta === true ? 'Sim' : 'NÃO', r.fonteValor || 'tabela',
        (r.inconsistencias || []).join(' | '),
      ]);
    }

    const paxSheet = [
      [
        'ID Reserva', 'Localizador', 'Destino / Hotel', 'Check-in', 'Nome', 'Tipo', 'Titular?', 'Nascimento', 'Idade',
        'CPF', 'RG', 'Passaporte', 'Validade Doc.', 'E-mail', 'Telefone', 'Quarto', 'Assento', 'Observação',
      ],
    ];
    for (const r of reservas) {
      for (const p of paxOf(r)) {
        paxSheet.push([
          r.id, r.localizador || r.id, r.hotel || r.destino || '', r.checkIn || '', p.nome || '', p.tipo || 'ADT',
          p.titular ? 'Sim' : 'Não', p.nasc || p.birthDate || '', p.idade || '', p.cpf || '', p.rg || '',
          p.passaporte || '', p.validadeDocumento || '', p.email || '', p.telefone || '', p.quarto || '',
          p.assento || '', p.estimado ? 'Titular estimado (passageiros não localizados)' : '',
        ]);
      }
    }

    const alertSheet = [['ID Reserva', 'Nível', 'Situação', 'Tipo', 'Valor (R$)', 'Operadora', 'Motivo / Ação', 'Detectado em']];
    const orderNivel = { atencao: 0, baixa: 1, ignorada: 2 };
    [...alertas]
      .sort((a, b) => (orderNivel[a.nivel] ?? 9) - (orderNivel[b.nivel] ?? 9))
      .forEach((a) => {
        alertSheet.push([
          a.id, NIVEL_LABEL[a.nivel] || a.nivel, BUCKET_LABEL[a.bucket] || a.bucket, a.tipoProduto || '',
          { money: a.totalCents || 0 }, (a.operatorSlug || '').toUpperCase(), a.motivo || '', a.detectadoEm || '',
        ]);
      });

    return [
      { name: 'Resumo', rows: resumo },
      { name: 'Reservas', rows: reservasSheet },
      { name: 'Passageiros', rows: paxSheet },
      { name: 'Atenção', rows: alertSheet },
    ];
  }

  // ── CSV (schema legado compatível com coletor.mjs / parseOperatorCsvToSyncItems) ──
  const LEGACY_CSV_HEADERS = [
    'ID Reserva', 'Status Reserva', 'Data Criacao', 'Check-in', 'Check-out', 'Operadora', 'Contato Titular',
    'Email Contato', 'Telefone Contato', 'Nome Passageiro', 'CPF Passageiro', 'RG Passageiro', 'Passaporte',
    'Email Passageiro', 'Telefone Passageiro', 'Data Nascimento', 'Idade', 'Tipo (ADT/CHD/INF)', 'E Titular?',
    'Destino / Hotel', 'Acomodacao', 'Regime Alimentar', 'Localizador', 'Vendedor', 'Unidade',
    'Valor Total Venda (R$)', 'Taxas Inclusas (R$)', 'Impostos Inclusos (R$)', 'Forma de Pagamento',
    'Status Pagamento', 'Score Confianca', 'Banco Emissor', 'Parcelamento', 'Comissao Agencia (R$)',
    'Qtd Boletos', 'Qtd Documentos',
  ];
  function csvEscape(v) {
    if (v === null || v === undefined) return '';
    let s = String(v).trim().replace(/\r?\n/g, ' ').replace(/"/g, '""');
    // Neutraliza injeção de fórmula em planilhas (=, +, -, @) sem quebrar números
    if (/^[=+@]/.test(s) || (/^-/.test(s) && !/^-?[\d.,]+$/.test(s))) s = `'${s}`;
    return `"${s}"`;
  }
  function buildLegacyCsv(reservas) {
    const rows = [];
    for (const r of (reservas || []).filter((x) => Core.isCountableRecord(x))) {
      const list = paxOf(r).length ? paxOf(r) : [{ nome: r.contato || 'Titular', tipo: 'ADT', titular: true, estimado: true }];
      for (const p of list) {
        rows.push(
          [
            r.id, r.statusLista || r.status, r.criacao, r.checkIn || '', r.checkOut || '', r.operatorSlug || '',
            r.contato, r.email, r.telefone, p.nome, p.cpf, p.rg || '', p.passaporte || '', p.email || '',
            p.telefone || '', p.nasc || p.birthDate || '', p.idade || '', p.tipo || 'ADT', p.titular ? 'SIM' : 'NAO',
            r.hotel || r.destino, r.acomodacao || '', r.regimeAlimentar || '', r.localizador || '', r.vendedor || '',
            r.unidade || '', Core.formatCents(Core.recordTotalCents(r)), r.taxas, r.impostos || '0,00',
            r.formaPagto || '', r.statusPagto || '', r.scoreConfianca || '', r.bancoEmissor || '', r.parcelamento || '',
            r.comissao, Array.isArray(r.boletos) ? r.boletos.length : 0, Array.isArray(r.documentos) ? r.documentos.length : 0,
          ]
            .map(csvEscape)
            .join(';'),
        );
      }
    }
    return '\uFEFF' + LEGACY_CSV_HEADERS.join(';') + '\n' + rows.join('\n');
  }

  // ── Markdown ───────────────────────────────────────────────────────────────
  function md(v) {
    return String(v == null || v === '' ? '-' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  }
  function buildMarkdown(store) {
    const reservas = (store.reservas || []).filter((r) => Core.isCountableRecord(r));
    const alertas = store.alertas || [];
    const t = Core.computeTotals(reservas);
    const L = [];
    L.push(`# Reservas Extraídas — Waesy Sync (${new Date().toISOString().slice(0, 10)})`, '');
    L.push(`- **Reservas válidas (confirmadas):** ${t.reservas}`);
    L.push(`- **Volume de vendas (somente confirmadas):** ${Core.formatBrl(t.vendasCents)}`);
    L.push(`- **Passageiros identificados:** ${t.pax} (${t.reservasSemPax} reserva(s) sem passageiros identificados)`);
    L.push(`- **Alertas de atenção (fora da soma):** ${alertas.filter((a) => a.nivel === 'atencao').length}`, '');
    const attention = alertas.filter((a) => a.nivel === 'atencao' || a.nivel === 'baixa');
    if (attention.length) {
      L.push('## ⚠ Atenção — fora da soma de vendas', '', '| ID | Situação | Tipo | Valor | Ação |', '|---|---|---|---|---|');
      for (const a of attention) {
        L.push(`| #${a.id} | ${md(BUCKET_LABEL[a.bucket] || a.bucket)} | ${md(a.tipoProduto)} | ${Core.formatBrl(a.totalCents)} | ${md(a.motivo)} |`);
      }
      L.push('');
    }
    for (const r of reservas) {
      L.push('---', `## Reserva #${r.id} — ${md(r.hotel || r.destino || r.tipoProduto || 'Pacote')} (${md((r.operatorSlug || '').toUpperCase())})`, '');
      L.push('| Campo | Valor |', '|---|---|');
      L.push(`| Tipo / Status | ${md(r.tipoProduto)} / ${md(r.statusLista || r.status)} |`);
      L.push(`| Localizador | ${md(r.localizador || r.id)} |`);
      L.push(`| Período | ${md(r.checkIn)} a ${md(r.checkOut)} |`);
      L.push(`| Valor total | ${Core.formatBrl(Core.recordTotalCents(r))} (origem: ${md(r.fonteValor || 'tabela')}) |`);
      L.push(`| Comissão | R$ ${md(r.comissao || '0,00')} |`);
      L.push(`| Pagamento | ${md(r.formaPagto)} (${md(r.parcelamento)}) |`);
      L.push(`| Titular | ${md(r.contato)} · ${md(r.email)} · ${md(r.telefone)} |`);
      if ((r.inconsistencias || []).length) L.push(`| Alertas | ${md(r.inconsistencias.join(' ; '))} |`);
      const px = paxOf(r);
      L.push('', `### Viajantes (${Core.identifiedPax(r).length})`);
      if (!px.length) L.push('_Nenhum passageiro identificado — conferir no portal._');
      else {
        L.push('| Nome | Tipo | Nascimento | Idade | CPF | RG / Passaporte | Quarto | Assento | Titular |', '|---|---|---|---|---|---|---|---|---|');
        for (const p of px) {
          L.push(`| ${md(p.nome)}${p.estimado ? ' (estimado)' : ''} | ${md(p.tipo)} | ${md(p.nasc || p.birthDate)} | ${md(p.idade)} | ${md(p.cpf)} | ${md(p.rg || p.passaporte)} | ${md(p.quarto)} | ${md(p.assento)} | ${p.titular ? 'Sim' : 'Não'} |`);
        }
      }
      if (Array.isArray(r.voos) && r.voos.length) {
        L.push('', '### Voos');
        for (const v of r.voos) L.push(`- ${md(v.companhia)} ${md(v.origem)} → ${md(v.destino)} (${md(v.data)} ${md(v.horarioSaida)}-${md(v.horarioChegada)})`);
      }
      L.push('');
    }
    return L.join('\n');
  }

  // ── XLSX real (ZIP "stored" + SpreadsheetML mínimo) ─────────────────────────
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zipStore(files) {
    const enc = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
      local.set(name, 30);
      chunks.push(local, data);
      const cen = new Uint8Array(46 + name.length);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
      cen.set(name, 46);
      central.push(cen);
      offset += local.length + data.length;
    }
    const centralSize = central.reduce((a, c) => a + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    const all = [...chunks, ...central, end];
    const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
    let p = 0;
    for (const c of all) { out.set(c, p); p += c.length; }
    return out;
  }

  function xmlEsc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function colName(i) {
    let n = i + 1;
    let s = '';
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function sheetXml(rows) {
    const widths = [];
    rows.forEach((row) => row.forEach((c, i) => {
      const len = c && typeof c === 'object' ? 14 : String(c == null ? '' : c).length;
      widths[i] = Math.min(60, Math.max(widths[i] || 8, len + 2));
    }));
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const body = rows
      .map((row, ri) => {
        const cells = row
          .map((c, ci) => {
            const ref = `${colName(ci)}${ri + 1}`;
            if (c && typeof c === 'object' && 'money' in c) return `<c r="${ref}" s="2"><v>${(Number(c.money) || 0) / 100}</v></c>`;
            if (typeof c === 'number' && Number.isFinite(c)) return `<c r="${ref}"${ri === 0 ? ' s="1"' : ''}><v>${c}</v></c>`;
            const text = c == null ? '' : String(c);
            return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xmlEsc(text)}</t></is></c>`;
          })
          .join('');
        return `<row r="${ri + 1}">${cells}</row>`;
      })
      .join('');
    const lastRef = `${colName(Math.max(0, (rows[0] || []).length - 1))}${Math.max(1, rows.length)}`;
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${lastRef}"/></worksheet>`
    );
  }
  function safeSheetName(n, used) {
    let s = String(n).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Planilha';
    let k = 1;
    const base = s;
    while (used.has(s.toLowerCase())) s = `${base.slice(0, 28)}_${++k}`;
    used.add(s.toLowerCase());
    return s;
  }
  function buildXlsx(sheets) {
    const enc = new TextEncoder();
    const used = new Set();
    const names = sheets.map((s) => safeSheetName(s.name, used));
    const files = [];
    const add = (name, text) => files.push({ name, data: enc.encode(text) });
    add('[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>');
    add('_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    add('xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
    add('xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
    add('xl/styles.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>');
    sheets.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)));
    return zipStore(files);
  }

  // ── Diagnóstico sem dados pessoais (para ajustar seletores do portal) ──────
  function buildDiagnostics(store) {
    return {
      geradoEm: new Date().toISOString(),
      schemaVersion: Core.SCHEMA_VERSION,
      totais: Core.computeTotals(store.reservas || []),
      alertas: (store.alertas || []).map((a) => ({ id: a.id, bucket: a.bucket, nivel: a.nivel, totalCents: a.totalCents })),
      reservas: (store.reservas || []).map((r) => ({
        id: r.id,
        extracaoCompleta: r.extracaoCompleta === true,
        fonteValor: r.fonteValor,
        paxIdentificados: Core.identifiedPax(r).length,
        diag: r.diag || null,
        inconsistencias: r.inconsistencias || [],
      })),
    };
  }

  return { buildSheets, buildLegacyCsv, buildMarkdown, buildXlsx, buildDiagnostics, zipStore, crc32, LEGACY_CSV_HEADERS };
});
