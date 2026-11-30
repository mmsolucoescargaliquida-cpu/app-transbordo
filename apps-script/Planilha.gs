/**
 * Leitura e gravação da planilha do processo (aba "Estufagem" + "Relação de Tanks").
 * As colunas são achadas pelo NOME do cabeçalho (os layouts variam por cliente).
 * PESO BALANÇA é ignorada em todas as planilhas.
 *
 * Layout de hoje (um bloco por container):
 *   linha do container : DATA | PLACA | NF | PESO NF | USINA | CONTAINER | ... | LACRES | FLEXITANK | TARA | TARA REAL | P.LIQUIDO | | | SALDO
 *   linhas de carreta  : DATA | PLACA | NF | PESO NF | USINA | (vazio)   | ... | P.LIQUIDO | | | SALDO
 *   linha de resumo    : P.BRUTO | P.TOTAL
 */

const COLS = {
  DATA:        k => k === 'DATA',
  PLACA:       k => k.indexOf('PLACA') === 0,
  NF:          k => k === 'NOTAFISCAL' || k === 'NF',
  PESONF:      k => k.indexOf('PESOTOTALDANOTA') === 0 || k === 'PESONF',
  USINA:       k => k === 'USINA',
  PRODUTO:     k => k === 'PRODUTO',
  CONTAINER:   k => k === 'CONTAINER' || k === 'CONTEINER',
  DATARETIRADA:k => k === 'DATARETIRADA',
  LACRES:      k => k.indexOf('LACRE') === 0,
  FLEXITANK:   k => k === 'FLEXITANK',
  TARAFLEXI:   k => k === 'TARAFLEXI',
  TARA:        k => k === 'TARA',
  TARAREAL:    k => k === 'TARAREAL',
  PLIQUIDO:    k => k === 'PLIQUIDO' || k === 'PESOLIQUIDO',
  PBRUTO:      k => k === 'PBRUTO' || k === 'PESOBRUTO',
  PTOTAL:      k => k === 'PTOTAL' || k === 'PESOTOTAL',
  SALDO:       k => k.indexOf('SALDO') === 0,
  PROXLOTE:    k => k.indexOf('PROXIMOLOTE') === 0
};

function abaEstufagem_(ss) {
  const shs = ss.getSheets();
  for (const s of shs) if (chaveTexto_(s.getName()).indexOf('ESTUFAGEM') >= 0) return s;
  for (const s of shs) { // aba com cabeçalho CONTAINER + P.LIQUIDO
    const v = s.getRange(1, 1, Math.min(15, s.getMaxRows()), Math.min(30, s.getMaxColumns())).getValues();
    if (acharCabecalho_(v) >= 0) return s;
  }
  return shs[0];
}

function acharCabecalho_(vals) {
  for (let r = 0; r < Math.min(vals.length, 25); r++) {
    const ks = vals[r].map(chaveTexto_);
    if (ks.indexOf('CONTAINER') >= 0 && ks.some(k => k === 'PLIQUIDO' || k === 'PESOLIQUIDO')) return r;
  }
  return -1;
}

function mapaColunas_(linhaCab) {
  const m = {};
  linhaCab.forEach((v, i) => {
    const k = chaveTexto_(v);
    if (!k) return;
    if (k === 'PESOBALANCA') { if (m.PESOBAL === undefined) m.PESOBAL = i; return; } // na Lwart guarda o produto (LW100)
    for (const nome in COLS) if (m[nome] === undefined && COLS[nome](k)) { m[nome] = i; break; }
  });
  return m;
}

function vazio_(v) { return v === '' || v === null || v === undefined; }
function letra_(i) { let s = '', n = i + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }

