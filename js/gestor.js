/* Telas de gestor (PIN de admin) */
const min = v => (v === null || v === undefined || v === '') ? '—' : (v >= 60 ? Math.floor(v / 60) + 'h ' + (v % 60) + 'min' : v + ' min');

TELAS.gestor = async () => {
  if (APP.nivel !== 'admin') { T().innerHTML = '<div class="faltas">Entre com o PIN de admin para ver esta tela.</div>'; return; }
  APP.titulo('Gestor', 'Produtividade e conferência');
  T().innerHTML = '<div class="seg gabas" id="gAbas"><button data-a="acp" class="sel">Agora</button><button data-a="est">Estatísticas</button><button data-a="op">Operadores</button><button data-a="div">Divergências</button><button data-a="imp">Importação</button></div><div id="gc" style="margin-top:12px"></div>';
  const abas = { acp: gestorAcp, est: gestorEst, op: gestorOp, div: gestorDiv, imp: gestorImp };
  $$('#gAbas button').forEach(b => b.onclick = () => { $$('#gAbas button').forEach(x => x.classList.toggle('sel', x === b)); abas[b.dataset.a](); });
  gestorAcp();
};

// ---------- Agora: acompanhamento do que está sendo feito no app ----------
const ICONE_EV = { nf: '🚛', nfcont: '↪️', nffim: '✅', peso: '⚖️', finalizar: '🔒', salvar: '💾', foto: '📷', apagou: '🗑️', aprovacao: '👍', divnf: '⚠️' };
const hora = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const procCurto = n => String(n || '').replace(/\s+/g, ' ').trim();

