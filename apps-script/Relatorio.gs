/**
 * Relatório por e-mail ao fim de cada carga (importarAplicar):
 *  - transbordos finalizados, processos carregados/atualizados (containers que mudaram)
 *  - o que foi feito no app desde o último relatório (containers salvos, quebras, sobras)
 *  - erros e avisos encontrados nas planilhas (não corrige nada nas planilhas)
 * Destinatários: Config → EMAIL_RELATORIO (separados por vírgula).
 */

/** Carga diária (lê as planilhas, atualiza o app e manda o relatório). Gatilho separado para não ser apagado pela importação. */
function cargaDiaria() { return importarAplicar(); }

function agendarCargaDiaria_(hora) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'cargaDiaria').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cargaDiaria').timeBased().everyDays(1).atHour(hora).inTimezone('America/Sao_Paulo').create();
  return 'Carga diária agendada todo dia às ' + hora + 'h';
}

function autorizarEmail() { return 'E-mail autorizado. Cota de hoje: ' + MailApp.getRemainingDailyQuota(); }

function enviarRelatorio_() {
  const dest = config_('EMAIL_RELATORIO', '');
  if (!dest) return 'sem EMAIL_RELATORIO na Config';
  const props = PropertiesService.getScriptProperties();
  const desde = props.getProperty('ULTIMO_RELATORIO') || '';
  const iso = v => v instanceof Date ? v.toISOString() : String(v || '');
  const nomesProc = {};
  linhas_('Processos').forEach(p => nomesProc[p.processoId] = p.nome);

  const itens = linhas_('Relatório');
  const por = t => itens.filter(x => x.tipo === t);
  const app = linhas_('Containers').filter(r => iso(r.atualizado) > desde).map(r => JSON.parse(r.json || '{}'))
    .filter(r => r.origem !== 'importação');
  const quebras = linhas_('Quebras').filter(r => iso(r.quando) > desde);
  const sobras = linhas_('Sobras').filter(r => iso(r.quando) > desde);

  const e = s => String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tabela = (cab, linhas) => !linhas.length ? '<p style="color:#888">Nada.</p>' :
    '<table style="border-collapse:collapse;font-size:13px;width:100%">' +
    '<tr>' + cab.map(c => '<th style="background:#1d1d1d;color:#fff;text-align:left;padding:5px 8px">' + e(c) + '</th>').join('') + '</tr>' +
    linhas.map((l, i) => '<tr style="background:' + (i % 2 ? '#f6f6f6' : '#fff') + '">' + l.map(c => '<td style="padding:4px 8px;border-bottom:1px solid #eee;vertical-align:top">' + e(c) + '</td>').join('') + '</tr>').join('') +
    '</table>';
  const titulo = (t, n) => '<h3 style="color:#F26B1D;margin:22px 0 6px">' + e(t) + (n !== undefined ? ' (' + n + ')' : '') + '</h3>';
  const linhaRel = x => [x.cliente, x.processo, x.container, x.nf, x.detalhe];
  const cabRel = ['Cliente', 'Processo', 'Container', 'NF', 'Detalhe'];
  const st = { concluido: 'lacrado', pendente_lacre: 'pendente de lacre', aguardando_aprovacao: 'aguardando aprovação', parcial: 'parcial', vazio: 'vazio' };

  const erros = por('erro'), avisos = por('aviso');
  const html =
    '<div style="font-family:Arial,sans-serif;color:#1d1d1d;max-width:980px">' +
    '<h2 style="margin:0">MM Inspeções — Relatório do Transbordo</h2>' +
    '<p style="color:#666;margin:4px 0 0">' + e(fmtData_(new Date(), 'dd/MM/yyyy HH:mm')) + (desde ? ' · desde ' + e(fmtData_(new Date(desde), 'dd/MM/yyyy HH:mm')) : '') + '</p>' +
    '<p style="margin:14px 0;padding:10px;background:#fff4ec;border-left:4px solid #F26B1D">' +
    '<b>' + por('finalizado').length + '</b> transbordo(s) finalizado(s) · <b>' + por('atualizado').length + '</b> atualização(ões) · <b>' +
    por('carregado').length + '</b> processo(s) carregado(s) · <b>' + app.length + '</b> container(s) lançados no app · <b>' +
    erros.length + '</b> erro(s) nas planilhas · <b>' + avisos.length + '</b> aviso(s)</p>' +
    titulo('Transbordos finalizados', por('finalizado').length) + tabela(['Cliente', 'Processo', 'Detalhe'], por('finalizado').map(x => [x.cliente, x.processo, x.detalhe])) +
    titulo('Transbordos atualizados', por('atualizado').length) + tabela(cabRel, por('atualizado').map(linhaRel)) +
    (por('carregado').length ? titulo('Processos carregados no app', por('carregado').length) + tabela(['Cliente', 'Processo', 'Detalhe'], por('carregado').map(x => [x.cliente, x.processo, x.detalhe])) : '') +
    titulo('Lançado no app pela equipe', app.length) +
    tabela(['Cliente', 'Processo', 'Container', 'Status', 'P.BRUTO', 'Operador'], app.map(r => [r.cliente, nomesProc[r.processoId] || r.processoId, r.container, st[r.status] || r.status, r.calc ? r.calc.bruto : '', r.operador])) +
    (quebras.length ? titulo('Quebras (carregou a mais que a NF)', quebras.length) + tabela(['Cliente', 'Processo', 'Container', 'NF', 'A mais (kg)', 'Operador'], quebras.map(q => [q.cliente, q.processo, q.container, q.nf, q.faltou_kg, q.operador])) : '') +
    (sobras.length ? titulo('Faltas (carreta acabou antes do peso da NF)', sobras.length) + tabela(['Cliente', 'Processo', 'Container', 'NF', 'Faltou (kg)', 'Operador'], sobras.map(q => [q.cliente, q.processo, q.container, q.nf, q.sobrou_kg, q.operador])) : '') +
    titulo('Erros encontrados nas planilhas', erros.length) + tabela(cabRel, erros.map(linhaRel)) +
    titulo('Avisos (conferir)', avisos.length) + tabela(cabRel, avisos.map(linhaRel)) +
    '<p style="color:#888;font-size:12px;margin-top:24px">Relatório automático do App do Transbordo. Nada foi alterado nas planilhas dos processos.</p></div>';

  const assunto = 'Transbordo — relatório ' + fmtData_(new Date(), 'dd/MM HH:mm') + ' · ' + por('finalizado').length + ' finalizado(s), ' + erros.length + ' erro(s)';
  MailApp.sendEmail({ to: dest, subject: assunto, htmlBody: html, name: 'App Transbordo MM' });
  props.setProperty('ULTIMO_RELATORIO', agora_());
  log_('sistema', 'relatório enviado', '', '', dest);
  return 'relatório enviado para ' + dest;
}
