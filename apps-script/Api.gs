/**
 * API JSON do app (Web App). O PWA chama com POST (Content-Type text/plain, sem preflight):
 *   { acao: 'login', pin: '...', ...dados }
 */

function doGet(e) {
  return json_({ ok: true, app: 'MM Inspeções — Transbordo', hora: agora_() });
}

function doPost(e) {
  let req = {};
  try {
    req = JSON.parse(e.postData && e.postData.contents || '{}');
    const fn = ACOES[req.acao];
    if (!fn) throw new Error('Ação desconhecida: ' + req.acao);
    const nivel = checarPin_(req.pin);
    if (fn.admin && nivel !== 'admin') throw new Error('Precisa do PIN de admin');
    return json_({ ok: true, dados: fn.f(req, nivel) });
  } catch (err) {
    console.error(req.acao, err && err.stack);
    return json_({ ok: false, erro: String(err && err.message || err) });
  }
}

function checarPin_(pin) {
  pin = String(pin || '');
  if (pin && pin === config_('PIN_ADMIN', '')) return 'admin';
  if (pin && pin === config_('PIN_EQUIPE', PIN_EQUIPE_PADRAO)) return 'equipe';
  throw new Error('PIN inválido');
}

const ACOES = {
  login:              { f: apiLogin_ },
  processos:          { f: apiProcessos_ },
  processo:           { f: apiProcesso_ },
  container:          { f: apiContainer_ },
  validarContainer:   { f: r => ({ valido: containerValido_(r.container) }) },
  salvarFoto:         { f: apiSalvarFoto_ },
  apagarFoto:         { f: apiApagarFoto_ },
  salvarContainer:    { f: apiSalvarContainer_ },
  responderAprovacao: { f: apiResponderAprovacao_ },
  pendencias:         { f: apiPendencias_ },
  miniaturas:         { f: r => (r.ids || []).slice(0, 30).map(id => ({ id, src: miniatura_(id) })) },
  foto:               { f: r => ({ id: r.id, src: fotoInteira_(r.id) }) },
  ativo:              { f: r => ({ nome: r.nome, src: ativo_(r.nome) }) },     // imagens do ticket que não ficam no GitHub (carimbo)
  salvarAtivo:        { f: apiSalvarAtivo_, admin: true },
  nf:                 { f: apiNF_ },
  estatisticas:       { f: apiEstatisticas_, admin: true },
  atividade:          { f: apiAtividade_, admin: true },
  operadores:         { f: apiOperadores_, admin: true },
  divergencias:       { f: () => linhas_('Divergencias').slice(-300).reverse(), admin: true },
  importacao:         { f: () => linhas_('Importação'), admin: true },
  importarLeitura:    { f: () => importarLeitura(), admin: true }, // só leitura
  importarAplicar:    { f: () => importarAplicar(), admin: true },
  agendarCarga:       { f: r => agendarCargaDiaria_(Number(r.hora) >= 0 && Number(r.hora) <= 23 ? Number(r.hora) : 6), admin: true }, // carrega na base do app (nunca grava nas planilhas dos clientes)
  converterPlanilha:  { f: apiConverter_, admin: true },
  testeGravacao:      { f: testeGravacao_, admin: true },
  testeGravacaoXlsx:  { f: testeGravacaoXlsx_, admin: true },
  lerPlanilhaTeste:   { f: lerPlanilhaTeste_, admin: true },
  diagPatio:          { f: diagPatio_, admin: true },
  diagGravacao:       { f: r => ({ grava: gravarNesteProcesso_(r.processoId), planilha: planilhaDoProcesso_(DriveApp.getFolderById(r.processoId)) }), admin: true }   // grava numa cópia dentro da pasta do app, nunca na do cliente
};

// ---------- login ----------
function apiLogin_(r, nivel) {
  return { nivel, operadores: operadores_(), clientes: Object.keys(CLIENTES), tiposFoto: TIPOS_FOTO,
    tolerancia: TOLERANCIA_CHEIO_KG, sobraNormal: CLIENTES_SOBRA_NORMAL, sempreDry: CLIENTES_SEMPRE_DRY };
}