async function gestorAcp(dia) {
  const c = $('#gc');
  c.innerHTML = '<p class="muted"><span class="spin"></span>Carregando...</p>';
  let d;
  try { d = await API.chamar('atividade', dia ? { dia } : {}); }
  catch (e) { c.innerHTML = '<div class="faltas">Não consegui carregar: ' + esc(e.message) + '</div>'; return; }
  const filtro = APP._acpFiltro || '';
  const evs = d.eventos.filter(e => !filtro || e.processo === filtro || e.operador === filtro);
  const r = d.resumo;
  const linhaGrupo = (x, comCliente) => '<tr data-fil="' + esc(x.nome) + '"><td><b>' + esc(procCurto(x.nome)) + '</b>' + (comCliente && x.cliente ? '<br><small>' + esc(x.cliente) + '</small>' : '') +
    '<br><small>' + hora(x.primeiro) + ' → ' + hora(x.ultimo) + '</small></td><td class="n">' + x.nfIni + '</td><td class="n">' + x.nfFim + '</td><td class="n">' + x.tanksFin + '</td><td class="n">' + x.tanksParc + '</td></tr>';
  const tabela = (lista, titulo, comCliente) => '<h3>' + titulo + '</h3>' + (lista.length ? '<table class="t acp"><tr><th>' + (comCliente ? 'Processo' : 'Operador') +
    '</th><th class="n">NF ini.</th><th class="n">NF fin.</th><th class="n">Tank fin.</th><th class="n">Tank parc.</th></tr>' + lista.map(x => linhaGrupo(x, comCliente)).join('') + '</table>' : '<p class="muted">Nada neste dia.</p>');
  c.innerHTML = '<div class="lin"><div><label class="l">Dia</label><input type="date" id="gDiaA" value="' + brParaIso(d.dia) + '"></div>' +
      '<div style="flex:0 0 auto;align-self:flex-end"><button class="btn peq" id="gAtualizar">↻ Atualizar</button></div></div>' +
    '<div class="stat stat3" style="margin-top:12px"><div class="card clic" data-lst="nf"><b>' + r.nfIni + '</b>NFs iniciadas<br><small>toque p/ ver</small></div><div class="card clic" data-lst="nffim"><b>' + r.nfFim + '</b>NFs finalizadas<br><small>(veículos descarregados)</small></div>' +
      '<div class="card"><b>' + (r.kg ? nkg(r.kg) : '0') + '</b>kg das NFs finalizadas</div>' +
      '<div class="card"><b>' + r.tanksFin + '</b>tanks finalizados</div><div class="card"><b>' + r.tanksParc + '</b>tanks parciais</div><div class="card"><b>' + r.fotos + '</b>fotos</div></div>' +
    '<div id="gLst"></div>' +
    tabela(d.porProcesso, 'Por processo', true) + tabela(d.porOperador, 'Por operador', false) +
    '<h3>O que foi feito' + (filtro ? ' · ' + esc(procCurto(filtro)) + ' <button class="lnk" id="gLimpa">ver tudo</button>' : '') + '</h3>' +
    (evs.length ? '<div class="tl">' + evs.map(e => '<div class="tli"><span class="h">' + hora(e.quando) + '</span><span class="ic">' + (ICONE_EV[e.tipo] || '•') + '</span><div><b>' + esc(e.texto || e.tipo) + '</b>' +
      '<small>' + esc(e.container || '') + (e.processo ? ' · ' + esc(procCurto(e.processo)) : '') + (e.operador ? ' · 👷 ' + esc(e.operador) : '') + '</small></div></div>').join('') + '</div>'
      : '<div class="vazio">Nenhum movimento neste dia.</div>') +
    '<p class="muted" style="margin-top:10px">Toque num processo ou operador para filtrar a lista. Cada NF conta uma vez: quando começa e quando termina, mesmo que vá para vários tanks. Tank parcial = mexido no dia e ainda não lacrado.</p>';
  $('#gDiaA').onchange = () => gestorAcp(isoParaBr($('#gDiaA').value));
  $('#gAtualizar').onclick = () => gestorAcp(d.dia);
  if ($('#gLimpa')) $('#gLimpa').onclick = () => { APP._acpFiltro = ''; gestorAcp(d.dia); };
  // quadros "NFs iniciadas" / "NFs finalizadas": mostra quais NFs entraram na conta
  $$('[data-lst]').forEach(b => b.onclick = () => {
    const tipo = b.dataset.lst, box = $('#gLst');
    const aberto = box.dataset.tipo === tipo;
    $$('[data-lst]').forEach(x => x.classList.toggle('sel', !aberto && x === b));
    if (aberto) { box.innerHTML = ''; box.dataset.tipo = ''; return; }
    box.dataset.tipo = tipo;
    const fins = {};
    d.eventos.filter(e => e.tipo === 'nffim').forEach(e => fins[e.cliente + '|' + e.nf] = e);
    const lista = d.eventos.filter(e => e.tipo === tipo).slice().sort((a, b) => a.quando < b.quando ? -1 : 1);
    const linha = (e, i) => {
      const fim = fins[e.cliente + '|' + e.nf];
      const sit = tipo === 'nf' ? (fim ? '<span class="chip ok">finalizou ' + hora(fim.quando) + '</span>' : '<span class="chip aviso">em descarga</span>') : '';
      const peso = tipo === 'nf' ? (e.pesoNf ? nkg(e.pesoNf) + ' kg na NF' : '') : nkg(e.liquido) + ' kg' + (e.tanksNF > 1 ? ' em ' + e.tanksNF + ' tanks' : '');
      return '<tr><td class="n">' + (i + 1) + '</td><td><b>NF ' + esc(e.nf) + '</b>' + (e.placa ? ' · ' + esc(e.placa) : '') + '<br><small>' + esc(e.cliente || '') + ' · ' + esc(e.container || '') +
        (e.operador ? ' · 👷 ' + esc(e.operador) : '') + (peso ? ' · ' + peso : '') + '</small></td><td class="n">' + hora(e.quando) + (sit ? '<br>' + sit : '') + '</td></tr>';
    };
    box.innerHTML = '<div class="card"><h3 style="margin-top:0">' + (tipo === 'nf' ? 'NFs iniciadas' : 'NFs finalizadas') + ' em ' + esc(d.dia) + ' (' + lista.length + ')</h3>' +
      (lista.length ? '<table class="t acp"><tr><th class="n">#</th><th>NF</th><th class="n">Hora</th></tr>' + lista.map(linha).join('') + '</table>' : '<p class="muted">Nenhuma NF.</p>') +
      (tipo === 'nffim' ? '<p class="muted">Uma NF iniciada em outro dia aparece aqui no dia em que terminou.</p>' : '') + '</div>';
  });
  $$('tr[data-fil]').forEach(t => t.onclick = () => { APP._acpFiltro = APP._acpFiltro === t.dataset.fil ? '' : t.dataset.fil; gestorAcp(d.dia); });
}

async function gestorEst(dia) {
  const c = $('#gc');
  c.innerHTML = '<p class="muted"><span class="spin"></span>Carregando...</p>';
  const d = await API.chamar('estatisticas', dia ? { dia } : {});
  const tab = (lista) => lista.length ? '<table class="t"><tr><th>Nome</th><th class="n">Concluídos</th><th class="n">Intervalo médio</th></tr>' +
    lista.map(x => '<tr><td>' + esc(x.nome) + '</td><td class="n">' + x.concluidos + '</td><td class="n">' + min(x.intervaloMedio) + '</td></tr>').join('') + '</table>' : '<p class="muted">Sem dados.</p>';
  c.innerHTML = '<label class="l">Dia</label><input type="date" id="gDia" value="' + brParaIso(d.dia) + '">' +
    '<div class="stat" style="margin-top:12px"><div class="card"><b>' + d.concluidos + '</b>containers concluídos</div><div class="card"><b>' + min(d.intervaloMedio) + '</b>intervalo médio entre conclusões</div></div>' +
    '<h3>Por operador (dia)</h3>' + tab(d.porOperador) + '<h3>Por cliente (dia)</h3>' + tab(d.porCliente) +
    '<h3>Últimos 7 dias</h3><table class="t"><tr><th>Dia</th><th class="n">Concluídos</th><th class="n">Intervalo médio</th></tr>' +
    d.semana.map(x => '<tr><td>' + esc(x.dia) + '</td><td class="n">' + x.concluidos + '</td><td class="n">' + min(x.intervaloMedio) + '</td></tr>').join('') + '</table>' +
    '<h3>Média geral por operador</h3>' + tab(d.porOperadorGeral) +
    '<h3>Conclusões do dia</h3>' + (d.ultimos.length ? '<table class="t"><tr><th>Hora</th><th>Container</th><th>Operador</th><th class="n">Intervalo</th></tr>' +
      d.ultimos.map(x => '<tr><td>' + dataHora(x.conclusao).split(' ')[1] + '</td><td>' + esc(x.container) + '<br><small>' + esc(x.cliente) + '</small></td><td>' + esc(x.operador) + '</td><td class="n">' + min(x.intervalo_dia_min) + '</td></tr>').join('') + '</table>' : '<p class="muted">Nenhuma conclusão.</p>');
  $('#gDia').onchange = () => gestorEst(isoParaBr($('#gDia').value));
}

