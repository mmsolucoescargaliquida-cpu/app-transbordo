/* Telas de navegação */
const TELAS = {};
const T = () => $('#tela');
const carregando = t => { T().innerHTML = '<p class="muted"><span class="spin"></span>' + esc(t || 'Carregando...') + '</p>'; };

/** Busca do servidor; sem sinal, usa a última cópia guardada no aparelho. */
async function comCache(chave, fn) {
  try { const d = await fn(); DB.kv.set('cache-' + chave, d); return { d, offline: false }; }
  catch (e) { const c = await DB.kv.get('cache-' + chave); if (c && e.rede) return { d: c, offline: true }; throw e; }
}
const avisoOffline = off => off ? '<div class="avisos">Sem sinal: mostrando a última cópia guardada neste aparelho.</div>' : '';

// ---------- PIN ----------
TELAS.pin = () => {
  APP.titulo('Transbordo', 'MM Inspeções');
  let pin = '';
  T().innerHTML = '<div class="login"><img src="icons/icon-192.png" alt=""><h2>Digite o PIN</h2>' +
    '<div class="pontos" id="pontos"></div><p class="muted" id="msg">&nbsp;</p>' +
    '<div class="teclado">' + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'apagar', '0', 'ok'].map(k =>
      '<button data-k="' + k + '" class="' + (k === 'ok' ? 'tk-ok' : k === 'apagar' ? 'tk-x' : '') + '">' +
      (k === 'apagar' ? '<svg viewBox="0 0 24 24"><path d="M21 5H9l-6 7 6 7h12zM18 9l-6 6M12 9l6 6"/></svg>' : k === 'ok' ? '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>' : k) + '</button>').join('') +
    '</div><input type="password" id="pin" inputmode="numeric" autocomplete="off" class="pin-oculto" aria-label="PIN"></div>';
  const desenha = () => { $('#pontos').innerHTML = Array.from({ length: Math.max(4, pin.length) }, (_, i) => '<i class="' + (i < pin.length ? 'on' : '') + '"></i>').join(''); };
  const go = async () => {
    if (!pin) return;
    $('#msg').innerHTML = '<span class="spin"></span>Entrando...';
    try { await APP.entrar(pin); }
    catch (e) {
      $('#msg').textContent = e.message; pin = ''; desenha();
      $('#pontos').classList.add('erro'); if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      setTimeout(() => $('#pontos') && $('#pontos').classList.remove('erro'), 500);
    }
  };
  $('.teclado').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (navigator.vibrate) navigator.vibrate(6);
    const k = b.dataset.k;
    if (k === 'apagar') pin = pin.slice(0, -1);
    else if (k === 'ok') return go();
    else if (pin.length < 8) pin += k;
    desenha();
  };
  // teclado físico (computador) também funciona
  document.onkeydown = e => {
    if (!APP.atual || APP.atual.tela !== 'pin') { document.onkeydown = null; return; }
    if (/^\d$/.test(e.key) && pin.length < 8) { pin += e.key; desenha(); }
    else if (e.key === 'Backspace') { pin = pin.slice(0, -1); desenha(); }
    else if (e.key === 'Enter') go();
  };
  desenha();
};

// ---------- operador (obrigatório) ----------
TELAS.operador = () => {
  APP.titulo('Quem está lançando?', 'O nome fica gravado em cada container');
  const ops = APP.operadores || [];
  T().innerHTML = '<h2>Escolha o seu nome</h2>' +
    (ops.length ? ops.map(o => '<button class="item op" data-n="' + esc(o) + '">👷 ' + esc(o) + (o === APP.operador ? ' <span class="chip ok">atual</span>' : '') + '</button>').join('')
      : '<div class="avisos">Nenhum operador cadastrado. O gestor cadastra os nomes na tela Gestor (PIN de admin).</div>') +
    (APP.nivel === 'admin' ? '<button class="btn sec" id="bGestor">Cadastrar operadores (gestor)</button>' : '');
  $$('.op').forEach(b => b.onclick = () => APP.definirOperador(b.dataset.n));
  if ($('#bGestor')) $('#bGestor').onclick = () => APP.ir('gestor');
};

