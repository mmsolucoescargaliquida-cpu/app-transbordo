/**
 * Horários e produtividade: intervalo entre a conclusão de um container e a do próximo.
 */

function registrarEstatistica_(rec, p) {
  const conclusao = new Date(rec.conclusao);
  const dia = fmtData_(conclusao);
  const est = linhas_('Estatisticas');
  const ts = x => new Date(x.conclusao).getTime();
  const doProc = est.filter(x => x.processo === p.nome).map(ts).filter(t => t < conclusao.getTime());
  const doDia = est.filter(x => String(x.data) === dia || fmtDataSegura_(x.data) === dia).map(ts).filter(t => t < conclusao.getTime());
  const intervalo = arr => arr.length ? Math.round((conclusao.getTime() - Math.max.apply(null, arr)) / 60000) : '';
  anexar_('Estatisticas', { data: dia, cliente: rec.cliente, processo: p.nome, container: rec.container, operador: rec.operador,
    inicio: rec.inicio || '', conclusao: rec.conclusao, intervalo_processo_min: intervalo(doProc), intervalo_dia_min: intervalo(doDia) });
}

function fmtDataSegura_(v) {
  try { return Object.prototype.toString.call(v) === '[object Date]' ? fmtData_(v) : String(v); } catch (e) { return String(v); }
}

/** Tela de gestor: concluídos no dia, intervalo médio, média por operador e por cliente. */
function apiEstatisticas_(r) {
  const dia = r.dia || fmtData_(new Date());
  const est = linhas_('Estatisticas').map(x => Object.assign(x, { data: fmtDataSegura_(x.data) }));
  const doDia = est.filter(x => x.data === dia);
  const media = arr => { const v = arr.map(Number).filter(n => n > 0); return v.length ? Math.round(v.reduce((s, n) => s + n, 0) / v.length) : null; };
  const agrupar = (lista, campo) => {
    const g = {};
    lista.forEach(x => { const k = x[campo] || '—'; (g[k] = g[k] || []).push(x); });
    return Object.keys(g).map(k => ({ nome: k, concluidos: g[k].length, intervaloMedio: media(g[k].map(x => x.intervalo_dia_min)) }))
      .sort((a, b) => b.concluidos - a.concluidos);
  };
  // últimos 7 dias
  const dias = [];
  for (let i = 6; i >= 0; i--) {
    const d = fmtData_(new Date(Date.now() - i * 86400000));
    const l = est.filter(x => x.data === d);
    dias.push({ dia: d, concluidos: l.length, intervaloMedio: media(l.map(x => x.intervalo_dia_min)) });
  }
  return {
    dia,
    concluidos: doDia.length,
    intervaloMedio: media(doDia.map(x => x.intervalo_dia_min)),
    porOperador: agrupar(doDia, 'operador'),
    porCliente: agrupar(doDia, 'cliente'),
    porOperadorGeral: agrupar(est, 'operador'),
    semana: dias,
    ultimos: doDia.slice(-30).reverse()
  };
}
