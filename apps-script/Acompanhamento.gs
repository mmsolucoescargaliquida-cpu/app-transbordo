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
      // NF zerou pelas contas mas o operador disse que NÃO acabou → divergência com a obs dele
      if (c.divergenciaNF && !a.divergenciaNF) {
        const d = c.divergenciaNF;
        anexar_('Divergencias', { quando: agora_(), origem: 'app', cliente: rec.cliente, processo: nomeProcesso, container: rec.container, nf: c.nf,
          campo: 'NF zerou pelas contas e não acabou', planilha: '', calculado: d.saldo, obs: (d.obs || '') + ' — ' + (d.operador || rec.operador) + (c.placa ? ' · placa ' + c.placa : '') });
        log_(d.operador || rec.operador, 'divergência NF', nomeProcesso, rec.container, { nf: c.nf, placa: c.placa, saldo: d.saldo, obs: d.obs });
      }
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

  // 1) NFs = veículos. Cada NF conta UMA vez: quando começou (1ª carreta lançada) e quando foi encerrada.
  //    Se a mesma NF vai para outro tank, aparece na linha do tempo mas não soma de novo.
  const porNF = {};
  const tanksStatus = {};
  linhas_('Containers').forEach(l => {
    const c = JSON.parse(l.json || '{}');
    tanksStatus[l.processoId + '|' + l.container] = c.status || l.status;
    (c.carretas || []).forEach(k => {
      if (String(k.id || '').indexOf('imp-') === 0 || !k.nf) return;      // veio da importação da planilha, não do app
      const chave = (c.cliente || l.cliente) + '|' + k.nf;
      (porNF[chave] = porNF[chave] || []).push({ k, c, l });
    });
  });
  Object.keys(porNF).forEach(ch => {
    const lista = porNF[ch].sort((a, b) => quandoIso_(a.k.criado) < quandoIso_(b.k.criado) ? -1 : 1);
    lista.forEach((x, i) => {
      const k = x.k, q = quandoIso_(k.criado);
      const base = { operador: k.operador || x.c.operador || '', processo: nomeProc(x.l.processoId), cliente: x.c.cliente || x.l.cliente,
        container: x.l.container, nf: k.nf, placa: k.placa || '' };
      if (doDia(q)) ev.push(Object.assign({}, base, i === 0
        ? { quando: q, tipo: 'nf', pesoNf: num_(k.pesoNf), texto: 'Iniciou NF ' + k.nf + (k.placa ? ' · placa ' + k.placa : '') + (num_(k.pesoNf) ? ' · NF ' + num_(k.pesoNf) + ' kg' : '') }
        : { quando: q, tipo: 'nfcont', texto: 'NF ' + k.nf + ' continuou neste tank (saldo da NF)' }));
    });
    // fim: a carreta marcada como "NF encerrada" (hora gravada a partir de 05/12; antes disso, a hora em que a carreta foi lançada)
    const ult = lista[lista.length - 1];
    const fim = lista.filter(x => x.k.encerrada).pop() || (!ult.k.divergenciaNF && num_(ult.k.saldo) !== null && num_(ult.k.liquido) !== null && num_(ult.k.saldo) <= 0 ? ult : null);   // marcada como encerrada, ou saldo zerou
    if (fim) {
      const q = quandoIso_(fim.k.encerradaEm || fim.k.criado);
      const liq = lista.reduce((s, x) => s + (num_(x.k.liquido) || 0), 0);
      if (doDia(q)) ev.push({ quando: q, tipo: 'nffim', operador: fim.k.operador || fim.c.operador || '', processo: nomeProc(fim.l.processoId), cliente: fim.c.cliente || fim.l.cliente,
        container: fim.l.container, nf: fim.k.nf, liquido: liq, tanksNF: lista.length,
        texto: 'Finalizou NF ' + fim.k.nf + (fim.k.placa ? ' · placa ' + fim.k.placa : '') + ' · ' + liq + ' kg' + (lista.length > 1 ? ' em ' + lista.length + ' tanks' : '') + ' (veículo descarregado)' });
    }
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
    else if (acao === 'divergência NF') { e.tipo = 'divnf'; e.nf = d.nf; e.texto = 'NF ' + (d.nf || '') + ' zerou pelas contas mas NÃO acabou · obs: ' + (d.obs || ''); }
    else if (acao === 'NF encerrada') return;   // já aparece como "Finalizou NF" (vem das carretas)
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
  // tank finalizado = finalizou no dia e hoje está lacrado/concluído; tank parcial = mexido no dia e ainda não concluído
  const idProc = {};
  Object.keys(procs).forEach(id => idProc[procs[id].nome] = id);
  const statusDe = e => tanksStatus[(idProc[e.processo] || e.processo) + '|' + e.container] || '';
  const agrupa = campo => {
    const g = {};
    ev.forEach(e => {
      const k = e[campo] || '—';
      const x = g[k] = g[k] || { nome: k, cliente: e.cliente, nfIni: 0, nfFim: 0, kg: 0, fin: {}, parc: {}, fotos: 0, primeiro: e.quando, ultimo: e.quando };
      if (e.tipo === 'nf') x.nfIni++;
      if (e.tipo === 'nffim') { x.nfFim++; x.kg += Number(e.liquido) || 0; }
      if (e.container) {
        const st = statusDe(e), id = e.processo + '|' + e.container;
        if (st === 'concluido') { if (e.tipo === 'finalizar') x.fin[id] = true; }
        else if (st) x.parc[id] = true;
      }
      if (e.tipo === 'foto') x.fotos++;
      if (e.quando < x.primeiro) x.primeiro = e.quando;
      if (e.quando > x.ultimo) x.ultimo = e.quando;
    });
    return Object.keys(g).map(k => Object.assign(g[k], { tanksFin: Object.keys(g[k].fin).length, tanksParc: Object.keys(g[k].parc).length, fin: undefined, parc: undefined }))
      .sort((a, b) => a.ultimo < b.ultimo ? 1 : -1);
  };
  const tot = agrupa('dia_inteiro_');   // todos os eventos num grupo só
  const t0 = tot[0] || { nfIni: 0, nfFim: 0, kg: 0, tanksFin: 0, tanksParc: 0 };
  return {
    dia,
    resumo: { nfIni: t0.nfIni, nfFim: t0.nfFim, kg: t0.kg, tanksFin: t0.tanksFin, tanksParc: t0.tanksParc, fotos: ev.filter(e => e.tipo === 'foto').length },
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