// ---------- clientes ----------
TELAS.clientes = async () => {
  APP.titulo('Clientes', 'Operador: ' + (APP.operador || '—'));
  DB.kv.set('nav', null);
  const p = await DB.kv.get('pendencias');
  const seta = '<svg class="seta" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  T().innerHTML =
    '<div class="resumo"><button id="iPar"><b>' + (p ? p.parciais.length : '…') + '</b><small>Parciais</small></button>' +
    '<button id="iLac"><b>' + (p ? p.lacres.length : '…') + '</b><small>Lacres pendentes</small></button>' +
    '<button id="iVaz"><b>' + (p && p.vazios ? p.vazios.length : '…') + '</b><small>Vazios</small></button></div>' +
    '<h3>Clientes</h3>' + (APP.clientes || []).map(c => {
      const n = k => p && p[k] ? p[k].filter(x => x.cliente === c).length : '…';
      return '<div class="cliq"><button class="item cli lista" data-c="' + esc(c) + '"><span class="av">' + esc(c.split(/\s+/).map(x => x[0]).join('').slice(0, 2)) + '</span>' +
        '<span class="tx"><b>' + esc(c) + '</b><small>Transbordo</small></span>' + seta + '</button>' +
        '<div class="mini"><button data-ir="parciais" data-cf="' + esc(c) + '"><b>' + n('parciais') + '</b><small>Parciais</small></button>' +
        '<button data-ir="lacres" data-cf="' + esc(c) + '"><b>' + n('lacres') + '</b><small>Lacres pend.</small></button>' +
        '<button data-ir="vazios" data-cf="' + esc(c) + '"><b>' + n('vazios') + '</b><small>Vazios</small></button></div></div>';
    }).join('');
  $$('.cli').forEach(b => b.onclick = () => { APP.cliente = b.dataset.c; APP.ir('processos', { cliente: b.dataset.c }); });
  // número do cliente: abre a lista já filtrada por ele
  $$('.mini button').forEach(b => b.onclick = () => {
    const c = b.dataset.cf, t = b.dataset.ir;
    if (t === 'vazios') { APP._filtrosV = { cliente: c }; APP.ir('vazios'); }
    else { APP._filtros = { cliente: c }; APP.pilha = []; APP.atual = null; APP.ir(t); }
  });
  $('#iPar').onclick = () => { APP.pilha = []; APP.atual = null; APP.ir('parciais'); };
  $('#iLac').onclick = () => { APP.pilha = []; APP.atual = null; APP.ir('lacres'); };
  $('#iVaz').onclick = () => APP.ir('vazios');
};