/** Cabeçalho do processo (NAVIO, BOOKING, QUANTIDADE CTN, STATUS, DATA RETIRADA, cliente). */
function lerCabecalho_(vals, linhaCab) {
  const out = {};
  const rotulos = { NAVIO: 'navio', BOOKING: 'booking', QUANTIDADECTN: 'qtd', DATARETIRADA: 'dataRetirada', DEADLINE: 'deadline', CLIENTE: 'cliente' };
  const ehRotulo = v => { const k = chaveTexto_(v); return !!rotulos[k] || k.indexOf('STATUS') === 0 || k === 'ESTUFAGEM'; };
  for (let r = 0; r < linhaCab; r++) {
    const row = vals[r];
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      if (vazio_(v)) continue;
      const k = chaveTexto_(v);
      if (k.indexOf('STATUS') === 0) { out.status = String(v).split(':').slice(1).join(':').trim(); continue; }
      const campo = rotulos[k];
      if (!campo) { if (c > 0 && r === 0 && !out.agente && !ehRotulo(v) && chaveTexto_(row[c - 1]) === 'ESTUFAGEM') out.agente = String(v).trim(); continue; }
      let val = '';
      for (let d = 1; d <= 3 && c + d < row.length; d++) { if (!vazio_(row[c + d])) { if (!ehRotulo(row[c + d])) val = row[c + d]; break; } }
      if (vazio_(val) && r + 1 < linhaCab && !vazio_(vals[r + 1][c]) && !ehRotulo(vals[r + 1][c])) val = vals[r + 1][c];
      out[campo] = campo === 'dataRetirada' || campo === 'deadline' ? data_(val) : (campo === 'qtd' ? num_(val) : String(val).trim());
    }
  }
  return out;
}

/**
 * Divide a aba em blocos de container.
 * forms (opcional) = getFormulas(), para reconhecer linhas de resumo com fórmula.
 */