// ---------- processos ----------
function apiProcessos_(r) {
  const cli = r.cliente;
  const naBase = {};
  linhas_('Processos').filter(p => p.cliente === cli).forEach(p => naBase[p.processoId] = p);
  const regs = linhas_('Containers').filter(c => c.cliente === cli);
  return listarProcessosDrive_(cli).map(p => {
    const b = naBase[p.id];
    const cs = regs.filter(c => c.processoId === p.id);
    const conta = s => cs.filter(c => c.status === s).length;
    return { id: p.id, nome: p.nome, naBase: !!b, status: b ? b.status : '', qtd: b ? num_(b.qtd) : qtdPeloNome_(p.nome),
      concluidos: conta('concluido'), parciais: conta('parcial'), pendLacre: conta('pendente_lacre'), aguardando: conta('aguardando_aprovacao') };
  });
}

function resumoProcesso_(p, regs) {
  const conta = s => regs.filter(c => c.status === s).length;
  const concl = conta('concluido');
  const qtd = num_(p.qtd) || regs.length;
  return { concluidos: concl, parciais: conta('parcial'), pendLacre: conta('pendente_lacre'), aguardando: conta('aguardando_aprovacao'),
    vazios: conta('vazio'), qtd, faltando: Math.max(qtd - concl, 0), finalizado: qtd > 0 && concl >= qtd };
}

function apiProcesso_(r) {
  const p = garantirProcesso_(r.cliente, r.processoId);
  const regs = containersDoProcesso_(r.processoId);
  const nfsCli = nfsDoCliente_(r.cliente);
  const nfsProc = {};
  regs.forEach(c => (c.carretas || []).forEach(x => { if (x.nf && nfsCli[x.nf]) nfsProc[x.nf] = nfsCli[x.nf]; }));
  return {
    processo: { processoId: p.processoId, cliente: p.cliente, nome: p.nome, qtd: p.qtd, produto: p.produto || '', status: p.status,
      tipo: p.tipo || (ehDry_(p.nome, p.cliente) ? 'dry' : 'iso'), cab: p.cab || {}, previstos: p.previstos || [],
      planilhaTipo: p.planilhaTipo, densidade: p.densidade || '', padrao: pesoPadrao_(p, regs) },
    resumo: resumoProcesso_(p, regs),
    containers: regs.map(enxuto_),
    nfsProcesso: nfsProc,
    nfsCliente: (() => {
      const orig = processosDasNFs_(r.cliente);
      return Object.keys(nfsCli).reduce((o, k) => {
        o[k] = { pesoTotal: nfsCli[k].pesoTotal, saldo: nfsCli[k].saldo, status: nfsCli[k].status, consumidoFora: nfsCli[k].consumidoFora || 0,
          processos: (orig[k] || []).filter(x => x !== p.nome) };
        return o;
      }, {});
    })(),
    aguardando: regs.filter(c => c.status === 'aguardando_aprovacao').map(c => infoAprovacao_(c))
  };
}

function enxuto_(c) {
  const o = Object.assign({}, c);
  delete o._linha;
  return o;
}

function apiContainer_(r) {
  const rec = registro_(r.processoId, r.container);
  if (!rec) return null;
  // atualiza fotos com o que está no Drive (fotos subidas à mão também contam)
  const drive = fotosDoContainer_(r.processoId, r.container, rec.tipo);
  const ids = {};
  (rec.fotos || []).forEach(f => ids[f.id] = f);
  drive.forEach(f => { if (!ids[f.id]) (rec.fotos = rec.fotos || []).push({ tipo: f.tipo, nome: f.nome, id: f.id }); });
  const vivos = {};
  drive.forEach(f => vivos[f.id] = true);
  rec.fotos = (rec.fotos || []).filter(f => vivos[f.id]);
  rec.faltando = faltando_(rec);
  return rec;
}