// ---------- vazios (já chegaram, sem carga) ----------
TELAS.vazios = async () => {
  APP.titulo('Vazios', 'Já chegaram (data de chegada preenchida)');
  carregando();
  const { d, offline } = await comCache('pendencias', () => API.chamar('pendencias'));
  DB.kv.set('pendencias', d);
  const todos = d.vazios || [];
  const f = APP._filtrosV = APP._filtrosV || {};
  const opts = (campo, rot) => '<select data-f="' + campo + '"><option value="">' + rot + '</option>' +
    Array.from(new Set(todos.map(x => x[campo]))).sort().map(v => '<option ' + (f[campo] === v ? 'selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>';
  const lista = todos.filter(x => (!f.cliente || x.cliente === f.cliente) && (!f.processo || x.processo === f.processo));
  T().innerHTML = avisoOffline(offline) + '<h2>Vazios (' + todos.length + ')</h2>' +
    '<div class="filtros">' + opts('cliente', 'Cliente') + opts('processo', 'Processo') + '</div>' +
    (lista.length ? lista.map(x => '<button class="item vz" data-cli="' + esc(x.cliente) + '" data-p="' + esc(x.processoId) + '" data-n="' + esc(x.processo) + '" data-c="' + esc(x.container) + '">' +
      '<b>' + esc(x.container) + '</b><small>' + esc(x.cliente) + ' · ' + esc(x.processo) + '</small>' +
      '<small>Chegou: <b>' + esc(x.chegada || '—') + '</b>' + (x.local ? ' · ' + esc(x.local) : '') + '</small></button>').join('')
      : '<div class="vazio">Nenhum vazio 🎉</div>');
  $$('.filtros select').forEach(s => s.onchange = () => { f[s.dataset.f] = s.value; TELAS.vazios(); });
  $$('.vz').forEach(b => b.onclick = () => {
    APP.cliente = b.dataset.cli;
    APP.processo = { processoId: b.dataset.p, cliente: b.dataset.cli, nome: b.dataset.n };
    APP.dadosProcesso = null;
    APP.ir('container', { container: b.dataset.c });
  });
};

// ---------- processos do cliente ----------
TELAS.processos = async ({ cliente }) => {
  APP.cliente = cliente;
  APP.titulo('TRANSBORDO ' + cliente, 'Escolha o processo / booking');
  carregando('Buscando processos...');
  const { d, offline } = await comCache('proc-' + cliente, () => API.chamar('processos', { cliente }));
  T().innerHTML = avisoOffline(offline) + '<h2>Processos em andamento</h2>' + (d.length ? d.map(p => {
    const fin = p.status === 'finalizado';
    return '<button class="item pr" data-id="' + esc(p.id) + '" data-n="' + esc(p.nome) + '"><b>' + esc(p.nome) + '</b>' +
      '<div class="chips">' + (p.naBase ? '<span class="chip ' + (fin ? 'ok' : '') + '">' + p.concluidos + ' de ' + (p.qtd || '?') + ' concluídos</span>' : '<span class="chip">ainda não aberto no app</span>') +
      (p.parciais ? '<span class="chip aviso">' + p.parciais + ' parciais</span>' : '') +
      (p.pendLacre ? '<span class="chip lar">' + p.pendLacre + ' p/ lacrar</span>' : '') +
      (p.aguardando ? '<span class="chip erro">' + p.aguardando + ' aguardando resposta</span>' : '') +
      (fin ? '<span class="chip ok">finalizado</span>' : '') + '</div></button>';
  }).join('') : '<div class="vazio">Nenhum processo na pasta EM ANDAMENTO deste cliente.</div>');
  $$('.pr').forEach(b => b.onclick = () => APP.ir('processo', { cliente, processoId: b.dataset.id, nome: b.dataset.n }));
};

// ---------- processo ----------
async function carregarProcesso(cliente, processoId) {
  const { d, offline } = await comCache('processo-' + processoId, () => API.chamar('processo', { cliente, processoId }, { timeout: 180000 }));
  APP.dadosProcesso = d;
  APP.processo = d.processo;
  return { d, offline };
}

TELAS.processo = async ({ cliente, processoId, nome }) => {
  APP.titulo(nome || 'Processo', 'TRANSBORDO ' + cliente);
  DB.kv.set('nav', { cliente, processoId, nome });
  carregando('Abrindo o processo... (na 1ª vez o app lê a planilha e as fotos, pode levar 1 minuto)');
  const { d, offline } = await carregarProcesso(cliente, processoId);
  const p = d.processo, r = d.resumo, cab = p.cab || {};
  // rascunhos locais deste processo (ainda não enviados)
  const locais = (await DB.rascunho.todos()).filter(x => x.processoId === processoId);
  const porCont = {};
  d.containers.forEach(c => porCont[c.container] = c);
  locais.forEach(l => { if (!porCont[l.container] || l.sujo) porCont[l.container] = Object.assign({}, porCont[l.container] || {}, l, { local: true }); });
  (p.previstos || []).forEach(t => { if (!porCont[t.container]) porCont[t.container] = { container: t.container, status: 'faltando', previsto: t }; });
  const lista = Object.values(porCont);
  const ordem = { aguardando_aprovacao: 0, parcial: 1, pendente_lacre: 2, vazio: 3, faltando: 4, concluido: 5 };
  lista.sort((a, b) => (ordem[a.status] ?? 9) - (ordem[b.status] ?? 9) || a.container.localeCompare(b.container));

  const nfs = Object.entries(d.nfsProcesso || {});
  T().innerHTML = avisoOffline(offline) +
    '<div class="card"><div class="grade">' +
    '<div><small>Cliente</small>' + esc(p.cliente) + '</div><div><small>Booking</small>' + esc(cab.booking || p.nome.split(' - ')[0]) + '</div>' +
    '<div><small>Navio</small>' + esc(cab.navio || '—') + '</div><div><small>Qtd. containers</small>' + esc(p.qtd || '—') + '</div>' +
    '<div><small>Deadline / retirada</small>' + esc(cab.deadline || cab.dataRetirada || ((p.previstos || [])[0] || {}).ddl || '—') + '</div><div><small>Status</small>' + (r.finalizado ? '<span class="chip ok">Finalizado</span>' : '<span class="chip aviso">Em andamento</span>') + '</div>' +
    '<div><small>Tipo</small>' + (p.tipo === 'dry' ? 'Dry / flexitank' : 'Isotank') + '</div><div><small>Produto</small>' + esc(p.produto || '—') + '</div>' +
    '</div><div class="chips" style="margin-top:10px"><span class="chip ok">' + r.concluidos + ' concluídos</span><span class="chip aviso">' + r.parciais + ' parciais</span>' +
    '<span class="chip lar">' + r.pendLacre + ' p/ lacrar</span><span class="chip">' + r.faltando + ' faltando</span></div>' +
    (p.planilhaTipo === 'xlsx' ? '<p class="muted" style="margin:10px 0 0">Planilha em Excel (.xlsx): os lançamentos ficam guardados no app até a conversão.</p>' : '') + '</div>' +
    '<button class="btn prim" id="bNovo">+ Novo container</button>' +
    '<h3>Containers</h3>' + lista.map(c => {
      const st = STATUS[c.status] || { t: c.status || '—', c: '' };
      const bruto = c.calc ? c.calc.bruto : 0;
      return '<button class="item ct" data-c="' + esc(c.container) + '" data-st="' + esc(c.status) + '"><b>' + esc(c.container) + '</b>' +
        '<span class="dir chip ' + st.c + '">' + st.t + '</span>' +
        '<small>' + (bruto ? 'P.BRUTO ' + kg(bruto) + ' · ' : '') + ((c.carretas || []).length ? (c.carretas.length + ' carreta(s) · ') : '') +
        ((c.lacres || []).length ? 'lacres ' + esc(c.lacres.join('/')) : (c.previsto ? 'chegada ' + esc(c.previsto.chegada || '—') + ' · ' + esc(c.previsto.local || '') : 'sem lacre')) +
        (c.operador ? ' · ' + esc(c.operador) : '') + (c.local && c.sujo ? ' · <b style="color:var(--aviso)">não enviado</b>' : '') + '</small></button>';
    }).join('') +
    '<h3>Saldo das NFs do processo</h3>' + (nfs.length ? '<table class="t"><tr><th>NF</th><th class="n">Peso NF</th><th class="n">Saldo</th><th>Situação</th></tr>' +
      nfs.map(([nf, x]) => '<tr><td>' + esc(nf) + '</td><td class="n">' + nkg(x.pesoTotal) + '</td><td class="n">' + nkg(x.saldo) + '</td><td>' +
        (x.status === 'SOBRA' ? '<span class="chip aviso">SOBRA ' + nkg(Math.abs(x.saldo)) + ' kg</span>' : x.status === 'FALTA' ? '<span class="chip erro">FALTA ' + nkg(x.saldo) + ' kg</span>' : esc(x.status || '')) + '</td></tr>').join('') + '</table>'
      : '<p class="muted">Nenhuma NF lançada ainda.</p>') +
    (APP.nivel === 'admin' && p.planilhaTipo === 'xlsx' ? '<h3>Gestor</h3><button class="btn sec" id="bConv">Converter planilha .xlsx em Planilha Google</button>' : '');

  $('#bNovo').onclick = () => APP.ir('container', { novo: true });
  $$('.ct').forEach(b => b.onclick = () => {
    const st = b.dataset.st;
    APP.ir(st === 'concluido' ? 'detalhe' : 'container', { container: b.dataset.c, novo: st === 'faltando' });
  });
  if ($('#bConv')) $('#bConv').onclick = async () => {
    if (!confirm('Converter a planilha deste processo para Planilha Google? O .xlsx original vai para a subpasta "_xlsx original".')) return;
    try { const x = await API.chamar('converterPlanilha', { processoId }, { timeout: 300000 }); toast('Convertida. ' + x.regravados + ' container(s) gravados na planilha.', 'ok'); APP.render(); }
    catch (e) { toast(e.message, 'erro'); }
  };
  // pergunta obrigatória para containers aguardando aprovação (inclusive os importados)
  const respondidos = (await DB.fila.todos()).filter(f => f.tipo === 'aprovacao').map(f => f.container);
  (d.aguardando || []).filter(a => respondidos.indexOf(a.container) < 0).forEach(a => Modal.aprovacao(a));
};

// ---------- Parciais / Lacres pendentes ----------
async function telaPendencias(tipo) {
  const ehLacre = tipo === 'lacres';
  APP.titulo(ehLacre ? 'Lacres pendentes' : 'Parciais / Pendências', ehLacre ? 'DRY cheio, só falta lacrar' : 'Com peso e sem lacre');
  carregando();
  const { d, offline } = await comCache('pendencias', () => API.chamar('pendencias'));
  DB.kv.set('pendencias', d);
  APP.contadores();
  const todos = ehLacre ? d.lacres : d.parciais;
  const f = APP._filtros = APP._filtros || {};
  const opts = (campo, rot) => '<select data-f="' + campo + '"><option value="">' + rot + '</option>' +
    Array.from(new Set(todos.map(x => x[campo]))).sort().map(v => '<option ' + (f[campo] === v ? 'selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>';
  const lista = todos.filter(x => (!f.cliente || x.cliente === f.cliente) && (!f.processo || x.processo === f.processo) && (!f.tipo || x.tipo === f.tipo));
  T().innerHTML = avisoOffline(offline) + '<h2>' + (ehLacre ? 'Lacres pendentes' : 'Parciais') + ' (' + todos.length + ')</h2>' +
    '<div class="filtros">' + opts('cliente', 'Cliente') + opts('processo', 'Processo') + (ehLacre ? '' : opts('tipo', 'Tipo')) + '</div>' +
    (lista.length ? lista.map(x => '<button class="item pd" data-cli="' + esc(x.cliente) + '" data-p="' + esc(x.processoId) + '" data-n="' + esc(x.processo) + '" data-c="' + esc(x.container) + '">' +
      '<b>' + esc(x.container) + '</b><span class="dir chip ' + (ehLacre ? 'lar' : 'aviso') + '">' + (x.tipo === 'dry' ? 'DRY' : 'ISOTANK') + '</span>' +
      '<small>' + esc(x.cliente) + ' · ' + esc(x.processo) + '</small>' +
      '<small>P.' + (ehLacre ? 'BRUTO' : 'LÍQUIDO carregado') + ': <b>' + kg(x.bruto) + '</b> · NF ' + esc(x.nfs.join(', ') || '—') + '</small>' +
      '<small>' + esc(x.operador || '—') + ' · ' + (ehLacre ? 'terminou de carregar ' + dataHora(x.terminouCarregar) + ' · esperando há ' + haQuanto(x.terminouCarregar) : 'último lançamento ' + dataHora(x.ultimo)) + '</small>' +
      (ehLacre ? '' : '<div class="chips">' + x.falta.map(t => '<span class="chip erro">' + esc(t) + '</span>').join('') + '</div>') + '</button>').join('')
      : '<div class="vazio">Nada pendente 🎉</div>');
  $$('.filtros select').forEach(s => s.onchange = () => { f[s.dataset.f] = s.value; telaPendencias(tipo); });
  $$('.pd').forEach(b => b.onclick = async () => {
    APP.cliente = b.dataset.cli;
    APP.processo = { processoId: b.dataset.p, cliente: b.dataset.cli, nome: b.dataset.n };
    APP.dadosProcesso = null;
    APP.ir('container', { container: b.dataset.c, etapa: 'lacres' });
  });
}
TELAS.parciais = () => telaPendencias('parciais');
TELAS.lacres = () => telaPendencias('lacres');

// ---------- envios pendentes ----------
TELAS.fila = async () => {
  APP.titulo('Envios pendentes', navigator.onLine ? 'Com sinal' : 'Sem sinal');
  const fila = await DB.fila.todos();
  const nomes = { foto: '📷 Foto', salvar: '💾 Salvar container', aprovacao: '✅ Resposta de aprovação' };
  T().innerHTML = '<h2>Envios pendentes (' + fila.length + ')</h2>' +
    '<p class="muted">Tudo fica guardado neste aparelho e é enviado sozinho quando o sinal volta.</p>' +
    (fila.length ? fila.map(f => '<div class="card"><b>' + (nomes[f.tipo] || f.tipo) + '</b> — ' + esc(f.container || '') +
      (f.tipoFoto ? ' (' + esc(f.tipoFoto) + ')' : '') + (f.finalizar ? ' — finalizar' : '') +
      '<small class="muted" style="display:block">' + dataHora(f.criado) + (f.erro ? ' · erro: ' + esc(f.erro) : '') + '</small></div>').join('') : '<div class="vazio">Nada para enviar.</div>') +
    '<button class="btn prim" id="bSinc">Enviar agora</button>';
  $('#bSinc').onclick = async () => { await API.sincronizar(); APP.render(); };
};
