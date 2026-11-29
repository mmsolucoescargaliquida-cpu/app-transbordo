/**
 * Planilha central "Base Transbordo": guarda o que cruza processos
 * (containers do app, saldos de NF, estatísticas, divergências, log).
 * As planilhas de processo continuam sendo a fonte oficial da equipe.
 */

const ABAS = {
  Config:        ['chave', 'valor', 'obs'],
  Operadores:    ['nome', 'ativo', 'criado'],
  Processos:     ['processoId', 'cliente', 'nome', 'planilhaId', 'planilhaTipo', 'qtd', 'produto', 'status', 'atualizado', 'json'],
  Containers:    ['chave', 'processoId', 'cliente', 'container', 'tipo', 'status', 'bruto', 'operador', 'atualizado', 'json'],
  NFs:           ['cliente', 'nf', 'pesoTotal', 'saldo', 'status', 'atualizado', 'obs', 'consumidoFora'],
  Quebras:       ['quando', 'cliente', 'processo', 'container', 'nf', 'pesoTotal', 'faltou_kg', 'operador'],
  Sobras:        ['quando', 'cliente', 'processo', 'container', 'nf', 'pesoTotal', 'sobrou_kg', 'operador', 'alertado'],
  Aprovacoes:    ['quando', 'cliente', 'processo', 'container', 'resposta', 'bruto', 'media_lacrados', 'diferenca', 'operador'],
  Estatisticas:  ['data', 'cliente', 'processo', 'container', 'operador', 'inicio', 'conclusao', 'intervalo_processo_min', 'intervalo_dia_min'],
  Divergencias:  ['quando', 'origem', 'cliente', 'processo', 'container', 'nf', 'campo', 'planilha', 'calculado', 'obs'],
  'Importação':  ['quando', 'cliente', 'processo', 'planilha', 'qtd', 'lacrados', 'em_andamento', 'containers', 'parciais', 'pend_lacre', 'aguard_aprov', 'vazios', 'fotos', 'obs'],
  'Relatório':   ['quando', 'tipo', 'cliente', 'processo', 'container', 'nf', 'detalhe'],
  Log:           ['quando', 'operador', 'acao', 'processo', 'container', 'detalhes']
};

let _base = null;
function base_() { return _base || (_base = SpreadsheetApp.openById(BASE_ID)); }