// ---------- fotos ----------
function apiSalvarFoto_(r) {
  if (!r.operador) throw new Error('Escolha o nome do operador');
  const c = String(r.container || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const res = salvarFotoDrive_(r.processoId, c, r.tipoContainer || 'iso', r.tipo, r.base64);
  log_(r.operador, 'foto ' + r.tipo, r.processoId, c, res.nome);
  return res;
}

/** Apaga uma foto (ex.: repetida): só se ela é da pasta deste container. Vai para a lixeira do Drive (recuperável). */
function apiApagarFoto_(r) {
  if (!r.operador) throw new Error('Escolha o nome do operador');
  const c = String(r.container || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const drive = fotosDoContainer_(r.processoId, c, r.tipoContainer || 'iso');
  const alvo = drive.filter(f => f.id === r.id)[0];
  if (!alvo) return { ok: true, jaApagada: true };
  DriveApp.getFileById(alvo.id).setTrashed(true);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const rec = registro_(r.processoId, c);
    if (rec && rec.fotos) {
      rec.fotos = rec.fotos.filter(f => f.id !== alvo.id);
      salvarRegistro_(rec);
    }
  } finally { lock.releaseLock(); }
  log_(r.operador, 'apagar foto', r.processoId, c, alvo.nome);
  return { ok: true, nome: alvo.nome };
}

// ---------- salvar container ----------
function apiSalvarContainer_(r) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const entrada = r.rec || {};
    if (!r.operador && !entrada.operador) throw new Error('Escolha o nome do operador');
    const p = processoBase_(entrada.processoId) || garantirProcesso_(entrada.cliente, entrada.processoId);
    const anterior = registro_(entrada.processoId, entrada.container) || {};
    const rec = Object.assign({}, anterior, entrada);
    rec.container = String(rec.container || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    rec.cliente = p.cliente;
    rec.operador = r.operador || entrada.operador;
    if (CLIENTES_SEMPRE_DRY.indexOf(rec.cliente) >= 0) rec.tipo = 'dry';
    rec.inicio = anterior.inicio || entrada.inicio || agora_();
    rec.atualizado = agora_();
    rec.historico = (anterior.historico || []).concat([{ quando: agora_(), operador: rec.operador, acao: r.finalizar ? 'finalizar' : 'salvar parcial' }]).slice(-50);
    rec.carretas = (rec.carretas || []).filter(c => c.nf || c.placa || num_(c.liquido) !== null);
    (rec.carretas || []).forEach((c, i) => { c.criado = c.criado || agora_(); c.operador = c.operador || ((anterior.carretas || []).filter(a => a.id === c.id)[0] || {}).operador || rec.operador; c.ordem = c.ordem || i; c.nf = nf_(c.nf); c.placa = placa_(c.placa); });
    (rec.carretas || []).forEach(c => { if (c.encerrada) c.encerradaEm = c.encerradaEm || ((anterior.carretas || []).filter(a => a.id === c.id)[0] || {}).encerradaEm || agora_(); else delete c.encerradaEm; });   // hora em que a NF foi encerrada (acompanhamento)
    // fotos: junta com o Drive
    const drive = fotosDoContainer_(rec.processoId, rec.container, rec.tipo);
    const ids = {};
    (rec.fotos || []).forEach(f => ids[f.id] = true);
    drive.forEach(f => { if (!ids[f.id]) (rec.fotos = rec.fotos || []).push({ tipo: f.tipo, nome: f.nome, id: f.id }); });
    const vivos = {};
    drive.forEach(f => vivos[f.id] = true);
    rec.fotos = (rec.fotos || []).filter(f => f.id && vivos[f.id]);   // fotos apagadas saem do registro

    const avisos = [];
    if (r.finalizar) {
      const falta = faltando_(rec);
      if (falta.length) return { ok: false, faltando: falta };
    }
    // saldo das NFs (entre containers e processos do cliente)
    const nfs = (rec.carretas || []).map(c => c.nf).filter(Boolean);
    rec.calc = calcular_(rec);
    const rn = recalcularNFs_(rec.cliente, nfs, [rec]);
    avisos.push.apply(avisos, avisosPeso_(rec, p));
    avisos.push.apply(avisos, avisosProduto_(rec, p));
    // NF encerrada: confere o saldo
    (rec.carretas || []).filter(c => c.encerrada && c.nf).forEach(c => {
      const x = rn.nfs[c.nf];
      if (!x) return;
      const ja = (anterior.carretas || []).some(a => a.id === c.id && a.encerrada);
      if (x.saldo < 0) {
        avisos.push('SOBRA na NF ' + c.nf + ': carregou ' + Math.abs(x.saldo) + ' kg a mais que o saldo, confira');
        if (!ja) anexar_('Quebras', { quando: agora_(), cliente: rec.cliente, processo: p.nome, container: rec.container, nf: c.nf, pesoTotal: x.pesoTotal, faltou_kg: Math.abs(x.saldo), operador: rec.operador });
      } else if (x.saldo > 0) {
        const normal = CLIENTES_SOBRA_NORMAL.indexOf(rec.cliente) >= 0;
        if (!normal) avisos.push('Faltou ' + x.saldo + ' kg na NF ' + c.nf + ' (carreta acabou antes do peso da NF), confira');
        if (!ja) anexar_('Sobras', { quando: agora_(), cliente: rec.cliente, processo: p.nome, container: rec.container, nf: c.nf, pesoTotal: x.pesoTotal, sobrou_kg: x.saldo, operador: rec.operador, alertado: normal ? 'não (normal p/ cliente)' : 'sim' });
      }
    });

    const eraConcluido = anterior.status === 'concluido';
    rec.status = definirStatus_(rec, !!r.finalizar);
    if (rec.status === 'concluido' && !eraConcluido) {
      rec.conclusao = agora_();
      registrarEstatistica_(rec, p);
    }
    let pedirAprovacao = null;
    if (rec.status === 'aguardando_aprovacao') pedirAprovacao = infoAprovacao_(rec);

    // gravação na planilha do processo
    let gravacao = 'não gravado';
    if (gravarNesteProcesso_(rec.processoId)) {
      const pl = planilhaDoProcesso_(DriveApp.getFolderById(rec.processoId));
      if (!pl) { gravacao = 'processo sem planilha'; rec.pendenteGravar = true; }
      else {
        // .xlsx: grava no próprio arquivo (mesmo ID/nome) — a automação dos tickets e o Controle de vazios leem o .xlsx
        try { if (pl.tipo === 'gsheet') gravarContainerNaPlanilha_(pl.id, rec); else gravarContainerNoXlsx_(pl.id, rec); gravacao = 'gravado'; rec.pendenteGravar = false; }
        catch (e) { gravacao = 'erro: ' + e.message; rec.pendenteGravar = true; avisos.push('Não consegui gravar na planilha: ' + e.message); }
      }
    }
    salvarRegistro_(rec);
    atualizarStatusProcesso_(p);
    logCarretas_(rec, anterior, p.nome);
    log_(rec.operador, r.finalizar ? 'finalizar' : 'salvar', p.nome, rec.container, { status: rec.status, bruto: rec.calc.bruto, gravacao });
    rec.faltando = faltando_(rec);
    return { ok: true, rec, avisos, pedirAprovacao, gravacao };
  } finally { lock.releaseLock(); }
}

