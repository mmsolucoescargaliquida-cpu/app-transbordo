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
