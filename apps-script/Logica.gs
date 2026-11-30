/**
 * Regras do transbordo: cálculos, saldo de NF entre containers/processos, status do container.
 *
 *  P.BRUTO (container) = soma dos P.LÍQUIDO das carretas
 *  P.TOTAL             = P.BRUTO + TARA REAL
 *  SALDO DA NF         = saldo anterior da NF − P.LÍQUIDO desta carreta (1ª vez: PESO TOTAL DA NF)
 */

function calcular_(rec) {
  const bruto = (rec.carretas || []).reduce((s, c) => s + (num_(c.liquido) || 0), 0);
  const taraReal = num_(rec.taraReal) || 0;
  return { bruto, total: bruto + taraReal };
}

function contaFotos_(rec, k) { return (rec.fotos || []).filter(f => f.tipo === k).length; }

/** Lacrado = tem lacre digitado e pelo menos uma foto por lacre. */
function lacrado_(rec) {
  const n = (rec.lacres || []).length;
  return n > 0 && contaFotos_(rec, 'lacre') >= n;
}

/** O que falta para finalizar (lista de textos). */
function faltando_(rec) {
  const f = [];
  const tipos = TIPOS_FOTO[rec.tipo] || TIPOS_FOTO.iso;
  if (!rec.operador) f.push('Falta o nome do operador');
  if (!containerValido_(rec.container)) f.push('Nº do container não confere (dígito verificador)');
  if (!rec.tipo) f.push('Falta o tipo (dry ou isotank)');
  if (num_(rec.tara) === null) f.push('Falta a tara');
  if (num_(rec.taraReal) === null) f.push('Falta a tara real');
  if (rec.tipo === 'dry') { /* dry: sem regra de MGW */ }
  else if (num_(rec.mgw) === null) f.push('Falta o MGW');
  else if (num_(rec.mgw) < 33000) f.push('MGW menor que 33.000 kg');
  if (!(rec.carretas || []).length) f.push('Falta lançar a carga (carreta)');
  (rec.carretas || []).forEach((c, i) => {
    const n = 'Carreta ' + (i + 1) + ': ';
    if (!c.data) f.push(n + 'falta a data');
    if (!c.placa) f.push(n + 'falta a placa');
    if (!c.nf) f.push(n + 'falta a nota fiscal');
    if (num_(c.pesoNf) === null) f.push(n + 'falta o peso total da NF');
    if (!c.usina) f.push(n + 'falta a usina');
    if (num_(c.liquido) === null) f.push(n + 'falta o peso líquido');
    if (rec.cliente === 'LWART' && !c.produto) f.push(n + 'falta o produto');
  });
  if (!(rec.lacres || []).length) f.push('Falta digitar o lacre');
  tipos.filter(t => t.req && t.k !== 'lacre' && t.k !== 'balanca').forEach(t => { if (!contaFotos_(rec, t.k)) f.push('Falta foto: ' + t.t.toLowerCase()); });
  if (contaFotos_(rec, 'balanca') < Math.max(1, (rec.carretas || []).length)) f.push('Faltam fotos de balança/NF (uma por carreta)');
  if (contaFotos_(rec, 'lacre') < Math.max(1, (rec.lacres || []).length)) f.push('Faltam fotos de lacre (uma por lacre)');
  return f;
}

/** Média do P.BRUTO dos containers já lacrados do processo (exceto o próprio). */
function mediaLacrados_(processoId, container) {
  const l = containersDoProcesso_(processoId).filter(r => r.container !== container && r.status === 'concluido' && r.calc && r.calc.bruto > 0);
  if (!l.length) return null;
  return l.reduce((s, r) => s + r.calc.bruto, 0) / l.length;
}

/**
 * Status do container:
 *  concluido            — finalizado, com lacre e foto de lacre
 *  pendente_lacre       — DRY cheio (±100 kg da média dos lacrados, ou aprovado), sem lacre
 *  aguardando_aprovacao — DRY sem lacre com diferença > 100 kg (ou sem lacrados p/ comparar): operador TEM que responder
 *  parcial              — isotank sem lacre, ou DRY abaixo do cheio
 *  vazio                — sem carga
 */
