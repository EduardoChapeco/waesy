import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const nodeRequire = createRequire(import.meta.url);

// Os módulos são UMD de navegador (o package.json raiz é "type":"module"), então são avaliados via Function.
function loadUmd(rel, deps = {}) {
  const mod = { exports: {} };
  const code = readFileSync(new URL(rel, import.meta.url), 'utf8');
  new Function('module', 'require', code)(mod, (p) => deps[p] ?? nodeRequire(p));
  return mod.exports;
}
const Core = loadUmd('../core.js');
const Ex = loadUmd('../exporters.js', { './core.js': Core });

// Fixture fiel ao print da FRT (Infotravel 3.0.6.11.20.3): 7 registros
const FRT_ROWS = [
  ['706372', 'Serviços\nConfirmado\nPAGO', 'R$ 4.862,56', ''],
  ['675741', 'Pacote aereo\nConfirmado\nPAGO', 'R$ 44.400,00', ''],
  ['675244', 'Pacote aereo\nConfirmado\nPAGO', 'R$ 11.100,00', ''],
  ['640442', 'Vazio\nCancelado\nCANCELADO', 'R$ 0,00', ''],
  ['636469', 'Bilhete aereo\nCancelado\nCANCELADO', 'R$ 0,00', ''],
  ['636364', 'Vazio\nExpirado\nCANCELADO', 'R$ 0,00', ''],
  ['621216', 'Pacote aereo\nConfirmado\nPAGO', 'R$ 11.884,80', ''],
];

test('dinheiro em centavos', () => {
  assert.equal(Core.parseMoneyToCents('4.862,56'), 486256);
  assert.equal(Core.parseMoneyToCents('R$ 44.400,00'), 4440000);
  assert.equal(Core.parseMoneyToCents('0,5'), 50);
  assert.equal(Core.parseMoneyToCents('1.234'), 123400);
  assert.equal(Core.parseMoneyToCents('1234.5'), 123450);
  assert.equal(Core.parseMoneyToCents(''), 0);
  assert.equal(Core.formatCents(7224736), '72.247,36');
});

test('FRT: só 4 confirmadas somam R$ 72.247,36; expirada é atenção; canceladas ignoradas', () => {
  const parsed = FRT_ROWS.map((cells) => Core.parseRowSummary(cells, cells.join(' ')));
  const byId = Object.fromEntries(parsed.map((p) => [p.id, p]));
  assert.equal(parsed.filter((p) => p.countable).length, 4);
  assert.equal(byId['636364'].bucket, 'expired'); // status manda; "CANCELADO" de pagamento não sobrescreve
  assert.equal(byId['636364'].nivel, 'baixa'); // Vazio + R$ 0 => sinal baixo
  assert.equal(byId['640442'].bucket, 'cancelled');
  assert.equal(byId['636469'].bucket, 'cancelled');
  const sum = parsed.filter((p) => p.countable).reduce((a, p) => a + p.totalCents, 0);
  assert.equal(sum, 7224736);
});

test('expirada COM valor vira ATENÇÃO alta e nunca entra na soma', () => {
  const c = Core.classifyReservation({ tipo: 'Pacote aereo', statusLabel: 'Expirado', pagamento: 'PENDENTE', totalCents: 1500000 });
  assert.equal(c.bucket, 'expired');
  assert.equal(c.nivel, 'atencao');
  assert.equal(c.countable, false);
});

test('confirmada com pagamento cancelado ou valor zero é inconsistente (fora da soma)', () => {
  assert.equal(Core.classifyReservation({ statusLabel: 'Confirmado', pagamento: 'CANCELADO', totalCents: 100 }).bucket, 'inconsistent');
  assert.equal(Core.classifyReservation({ statusLabel: 'Confirmado', pagamento: 'PAGO', totalCents: 0 }).bucket, 'inconsistent');
});

test('totais derivados deduplicam por id (bug da reserva somada 2x)', () => {
  const rec = (id, cents, ok = true) => ({ id, totalCents: cents, classificacao: { countable: ok }, passageiros: [{ nome: 'A' }], extracaoCompleta: true });
  const list = [rec('706372', 486256), rec('706372', 486256), rec('675741', 4440000), rec('x', 999, false)];
  const t = Core.computeTotals(list);
  assert.equal(t.reservas, 2);
  assert.equal(t.vendasCents, 486256 + 4440000);
});

test('pax estimado (titular sintético) não conta como passageiro', () => {
  const t = Core.computeTotals([{ id: '1', totalCents: 100, classificacao: { countable: true }, passageiros: [{ nome: 'T', estimado: true }], extracaoCompleta: false }]);
  assert.equal(t.pax, 0);
  assert.equal(t.reservasSemPax, 1);
  assert.equal(t.incompletas, 1);
});

test('migração do storage legado: remove cancelada/expirada da soma, dedup e força reextração', () => {
  const legacy = {
    reservasColetadas: [
      { id: '706372', status: 'Confirmada', valorTotal: '4.862,56', passageiros: [{ nome: 'X' }] },
      { id: '706372', status: 'Confirmada', valorTotal: '4.862,56', passageiros: [{ nome: 'X' }] },
      { id: '636364', status: 'Expirado', valorTotal: '0,00' },
      { id: '640442', status: 'Cancelado', valorTotal: '0,00' },
    ],
    alertasExpiradas: [{ id: '111111', valorTotal: '1.000,00', tipoProduto: 'Pacote' }],
  };
  const m = Core.migrateStore(legacy);
  assert.equal(m.reservas.length, 1);
  assert.equal(m.reservas[0].extracaoCompleta, false); // será reextraída
  assert.deepEqual(m.alertas.map((a) => a.id).sort(), ['111111', '636364', '640442']);
  assert.equal(Core.computeTotals(m.reservas).vendasCents, 486256);
});

