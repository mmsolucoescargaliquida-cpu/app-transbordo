/* Acompanhamento do gestor: o que está sendo feito no app (substitui o acompanhamento pelo WhatsApp). */

/** No salvar: registra no Log o peso lançado e a NF encerrada de cada carreta (só o que mudou). */
function logCarretas_(rec, anterior, nomeProcesso) {
  try {
    const antes = {};
    (anterior.carretas || []).forEach(c => antes[c.id] = c);
    (rec.carretas || []).forEach(c => {
      const a = antes[c.id] || {};
      const liq = num_(c.liquido), liqA = num_(a.liquido);
      if (liq !== null && liq !== liqA)
        log_(rec.operador, 'peso lançado', nomeProcesso, rec.container, { nf: c.nf, placa: c.placa, liquido: liq, saldo: num_(c.saldo) });
      if (c.encerrada && !a.encerrada)
        log_(rec.operador, 'NF encerrada', nomeProcesso, rec.container, { nf: c.nf, placa: c.placa, saldo: num_(c.saldo) });
    });
  } catch (e) {}
}

function quandoIso_(v) {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d) ? '' : d.toISOString();
}

/** Linha do tempo do dia + resumos por processo e por operador. r.dia = 'dd/MM/yyyy' (padrão: hoje). */
function apiAtividade_(r) {
  const dia = r.dia || fmtData_(new Date());
  const doDia = iso => iso && fmtData_(new Date(iso)) === dia;
  const procs = {};
  linhas_('Processos').forEach(p => procs[p.processoId] = { nome: p.nome, cliente: p.cliente });
  const nomeProc = x => (procs[x] && procs[x].nome) || x || '';
  const clienteDe = {};
  Object.keys(procs).forEach(id => clienteDe[procs[id].nome] = procs[id].cliente);
  const ev = [];

  // 1) NFs iniciadas: carretas criadas no dia (vale também para o que já foi feito antes deste registro existir)
  linhas_('Containers').forEach(l => {
    const c = JSON.parse(l.json || '{}');
    (c.carretas || []).forEach(k => {
      if (String(k.id || '').indexOf('imp-') === 0) return;      // veio da importação da planilha, não do app
      const q = quandoIso_(k.criado);
      if (!doDia(q) || !k.nf) return;
      ev.push({ quando: q, operador: k.operador || c.operador || '', tipo: 'nf', processo: nomeProc(l.processoId), cliente: c.cliente || l.cliente,
        container: l.container, nf: k.nf, placa: k.placa || '', pesoNf: num_(k.pesoNf), liquido: num_(k.liquido), encerrada: !!k.encerrada,
        texto: 'Iniciou NF ' + k.nf + (k.placa ? ' · placa ' + k.placa : '') + (num_(k.pesoNf) ? ' · NF ' + num_(k.pesoNf) + ' kg' : '') });
    });
  });

  // 2) o resto vem do Log
  const sh = aba_('Log'), n = sh.getLastRow();
  const ini = Math.max(2, n - 6000);
  const vals = n >= 2 ? sh.getRange(ini, 1, n - ini + 1, ABAS.Log.length).getValues() : [];
  vals.forEach(v => {
    const q = quandoIso_(v[0]);
    if (!doDia(q)) return;
    const operador = v[1], acao = String(v[2] || ''), processo = nomeProc(v[3]), container = v[4];
    if (operador === 'sistema' || operador === 'admin') return;
    let d = {}; try { d = JSON.parse(v[5]); } catch (e) { d = { txt: v[5] }; }
    if (typeof d !== 'object' || d === null) d = { txt: v[5] };
    const e = { quando: q, operador, processo, cliente: clienteDe[processo] || '', container, tipo: acao };
    if (acao === 'peso lançado') { e.tipo = 'peso'; e.liquido = d.liquido; e.nf = d.nf; e.texto = 'Lançou ' + d.liquido + ' kg da NF ' + (d.nf || '') + (d.placa ? ' (' + d.placa + ')' : ''); }
    else if (acao === 'NF encerrada') { e.tipo = 'encerrada'; e.nf = d.nf; e.texto = 'NF ' + (d.nf || '') + ' encerrada' + (d.saldo ? ' · saldo ' + d.saldo + ' kg' : ''); }
    else if (acao === 'finalizar') { e.tipo = 'finalizar'; e.bruto = d.bruto; e.texto = 'Finalizou o tank' + (d.bruto ? ' · ' + d.bruto + ' kg' : '') + (d.status === 'concluido' ? ' ✓ lacrado' : d.status ? ' (' + d.status + ')' : ''); }
    else if (acao === 'salvar') { e.tipo = 'salvar'; e.bruto = d.bruto; e.texto = 'Salvou parcial' + (d.bruto ? ' · ' + d.bruto + ' kg no tank' : ''); }
    else if (acao.indexOf('foto ') === 0) { e.tipo = 'foto'; e.texto = 'Foto: ' + acao.slice(5); }
    else if (acao === 'apagar foto') { e.tipo = 'apagou'; e.texto = 'Apagou foto ' + (d.txt || ''); }
    else if (acao.indexOf('aprovação') === 0) { e.tipo = 'aprovacao'; e.texto = acao; }
    else e.texto = acao;
    ev.push(e);
  });
  ev.sort((a, b) => a.quando < b.quando ? 1 : -1);

  // resumos (contam tudo, antes de agrupar a linha do tempo)
  const nfs = ev.filter(e => e.tipo === 'nf');
  const fins = ev.filter(e => e.tipo === 'finalizar');
  const agrupa = campo => {
    const g = {};
    ev.forEach(e => {
      const k = e[campo] || '—';
      const x = g[k] = g[k] || { nome: k, cliente: e.cliente, tanks: {}, nfs: 0, kg: 0, finalizados: {}, fotos: 0, primeiro: e.quando, ultimo: e.quando };
      if (e.container) x.tanks[e.container] = true;
      if (e.tipo === 'nf') { x.nfs++; x.kg += Number(e.liquido) || 0; }
      if (e.tipo === 'finalizar') x.finalizados[e.container] = true;
      if (e.tipo === 'foto') x.fotos++;
      if (e.quando < x.primeiro) x.primeiro = e.quando;
      if (e.quando > x.ultimo) x.ultimo = e.quando;
    });
    return Object.keys(g).map(k => Object.assign(g[k], { tanks: Object.keys(g[k].tanks).length, finalizados: Object.keys(g[k].finalizados).length }))
      .sort((a, b) => a.ultimo < b.ultimo ? 1 : -1);
  };
  const tanks = {};
  ev.forEach(e => { if (e.container) tanks[e.processo + '|' + e.container] = true; });
  const fz = {};
  fins.forEach(e => fz[e.container] = true);
  return {
    dia,
    resumo: { nfs: nfs.length, kg: nfs.reduce((s, e) => s + (Number(e.liquido) || 0), 0), tanks: Object.keys(tanks).length,
      finalizados: Object.keys(fz).length, fotos: ev.filter(e => e.tipo === 'foto').length },
    porProcesso: agrupa('processo'),
    porOperador: agrupa('operador'),
    eventos: compactar_(ev).slice(0, 500)
  };
}