function definirStatus_(rec, finalizado) {
  const bruto = rec.calc.bruto;
  if (finalizado && lacrado_(rec)) return 'concluido';
  if (rec.status === 'concluido' && (rec.lacres || []).length && contaFotos_(rec, 'lacre') > 0) return 'concluido';
  if (!bruto) return lacrado_(rec) ? 'parcial' : 'vazio';
  if (rec.tipo !== 'dry') return 'parcial';
  if (lacrado_(rec)) return 'parcial'; // lacrado mas sem finalizar (faltam outras etapas)
  // DRY com peso e sem lacre
  const ap = rec.aprovacao;
  if (ap && Math.abs((ap.bruto || 0) - bruto) < 1) return ap.resposta === 'sim' ? 'pendente_lacre' : 'parcial';
  const media = mediaLacrados_(rec.processoId, rec.container);
  if (media !== null && Math.abs(bruto - media) <= TOLERANCIA_CHEIO_KG) return 'pendente_lacre';
  return 'aguardando_aprovacao';
}

/**
 * Recalcula os saldos das NFs do cliente, repassando todas as carretas de todos os containers
 * (de qualquer processo do cliente) na ordem em que foram descarregadas.
 * Atualiza c.saldo em cada carreta e a aba NFs. Retorna {nf: {pesoTotal, saldo}}.
 */
