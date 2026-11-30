/**
 * Teste de gravação: converte uma CÓPIA da planilha (.xlsx ou Google) para uma Planilha Google
 * dentro da pasta do APP (nunca na pasta do cliente), grava containers de teste e lê de volta.
 */
function testeGravacao_(r) {
  const orig = DriveApp.getFileById(r.arquivoId);
  const nome = '[TESTE APP] ' + orig.getName().replace(/\.xlsx$/i, '');
  const gs = Drive.Files.copy({ name: nome, mimeType: MimeType.GOOGLE_SHEETS, parents: [PASTA_APP_ID] }, r.arquivoId);
  const ss = SpreadsheetApp.openById(gs.id);
  const rel = lerRelacao_(ss);
  const conts = rel.tanks.map(t => t.container);
  const prod = rel.produto || 'LW100';
  const car = (nf, placa, liq, saldo) => ({ id: Utilities.getUuid(), data: fmtData_(new Date(), 'dd/MM/yyyy'), placa, nf, pesoNf: 40000, usina: 'TESTE APP', produto: prod, liquido: liq, saldo, encerrada: false });
  const recs = [
    { container: conts[0] || 'TEST1234560', tipo: 'dry', tara: 2200, taraReal: 2230, mgw: 34000, lacres: ['111111'], status: 'concluido', operador: 'TESTE',
      carretas: [car('990001', 'TST1A11', 21500, 18500)] },
    { container: conts[1] || 'TEST7654320', tipo: 'dry', tara: 2210, taraReal: 2240, mgw: 34000, lacres: ['222222', '333333'], status: 'concluido', operador: 'TESTE',
      carretas: [car('990001', 'TST1A11', 18500, 0), car('990002', 'TST2B22', 3000, 37000)] }
  ];
  const passos = [];
  const sh0 = abaEstufagem_(ss), v0 = sh0.getDataRange().getValues(), e0 = lerEstufagem_(v0, sh0.getDataRange().getFormulas());
  passos.push('antes: linhas=' + v0.length + ' fim=' + (e0.fim + 1) + ' livres=' + e0.livres.map(x => x + 1).join(',') + ' blocos=' + e0.blocos.map(b => (b.container || 'órfão') + '@' + (b.linha + 1) + '/r' + (b.resumo === null ? '-' : b.resumo + 1)).join(' '));
  recs.forEach(rec => { rec.calc = { bruto: rec.carretas.reduce((s, c) => s + c.liquido, 0) }; rec.calc.total = rec.calc.bruto + rec.taraReal; passos.push(rec.container + ': linha ' + gravarContainerNaPlanilha_(gs.id, rec).linha); });
  // regravação: o 1º container ganha uma 2ª carreta (testa inserir linha sem estragar o resto)
  recs[0].carretas.push(car('990003', 'TST3C33', 500, 39500));
  recs[0].calc = { bruto: 22000, total: 24230 };
  passos.push('regravado ' + recs[0].container + ' com 2 carretas: linha ' + gravarContainerNaPlanilha_(gs.id, recs[0]).linha);
  // lê de volta como o app lê
  const sh = abaEstufagem_(ss);
  const vals = sh.getDataRange().getValues();
  const est = lerEstufagem_(vals, sh.getDataRange().getFormulas());
  const lidos = est.blocos.filter(b => recs.some(x => x.container === b.container)).map(b => blocoParaRegistro_(vals, est, b));
  return { planilhaId: gs.id, url: ss.getUrl(), aba: sh.getName(), passos, lidos, blocos: est.blocos.length };
}

/** Teste do caminho .xlsx: copia o .xlsx para a pasta do APP, grava nele e lê de volta. */
function testeGravacaoXlsx_(r) {
  const orig = DriveApp.getFileById(r.arquivoId);
  const copia = orig.makeCopy('[TESTE APP XLSX] ' + orig.getName(), DriveApp.getFolderById(PASTA_APP_ID));
  const prod = 'LW100';
  const car = (nf, placa, liq, saldo) => ({ id: Utilities.getUuid(), data: fmtData_(new Date(), 'dd/MM/yyyy'), placa, nf, pesoNf: 40000, usina: 'TESTE APP', produto: prod, liquido: liq, saldo });
  const rec = { container: r.container || 'CMAU2330984', tipo: 'dry', tara: 2210, taraReal: 2240, lacres: ['222222', '333333'], status: 'concluido', operador: 'TESTE',
    carretas: [car('990001', 'TST1A11', 18500, 0), car('990002', 'TST2B22', 3000, 37000)], calc: { bruto: 21500, total: 23740 } };
  const res = gravarContainerNoXlsx_(copia.getId(), rec);
  const f = DriveApp.getFileById(copia.getId());
  // lê de volta como o app lê (.xlsx → cópia temporária)
  const h = abrirParaLeitura_({ id: copia.getId(), nome: f.getName(), tipo: 'xlsx' });
  try {
    const sh = abaEstufagem_(h.ss), vals = sh.getDataRange().getValues();
    const est = lerEstufagem_(vals, sh.getDataRange().getFormulas());
    const b = est.blocos.filter(x => x.container === rec.container)[0];
    return { arquivoId: copia.getId(), nome: f.getName(), tipo: f.getMimeType(), tamanho: f.getSize(), linha: res.linha, abas: h.ss.getSheets().map(s => s.getName()),
      lido: b ? blocoParaRegistro_(vals, est, b) : null };
  } finally { fecharLeitura_(h); }
}

/** Só leitura: valores de todas as abas de uma planilha (.xlsx via cópia temporária). */
function lerPlanilhaTeste_(r) {
  const f = DriveApp.getFileById(r.arquivoId);
  const h = abrirParaLeitura_({ id: r.arquivoId, nome: f.getName(), tipo: f.getMimeType() === MimeType.GOOGLE_SHEETS ? 'gsheet' : 'xlsx' });
  try {
    return h.ss.getSheets().map(s => ({ aba: s.getName(), linhas: s.getMaxRows(), colunas: s.getMaxColumns(), mescladas: s.getDataRange().getMergedRanges().length,
      valores: s.getDataRange().getDisplayValues().map(l => l.join('|')), formulas: s.getDataRange().getFormulas().map(l => l.join('|')) }));
  } finally { fecharLeitura_(h); }
}

/** Só leitura: containers com peso e sem DATA CHEGADA na Relação (processos em andamento). */
function diagPatio_() {
  const procs = {};
  linhas_('Processos').forEach(p => { if (p.status !== 'finalizado') procs[p.processoId] = { nome: p.nome, prev: (JSON.parse(p.json || '{}').previstos || []) }; });
  return linhas_('Containers').filter(l => procs[l.processoId]).map(l => {
    const c = JSON.parse(l.json || '{}'); const p = procs[l.processoId];
    const t = p.prev.filter(x => x.container === l.container)[0];
    return { processo: p.nome, container: l.container, status: l.status, tipo: c.tipo, bruto: c.calc ? c.calc.bruto : 0, naRelacao: !!t, chegada: t ? t.chegada : '' };
  }).filter(x => !x.chegada);
}