function infoAprovacao_(rec) {
  const media = mediaLacrados_(rec.processoId, rec.container);
  return { processoId: rec.processoId, container: rec.container, bruto: rec.calc ? rec.calc.bruto : 0,
    media: media === null ? null : Math.round(media), diferenca: media === null ? null : Math.round((rec.calc ? rec.calc.bruto : 0) - media) };
}

function apiResponderAprovacao_(r) {
  if (!r.operador) throw new Error('Escolha o nome do operador');
  if (r.resposta !== 'sim' && r.resposta !== 'nao') throw new Error('Resposta inválida');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const rec = registro_(r.processoId, r.container);
    if (!rec) throw new Error('Container não encontrado');
    const info = infoAprovacao_(rec);
    rec.aprovacao = { resposta: r.resposta, operador: r.operador, quando: agora_(), bruto: info.bruto, media: info.media, diferenca: info.diferenca };
    rec.status = r.resposta === 'sim' ? 'pendente_lacre' : 'parcial';
    rec.atualizado = agora_();
    salvarRegistro_(rec);
    const p = processoBase_(r.processoId) || {};
    anexar_('Aprovacoes', { quando: agora_(), cliente: rec.cliente, processo: p.nome || r.processoId, container: rec.container, resposta: r.resposta,
      bruto: info.bruto, media_lacrados: info.media === null ? 'sem lacrados' : info.media, diferenca: info.diferenca === null ? '' : info.diferenca, operador: r.operador });
    log_(r.operador, 'aprovação ' + r.resposta, p.nome, rec.container, info);
    return { status: rec.status };
  } finally { lock.releaseLock(); }
}

function atualizarStatusProcesso_(p) {
  const regs = containersDoProcesso_(p.processoId);
  const res = resumoProcesso_(p, regs);
  const novo = res.finalizado ? 'finalizado' : 'em andamento';
  if (novo !== p.status) { p.status = novo; salvarProcessoBase_(p); }
}