/** Linha do tempo enxuta: fotos seguidas do mesmo tank viram uma linha; "salvou parcial" repetido some. */
function compactar_(ev) {
  const out = [];
  const JANELA = 20 * 60000;
  const t = e => new Date(e.quando).getTime();
  ev.forEach(e => {   // ev vem do mais novo para o mais velho
    const ant = out[out.length - 1];
    const mesmo = ant && ant.container === e.container && ant.processo === e.processo && ((ant._iniT || t(ant)) - t(e)) < JANELA;
    if (e.tipo === 'foto' && mesmo && ant.tipo === 'foto') {
      ant.n = (ant.n || 1) + 1;
      const k = e.texto.replace(/^Foto: /, '');
      if (ant.kinds.indexOf(k) < 0) ant.kinds.push(k);
      ant._iniT = t(e);
      ant.texto = ant.n + ' fotos (' + ant.kinds.join(', ') + ')';
      return;
    }
    if ((e.tipo === 'salvar' || e.tipo === 'aprovacao') && mesmo && ant.tipo === e.tipo) return;
    const novo = Object.assign({}, e);
    if (e.tipo === 'foto') { novo.kinds = [e.texto.replace(/^Foto: /, '')]; }
    if (e.tipo === 'aprovacao') novo.texto = /sim/.test(e.texto) ? 'Confirmou peso fora da média' : 'Recusou peso fora da média (vai conferir)';
    out.push(novo);
  });
  out.forEach(e => { delete e._iniT; delete e.kinds; });
  return out;
}
