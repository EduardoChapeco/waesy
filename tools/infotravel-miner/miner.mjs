import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(__dirname, 'output');
const TRIPS_DIR = path.join(OUTPUT_DIR, 'viagens');
const PRINTS_DIR = path.join(OUTPUT_DIR, 'prints');
const CSV_FILE = path.join(OUTPUT_DIR, 'clientes_excelencia_tour_oficial.csv');
const JSON_FILE = path.join(OUTPUT_DIR, 'clientes_excelencia_tour_oficial.json');
const PROGRESS_FILE = path.join(OUTPUT_DIR, 'progresso.json');
const USER_DATA_DIR = path.join(__dirname, '.chrome-session');

const ERRORS_FILE = path.join(OUTPUT_DIR, 'erros_mineracao.json');

// Garantir diretórios locais
fs.mkdirSync(PRINTS_DIR, { recursive: true });
fs.mkdirSync(TRIPS_DIR, { recursive: true });

function resolveBrowserExecutablePath() {
  const candidates = [
    process.env.CHROME_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function recordExtractionError(resId, message) {
  try {
    let errors = [];
    if (fs.existsSync(ERRORS_FILE)) {
      errors = JSON.parse(fs.readFileSync(ERRORS_FILE, 'utf-8'));
      if (!Array.isArray(errors)) errors = [];
    }
    errors.push({ resId, message, at: new Date().toISOString() });
    fs.writeFileSync(ERRORS_FILE, JSON.stringify(errors.slice(-500), null, 2), 'utf-8');
  } catch {
    // Nao bloqueia fluxo principal
  }
}

async function pushReservationToCloud(serverUrl, token, detail) {
  if (!serverUrl || !token) return;
  try {
    const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/api/v1/ingest/infotravel-reservations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        operatorCode: detail.operatorSlug || 'orinter',
        sourceKind: 'local_miner',
        items: [
          {
            id: String(detail.id),
            operatorSlug: detail.operatorSlug || 'orinter',
            status: detail.status || 'Confirmada',
            criacao: detail.criacao || '',
            checkIn: detail.checkIn || '',
            checkOut: detail.checkOut || '',
            contato: detail.contato || '',
            email: detail.email || '',
            telefone: detail.telefone || '',
            destino: detail.destino || detail.hotel || '',
            hotel: detail.hotel || detail.destino || '',
            acomodacao: detail.acomodacao || 'Standard',
            localizador: detail.localizador || String(detail.id),
            regimeAlimentar: detail.regimeAlimentar || '',
            vendedor: detail.vendedor || '',
            unidade: detail.unidade || '',
            observacoes: detail.observacoes || '',
            emergencia24h: detail.emergencia24h || '',
            regrasCancelamento: detail.regrasCancelamento || '',
            valorTotal: detail.valorTotal || '0,00',
            taxas: detail.taxas || '0,00',
            impostos: detail.impostos || '0,00',
            comissao: detail.comissao || '0,00',
            formaPagto: detail.formaPagto || 'Faturado',
            statusPagto: detail.statusPagto || 'Aprovado',
            scoreConfianca: Number(detail.scoreConfianca) || 80,
            bancoEmissor: detail.bancoEmissor || 'Operadora Direto',
            parcelamento: detail.parcelamento || '1x',
            passageiros: (detail.passengers || detail.passageiros || []).map((p) => ({
              nome: p.name || p.nome || 'Passageiro',
              cpf: p.cpf || '',
              rg: p.rg || '',
              passaporte: p.passaporte || '',
              validadeDocumento: p.validadeDocumento || '',
              email: p.email || '',
              telefone: p.telefone || '',
              birthDate: p.birthDate || p.nasc || '',
              nasc: p.birthDate || p.nasc || '',
              idade: p.age || p.idade || '',
              tipo: p.type || p.tipo || 'ADT',
              quarto: p.quarto || '',
              assento: p.assento || '',
              titular: Boolean(p.titular),
            })),
            voos: Array.isArray(detail.voos) ? detail.voos : [],
            hoteis: Array.isArray(detail.hoteis) ? detail.hoteis : [],
            transfers: Array.isArray(detail.transfers) ? detail.transfers : [],
            passeios: Array.isArray(detail.passeios) ? detail.passeios : [],
            seguros: Array.isArray(detail.seguros) ? detail.seguros : [],
            boletos: Array.isArray(detail.boletos) ? detail.boletos : [],
            documentos: Array.isArray(detail.documentos) ? detail.documentos : [],
          },
        ],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      recordExtractionError(detail.id, `Cloud sync HTTP ${res.status}: ${errText.slice(0, 180)}`);
    } else {
      const summary = await res.json().catch(() => ({}));
      console.log(
        `   [Nuvem] Reserva ${detail.id} sincronizada (Trips +${summary.reconciledTripsCount || 0}/${summary.updatedTripsCount || 0}, Leads: ${summary.reconciledLeadsCount || 0}, Boletos: ${summary.boletosUpserted || 0}, Docs: ${summary.documentsUpserted || 0}).`,
      );
    }
  } catch (err) {
    recordExtractionError(detail.id, `Cloud sync falhou: ${err.message}`);
  }
}

function askQuestion(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) =>
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans);
    })
  );
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Jitter randômico humano: varia entre 1.5s e 6.0s
function getHumanRandomDelay() {
  const delays = [1500, 2200, 3100, 4200, 5800, 2700, 3600, 4900, 1900];
  const idx = Math.floor(Math.random() * delays.length);
  return delays[idx] + Math.floor(Math.random() * 400);
}