async function gestorOp() {
  const c = $('#gc');
  const lista = await API.chamar('operadores', {});
  c.innerHTML = '<div class="card"><label class="l">Novo operador</label><div class="lin"><input type="text" id="gNome" placeholder="Nome"><button class="btn prim peq" id="gAdd" style="flex:0 0 auto">Adicionar</button></div></div>' +
    lista.map(n => '<div class="card" style="display:flex;justify-content:space-between;align-items:center">👷 ' + esc(n) + ' <button class="lnk" data-rem="' + esc(n) + '">desativar</button></div>').join('');
  const atualizar = l => { APP.operadores = l; APP.guardarSessao(); gestorOp(); };
  $('#gAdd').onclick = async () => { const n = $('#gNome').value.trim(); if (n) atualizar(await API.chamar('operadores', { adicionar: n })); };
  $$('[data-rem]').forEach(b => b.onclick = async () => { if (confirm('Desativar ' + b.dataset.rem + '?')) atualizar(await API.chamar('operadores', { remover: b.dataset.rem })); });
}

async function gestorDiv() {
  const c = $('#gc');
  c.innerHTML = '<p class="muted"><span class="spin"></span>Carregando...</p>';
  const l = await API.chamar('divergencias');
  c.innerHTML = '<p class="muted">Diferenças entre o que está na planilha e a conta do app. O app <b>não</b> corrige a planilha sozinho.</p>' +
    (l.length ? '<table class="t"><tr><th>Processo / container</th><th>Campo</th><th class="n">Planilha</th><th class="n">App</th></tr>' +
      l.map(x => '<tr><td>' + esc(x.processo) + '<br><small>' + esc(x.container) + (x.nf ? ' · NF ' + esc(x.nf) : '') + ' · ' + esc(x.obs) + '</small></td><td>' + esc(x.campo) + '</td><td class="n">' + esc(nkg(x.planilha) || x.planilha) + '</td><td class="n">' + esc(nkg(x.calculado) || x.calculado) + '</td></tr>').join('') + '</table>'
      : '<div class="vazio">Nenhuma divergência registrada.</div>');
}

async function gestorImp() {
  const c = $('#gc');
  c.innerHTML = '<p class="muted"><span class="spin"></span>Carregando...</p>';
  const l = await API.chamar('importacao');
  const and = l.filter(x => x.em_andamento === 'SIM');
  const soma = k => and.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  c.innerHTML = '<p class="muted">Resultado da última importação dos processos. Processo em andamento = nem todos os tanks lacrados.</p>' +
    (l.length ? '<div class="stat"><div class="card"><b>' + soma('parciais') + '</b>parciais</div><div class="card"><b>' + soma('vazios') + '</b>vazios (já chegaram)</div><div class="card"><b>' + soma('pend_lacre') + '</b>p/ lacrar</div></div>' +
      '<p class="muted">Vazio = tank com DATA CHEGADA preenchida na Relação de Tanks e ainda sem carga. Soma dos processos em andamento.</p>' : '') +
    (l.length ? '<table class="t"><tr><th>Processo</th><th class="n">Lacrados</th><th>Situação</th></tr>' +
      l.map(x => '<tr><td>' + esc(x.processo) + '<br><small>' + esc(x.cliente) + ' · ' + esc(x.planilha) + (x.obs ? ' · ' + esc(x.obs) : '') + '</small></td><td class="n">' + esc(x.lacrados) + '/' + esc(x.qtd) +
        '</td><td>' + (x.em_andamento === 'SIM' ? '<span class="chip aviso">em andamento</span>' : '<span class="chip ok">finalizado</span>') +
        '<br><small>' + esc(x.parciais) + ' parc. · ' + esc(x.vazios || 0) + ' vazios · ' + esc(x.pend_lacre) + ' p/ lacrar · ' + esc(x.aguard_aprov) + ' aguard.</small></td></tr>').join('') + '</table>'
      : '<div class="vazio">A importação ainda não foi rodada.</div>');
}