test('applyAlert remove da soma reserva que passou a cancelada; applyValidRecord limpa alerta', () => {
  let store = { reservas: [{ id: '5', totalCents: 100, classificacao: { countable: true } }], alertas: [] };
  store = Core.applyAlert(store, { id: '5', bucket: 'cancelled', nivel: 'ignorada', totalCents: 100 });
  assert.equal(store.reservas.length, 0);
  assert.equal(store.alertas.length, 1);
  store = Core.applyValidRecord(store, { id: '5', totalCents: 100, classificacao: { countable: true } });
  assert.equal(store.alertas.length, 0);
  assert.equal(store.reservas.length, 1);
});

function readZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const entries = {};
  let p = 0;
  while (dv.getUint32(p, true) === 0x04034b50) {
    const crc = dv.getUint32(p + 14, true);
    const size = dv.getUint32(p + 18, true);
    const nameLen = dv.getUint16(p + 26, true);
    const name = dec.decode(bytes.subarray(p + 30, p + 30 + nameLen));
    const data = bytes.subarray(p + 30 + nameLen, p + 30 + nameLen + size);
    assert.equal(Ex.crc32(data), crc, `CRC inválido em ${name}`);
    entries[name] = dec.decode(data);
    p += 30 + nameLen + size;
  }
  assert.equal(dv.getUint32(p, true), 0x02014b50, 'central directory ausente');
  return entries;
}

test('XLSX real: ZIP íntegro (CRC), partes obrigatórias, 4 abas e valores numéricos', () => {
  const store = {
    reservas: [
      {
        id: '675741', tipoProduto: 'Pacote aereo', statusLista: 'Confirmado', operatorSlug: 'frt', totalCents: 4440000,
        classificacao: { countable: true }, extracaoCompleta: true, contato: 'Fulano =HYPERLINK("x")',
        passageiros: [{ nome: 'Maria & Cia <teste>', tipo: 'ADT', titular: true, cpf: '12345678901' }],
      },
    ],
    alertas: [{ id: '636364', bucket: 'expired', nivel: 'atencao', totalCents: 150000, motivo: 'Conferir emissão' }],
  };
  const sheets = Ex.buildSheets(store);
  assert.deepEqual(sheets.map((s) => s.name), ['Resumo', 'Reservas', 'Passageiros', 'Atenção']);
  const bytes = Ex.buildXlsx(sheets);
  const files = readZip(bytes);
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet4.xml']) {
    assert.ok(files[f], `faltando ${f}`);
  }
  assert.match(files['xl/worksheets/sheet2.xml'], /<v>44400<\/v>/); // número real, não texto
  assert.match(files['xl/worksheets/sheet3.xml'], /Maria &amp; Cia &lt;teste&gt;/); // escape XML
  mkdirSync(new URL('../.tmp/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../.tmp/amostra.xlsx', import.meta.url), bytes);
});

test('CSV legado mantém cabeçalho e neutraliza injeção de fórmula', () => {
  const csv = Ex.buildLegacyCsv([
    { id: '1', totalCents: 100, classificacao: { countable: true }, contato: '=1+1', passageiros: [{ nome: 'Ana', tipo: 'ADT', titular: true }] },
  ]);
  assert.ok(csv.startsWith('\uFEFFID Reserva;Status Reserva;'));
  assert.ok(csv.includes('"\'=1+1"'));
  assert.equal(csv.split('\n')[0].split(';').length, 36);
});

test('Markdown e Diagnóstico sem PII: soma exata FRT, alertas separados e zero vazamento de CPF/nome', () => {
  const store = {
    reservas: [
      {
        id: '675741', tipoProduto: 'Pacote aereo', statusLista: 'Confirmado', operatorSlug: 'frt',
        totalCents: 4440000, valorTabelaCents: 4440000, valorDetalheCents: 4400000,
        classificacao: { countable: true }, extracaoCompleta: true,
        contato: 'Maria Secreta', email: 'maria@example.com',
        passageiros: [{ nome: 'Maria Secreta', tipo: 'ADT', cpf: '12345678901', titular: true }],
      },
      {
        id: '706372', tipoProduto: 'Serviços', statusLista: 'Confirmado', operatorSlug: 'frt',
        totalCents: 486256, valorTabelaCents: 486256, valorDetalheCents: 0,
        classificacao: { countable: true }, extracaoCompleta: false, passageiros: [],
      },
    ],
    alertas: [
      { id: '636364', bucket: 'expired', nivel: 'atencao', tipoProduto: 'Pacote', totalCents: 990000, motivo: 'Conferir se esqueceu de emitir' },
    ],
  };
  store.reservas[0].inconsistencias = Core.buildInconsistencies(store.reservas[0]);
  store.reservas[1].inconsistencias = Core.buildInconsistencies(store.reservas[1]);
  assert.ok(store.reservas[0].inconsistencias.some((m) => /Divergência de valor/.test(m)));
  assert.ok(store.reservas[0].inconsistencias.some((m) => /alto valor/.test(m)));
  assert.ok(store.reservas[1].inconsistencias.some((m) => /Detalhe da reserva não foi localizado/.test(m)));

  const md = Ex.buildMarkdown(store);
  assert.match(md, /R\$ 49\.262,56/);
  assert.match(md, /Atenção — fora da soma de vendas/);
  assert.match(md, /#636364/);

  const diagJson = JSON.stringify(Ex.buildDiagnostics(store));
  assert.ok(!diagJson.includes('12345678901'), 'CPF não pode vazar no diagnóstico');
  assert.ok(!diagJson.includes('Maria Secreta'), 'Nome não pode vazar no diagnóstico');
  assert.ok(!diagJson.includes('maria@example.com'), 'Email não pode vazar no diagnóstico');
});