function recalcularNFs_(cliente, nfsTocadas, registrosExtras) {
  const regs = containersDoCliente_(cliente);
  (registrosExtras || []).forEach(x => {
    const i = regs.findIndex(r => r.processoId === x.processoId && r.container === x.container);
    if (i >= 0) regs[i] = x; else regs.push(x);
  });
  const ledger = nfsDoCliente_(cliente);
  const todas = [];
  regs.forEach(r => (r.carretas || []).forEach(c => { if (c.nf) todas.push({ r, c }); }));
  const chaveOrdem = c => {
    const m = String(c.data || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const d = m ? m[3] + m[2] + m[1] : '99999999';
    // mesmo dia: linhas importadas com saldo digitado vêm na ordem do saldo (maior primeiro — o saldo da NF só diminui),
    // porque na planilha às vezes a carreta é lançada numa linha abaixo de outra que aconteceu depois
    const ancora = c.saldoAntes !== undefined && c.saldoAntes !== null && c.saldoAntes !== '' ? String(999999999 - Math.round(num_(c.saldoAntes) || 0)).padStart(9, '0') : '999999999';
    return d + '|' + ancora + '|' + String(c.criado || '') + '|' + String(c.ordem || 0).padStart(6, '0');
  };
  todas.sort((a, b) => chaveOrdem(a.c) < chaveOrdem(b.c) ? -1 : 1);
  const res = {};
  todas.forEach(({ c }) => {
    const nf = String(c.nf);
    if (nfsTocadas && nfsTocadas.indexOf(nf) < 0) return;
    if (!res[nf]) {
      const pt = ledger[nf] && ledger[nf].pesoTotal ? ledger[nf].pesoTotal : num_(c.pesoNf);
      res[nf] = { pesoTotal: pt, saldo: pt, encerrada: false };
    }
    if (!res[nf].pesoTotal && num_(c.pesoNf)) { res[nf].pesoTotal = num_(c.pesoNf); res[nf].saldo = res[nf].pesoTotal; }
    // âncora da importação: a NF entrou neste processo com saldo vindo de outro processo (já finalizado ou não)
    if (c.saldoAntes !== undefined && c.saldoAntes !== null && c.saldoAntes !== '') res[nf].saldo = num_(c.saldoAntes);
    c.pesoNf = res[nf].pesoTotal;
    res[nf].saldo = (res[nf].saldo || 0) - (num_(c.liquido) || 0);
    c.saldo = res[nf].saldo;
    if (c.encerrada) res[nf].encerrada = true;
  });
  Object.keys(res).forEach(nf => {
    const x = res[nf];
    let status = 'em distribuição';
    if (x.encerrada) status = x.saldo < 0 ? 'SOBRA' : (x.saldo > 0 ? 'FALTA' : 'ENCERRADA'); // SOBRA = carregou a mais que a NF · FALTA = carreta acabou antes
    x.status = status;
    gravarNF_(cliente, nf, { pesoTotal: x.pesoTotal, saldo: x.saldo, status });
  });
  return { nfs: res, regs };
}

/** Em quais processos do cliente cada NF já foi descarregada: { nf: ['nome do processo', ...] } (ordem de lançamento). */
function processosDasNFs_(cliente) {
  const nomes = {};
  linhas_('Processos').forEach(p => nomes[p.processoId] = p.nome);
  const out = {};
  containersDoCliente_(cliente).forEach(r => (r.carretas || []).forEach(c => {
    if (!c.nf) return;
    const n = nomes[r.processoId] || r.processoId;
    out[c.nf] = out[c.nf] || [];
    if (out[c.nf].indexOf(n) < 0) out[c.nf].push(n);
  }));
  return out;
}

/** Avisos de peso fora do mínimo/máximo (não bloqueiam). */
function avisosPeso_(rec, processo) {
  const av = [];
  const bruto = rec.calc.bruto;
  if (!bruto) return av;
  const dens = num_(rec.densidade) || num_(processo && processo.densidade) || (rec.tipo === 'dry' ? 1.26 : num_(config_('DENSIDADE_PADRAO', '0.93')));
  const lit = num_(rec.litragem);
  if (rec.tipo === 'dry' && lit) {
    const min = (lit - 500) * dens, max = (lit + 500) * dens;
    if (bruto < min || bruto > max) av.push('Peso ' + bruto + ' kg fora da faixa do flexitank (' + Math.round(min) + ' a ' + Math.round(max) + ' kg)');
  }
  if (rec.tipo !== 'dry' && lit) {
    const min = lit * 0.8 * dens, max = lit * 0.98 * dens;
    if (bruto < min) av.push('Enchimento abaixo de 80% (' + bruto + ' kg; mínimo ' + Math.round(min) + ' kg)');
    if (bruto > max) av.push('Enchimento acima de 98% (' + bruto + ' kg; máximo ' + Math.round(max) + ' kg)');
  }
  const mgw = num_(rec.mgw);
  if (rec.tipo !== 'dry' && mgw && rec.calc.total > mgw) av.push('P.TOTAL ' + rec.calc.total + ' kg acima do MGW (' + mgw + ' kg)');
  return av;
}

/** Produto digitado diferente do produto do processo (Relação de Tanks). */
function avisosProduto_(rec, processo) {
  const prod = processo && processo.produto;
  if (!prod) return [];
  const p = chaveTexto_(prod);
  return (rec.carretas || []).filter(c => c.produto && chaveTexto_(c.produto) !== p)
    .map(c => 'Produto "' + c.produto + '" (NF ' + (c.nf || '?') + ') não é o produto do processo: ' + prod);
}

/**
 * Peso padrão de um tank cheio (P.BRUTO = líquido): média dos lacrados do processo;
 * se o processo ainda não tem lacrado, média dos lacrados do mesmo cliente e tipo (últimos 30).
 */
function pesoPadrao_(p, regs) {
  // 1º: padrão fixo da aba Config — chave "PADRAO_<CLIENTE>" ou "PADRAO_<CLIENTE>_<produto no nome do processo>" (o mais específico vence)
  const sem = s => semAcento_(String(s || '')).toUpperCase().replace(/\s+/g, ' ').trim();
  const alvo = sem(p.nome + ' ' + (p.produto || ''));
  const fixo = linhas_('Config').map(r => ({ k: sem(r.chave), v: num_(r.valor) })).filter(r => r.v > 0 && r.k.indexOf('PADRAO_' + sem(p.cliente)) === 0)
    .map(r => ({ v: r.v, termo: r.k.slice(('PADRAO_' + sem(p.cliente)).length).replace(/^_/, '').trim() }))
    .filter(r => !r.termo || alvo.indexOf(r.termo) >= 0).sort((a, b) => b.termo.length - a.termo.length)[0];
  if (fixo) return { bruto: fixo.v, origem: 'fixo', n: 0 };
  const ok = r => r.status === 'concluido' && r.calc && r.calc.bruto > 0;
  const med = l => Math.round(l.reduce((s, r) => s + r.calc.bruto, 0) / l.length);
  const doProc = regs.filter(ok);
  if (doProc.length) return { bruto: med(doProc), origem: 'processo', n: doProc.length };
  const tipo = p.tipo || (ehDry_(p.nome, p.cliente) ? 'dry' : 'iso');
  const doCli = linhas_('Containers').filter(l => l.cliente === p.cliente && l.status === 'concluido').map(l => JSON.parse(l.json || '{}'))
    .filter(r => ok(r) && (r.tipo || 'iso') === tipo).sort((a, b) => String(b.conclusao || '').localeCompare(String(a.conclusao || ''))).slice(0, 30);
  if (doCli.length) return { bruto: med(doCli), origem: 'cliente', n: doCli.length };
  return null;
}
