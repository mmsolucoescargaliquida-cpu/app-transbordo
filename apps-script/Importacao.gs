/**
 * Importação dos processos em andamento a partir das planilhas e fotos que já existem.
 * NUNCA altera as planilhas de processo. Modo 'leitura' só gera o relatório (abas Importação e Divergencias).
 * Modo 'aplicar' também carrega os containers na base do app.
 *
 * Rodar pelo editor:  importarLeitura()  → conferir  → importarAplicar()
 */

function importarLeitura() { return importarTudo_('leitura'); }
function importarAplicar() { return importarTudo_('aplicar'); }

function importarTudo_(modo) {
  const inicio = Date.now();
  const props = PropertiesService.getScriptProperties();
  const cursor = JSON.parse(props.getProperty('IMPORT_CURSOR') || 'null');
  const fila = [];
  Object.keys(CLIENTES).forEach(cli => listarProcessosDrive_(cli).forEach(p => fila.push({ cli, id: p.id })));
  let i = cursor && cursor.modo === modo ? cursor.i : 0;
  if (i === 0) {
    const div = aba_('Divergencias'), imp = aba_('Importação');
    if (div.getLastRow() > 1) {
      const linhas = linhas_('Divergencias').filter(r => r.origem === 'importação').map(r => r._linha).reverse();
      linhas.forEach(l => div.deleteRow(l));
    }
    if (imp.getLastRow() > 1) imp.getRange(2, 1, imp.getLastRow() - 1, ABAS['Importação'].length).clearContent();
    const rel = aba_('Relatório');
    if (rel.getLastRow() > 1) rel.getRange(2, 1, rel.getLastRow() - 1, ABAS['Relatório'].length).clearContent();
  }
  for (; i < fila.length; i++) {
    if (Date.now() - inicio > 4.5 * 60 * 1000) {
      props.setProperty('IMPORT_CURSOR', JSON.stringify({ modo, i }));
      ScriptApp.newTrigger(modo === 'leitura' ? 'importarLeitura' : 'importarAplicar').timeBased().after(60 * 1000).create();
      return 'Continua em 1 minuto (' + i + '/' + fila.length + ')';
    }
    try { importarProcesso_(fila[i].cli, fila[i].id, modo); }
    catch (e) { anexar_('Importação', { quando: agora_(), cliente: fila[i].cli, processo: fila[i].id, obs: 'ERRO: ' + e.message }); }
  }
  props.deleteProperty('IMPORT_CURSOR');
  ScriptApp.getProjectTriggers().filter(t => /^importar(Leitura|Aplicar)$/.test(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  log_('sistema', 'importação ' + modo, '', '', fila.length + ' processos');
  let envio = '';
  if (modo === 'aplicar') { try { envio = ' | ' + enviarRelatorio_(); } catch (e) { envio = ' | e-mail não enviado: ' + e.message; } }
  return 'Importação (' + modo + ') concluída: ' + fila.length + ' processos' + envio;
}

/** Lê um processo inteiro (planilha + relação + fotos) e monta os registros. */
function lerProcessoCompleto_(cliente, processoId) {
  const pasta = DriveApp.getFolderById(processoId);
  const nome = pasta.getName().trim();
  const planilha = planilhaDoProcesso_(pasta);
  const tipo = ehDry_(nome, cliente) ? 'dry' : 'iso';
  const out = { processoId, cliente, nome, planilha, tipo, cab: {}, produto: '', previstos: [], registros: [], obs: [] };
  let est = null, vals = null;
  if (planilha) {
    const h = abrirParaLeitura_(planilha);
    try {
      const sh = abaEstufagem_(h.ss);
      vals = sh.getDataRange().getValues();
      est = lerEstufagem_(vals, sh.getDataRange().getFormulas());
      const rel = lerRelacao_(h.ss);
      out.produto = rel.produto;
      out.previstos = rel.tanks;
      // abas renomeadas "FINALIZADO-<container>"
      out.finalizadosAba = h.ss.getSheets().map(s => s.getName()).filter(n => /^FINALIZADO/i.test(n.trim()))
        .map(n => n.toUpperCase().replace(/^FINALIZADO\s*-?\s*/, '').replace(/[^A-Z0-9]/g, ''));
    } finally { fecharLeitura_(h); }
    if (est.erro) out.obs.push(est.erro);
  } else out.obs.push('Processo sem planilha');

  const ref = new Date();
  const porContainer = {};
  if (est && !est.erro) {
    out.cab = est.cab;
    est.blocos.forEach(b => {
      if (b.orfao) { out.obs.push('Linha ' + (b.linha + 1) + ': carreta sem container acima'); return; }
      const r = blocoParaRegistro_(vals, est, b, ref);
      if (!/\d{5,}/.test(r.container)) { out.obs.push('Linha ' + (b.linha + 1) + ': "' + r.container + '" não é container (ignorado)'); return; }
      if (porContainer[r.container]) { // container repetido: junta as carretas
        porContainer[r.container].carretas = porContainer[r.container].carretas.concat(r.carretas);
        ['lacres'].forEach(k => { if (!porContainer[r.container][k].length) porContainer[r.container][k] = r[k]; });
      } else porContainer[r.container] = r;
    });
  }
  // containers que só existem na Relação de Tanks ou só nas pastas de fotos
  // vazio só conta se já chegou (DATA CHEGADA preenchida na Relação); os que não chegaram ficam só como previstos
  out.previstos.forEach(t => { if (t.chegada && !porContainer[t.container]) porContainer[t.container] = { container: t.container, carretas: [], lacres: [] }; });
  const fotosPasta = pastaFotos_(pasta, false);
  if (fotosPasta) {
    const it = fotosPasta.getFolders();
    while (it.hasNext()) {
      const f = it.next();
      const c = f.getName().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (/^[A-Z]{4}\d{7}$/.test(c) && !porContainer[c]) porContainer[c] = { container: c, carretas: [], lacres: [] };
    }
  }
  Object.keys(porContainer).forEach(c => {
    const r = Object.assign({ processoId, cliente, tipo, operador: '', origem: 'importação' }, porContainer[c]);
    r.fotos = fotosDoContainer_(processoId, c, tipo).map(f => ({ tipo: f.tipo, nome: f.nome, id: f.id }));
    // lacre só por foto (nome do arquivo é o nº do lacre) e não digitado: aproveita
    if (!r.lacres.length) {
      const nums = r.fotos.filter(f => f.tipo === 'lacre' && /^\d{5,}/.test(f.nome)).map(f => f.nome.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, ''));
      if (nums.length) r.lacres = nums;
    }
    r.calc = calcular_(r);
    r.importadoEm = agora_();
    r.atualizado = agora_();
    out.registros.push(r);
  });
  if (!out.produto) { // sem produto na planilha: usa o do nome da pasta ("... - Glicerina Refinada - 1515 - 08TK")
    const parte = nome.split(/\s*-\s+|\s+-\s*/).map(s => s.trim()).filter(s => /[A-Za-zÀ-ú]{3}/.test(s) && !/\d/.test(s) && !/^AG\.?\s*BK$/i.test(s))[0];
    if (parte) out.produto = parte;
  }
  out.qtd = num_(out.cab.qtd) || qtdPeloNome_(nome) || out.previstos.length || out.registros.length;
  return out;
}

/** Status na importação (mesmas regras do app, com "aguardando aprovação" para DRY > 100 kg). */
function statusImportado_(r, mediaLac, finalizadosAba) {
  const lacreDig = (r.lacres || []).length > 0;
  const fotoLacre = contaFotos_(r, 'lacre') > 0;
  if ((lacreDig && fotoLacre) || finalizadosAba.indexOf(r.container) >= 0) return 'concluido';
  if (!r.calc.bruto) return 'vazio';
  if (r.tipo !== 'dry') return 'parcial';
  if (mediaLac !== null && Math.abs(r.calc.bruto - mediaLac) <= TOLERANCIA_CHEIO_KG) return 'pendente_lacre';
  return 'aguardando_aprovacao';
}

function importarProcesso_(cliente, processoId, modo) {
  const p = lerProcessoCompleto_(cliente, processoId);
  const fin = p.finalizadosAba || [];
  // 1º passo: lacrados (para a média do P.BRUTO)
  p.registros.forEach(r => { r.status = statusImportado_(r, null, fin) === 'concluido' ? 'concluido' : null; });
  const lac = p.registros.filter(r => r.status === 'concluido' && r.calc.bruto > 0);
  const media = lac.length ? lac.reduce((s, r) => s + r.calc.bruto, 0) / lac.length : null;
  p.registros.forEach(r => { if (!r.status) r.status = statusImportado_(r, media, fin); });

  const lacrados = p.registros.filter(r => r.status === 'concluido').length;
  const emAndamento = lacrados < p.qtd;

  // recalcula e compara (não corrige a planilha)
  const conf = conferirSaldos_(p.registros);
  const div = conf.div, ledger = conf.ledger;
  p.registros.forEach(r => {
    if (r.brutoPlanilha !== null && r.brutoPlanilha !== undefined && r.brutoPlanilha !== 0 && Math.abs(r.brutoPlanilha - r.calc.bruto) > 0.5)
      div.push({ container: r.container, campo: 'P.BRUTO', planilha: r.brutoPlanilha, calculado: r.calc.bruto, obs: 'P.BRUTO = soma dos P.LÍQUIDO' });
    if (r.totalPlanilha !== null && r.totalPlanilha !== undefined && r.totalPlanilha !== 0 && Math.abs(r.totalPlanilha - r.calc.total) > 0.5)
      div.push({ container: r.container, campo: 'P.TOTAL', planilha: r.totalPlanilha, calculado: r.calc.total, obs: 'P.TOTAL = P.BRUTO + TARA REAL' });
    if (r.container && !containerValido_(r.container))
      div.push({ container: r.container, campo: 'CONTAINER', planilha: r.container, calculado: '', obs: 'Dígito verificador não confere' });
  });
  if (REGISTRAR_DIVERGENCIAS_IMPORTACAO) div.forEach(d => anexar_('Divergencias', Object.assign({ quando: agora_(), origem: 'importação', cliente, processo: p.nome }, d)));

  const cont = s => p.registros.filter(r => r.status === s).length;
  anexar_('Importação', {
    quando: agora_(), cliente, processo: p.nome, planilha: p.planilha ? p.planilha.nome + ' (' + p.planilha.tipo + ')' : '—',
    qtd: p.qtd, lacrados, em_andamento: emAndamento ? 'SIM' : 'não', containers: p.registros.length,
    parciais: cont('parcial'), pend_lacre: cont('pendente_lacre'), aguard_aprov: cont('aguardando_aprovacao'), vazios: p.registros.filter(r => r.status === 'vazio' && (p.previstos || []).some(t => t.container === r.container && t.chegada)).length,
    fotos: p.registros.reduce((s, r) => s + r.fotos.length, 0), obs: p.obs.join(' | ')
  });

  // ---- relatório (vai por e-mail no fim da carga) ----
  const rel = [];
  const R = (tipo, container, nf, detalhe) => rel.push({ quando: agora_(), tipo, cliente, processo: p.nome, container: container || '', nf: nf || '', detalhe });
  div.forEach(d => R(d.campo === 'SALDO INICIAL DA NF' ? 'aviso' : 'erro', d.container, d.nf,
    d.campo + ': planilha ' + d.planilha + (d.calculado !== '' && d.calculado !== undefined ? ' | conta do app ' + d.calculado : '') + ' — ' + d.obs));
  p.obs.forEach(o => R('erro', '', '', o));
  if (!p.produto) R('erro', '', '', 'Processo sem produto (TIPO DE PRODUTO vazio na planilha)');

  if (modo === 'aplicar') {
    const antes = processoBase_(processoId);
    const dadosProc = { processoId, cliente, nome: p.nome, planilhaId: p.planilha ? p.planilha.id : '', planilhaTipo: p.planilha ? p.planilha.tipo : '',
      qtd: p.qtd, produto: p.produto, cab: p.cab, previstos: p.previstos, tipo: p.tipo, importadoEm: agora_() };
    if (!emAndamento) {
      if (!antes || antes.status !== 'finalizado') {
        salvarProcessoBase_(Object.assign(dadosProc, { status: 'finalizado' }));
        R('finalizado', '', '', 'Transbordo finalizado: ' + lacrados + '/' + p.qtd + ' containers lacrados');
      }
    } else {
      if (!antes) R('carregado', '', '', 'Processo carregado no app: ' + lacrados + '/' + p.qtd + ' lacrados, ' + cont('parcial') + ' parciais, ' + cont('vazio') + ' vazios');
      else if (antes.status === 'finalizado') R('atualizado', '', '', 'Processo reaberto (nem todos os containers estão lacrados)');
    }
  }
  if (modo === 'aplicar' && emAndamento) {
    salvarProcessoBase_({ processoId, cliente, nome: p.nome, planilhaId: p.planilha ? p.planilha.id : '', planilhaTipo: p.planilha ? p.planilha.tipo : '',
      qtd: p.qtd, produto: p.produto, status: 'em andamento', cab: p.cab, previstos: p.previstos, tipo: p.tipo, importadoEm: agora_() });
    const nomesSt = { concluido: 'lacrado', pendente_lacre: 'pendente de lacre', aguardando_aprovacao: 'aguardando aprovação', parcial: 'parcial', vazio: 'vazio' };
    p.registros.forEach(r => {
      const ex = registro_(processoId, r.container);
      if (ex && ex.origem !== 'importação') return; // já mexido pelo app: não sobrescreve
      if (ex) {
        const mud = [];
        if (ex.status !== r.status) mud.push((nomesSt[ex.status] || ex.status) + ' → ' + (nomesSt[r.status] || r.status));
        if ((ex.carretas || []).length !== r.carretas.length) mud.push('carretas ' + (ex.carretas || []).length + ' → ' + r.carretas.length);
        if ((ex.calc && ex.calc.bruto) !== r.calc.bruto) mud.push('P.BRUTO ' + ((ex.calc && ex.calc.bruto) || 0) + ' → ' + r.calc.bruto + ' kg');
        if ((ex.lacres || []).join('/') !== (r.lacres || []).join('/')) mud.push('lacres: ' + ((r.lacres || []).join('/') || '—'));
        if (mud.length) R('atualizado', r.container, '', mud.join('; '));
      } else if (antes) R('atualizado', r.container, '', 'Container novo (' + (nomesSt[r.status] || r.status) + ')');
      salvarRegistro_(r);
    });
    // tira da base o que a importação tinha criado e não existe mais (ex.: vazio que ainda não chegou)
    const atuaisCont = p.registros.map(r => r.container);
    const sh = aba_('Containers');
    linhas_('Containers').filter(x => x.processoId === processoId && atuaisCont.indexOf(x.container) < 0 && JSON.parse(x.json || '{}').origem === 'importação')
      .map(x => x._linha).sort((a, b) => b - a).forEach(l => sh.deleteRow(l));
    // saldos de NF do cliente (a NF pode estar em mais de um processo: fica o menor saldo, que é o mais recente)
    const atuais = nfsDoCliente_(cliente);
    Object.keys(ledger).forEach(nf => {
      const x = ledger[nf], a = atuais[nf];
      if (a && a.saldo !== null && x.saldo !== null && a.saldo <= x.saldo) return;
      gravarNF_(cliente, nf, { pesoTotal: x.pesoTotal, saldo: x.saldo, status: 'importada', consumidoFora: x.consumidoFora || 0,
        obs: x.consumidoFora ? 'saldo inicial veio de outro processo (' + x.consumidoFora + ' kg já descarregados fora)' : '' });
    });
  }
  anexarVarios_('Relatório', rel);
  return { nome: p.nome, emAndamento, lacrados, qtd: p.qtd, divergencias: div.length };
}

// Diferença mínima para entender que a NF já começou o processo com saldo de outro processo (e não erro de digitação)
const MIN_SALDO_OUTRO_PROCESSO_KG = 500;
// Decisão do Felipe (29/11): divergências antigas das planilhas não entram; só as que surgirem no uso do app.
const REGISTRAR_DIVERGENCIAS_IMPORTACAO = false;
const CONFIAR_SALDO_PLANILHA = true;

/**
 * Recalcula o saldo de cada NF na ordem das linhas da planilha e compara com o que foi digitado.
 * Se na 1ª aparição a planilha mostra que a NF já chegou com saldo menor (sobra de outro processo, ex.: "PRÓXIMO LOTE"),
 * o saldo inicial é o implícito na planilha e a diferença fica como consumidoFora.
 */
function conferirSaldos_(registros) {
  const div = [], ledger = {}, ordenadas = [];
  registros.forEach(r => (r.carretas || []).forEach(c => ordenadas.push({ r, c })));
  ordenadas.sort((a, b) => a.c.ordem - b.c.ordem);
  ordenadas.forEach(({ r, c }) => {
    if (!c.nf) { div.push({ container: r.container, campo: 'NF', planilha: '', calculado: '', obs: 'Carreta linha ' + c.linhaPlanilha + ' sem NF' }); return; }
    if (!ledger[c.nf]) {
      let inicio = c.pesoNf, fora = 0, obs = '';
      const implicito = c.saldoPlanilha !== null && c.saldoPlanilha !== undefined && c.liquido !== null ? c.saldoPlanilha + c.liquido : null;
      if (c.pesoNf && implicito !== null && implicito >= 0 && c.pesoNf - implicito >= MIN_SALDO_OUTRO_PROCESSO_KG) {
        inicio = implicito; fora = c.pesoNf - implicito;
        c.saldoAntes = implicito; // âncora: a NF entrou neste processo com este saldo
        obs = 'NF começou este processo com saldo ' + implicito + ' kg (veio de outro processo)';
        div.push({ container: r.container, nf: c.nf, campo: 'SALDO INICIAL DA NF', planilha: implicito, calculado: c.pesoNf, obs: obs + ' — conferir' });
      }
      ledger[c.nf] = { pesoTotal: c.pesoNf, saldo: inicio, consumidoFora: fora };
    } else if (c.pesoNf && ledger[c.nf].pesoTotal && c.pesoNf !== ledger[c.nf].pesoTotal)
      div.push({ container: r.container, nf: c.nf, campo: 'PESO TOTAL DA NF', planilha: c.pesoNf, calculado: ledger[c.nf].pesoTotal, obs: 'Mesma NF com pesos totais diferentes (linha ' + c.linhaPlanilha + ')' });
    ledger[c.nf].saldo = (ledger[c.nf].saldo || 0) - (c.liquido || 0);
    c.saldo = ledger[c.nf].saldo;
    if (c.saldoPlanilha !== null && c.saldoPlanilha !== undefined && Math.abs(c.saldoPlanilha - c.saldo) > 0.5)
      div.push({ container: r.container, nf: c.nf, campo: 'SALDO DA NF', planilha: c.saldoPlanilha, calculado: c.saldo, obs: 'Linha ' + c.linhaPlanilha });
    // a planilha é a verdade para o que já existe: o saldo digitado vira âncora (o app só confere daqui para frente)
    if (CONFIAR_SALDO_PLANILHA && c.saldoPlanilha !== null && c.saldoPlanilha !== undefined && c.liquido !== null && c.liquido !== undefined) {
      c.saldoAntes = c.saldoPlanilha + (c.liquido || 0);
      c.saldo = ledger[c.nf].saldo = c.saldoPlanilha;
    }
  });
  return { div, ledger };
}

/** Importa um único processo na hora (quando o operador abre um processo que ainda não está na base). */
function garantirProcesso_(cliente, processoId) {
  let p = processoBase_(processoId);
  if (p) return p;
  importarProcesso_(cliente, processoId, 'aplicar');
  p = processoBase_(processoId);
  if (!p) { // processo já finalizado pela regra dos lacres: registra mesmo assim para consulta
    const pasta = DriveApp.getFolderById(processoId);
    const pl = planilhaDoProcesso_(pasta);
    p = { processoId, cliente, nome: pasta.getName().trim(), planilhaId: pl ? pl.id : '', planilhaTipo: pl ? pl.tipo : '',
      qtd: qtdPeloNome_(pasta.getName()), status: 'finalizado', tipo: ehDry_(pasta.getName(), cliente) ? 'dry' : 'iso' };
    salvarProcessoBase_(p);
  }
  return p;
}