function aba_(nome) {
  const ss = base_();
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    const cab = ABAS[nome];
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#1d1d1d').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Cria todas as abas e a configuração inicial. Rodar uma vez pelo editor. */
function configurarBase() {
  Object.keys(ABAS).forEach(aba_);
  const ss = base_();
  const s1 = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
  const cfg = aba_('Config');
  if (cfg.getLastRow() < 2) {
    const adm = String(Math.floor(100000 + Math.random() * 900000));
    const eq = String(Math.floor(1000 + Math.random() * 9000));
    cfg.getRange(2, 1, 4, 3).setValues([
      ['PIN_EQUIPE', eq,'PIN que a equipe digita para entrar'],
      ['PIN_ADMIN', adm, 'PIN das telas de gestor'],
      ['GRAVAR_PLANILHA', 'SIM', 'SIM = grava na aba Estufagem do processo. NAO = só guarda na base (teste).'],
      ['DENSIDADE_PADRAO', '0.93', 'Densidade (kg/L) para avisos de peso, se o processo não informar']
    ]);
  }
  return 'Base pronta';
}

function config_(chave, padrao) {
  const v = linhas_('Config').filter(r => r.chave === chave)[0];
  return v && v.valor !== '' ? String(v.valor) : padrao;
}

/** Lê a aba como lista de objetos (com _linha). */
function linhas_(nome) {
  const sh = aba_(nome);
  const n = sh.getLastRow();
  if (n < 2) return [];
  const cab = ABAS[nome];
  return sh.getRange(2, 1, n - 1, cab.length).getValues().map((r, i) => {
    const o = { _linha: i + 2 };
    cab.forEach((c, j) => o[c] = r[j]);
    return o;
  });
}

function anexar_(nome, obj) {
  const cab = ABAS[nome];
  aba_(nome).appendRow(cab.map(c => obj[c] === undefined ? '' : obj[c]));
}

function anexarVarios_(nome, objs) {
  if (!objs.length) return;
  const cab = ABAS[nome], sh = aba_(nome);
  sh.getRange(sh.getLastRow() + 1, 1, objs.length, cab.length).setValues(objs.map(o => cab.map(c => o[c] === undefined ? '' : o[c])));
}

function gravarLinha_(nome, linha, obj) {
  const cab = ABAS[nome];
  aba_(nome).getRange(linha, 1, 1, cab.length).setValues([cab.map(c => obj[c] === undefined ? '' : obj[c])]);
}

function log_(operador, acao, processo, container, detalhes) {
  try { anexar_('Log', { quando: agora_(), operador, acao, processo: processo || '', container: container || '', detalhes: typeof detalhes === 'string' ? detalhes : JSON.stringify(detalhes || '') }); } catch (e) {}
}

// ---------- containers ----------
function chaveContainer_(processoId, container) { return processoId + '|' + container; }

function containersDoProcesso_(processoId) {
  return linhas_('Containers').filter(r => r.processoId === processoId).map(r => {
    const o = JSON.parse(r.json || '{}');
    o._linha = r._linha;
    return o;
  });
}

function containersDoCliente_(cliente) {
  return linhas_('Containers').filter(r => r.cliente === cliente).map(r => {
    const o = JSON.parse(r.json || '{}');
    o._linha = r._linha;
    return o;
  });
}

function salvarRegistro_(rec) {
  const chave = chaveContainer_(rec.processoId, rec.container);
  const linha = { chave, processoId: rec.processoId, cliente: rec.cliente, container: rec.container, tipo: rec.tipo,
    status: rec.status, bruto: rec.calc ? rec.calc.bruto : '', operador: rec.operador || '', atualizado: rec.atualizado, json: '' };
  const limpo = Object.assign({}, rec);
  delete limpo._linha;
  linha.json = JSON.stringify(limpo);
  const existente = linhas_('Containers').filter(r => r.chave === chave)[0];
  if (existente) gravarLinha_('Containers', existente._linha, linha);
  else anexar_('Containers', linha);
}

function registro_(processoId, container) {
  const r = linhas_('Containers').filter(x => x.chave === chaveContainer_(processoId, container))[0];
  return r ? JSON.parse(r.json || '{}') : null;
}

// ---------- processos ----------
function processoBase_(processoId) {
  const r = linhas_('Processos').filter(x => x.processoId === processoId)[0];
  if (!r) return null;
  const o = JSON.parse(r.json || '{}');
  o._linha = r._linha;
  return o;
}

function salvarProcessoBase_(p) {
  const linha = { processoId: p.processoId, cliente: p.cliente, nome: p.nome, planilhaId: p.planilhaId || '',
    planilhaTipo: p.planilhaTipo || '', qtd: p.qtd || 0, produto: p.produto || '', status: p.status || 'em andamento',
    atualizado: agora_(), json: '' };
  const limpo = Object.assign({}, p);
  delete limpo._linha;
  linha.json = JSON.stringify(limpo);
  const ex = linhas_('Processos').filter(x => x.processoId === p.processoId)[0];
  if (ex) gravarLinha_('Processos', ex._linha, linha); else anexar_('Processos', linha);
}

// ---------- NFs ----------
function nfsDoCliente_(cliente) {
  const out = {};
  linhas_('NFs').filter(r => r.cliente === cliente).forEach(r => {
    out[String(r.nf)] = { pesoTotal: num_(r.pesoTotal), saldo: num_(r.saldo), status: r.status, consumidoFora: num_(r.consumidoFora) || 0, _linha: r._linha };
  });
  return out;
}

/** consumidoFora = peso da NF já descarregado em processos que não estão no app (finalizados antes da importação). */
function gravarNF_(cliente, nf, dados) {
  const ex = linhas_('NFs').filter(r => r.cliente === cliente && String(r.nf) === String(nf))[0];
  const fora = dados.consumidoFora !== undefined ? dados.consumidoFora : (ex ? num_(ex.consumidoFora) || 0 : 0);
  const o = { cliente, nf: String(nf), pesoTotal: dados.pesoTotal, saldo: dados.saldo, status: dados.status || '', atualizado: agora_(), obs: dados.obs || (ex ? ex.obs : ''), consumidoFora: fora };
  if (ex) gravarLinha_('NFs', ex._linha, o); else anexar_('NFs', o);
}

// ---------- operadores ----------
function operadores_() {
  return linhas_('Operadores').filter(r => String(r.ativo).toUpperCase() !== 'NAO' && r.nome).map(r => String(r.nome));
}