// ---------- pendências (Parciais / Lacres pendentes) ----------
function apiPendencias_() {
  const procs = {};
  linhas_('Processos').forEach(p => procs[p.processoId] = p);
  const out = { parciais: [], lacres: [], aguardando: [], vazios: [] };
  const prevs = {};
  linhas_('Containers').forEach(l => {
    const p = procs[l.processoId];
    if (!p || p.status === 'finalizado') return;
    if (l.status === 'vazio') {
      if (!prevs[l.processoId]) { const o = JSON.parse(p.json || '{}'); prevs[l.processoId] = {}; (o.previstos || []).forEach(t => prevs[l.processoId][t.container] = t); }
      const t = prevs[l.processoId][l.container] || {};
      if (!t.chegada) return; // vazio só conta se a DATA CHEGADA está preenchida na Relação de Tanks
      out.vazios.push({ cliente: l.cliente, processoId: l.processoId, processo: p.nome, container: l.container, chegada: t.chegada || '', local: t.local || '', ddl: t.ddl || '' });
      return;
    }
    if (['parcial', 'pendente_lacre', 'aguardando_aprovacao'].indexOf(l.status) < 0) return;
    const c = JSON.parse(l.json || '{}');
    const bruto = c.calc ? c.calc.bruto : 0;
    if (l.status === 'parcial' && !bruto) return;
    const ultima = (c.carretas || []).reduce((m, x) => (x.criado && x.criado > m ? x.criado : m), '');
    const falta = [];
    if (!(c.lacres || []).length) falta.push('sem lacre digitado');
    if (contaFotos_(c, 'lacre') < Math.max(1, (c.lacres || []).length)) falta.push('sem foto de lacre');
    const item = { cliente: l.cliente, processoId: l.processoId, processo: p.nome, container: l.container, tipo: c.tipo, bruto,
      nfs: Array.from(new Set((c.carretas || []).map(x => x.nf).filter(Boolean))), operador: c.operador || '',
      ultimo: c.atualizado || ultima, terminouCarregar: ultima || c.atualizado, falta };
    if (l.status === 'parcial') out.parciais.push(item);
    else if (l.status === 'pendente_lacre') out.lacres.push(item);
    else out.aguardando.push(Object.assign(item, infoAprovacao_(c)));
  });
  const antigo = (a, b) => String(a.ultimo).localeCompare(String(b.ultimo));
  out.parciais.sort(antigo); out.lacres.sort(antigo); out.aguardando.sort(antigo);
  return out;
}

// ---------- NF ----------
function apiNF_(r) {
  const nfs = nfsDoCliente_(r.cliente);
  const k = nf_(r.nf);
  const x = nfs[k];
  return x ? { existe: true, pesoTotal: x.pesoTotal, saldo: x.saldo, status: x.status, consumidoFora: x.consumidoFora || 0, processos: processosDasNFs_(r.cliente)[k] || [] } : { existe: false };
}

// ---------- admin ----------
function apiOperadores_(r) {
  const sh = aba_('Operadores');
  if (r.adicionar) {
    const nome = String(r.adicionar).trim();
    const ex = linhas_('Operadores').filter(o => normaliza_(o.nome) === normaliza_(nome))[0];
    if (ex) gravarLinha_('Operadores', ex._linha, { nome: ex.nome, ativo: 'SIM', criado: ex.criado });
    else anexar_('Operadores', { nome, ativo: 'SIM', criado: agora_() });
  }
  if (r.remover) {
    const ex = linhas_('Operadores').filter(o => normaliza_(o.nome) === normaliza_(r.remover))[0];
    if (ex) gravarLinha_('Operadores', ex._linha, { nome: ex.nome, ativo: 'NAO', criado: ex.criado });
  }
  return operadores_();
}

function apiConverter_(r) {
  const novo = converterPlanilha_(r.processoId);
  const p = processoBase_(r.processoId);
  if (p) { p.planilhaId = novo.id; p.planilhaTipo = 'gsheet'; salvarProcessoBase_(p); }
  // grava o que ficou pendente
  let n = 0;
  containersDoProcesso_(r.processoId).filter(c => c.pendenteGravar).forEach(c => {
    try { gravarContainerNaPlanilha_(novo.id, c); c.pendenteGravar = false; salvarRegistro_(c); n++; } catch (e) {}
  });
  log_('admin', 'converter planilha', p ? p.nome : r.processoId, '', novo.nome);
  return { planilha: novo, regravados: n };
}