function lerEstufagem_(vals, forms) {
  const linhaCab = acharCabecalho_(vals);
  if (linhaCab < 0) return { erro: 'Cabeçalho da Estufagem não encontrado (CONTAINER / P.LIQUIDO).' };
  const col = mapaColunas_(vals[linhaCab]);
  const cel = (r, nome) => col[nome] === undefined ? '' : vals[r][col[nome]];
  const temFormula = (r, nome) => forms && col[nome] !== undefined && !!forms[r][col[nome]];
  const blocos = [], livres = [];
  let fim = vals.length, cur = null;
  for (let r = linhaCab + 1; r < vals.length; r++) {
    const textoLinha = vals[r].map(chaveTexto_).join(' ');
    if (/RELACAODETANKS|LEGENDA/.test(textoLinha)) { fim = r; break; }
    const cont = String(cel(r, 'CONTAINER') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const temCarga = ['PLACA', 'NF', 'PLIQUIDO', 'DATA'].some(n => !vazio_(cel(r, n)));
    const temResumo = ['PBRUTO', 'PTOTAL'].some(n => !vazio_(cel(r, n)) || temFormula(r, n));
    if (cont) {
      cur = { container: cont, linha: r, extras: [], resumo: null };
      blocos.push(cur);
    } else if (temCarga) {
      if (cur && cur.resumo === null) cur.extras.push(r);
      else blocos.push(cur = { container: '', linha: r, extras: [], resumo: null, orfao: true });
    } else if (temResumo && cur && cur.resumo === null) {
      cur.resumo = r; cur = null;
    } else {
      livres.push(r);
      if (!temResumo) cur = cur && cur.resumo === null ? cur : null;
    }
  }
  return { linhaCab, col, blocos, livres: livres.filter(r => r < fim), fim, cab: lerCabecalho_(vals, linhaCab) };
}

/** Transforma um bloco da planilha em registro de container do app. */
/** Sem coluna PRODUTO, a coluna "PESO BALANÇA" guarda o produto (Lwart: LW100). Número ali é peso, não produto. */
function produtoPesoBal_(est, v) {
  if (est.col.PRODUTO !== undefined || vazio_(v)) return '';
  return /[A-Za-z]/.test(String(v)) ? String(v).trim() : '';
}

function blocoParaRegistro_(vals, est, b, ref) {
  const cel = (r, n) => est.col[n] === undefined ? '' : vals[r][est.col[n]];
  const linhas = [b.linha].concat(b.extras);
  const carretas = [];
  linhas.forEach((r, i) => {
    const temCarga = ['PLACA', 'NF', 'PLIQUIDO'].some(n => !vazio_(cel(r, n)));
    if (!temCarga) return;
    carretas.push({
      id: 'imp-' + (r + 1), linhaPlanilha: r + 1, ordem: r,
      data: data_(cel(r, 'DATA'), ref), placa: placa_(cel(r, 'PLACA')), nf: nf_(cel(r, 'NF')),
      pesoNf: num_(cel(r, 'PESONF')), usina: String(cel(r, 'USINA') || '').trim(), produto: String(cel(r, 'PRODUTO') || produtoPesoBal_(est, cel(r, 'PESOBAL')) || '').trim(),
      liquido: num_(cel(r, 'PLIQUIDO')), saldoPlanilha: num_(cel(r, 'SALDO'))
    });
  });
  // lacres às vezes são digitados na linha de outra carreta do mesmo container
  const lacresTxt = linhas.map(r => String(cel(r, 'LACRES') || '')).filter(Boolean).join('/');
  return {
    container: b.container,
    flexitank: String(cel(b.linha, 'FLEXITANK') || '').trim(),
    taraFlexi: num_(cel(b.linha, 'TARAFLEXI')),
    tara: num_(cel(b.linha, 'TARA')),
    taraReal: num_(cel(b.linha, 'TARAREAL')),
    dataRetirada: data_(cel(b.linha, 'DATARETIRADA'), ref),
    lacres: lacresTxt.split(/[\/;,\n]+/).map(s => s.trim()).filter(Boolean),
    carretas,
    brutoPlanilha: b.resumo !== null ? num_(cel(b.resumo, 'PBRUTO')) : null,
    totalPlanilha: b.resumo !== null ? num_(cel(b.resumo, 'PTOTAL')) : null
  };
}

/** Relação de Tanks: pode estar em aba própria ou embaixo da Estufagem. */
function lerRelacao_(ss) {
  const out = { produto: '', tanks: [] };
  const shs = ss.getSheets();
  const ordem = shs.filter(s => chaveTexto_(s.getName()).indexOf('RELACAO') >= 0).concat(shs);
  for (const s of ordem) {
    const vals = s.getDataRange().getValues();
    let ini = -1;
    for (let r = 0; r < vals.length; r++) if (vals[r].map(chaveTexto_).join(' ').indexOf('RELACAODETANKS') >= 0) { ini = r; break; }
    // relação sem o título "Relação de Tanks" (ex.: título = nome do processo, logo abaixo "TIPO DE PRODUTO: LW100")
    if (ini < 0) for (let r = 0; r < vals.length; r++) if (vals[r].map(chaveTexto_).join(' ').indexOf('TIPODEPRODUTO') >= 0) { ini = r; break; }
    if (ini < 0) continue;
    let cab = null;
    for (let r = ini; r < vals.length; r++) {
      const linha = vals[r].map(v => String(v));
      const txt = linha.join(' ');
      const mp = txt.match(/TIPO DE PRODUTO:[ \t]*([^\n,]*?)(?:[ \t]{2,}|\n|,|$)/i);
      if (mp && !out.produto && mp[1].trim() && !/UNIDADES/i.test(mp[1])) out.produto = mp[1].trim().slice(0, 60);
      const ks = vals[r].map(chaveTexto_);
      if (!cab && ks.some(k => k.indexOf('DATACHEGADA') === 0 || k.indexOf('LOCALRETIRADA') === 0)) {
        cab = {};
        ks.forEach((k, i) => {
          if (k.indexOf('DATAPREV') === 0) cab.prev = i;
          else if (k.indexOf('DATACHEGADA') === 0) cab.chegada = i;
          else if (k.indexOf('LOCALRETIRADA') === 0) cab.local = i;
          else if (k.indexOf('DDL') === 0) cab.ddl = i;
          else if (k.indexOf('DATADEEMBARQUE') === 0) cab.embarque = i;
        });
        continue;
      }
      if (/^LEGENDA/.test(ks[0] || '')) break;
      const c = String(vals[r][0] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (/^[A-Z]{4}\d{7}$/.test(c) && !out.tanks.some(t => t.container === c)) { // unidade repetida na relação: conta uma vez
        const g = i => (cab && cab[i] !== undefined ? vals[r][cab[i]] : '');
        out.tanks.push({ container: c, prevRetirada: data_(g('prev')), chegada: data_(g('chegada')), local: String(g('local') || ''), ddl: String(g('ddl') || '') });
      }
    }
    return out;
  }
  return out;
}

/** Abre a planilha para LEITURA. .xlsx vira uma cópia temporária convertida (o original não é tocado). */
function abrirParaLeitura_(planilha) {
  if (planilha.tipo === 'gsheet') return { ss: SpreadsheetApp.openById(planilha.id), temp: null };
  const tmp = Drive.Files.copy({ name: '[temp app] ' + planilha.nome, mimeType: MimeType.GOOGLE_SHEETS, parents: [PASTA_APP_ID] }, planilha.id);
  return { ss: SpreadsheetApp.openById(tmp.id), temp: tmp.id };
}
function fecharLeitura_(h) { if (h && h.temp) try { DriveApp.getFileById(h.temp).setTrashed(true); } catch (e) {} }

/**
 * Converte o .xlsx do processo em Planilha Google (mesmo nome, sem .xlsx), na mesma pasta.
 * O .xlsx original vai para a subpasta "_xlsx original" (não é apagado).
 */
function converterPlanilha_(processoId) {
  const pasta = DriveApp.getFolderById(processoId);
  const p = planilhaDoProcesso_(pasta);
  if (!p) throw new Error('Processo sem planilha');
  if (p.tipo === 'gsheet') return p;
  const nome = p.nome.replace(/\.xlsx$/i, '').trim();
  const novo = Drive.Files.copy({ name: nome, mimeType: MimeType.GOOGLE_SHEETS, parents: [processoId] }, p.id);
  const it = pasta.getFoldersByName('_xlsx original');
  const arq = it.hasNext() ? it.next() : pasta.createFolder('_xlsx original');
  DriveApp.getFileById(p.id).moveTo(arq);
  return { id: novo.id, nome, tipo: 'gsheet' };
}

/** Grava (ou regrava) o bloco do container na aba Estufagem. rec já vem calculado. */
function gravarContainerNaPlanilha_(planilhaId, rec) {
  const ss = SpreadsheetApp.openById(planilhaId);
  const sh = abaEstufagem_(ss);
  let vals = sh.getDataRange().getValues();
  let forms = sh.getDataRange().getFormulas();
  let est = lerEstufagem_(vals, forms);
  if (est.erro) throw new Error(est.erro);
  const col = est.col;
  const carretas = rec.carretas.length ? rec.carretas : [{}];
  const precisa = carretas.length;

  let b = est.blocos.filter(x => x.container === rec.container)[0];
  if (!b) {
    // primeiro bloco pré-lançado sem container, senão primeira linha livre depois do último bloco
    const ultimo = est.blocos.reduce((m, x) => Math.max(m, x.resumo !== null ? x.resumo : Math.max.apply(null, [x.linha].concat(x.extras))), est.linhaCab);
    const livre = est.livres.filter(r => r > ultimo)[0];
    let r = livre !== undefined ? livre : est.fim;
    if (r >= est.fim) { sh.insertRowsBefore(est.fim + 1, precisa + 1); r = est.fim; }
    b = { container: rec.container, linha: r, extras: [], resumo: null, novo: true };
    for (let i = 1; i < precisa; i++) b.extras.push(r + i);
    const proxima = r + precisa;
    b.resumo = proxima;
    // garante que as linhas usadas estejam livres (senão insere)
    const usadas = [r].concat(b.extras, [b.resumo]);
    const ocupada = usadas.some(x => x < vals.length && x !== r && est.blocos.some(y => y.linha === x || y.extras.indexOf(x) >= 0 || y.resumo === x));
    if (ocupada) { sh.insertRowsBefore(r + 1, precisa + 1); }
  } else {
    const existentes = 1 + b.extras.length;
    const ultimaCarga = existentes > 1 ? b.extras[b.extras.length - 1] : b.linha;
    // usa primeiro as linhas vazias que o modelo já deixa dentro do bloco (antes do resumo)
    while (precisa > 1 + b.extras.length && b.resumo !== null) {
      const ult = b.extras.length ? b.extras[b.extras.length - 1] : b.linha;
      if (ult + 1 < b.resumo && est.livres.indexOf(ult + 1) >= 0) b.extras.push(ult + 1); else break;
    }
    if (precisa > 1 + b.extras.length) {
      const existentes = 1 + b.extras.length;
      const ultimaCarga = existentes > 1 ? b.extras[b.extras.length - 1] : b.linha;
      const add = precisa - existentes;
      sh.insertRowsAfter(ultimaCarga + 1, add); // +1: índice 0 → linha 1
      for (let i = 0; i < add; i++) b.extras.push(ultimaCarga + 1 + i);
      if (b.resumo !== null) b.resumo += add;
    } else if (precisa < existentes) {
      b.extras.slice(precisa - 1).forEach(r => limparCarga_(sh, col, r));
      b.extras = b.extras.slice(0, precisa - 1);
    }
    if (b.resumo === null) {
      const depois = (b.extras.length ? b.extras[b.extras.length - 1] : b.linha) + 1;
      const livre = est.livres.indexOf(depois) >= 0;
      if (!livre) sh.insertRowsAfter(depois, 1);
      b.resumo = depois;
    }
  }

  const linhas = [b.linha].concat(b.extras);
  const put = (r, nome, v, fmt) => {
    if (col[nome] === undefined) return;
    const c = sh.getRange(r + 1, col[nome] + 1);
    c.setValue(v === null || v === undefined ? '' : v);
    if (fmt) c.setNumberFormat(fmt);
  };
  const dataReal = s => { const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12) : (s || ''); }; // meio-dia: não "volta" 1 dia em planilha com outro fuso

  carretas.forEach((c, i) => {
    const r = linhas[i];
    put(r, 'DATA', dataReal(c.data), 'dd/MM/yyyy');
    put(r, 'PLACA', c.placa || '');
    put(r, 'NF', c.nf ? (isNaN(Number(c.nf)) ? c.nf : Number(c.nf)) : '');
    put(r, 'PESONF', c.pesoNf);
    put(r, 'USINA', c.usina || '');
    put(r, 'PRODUTO', c.produto || '');
    if (col.PRODUTO === undefined && col.PESOBAL !== undefined && c.produto) put(r, 'PESOBAL', c.produto); // Lwart
    put(r, 'PLIQUIDO', c.liquido);
    put(r, 'SALDO', c.saldo);
    put(r, 'PBRUTO', ''); put(r, 'PTOTAL', '');
    if (i > 0) put(r, 'CONTAINER', '');
  });
  const r0 = b.linha;
  put(r0, 'CONTAINER', rec.container);
  if (rec.dataRetirada) put(r0, 'DATARETIRADA', dataReal(rec.dataRetirada), 'dd/MM/yyyy');
  put(r0, 'LACRES', (rec.lacres || []).join('/'));
  if (rec.flexitank) put(r0, 'FLEXITANK', rec.flexitank);
  if (rec.taraFlexi) put(r0, 'TARAFLEXI', rec.taraFlexi);
  put(r0, 'TARA', rec.tara);
  put(r0, 'TARAREAL', rec.taraReal);

  // resumo com fórmula (mantém o comportamento da planilha) — o valor bate com a conta do app
  const L = n => letra_(col[n]);
  const ini = linhas[0] + 1, fim = linhas[linhas.length - 1] + 1, s = b.resumo + 1;
  if (col.PBRUTO !== undefined) sh.getRange(s, col.PBRUTO + 1).setFormula('=SUM(' + L('PLIQUIDO') + ini + ':' + L('PLIQUIDO') + fim + ')');
  if (col.PTOTAL !== undefined) {
    if (col.PBRUTO !== undefined && col.TARAREAL !== undefined) sh.getRange(s, col.PTOTAL + 1).setFormula('=' + L('PBRUTO') + s + '+' + L('TARAREAL') + ini);
    else sh.getRange(s, col.PTOTAL + 1).setValue(rec.calc.total);
  }
  if (col.CONTAINER !== undefined) {
    sh.getRange(r0 + 1, col.CONTAINER + 1).setNote('App Transbordo — ' + (rec.operador || '') + ' — ' + fmtData_(new Date(), 'dd/MM/yyyy HH:mm') + ' — ' + rec.status);
  }
  SpreadsheetApp.flush();
  return { linha: r0 + 1 };
}

function limparCarga_(sh, col, r) {
  ['DATA', 'PLACA', 'NF', 'PESONF', 'USINA', 'PRODUTO', 'PLIQUIDO', 'SALDO'].forEach(n => {
    if (col[n] !== undefined) sh.getRange(r + 1, col[n] + 1).setValue('');
  });
}

/**
 * Grava no próprio .xlsx (mesmo arquivo, mesmo ID e nome), para a automação dos tickets e o
 * Controle de vazios continuarem lendo o .xlsx: converte uma cópia temporária, grava, exporta
 * de volta para .xlsx e substitui o conteúdo do arquivo original.
 */
function gravarContainerNoXlsx_(xlsxId, rec) {
  let tmpId = null;
  try {
    const nome = DriveApp.getFileById(xlsxId).getName();
    tmpId = Drive.Files.copy({ name: '[temp app] ' + nome, mimeType: MimeType.GOOGLE_SHEETS, parents: [PASTA_APP_ID] }, xlsxId).id;
    const res = gravarContainerNaPlanilha_(tmpId, rec);
    const blob = exportarXlsx_(tmpId, nome);
    Drive.Files.update({}, xlsxId, blob);
    return res;
  } finally {
    if (tmpId) try { DriveApp.getFileById(tmpId).setTrashed(true); } catch (e) {}
  }
}

function exportarXlsx_(gsId, nome) {
  const url = 'https://www.googleapis.com/drive/v3/files/' + gsId + '/export?mimeType=' + encodeURIComponent(MIME_XLSX);
  const resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) throw new Error('exportação .xlsx falhou (' + resp.getResponseCode() + ')');
  return resp.getBlob().setContentType(MIME_XLSX).setName(nome);
}

/** Rodar 1x no editor para autorizar o download/exportação (.xlsx). */
function autorizarXlsx() { UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }); Logger.log('ok, autorizado'); }

/** Grava na planilha do cliente? GRAVAR_PLANILHA = SIM (todos) ou GRAVAR_PROCESSOS = lista (nº/booking ou ID da pasta) separada por vírgula. */
function gravarNesteProcesso_(processoId) {
  if (String(config_('GRAVAR_PLANILHA', 'NAO')).toUpperCase() === 'SIM') return true;
  const lista = String(config_('GRAVAR_PROCESSOS', '') || '').split(/[,;\n]+/).map(s => normaliza_(s)).filter(Boolean);
  if (!lista.length) return false;
  if (lista.indexOf(normaliza_(processoId)) >= 0) return true;
  const nome = normaliza_(DriveApp.getFolderById(processoId).getName());
  return lista.some(t => nome.indexOf(t) >= 0);
}
