/* Telas de gestor (PIN de admin) */
const min = v => (v === null || v === undefined || v === '') ? '—' : (v >= 60 ? Math.floor(v / 60) + 'h ' + (v % 60) + 'min' : v + ' min');

TELAS.gestor = async () => {
  if (APP.nivel !== 'admin') { T().innerHTML = '<div class="faltas">Entre com o PIN de admin para ver esta tela.</div>'; return; }
  APP.titulo('Gestor', 'Produtividade e conferência');
  T().innerHTML = '<div class="seg" id="abas"><button data-a="est" class="sel">Estatísticas</button><button data-a="op">Operadores</button><button data-a="div">Divergências</button><button data-a="imp">Importação</button></div><div id="gc" style="margin-top:12px"></div>';
  const abas = { est: gestorEst, op: gestorOp, div: gestorDiv, imp: gestorImp };
  $$('#abas button').forEach(b => b.onclick = () => { $$('#abas button').forEach(x => x.classList.toggle('sel', x === b)); abas[b.dataset.a](); });
  gestorEst();
};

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