const CANONICAL_HEADERS = [
  'ID Reserva',
  'Status Reserva',
  'Data Criacao',
  'Check-in',
  'Check-out',
  'Operadora',
  'Contato Titular',
  'Email Contato',
  'Telefone Contato',
  'Nome Passageiro',
  'CPF Passageiro',
  'RG Passageiro',
  'Passaporte',
  'Email Passageiro',
  'Telefone Passageiro',
  'Data Nascimento',
  'Idade',
  'Tipo (ADT/CHD/INF)',
  'E Titular?',
  'Hotel / Destino',
  'Acomodacao',
  'Regime Alimentar',
  'Localizador',
  'Vendedor',
  'Unidade',
  'Valor Total Venda (R$)',
  'Taxas Inclusas (R$)',
  'Impostos Inclusos (R$)',
  'Forma de Pagamento',
  'Status Pagamento',
  'Score Confianca',
  'Banco Emissor',
  'Parcelamento',
  'Comissao Agencia (R$)',
  'Qtd Boletos',
  'Qtd Documentos',
];

// Inicializa CSV com BOM UTF-8 (\uFEFF) e rotaciona cabeçalho legado caso desalinhado
function initFiles() {
  const expectedHeaderLine = CANONICAL_HEADERS.join(';');
  if (fs.existsSync(CSV_FILE)) {
    const raw = fs.readFileSync(CSV_FILE, 'utf-8').replace(/^\uFEFF/, '');
    const firstLine = (raw.split(/\r?\n/)[0] || '').trim();
    const nonEmptyLines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (firstLine !== expectedHeaderLine) {
      if (nonEmptyLines.length > 1) {
        const backup = path.join(OUTPUT_DIR, `clientes_legado_${Date.now()}.csv`);
        fs.renameSync(CSV_FILE, backup);
        console.log(`⚠️ CSV legado rotacionado para ${backup} para evitar desalinhamento de colunas.`);
      }
      fs.writeFileSync(CSV_FILE, '\uFEFF' + expectedHeaderLine + '\n', 'utf-8');
    }
  } else {
    fs.writeFileSync(CSV_FILE, '\uFEFF' + expectedHeaderLine + '\n', 'utf-8');
  }

  if (!fs.existsSync(JSON_FILE)) {
    fs.writeFileSync(JSON_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

function writeTripFolderArtifacts(detail) {
  try {
    const safeOp = String(detail.operatorSlug || 'infotravel').replace(/[^a-z0-9_-]/gi, '').toUpperCase();
    const safeId = String(detail.id || 'sem-id').replace(/[^a-z0-9_-]/gi, '');
    const tripDir = path.join(TRIPS_DIR, `OP-${safeOp}-${safeId}`);
    fs.mkdirSync(tripDir, { recursive: true });

    fs.writeFileSync(path.join(tripDir, 'viagem.json'), JSON.stringify(detail, null, 2), 'utf-8');

    const paxHeaders = [
      'Nome', 'Tipo', 'Titular', 'CPF', 'RG', 'Passaporte', 'Validade Documento',
      'Data Nascimento', 'Idade', 'Email', 'Telefone', 'Quarto', 'Assento',
    ];
    const paxList = detail.passengers && detail.passengers.length > 0
      ? detail.passengers
      : [{ name: detail.contato || 'Titular', type: 'ADT', titular: true }];
    const paxCsv = '\uFEFF' + paxHeaders.join(';') + '\n' +
      paxList.map((p) => [
        p.name || p.nome || '',
        p.type || p.tipo || 'ADT',
        p.titular ? 'SIM' : 'NAO',
        p.cpf || '',
        p.rg || '',
        p.passaporte || '',
        p.validadeDocumento || '',
        p.birthDate || p.nasc || '',
        p.age || p.idade || '',
        p.email || '',
        p.telefone || '',
        p.quarto || '',
        p.assento || '',
      ].map(escapeCsv).join(';')).join('\n') + '\n';
    fs.writeFileSync(path.join(tripDir, 'passageiros.csv'), paxCsv, 'utf-8');

    if (Array.isArray(detail.boletos) && detail.boletos.length > 0) {
      const bolHeaders = ['Parcela', 'Total Parcelas', 'Vencimento', 'Valor', 'Status', 'Banco', 'Linha Digitavel', 'PIX', 'PDF URL'];
      const bolCsv = '\uFEFF' + bolHeaders.join(';') + '\n' +
        detail.boletos.map((b) => [
          b.numeroParcela || '',
          b.totalParcelas || '',
          b.vencimento || '',
          b.valor || '',
          b.status || 'pending',
          b.bancoEmissor || '',
          b.linhaDigitavel || '',
          b.pixCopiaECola || '',
          b.pdfUrl || '',
        ].map(escapeCsv).join(';')).join('\n') + '\n';
      fs.writeFileSync(path.join(tripDir, 'boletos.csv'), bolCsv, 'utf-8');
    }

    if (Array.isArray(detail.documentos) && detail.documentos.length > 0) {
      fs.writeFileSync(path.join(tripDir, 'documentos.json'), JSON.stringify(detail.documentos, null, 2), 'utf-8');
    }
  } catch (err) {
    console.warn(`⚠️ Falha ao gravar pasta individual da viagem ${detail.id}:`, err.message);
  }
}

function loadProgress() {
  if (fs.existsSync(PROGRESS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
    } catch {
      return { processedIds: [] };
    }
  }
  return { processedIds: [] };
}

function saveProgress(progress) {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2), 'utf-8');
}

function escapeCsv(val) {
  if (val === null || val === undefined) return '';
  const s = String(val).trim().replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${s}"`;
}

function appendToCsv(rows) {
  if (!rows || rows.length === 0) return;
  const content = rows.map((r) => r.map(escapeCsv).join(';')).join('\n') + '\n';
  fs.appendFileSync(CSV_FILE, content, 'utf-8');
}

function appendToJson(reservation) {
  try {
    let list = [];
    if (fs.existsSync(JSON_FILE)) {
      list = JSON.parse(fs.readFileSync(JSON_FILE, 'utf-8'));
    }
    const idx = list.findIndex((r) => r.id === reservation.id);
    if (idx >= 0) {
      list[idx] = reservation;
    } else {
      list.push(reservation);
    }
    fs.writeFileSync(JSON_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {
    // Continua
  }
}

// Abre a pasta no Windows Explorer
function openFolderInExplorer() {
  try {
    exec(`explorer.exe "${OUTPUT_DIR}"`);
  } catch {
    // Ignora
  }
}

async function run() {
  console.log('================================================================');
  console.log('🚀 EXTRATOR AUTÔNOMO DE CLIENTES WAESY • INFOTRAVEL / ORINTER');
  console.log('================================================================');
  console.log(`📁 Pasta física de destino: ${OUTPUT_DIR}`);
  console.log(`📊 Arquivo CSV (Excel): ${CSV_FILE}`);
  console.log(`📋 Arquivo JSON: ${JSON_FILE}`);
  console.log('================================================================\n');

  initFiles();
  const progress = loadProgress();
  const processedSet = new Set(progress.processedIds || []);
  console.log(`💾 Total de reservas já mineradas anteriormente: ${processedSet.size}`);

  const args = process.argv.slice(2);
  let maxItems = 10;
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const allArg = args.includes('--all');
  const urlArg = args.find((a) => a.startsWith('--url='))?.split('=')[1] || 'https://online.orinter.com.br/infotravel/admin/main.xhtml#';
  const serverArg = args.find((a) => a.startsWith('--server='))?.split('=')[1] || process.env.WAESY_SERVER_URL || '';
  const tokenArg = args.find((a) => a.startsWith('--token='))?.split('=')[1] || process.env.WAESY_INGEST_TOKEN || '';

  if (allArg) {
    maxItems = Infinity;
    console.log('Modo selecionado: EXTRACAO TOTAL');
  } else if (limitArg) {
    maxItems = parseInt(limitArg.split('=')[1], 10) || 10;
    console.log(`Modo selecionado: PILOTO (${maxItems} reservas)`);
  } else {
    console.log(`Modo padrao: PILOTO (${maxItems} reservas).`);
  }

  const executablePath = resolveBrowserExecutablePath();
  console.log(`\nAbrindo navegador (${executablePath || 'Playwright Chromium'}) com sessao persistente...`);
  const browser = await chromium.launchPersistentContext(USER_DATA_DIR, {
    ...(executablePath ? { executablePath } : {}),
    headless: false,
    viewport: null,
    args: ['--start-maximized'],
  });

  const page = browser.pages()[0] || (await browser.newPage());

  console.log(`Navegando para ${urlArg}...`);
  await page.goto(urlArg, {
    waitUntil: 'domcontentloaded',
  });

  console.log('\n👉 1. Se ainda não estiver logado, faça o login normalmente na janela do Chrome.');
  console.log('👉 2. Acesse "Buscar reservas", filtre as datas desejadas e clique em "Pesquisar".');
  console.log('👉 3. Quando a tabela de resultados estiver visível na tela, pressione [ENTER] aqui...\n');

  await askQuestion('Pressione [ENTER] quando a lista de reservas estiver visível...');

  console.log('\n🔎 Iniciando varredura contínua de páginas...');

  let processedCount = 0;
  let hasMorePages = true;
  let pageNumber = 1;

  while (hasMorePages && processedCount < maxItems) {
    console.log(`\n📄 Processando Página ${pageNumber}...`);
    await page.waitForTimeout(2000);

    // Extrai lista de reservas visíveis na tabela atual
    const rowsData = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      const list = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const text = row.innerText || '';
        const matchId = text.match(/\b(13\d{6,7}|\d{7,8})\b/);
        if (matchId) {
          list.push({
            index: i,
            id: matchId[1],
            text: text
          });
        }
      }
      return list;
    });

    console.log(`📋 Reservas identificadas nesta página: ${rowsData.length}`);

    if (rowsData.length === 0) {
      console.log('⚠️ Nenhuma linha com ID de reserva encontrada. Verifique se a pesquisa foi realizada.');
      const ans = await askQuestion('Deseja tentar novamente? Digite [ENTER] para tentar ou "s" para sair: ');
      if (ans.trim().toLowerCase() === 's') break;
      continue;
    }

    for (const r of rowsData) {
      if (processedCount >= maxItems) break;

      const resId = r.id;
      if (processedSet.has(resId)) {
        console.log(`⏩ Reserva ${resId} já processada. Pulando.`);
        continue;
      }

      console.log(`\n----------------------------------------------------------------`);
      console.log(`[${processedCount + 1}] 🔍 Acessando Reserva: ${resId}`);

      try {
        // Clica para abrir a reserva
        const clicked = await page.evaluate((targetId) => {
          const rows = Array.from(document.querySelectorAll('table tbody tr'));
          for (const row of rows) {
            if (row.innerText.includes(targetId)) {
              const btn = row.querySelector('.ui-icon-search, .fa-search, [title*="Visualizar"], [title*="Detalhe"], a, button');
              if (btn) {
                btn.click();
                return true;
              }
              const td = row.querySelector('td');
              if (td) {
                td.click();
                return true;
              }
            }
          }
          return false;
        }, resId);

        if (!clicked) {
          console.log(`⚠️ Não foi possível clicar na reserva ${resId}.`);
          continue;
        }

        // Intervalo randômico humano para carregar a página
        const delayLoad = getHumanRandomDelay();
        await page.waitForTimeout(delayLoad);

        // Percorre sub-abas internas (Passageiros, Serviços, Pagamentos/Boletos, Documentos/Contratos) e extrai tudo
        const detail = await page.evaluate(async (targetId) => {
          const waitLocal = (ms) => new Promise((r) => setTimeout(r, ms));
          const host = window.location.hostname.toLowerCase();
          let operatorSlug = 'infotravel';
          if (host.includes('orinter')) operatorSlug = 'orinter';
          else if (host.includes('incomum')) operatorSlug = 'incomum';
          else if (host.includes('frt')) operatorSlug = 'frt';
          else if (host.includes('schultz')) operatorSlug = 'schultz';
          else if (host.includes('newage')) operatorSlug = 'new_age';
          else if (host.includes('personal')) operatorSlug = 'personal';
          else if (host.includes('visual')) operatorSlug = 'visual';
          else if (host.includes('trend')) operatorSlug = 'trend';
          else if (host.includes('ancoradouro')) operatorSlug = 'ancoradouro';

          const isVisible = (el) => {
            if (!el) return false;
            const st = window.getComputedStyle(el);
            return st.display !== 'none' && st.visibility !== 'hidden' && el.offsetParent !== null;
          };

          const normKey = (str) =>
            String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

          const toAbs = (href) => {
            if (!href || /^javascript:/i.test(href) || href === '#') return '';
            try { return new URL(href, window.location.href).href; } catch { return ''; }
          };

          const dialog = Array.from(document.querySelectorAll('.ui-dialog')).reverse().find(isVisible);
          const tabPanels = Array.from(document.querySelectorAll('.ui-tabs-panel')).filter(isVisible);
          const matchingPanel = tabPanels.find((p) => (p.innerText || '').includes(String(targetId))) || tabPanels[tabPanels.length - 1];
          const rootEl = dialog || matchingPanel || document.body;

          const textChunks = [];
          const paxMap = new Map();
          const boletos = [];
          const documentos = [];
          const seenDoc = new Set();
          const seenBol = new Set();

          const upsertPax = (p) => {
            const name = String(p.name || '').replace(/\s+/g, ' ').trim();
            if (!name || name.length < 3) return;
            const cleanCpf = String(p.cpf || '').replace(/\D/g, '');
            const validCpf = cleanCpf.length === 11 ? cleanCpf : '';
            const key = validCpf || normKey(name);
            const cur = paxMap.get(key);
            if (cur) {
              Object.keys(p).forEach((k) => { if (!cur[k] && p[k]) cur[k] = p[k]; });
              if (p.titular) cur.titular = true;
            } else {
              paxMap.set(key, {
                name,
                type: p.type || 'ADT',
                birthDate: p.birthDate || '',
                age: p.age || '',
                cpf: validCpf,
                rg: p.rg || '',
                passaporte: p.passaporte || '',
                validadeDocumento: p.validadeDocumento || '',
                email: p.email || '',
                telefone: p.telefone || '',
                quarto: p.quarto || '',
                assento: p.assento || '',
                titular: Boolean(p.titular || paxMap.size === 0),
              });
            }
          };

          const snapshotDom = () => {
            const txt = (rootEl && rootEl.innerText) || document.body.innerText || '';
            if (txt) textChunks.push(txt);

            if (rootEl) {
              const tables = Array.from(rootEl.querySelectorAll('table'));
              for (const table of tables) {
                const headers = Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((th) => normKey(th.innerText));
                const rows = Array.from(table.querySelectorAll('tbody tr'));
                const isPax = headers.some((h) => /PASSAGEIR|HOSPED|VIAJANT|NOME|PAX/.test(h)) || /\b(ADT|CHD|INF)\b/i.test(table.innerText || '');
                for (const row of rows) {
                  const rTxt = (row.innerText || '').trim();
                  if (!rTxt) continue;
                  const cells = Array.from(row.querySelectorAll('td')).map((c) => (c.innerText || '').trim());
                  if (isPax && cells.length > 0) {
                    const cNome = headers.findIndex((h) => /NOME|PASSAGEIR|HOSPED|VIAJANT/.test(h));
                    const nome = (cNome >= 0 ? cells[cNome] : cells.find((c) => /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.-]{3,70}$/.test(c))) || '';
                    if (nome) {
                      upsertPax({
                        name: nome.replace(/\s+(ADT|CHD|INF)\b.*$/i, '').trim(),
                        type: /\bCHD\b|Crian/i.test(rTxt) ? 'CHD' : /\bINF\b|Beb/i.test(rTxt) ? 'INF' : 'ADT',
                        birthDate: rTxt.match(/(\d{2}\/\d{2}\/\d{4})/)?.[1] || '',
                        cpf: rTxt.match(/(\d{3}\.?\d{3}\.?\d{3}-?\d{2})/)?.[1] || '',
                        rg: rTxt.match(/RG[:\s]*([A-Z0-9.-]{5,18})/i)?.[1] || '',
                        passaporte: rTxt.match(/Passaporte[:\s]*([A-Z]{1,3}\d{5,9})/i)?.[1] || '',
                        email: rTxt.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/)?.[1] || '',
                        telefone: rTxt.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}-?\d{4}/)?.[0] || '',
                        titular: /titular|pagador|principal/i.test(rTxt),
                      });
                    }
                  }
                  if (/boleto|parcela|vencimento|fatura|\d+\s*\/\s*\d+/i.test(rTxt) && /(?:R\$\s*[0-9.,]+|\d{2}\/\d{2}\/\d{4})/.test(rTxt)) {
                    const pm = rTxt.match(/(?:parcela\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
                    const dm = rTxt.match(/(\d{2}\/\d{2}\/\d{4})/);
                    const vm = rTxt.match(/R\$\s*([0-9.,]+)/i);
                    const lm = rTxt.match(/(\d{5}\.?\d{5}\s+\d{5}\.?\d{6}\s+\d{5}\.?\d{6}\s+\d\s+\d{14}|\b\d{47,48}\b)/);
                    const link = row.querySelector('a[href*="boleto"], a[href*=".pdf"], a[title*="Boleto"]');
                    const pdfUrl = link ? toAbs(link.getAttribute('href')) : '';
                    const bKey = `${pm?.[1] || boletos.length + 1}|${dm?.[1] || ''}|${vm?.[1] || ''}|${lm?.[1] || ''}|${pdfUrl}`;
                    if (!seenBol.has(bKey)) {
                      seenBol.add(bKey);
                      boletos.push({
                        numeroParcela: pm ? Number(pm[1]) : boletos.length + 1,
                        totalParcelas: pm ? Number(pm[2]) : 0,
                        vencimento: dm ? dm[1] : '',
                        valor: vm ? vm[1] : '0,00',
                        linhaDigitavel: lm ? lm[1].replace(/\s+/g, ' ').trim() : '',
                        pixCopiaECola: rTxt.match(/(000201[0-9A-Za-z._\-+@:/=* ]{30,})/)?.[1]?.trim() || '',
                        pdfUrl,
                        linkPagamento: pdfUrl,
                        status: /pago|liquidado|quitado/i.test(rTxt) ? 'reconciled' : /vencid|atrasad/i.test(rTxt) ? 'overdue' : 'pending',
                        canalPagamento: operatorSlug === 'orinter' ? 'orinter_portal' : operatorSlug === 'frt' ? 'frt_funpay' : 'boleto_bancario',
                      });
                    }
                  }
                }
              }

              const anchors = Array.from(rootEl.querySelectorAll('a[href], [data-pdf-url]'));
              for (const a of anchors) {
                const url = toAbs(a.getAttribute('href') || a.getAttribute('data-pdf-url'));
                if (!url || seenDoc.has(url)) continue;
                const label = (a.innerText || a.getAttribute('title') || '').trim();
                const comb = `${label} ${url}`.toLowerCase();
                if (!/\.pdf(\?|$)|voucher|contrat|recibo|comprovante|bilhete|e-?ticket|confirma|ap[oó]lice|boleto|documento/i.test(comb)) continue;
                seenDoc.add(url);
                const categoria = /contrat|termo/.test(comb)
                  ? 'signed_contract'
                  : /voucher.*hotel|hosped/.test(comb)
                    ? 'hotel_voucher'
                    : /e-?ticket|bilhete|a[eé]reo|passagem/.test(comb)
                      ? 'flight_eticket'
                      : /transfer|traslado/.test(comb)
                        ? 'transfer_voucher'
                        : /seguro|ap[oó]lice/.test(comb)
                          ? 'insurance_policy'
                          : /recibo|comprovante|nota/.test(comb)
                            ? 'payment_receipt'
                            : 'operator_confirmation';
                documentos.push({ categoria, titulo: (label || 'Documento da Reserva').slice(0, 180), url });
              }
            }
          };

          snapshotDom();
          if (rootEl && rootEl !== document.body) {
            const subTabs = Array.from(rootEl.querySelectorAll('.ui-tabs-nav li a, .nav-tabs a, [role="tab"]')).filter((t) =>
              /passageir|h[oó]sped|servi[çc]|voo|a[eé]reo|hotel|financeir|pagament|boleto|fatura|document|contrat|voucher|anexo|recibo/i.test(t.innerText || ''),
            );
            for (const st of subTabs) {
              try {
                st.click();
                await waitLocal(450);
                snapshotDom();
              } catch { /* ignore */ }
            }
          }

          const bodyText = textChunks.join('\n');
          const getVal = (regex) => {
            const m = bodyText.match(regex);
            return m ? m[1].trim() : '';
          };

          const status = getVal(/Status[:\s]+([^\n\r]+)/i) || getVal(/Tipo\/Status[:\s]+([^\n\r]+)/i) || 'Confirmada';
          const criacao = getVal(/Cria[cç][aã]o[:\s]+([^\n\r]+)/i);
          const checkIn = getVal(/(?:Check-?in|Entrada|Embarque)[:\s]+(\d{2}\/\d{2}\/\d{4})/i);
          const checkOut = getVal(/(?:Check-?out|Sa[íi]da|Desembarque|Retorno)[:\s]+(\d{2}\/\d{2}\/\d{4})/i);
          const localizador = getVal(/(?:Localizador|PNR)[:\s]+([A-Z0-9-]{4,20})/i) || targetId;
          const valorTotal = getVal(/Total da compra[:\s]*R\$\s*([0-9.,]+)/i) || getVal(/Total Geral[:\s]*R\$\s*([0-9.,]+)/i) || getVal(/Total[:\s]*R\$\s*([0-9.,]+)/i) || '0,00';
          const taxas = getVal(/Taxas?[:\s]*R\$\s*([0-9.,]+)/i) || '0,00';
          const impostos = getVal(/Impostos?[:\s]*R\$\s*([0-9.,]+)/i) || '0,00';
          const comissao = getVal(/Comiss[aã]o(?:\s+Ag[eê]ncia)?[:\s]*R\$\s*([0-9.,]+)/i) || '0,00';
          const contato = getVal(/(?:Contato|Solicitante|Pagador|Cliente)[:\s]+([^\n\r]+)/i);
          const email = getVal(/E-?mail[:\s]+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
          const telefone = getVal(/(?:Telefone|Celular|WhatsApp|Fone)[:\s]+([0-9()\s+-]{8,22})/i);
          const hotel = getVal(/Hotel[:\s]+([^\n\r]+)/i) || getVal(/Servi[çc]o[:\s]+([^\n\r]+)/i) || getVal(/Destino[:\s]+([^\n\r]+)/i);
          const destino = getVal(/Destino[:\s]+([^\n\r]+)/i) || hotel;
          const formaPagto = getVal(/Forma de Pagamento[:\s]+([^\n\r]+)/i) || getVal(/Pagamento[:\s]+([^\n\r]+)/i) || 'Faturado / Operadora';
          const parcelamento = getVal(/Parcelamento[:\s]+([^\n\r]+)/i) || '1x';
          const acomodacao = getVal(/Acomoda[cç][aã]o[:\s]+([^\n\r]+)/i) || getVal(/Apartamento[:\s]+([^\n\r]+)/i) || getVal(/Quarto[:\s]+([^\n\r]+)/i) || 'Standard';
          const regimeAlimentar = getVal(/Regime(?:\s+Alimentar)?[:\s]+([^\n\r]+)/i) || '';
          const vendedor = getVal(/(?:Atendente|Vendedor|Consultor)[:\s]+([^\n\r]+)/i) || '';
          const unidade = getVal(/(?:Unidade|Filial)[:\s]+([^\n\r]+)/i) || '';
          const observacoes = getVal(/Observa[çc][õo]es?[:\s]+([^\n\r]{3,300})/i) || '';
          const emergencia24h = getVal(/(?:Emerg[êe]ncia|Plant[aã]o\s*24h)[:\s]+([0-9()+\s-]{8,25})/i) || '';
          const regrasCancelamento = getVal(/(?:Pol[íi]tica\s+de\s+Cancelamento|Cancelamento|Multa)[:\s]+([^\n\r]{5,350})/i) || '';

          let statusPagto = 'Aprovado';
          if (/negad|recusad|cancelad/i.test(bodyText)) statusPagto = 'Negado';
          else if (/pendente|aguardando/i.test(bodyText)) statusPagto = 'Pendente';
          else if (/liquidado|pago|quitado/i.test(bodyText)) statusPagto = 'Liquidado';

          let bancoEmissor = 'Operadora Direto';
          if (/itau|itaú/i.test(bodyText)) bancoEmissor = 'Itaú Unibanco';
          else if (/santander/i.test(bodyText)) bancoEmissor = 'Santander';
          else if (/bradesco/i.test(bodyText)) bancoEmissor = 'Bradesco';
          else if (/banco do brasil|\bbb\b/i.test(bodyText)) bancoEmissor = 'Banco do Brasil';
          else if (/caixa/i.test(bodyText)) bancoEmissor = 'Caixa Econômica';

          let scoreConfianca = 75;
          const isBoleto = /boleto|faturad/i.test(formaPagto) || /boleto/i.test(bodyText);
          if (isBoleto && statusPagto !== 'Negado') scoreConfianca = 95;
          else if (statusPagto === 'Negado') scoreConfianca = 20;
          else if (/cart[aã]o/i.test(formaPagto)) scoreConfianca = 80;

          // Fallback textual segmentado por passageiro
          const paxRegex = /([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.-]{3,55})\s+(ADT|CHD|INF)\s+(\d{2}\/\d{2}\/\d{4})/gi;
          const pMatches = [];
          let pm;
          while ((pm = paxRegex.exec(bodyText)) !== null) pMatches.push({ idx: pm.index, raw: pm });
          for (let i = 0; i < pMatches.length; i++) {
            const cur = pMatches[i];
            const nextIdx = i + 1 < pMatches.length ? pMatches[i + 1].idx : cur.idx + 240;
            const sub = bodyText.substring(cur.idx, Math.min(nextIdx, cur.idx + 240));
            upsertPax({
              name: cur.raw[1].trim(),
              type: cur.raw[2].toUpperCase(),
              birthDate: cur.raw[3],
              cpf: sub.match(/CPF[:\s]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{11})/i)?.[1] || '',
              rg: sub.match(/RG[:\s]*([A-Z0-9.-]{5,18})/i)?.[1] || '',
              passaporte: sub.match(/Passaporte[:\s]*([A-Z]{1,3}\d{5,9})/i)?.[1] || '',
              titular: i === 0,
            });
          }

          const passengers = Array.from(paxMap.values());
          if (passengers.length === 0 && contato) {
            passengers.push({ name: contato, type: 'ADT', birthDate: '', cpf: '', titular: true });
          }

          const voos = [];
          const flRx = /\b([A-Z]{2}\s?\d{3,4}|LATAM|GOL|AZUL|COPA|AMERICAN|IBERIA|TAP)\b[^\n\r]{0,90}\b([A-Z]{3})\s*(?:[-–>\/]|para)\s*([A-Z]{3})\b[^\n\r]{0,80}/gi;
          let fm;
          while ((fm = flRx.exec(bodyText)) !== null) {
            voos.push({ companhia: fm[1].trim(), origem: fm[2], destino: fm[3], data: checkIn || '', localizador, resumo: fm[0].trim().slice(0, 180) });
          }

          const hoteis = hotel ? [{ nome: hotel, destino, checkIn, checkOut, acomodacao, regime: regimeAlimentar, confirmacao: localizador }] : [];

          return {
            id: targetId,
            operatorSlug,
            status,
            criacao,
            checkIn,
            checkOut,
            localizador,
            valorTotal,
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
            passengers,
            voos,
            hoteis,
            transfers: [],
            passeios: [],
            seguros: [],
            boletos: boletos.map((b, i) => ({
              ...b,
              numeroParcela: b.numeroParcela || i + 1,
              totalParcelas: Math.max(boletos.length, b.totalParcelas || 0),
              bancoEmissor,
            })),
            documentos: documentos.map((d) => ({ ...d, codigoConfirmacao: localizador })),
          };
        }, resId);

        console.log(`   Status: ${detail.status} (${detail.operatorSlug}) | Total: R$ ${detail.valorTotal} | Comissao: R$ ${detail.comissao}`);
        console.log(`   Pagamento: ${detail.formaPagto} (${detail.statusPagto}) | Score: ${detail.scoreConfianca}/100 | Boletos: ${detail.boletos.length} | Docs: ${detail.documentos.length}`);
        console.log(`   Contato: ${detail.contato || 'N/D'} | Tel: ${detail.telefone || 'N/D'} | Email: ${detail.email || 'N/D'}`);
        console.log(`   Passageiros encontrados: ${detail.passengers.length}`);

        const paxList = detail.passengers.length > 0
          ? detail.passengers
          : [{ name: detail.contato || 'Titular', cpf: '', rg: '', passaporte: '', email: '', telefone: '', birthDate: '', age: '', type: 'ADT', titular: true }];

        const csvRows = paxList.map((p) => [
          resId,
          detail.status,
          detail.criacao,
          detail.checkIn,
          detail.checkOut,
          detail.operatorSlug,
          detail.contato,
          detail.email,
          detail.telefone,
          p.name,
          p.cpf,
          p.rg || '',
          p.passaporte || '',
          p.email || '',
          p.telefone || '',
          p.birthDate,
          p.age || '',
          p.type,
          p.titular ? 'SIM' : 'NAO',
          detail.hotel,
          detail.acomodacao,
          detail.regimeAlimentar || '',
          detail.localizador,
          detail.vendedor || '',
          detail.unidade || '',
          detail.valorTotal,
          detail.taxas,
          detail.impostos,
          detail.formaPagto,
          detail.statusPagto,
          detail.scoreConfianca,
          detail.bancoEmissor,
          detail.parcelamento,
          detail.comissao,
          detail.boletos.length,
          detail.documentos.length,
        ]);

        appendToCsv(csvRows);
        appendToJson(detail);
        writeTripFolderArtifacts(detail);
        if (serverArg && tokenArg) {
          await pushReservationToCloud(serverArg, tokenArg, detail);
        }

        processedSet.add(resId);
        saveProgress({ processedIds: Array.from(processedSet) });
        processedCount++;

        console.log(`[Gravado com Sucesso] Total gravado: ${processedSet.size} reservas`);

        await page.evaluate((targetId) => {
          const tabs = Array.from(document.querySelectorAll('.ui-tabs-nav li, .nav-tabs li, [role="tab"]'));
          for (const tab of tabs) {
            if (tab.innerText.includes(targetId)) {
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
            if (tab.innerText.includes('Buscar') || tab.innerText.includes('Pesquisar') || tab.innerText.includes('Reservas')) {
              tab.click();
              return;
            }
          }
        }, resId);

        const delayNext = getHumanRandomDelay();
        console.log(`Aguardando ritmo humano (${(delayNext / 1000).toFixed(1)}s)...`);
        await page.waitForTimeout(delayNext);
      } catch (err) {
        console.error(`Erro ao processar reserva ${resId}:`, err.message);
        recordExtractionError(resId, err.message);
      }
    }

    // Se ainda precisa de mais reservas, avança para a próxima página do PrimeFaces
    if (processedCount < maxItems) {
      const hasNext = await page.evaluate(() => {
        const nextBtn = document.querySelector('.ui-paginator-next:not(.ui-state-disabled), [aria-label="Next Page"]:not([disabled])');
        if (nextBtn) {
          nextBtn.click();
          return true;
        }
        return false;
      });

      if (hasNext) {
        pageNumber++;
        console.log(`➡️ Avançando para página ${pageNumber} do portal...`);
        await page.waitForTimeout(3000);
      } else {
        console.log('🏁 Todas as páginas foram concluídas com sucesso.');
        hasMorePages = false;
      }
    }
  }

  console.log('\n================================================================');
  console.log('🎉 PROCESSO CONCLUÍDO COM SUCESSO!');
  console.log(`📊 Reservas mineradas nesta sessão: ${processedCount}`);
  console.log(`📁 Pasta com os arquivos: ${OUTPUT_DIR}`);
  console.log(`📄 CSV Oficial gerado: ${CSV_FILE}`);
  console.log(`📋 JSON Oficial gerado: ${JSON_FILE}`);
  console.log('================================================================\n');

  // Abre a pasta no Windows Explorer automaticamente para o usuário
  openFolderInExplorer();

  await askQuestion('Pressione [ENTER] para fechar o navegador...');
  await browser.close();
}

run().catch((err) => {
  console.error('Falha crítica no extrator:', err);
  process.exit(1);
});
