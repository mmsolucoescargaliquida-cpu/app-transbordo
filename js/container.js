/* Formulário do container (etapas obrigatórias) e tela de detalhe com galeria e ticket. */

async function garantirDadosProcesso() {
  const p = APP.processo;
  if (!p) throw new Error('Abra um processo primeiro');
  if (!APP.dadosProcesso || APP.dadosProcesso.processo.processoId !== p.processoId) await carregarProcesso(p.cliente, p.processoId);
  return APP.dadosProcesso;
}

/** Carrega o container: rascunho local > servidor > novo. */
async function carregarRegistro(container, novo) {
  const dp = APP.dadosProcesso;
  const p = dp.processo;
  let rec = await DB.rascunho.get(p.processoId, container);
  if (rec && rec.sujo) return rec;
  let srv = null;
  if (!novo) {
    try { srv = await API.chamar('container', { processoId: p.processoId, container }); } catch (e) { if (!e.rede) throw e; }
    if (!srv) srv = (dp.containers || []).find(c => c.container === container) || null;
  }
  if (srv) {
    const thumbs = {};
    (rec && rec.fotos || []).forEach(f => { if (f.id && f.thumb) thumbs[f.id] = f.thumb; });
    rec = Object.assign({}, srv, { fotos: (srv.fotos || []).map(f => Object.assign({}, f, thumbs[f.id] ? { thumb: thumbs[f.id] } : {})), base: JSON.parse(JSON.stringify(srv.carretas || [])), sujo: false });
  } else if (!rec) {
    const prev = (p.previstos || []).find(t => t.container === container);
    rec = { processoId: p.processoId, cliente: p.cliente, container, tipo: p.tipo || 'iso', lacres: [], fotos: [], base: [],
      carretas: [{ id: uid(), data: hoje(), placa: '', nf: '', pesoNf: null, usina: '', produto: '', liquido: null, encerrada: false, criado: new Date().toISOString() }],
      dataRetirada: prev ? prev.prevRetirada : '', inicio: new Date().toISOString(), operador: APP.operador, sujo: true };
  }
  if (p.cliente === 'LWART') rec.tipo = 'dry';
  rec.processoId = p.processoId; rec.cliente = p.cliente;
  if (!rec.inicio) rec.inicio = new Date().toISOString();
  await DB.rascunho.set(rec);
  return rec;
}

// ---------- pedir o nº do container ----------
function pedirNumero() {
  const p = APP.processo;
  APP.titulo('Novo container', p.nome);
  T().innerHTML = '<div class="card"><label class="l">Nº do container <b>*</b></label>' +
    '<input type="text" id="nCont" autocapitalize="characters" placeholder="ABCD1234567" maxlength="13">' +
    '<p class="muted" id="nMsg">4 letras + 7 números. O app confere o dígito verificador.</p>' +
    '<button class="btn prim" id="nOk">Abrir container</button></div>';
  $('#nCont').oninput = () => {
    const c = soContainer($('#nCont').value);
    $('#nCont').classList.toggle('erro', c.length === 11 && !containerValido(c));
    $('#nMsg').textContent = c.length === 11 ? (containerValido(c) ? '✓ Número confere' : '✗ Dígito verificador não confere — confira no tank') : '4 letras + 7 números. O app confere o dígito verificador.';
  };
  $('#nOk').onclick = () => {
    const c = soContainer($('#nCont').value);
    if (!/^[A-Z]{4}\d{7}$/.test(c)) return toast('Digite 4 letras e 7 números', 'erro');
    if (!containerValido(c) && !confirm('O número ' + c + ' não confere (dígito verificador). Abrir mesmo assim?')) return;
    APP.ir('container', { container: c, novo: true }, true);
  };
  $('#nCont').focus();
}

// ---------- formulário ----------
TELAS.container = async ({ container, novo, etapa }) => {
  carregando('Abrindo container...');
  const dp = await garantirDadosProcesso();
  if (!container) return pedirNumero();
  const p = dp.processo;
  APP.titulo(container, p.nome);
  DB.kv.set('nav', { cliente: p.cliente, processoId: p.processoId, nome: p.nome, container });
  const rec = await carregarRegistro(container, novo);
  const F = { rec, p, dp, mostrarFaltas: false };
  APP._form = F;
  desenharForm(F);
  if (etapa) { const el = $('#et-' + etapa); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 100); }
  carregarMiniaturas(F);
  const atualizado = e => { if (e.detail.container === container && APP.atual.tela === 'container') DB.rascunho.get(p.processoId, container).then(r => { if (r) { F.rec = r; desenharForm(F); } }); };
  window.removeEventListener('rascunho-atualizado', APP._ouvinte || (() => {}));
  window.removeEventListener('foto-enviada', APP._ouvinte || (() => {}));
  APP._ouvinte = atualizado;
  window.addEventListener('rascunho-atualizado', atualizado);
  window.addEventListener('foto-enviada', atualizado);
};

let _salvarT = null;
function guardar(F) {
  F.rec.sujo = true;
  if (F.op) F.rec.operador = F.op;
  clearTimeout(_salvarT);
  _salvarT = setTimeout(() => DB.rascunho.set(F.rec), 250);
}

function campo(rot, k, v, opts) {
  opts = opts || {};
  return '<label class="l">' + rot + (opts.req ? ' <b>*</b>' : '') + '</label><input type="' + (opts.tipo || 'text') + '" data-k="' + k + '"' +
    (opts.mode ? ' inputmode="' + opts.mode + '"' : '') + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + (opts.ro ? ' readonly' : '') +
    (opts.lista ? ' list="' + opts.lista + '"' : '') + ' value="' + esc(v == null ? '' : v) + '">';
}

function fotosHtml(F, tipo, carretaId, rotulo, req) {
  const primeira = (F.rec.carretas || [])[0];
  const ids = (F.rec.carretas || []).map(c => c.id);
  // fotos sem carreta (antigas / subidas à mão) aparecem na 1ª carreta
  const fs = (F.rec.fotos || []).filter(f => f.tipo === tipo && (carretaId === undefined || f.carretaId === carretaId ||
    ((!f.carretaId || ids.indexOf(f.carretaId) < 0) && primeira && carretaId === primeira.id)));
  return '<div class="fotos">' + fs.map(f => '<button class="foto" data-ver="' + esc(f.id || f.localId) + '" style="background-image:url(' + (f.thumb ? f.thumb : '') + ')">' +
    '<span class="delfoto" data-delfoto="' + esc(f.id || f.localId) + '" role="button" aria-label="Apagar foto">×</span>' +
    (!f.id ? '<span class="pend">enviando</span>' : '') + '<span class="tag">' + esc(f.nome || rotulo) + '</span></button>').join('') +
    '<button class="addfoto' + (req && !fs.length ? ' req' : '') + '" data-foto="' + tipo + '" data-car="' + esc(carretaId || '') + '"><span>📷</span>' + esc(rotulo) + '</button></div>';
}

function desenharForm(F) {
  const { rec, p } = F;
  const y = window.scrollY;
  const ts = Regras.tipos(rec);
  const falt = Regras.faltas(rec);
  const est = k => falt[k].length ? 'falta' : 'ok';
  const stTxt = k => falt[k].length ? falt[k].length + ' pendência(s)' : '✓ ok';
  const lwart = p.cliente === 'LWART';
  const sald = Regras.saldos(rec, APP.dadosProcesso.nfsCliente);
  const calc = Regras.calc(rec);
  const st = STATUS[rec.status] || null;
  const fotoEtapa = (etapa) => ts.filter(t => t.etapa === etapa && t.k !== 'balanca').map(t => '<label class="l">' + esc(t.t) + (t.req ? ' <b>*</b>' : '') + '</label>' + fotosHtml(F, t.k, undefined, t.t, t.req)).join('');

  const dens = Regras.densidade(rec, p);
  if (!F.op) F.op = (rec.sujo ? rec.operador : '') || APP.operador || rec.operador || '';
  const opAtual = F.op;
  const ops = (APP.operadores || []).slice();
  if (opAtual && ops.indexOf(opAtual) < 0) ops.unshift(opAtual);

  T().innerHTML =
    '<div class="card op-tank"><label class="l">Operador deste tank <b>*</b></label><select id="opTank">' +
      (opAtual ? '' : '<option value="">— escolha —</option>') +
      ops.map(n => '<option' + (n === opAtual ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
      (rec.operador && rec.operador !== opAtual ? '<p class="muted" style="margin:6px 0 0">Último lançamento: <b>' + esc(rec.operador) + '</b></p>' : '') + '</div>' +
    (st ? '<div class="chips" style="margin-bottom:8px"><span class="chip ' + st.c + '">' + st.t + '</span>' + (rec.sujo ? '<span class="chip aviso">alterações não enviadas</span>' : '') + '</div>' : '') +
    '<div id="caixaFaltas"></div>' +
    // CONTAINER
    '<div class="etapa ' + est('container') + '" id="et-container"><div class="cab">1. Container <span class="st">' + stTxt('container') + '</span></div>' +
    campo('Nº do container', 'container', rec.container, { ro: true, req: true }) +
    (containerValido(rec.container) ? '' : '<p class="muted" style="color:var(--erro)">Dígito verificador não confere.</p>') +
    '<label class="l">Tipo <b>*</b></label><div class="seg" id="segTipo"><button data-t="dry" class="' + (rec.tipo === 'dry' ? 'sel' : '') + '">Dry / flexitank</button>' +
    (lwart ? '' : '<button data-t="iso" class="' + (rec.tipo === 'iso' ? 'sel' : '') + '">Isotank</button>') + '</div>' +
    (lwart ? '<p class="muted">Lwart é sempre dry.</p>' : '') +
    fotoEtapa('container') + '</div>' +
    // TARA
    '<div class="etapa ' + est('tara') + '" id="et-tara"><div class="cab">2. Tara <span class="st">' + stTxt('tara') + '</span></div>' +
    '<div class="lin"><div>' + campo('Tara (kg)', 'tara', nkg(rec.tara), { mode: 'numeric', req: true }) + '</div><div>' + campo('Tara real (kg)', 'taraReal', nkg(rec.taraReal), { mode: 'numeric', req: true }) + '</div></div>' +
    (rec.tipo === 'dry' ? '' : campo('MGW (kg)', 'mgw', nkg(rec.mgw), { mode: 'numeric', req: true, ph: 'mínimo 33.000' })) +   // dry: sem regra de MGW
    '<div id="avisoMgw"></div>' +
    fotoEtapa('tara') + '</div>' +
    // CARGA
    '<div class="etapa ' + est('carga') + '" id="et-carga"><div class="cab">3. Carga <span class="st">' + stTxt('carga') + '</span></div>' +
    (rec.carretas || []).map((c, i) => carretaHtml(F, c, i, sald[c.id], lwart)).join('') +
    '<button class="btn sec" id="bAddCar">+ adicionar carreta</button>' +
    '<label class="l">Foto parcial (opcional)</label>' + fotosHtml(F, 'parcial', undefined, 'Parcial', false) +
    '<div class="calc"><div><small>P.Bruto</small><b id="cBruto">' + kg(calc.bruto) + '</b></div><div><small>Tara real</small><b>' + kg(num(rec.taraReal)) + '</b></div><div><small>P.Total</small><b id="cTotal">' + kg(calc.total) + '</b></div></div>' +
    '<p class="muted">P.BRUTO = soma dos P.LÍQUIDO · P.TOTAL = P.BRUTO + TARA REAL (calculados pelo app)</p></div>' +
    // LACRES
    '<div class="etapa ' + est('lacres') + '" id="et-lacres"><div class="cab">4. Lacres <span class="st">' + stTxt('lacres') + '</span></div>' +
    (rec.lacres || []).map((l, i) => '<div class="lin" style="align-items:end"><div>' + '<label class="l">Lacre ' + (i + 1) + ' <b>*</b></label><input type="text" data-lacre="' + i + '" inputmode="numeric" value="' + esc(l) + '"></div>' +
      '<button class="btn sec peq" data-dellacre="' + i + '" style="flex:0 0 auto">✕</button></div>').join('') +
    '<button class="btn sec" id="bAddLacre">+ adicionar lacre</button>' +
    '<label class="l">Fotos dos lacres (uma por lacre) <b>*</b></label>' + fotosHtml(F, 'lacre', undefined, 'Lacre', true) + '</div>' +
    // OPCIONAIS (só flexitank)
    (rec.tipo === 'dry' ? '<div class="etapa" id="et-opc"><div class="cab">Opcionais (flexitank)</div>' +
      '<div class="lin"><div>' + campo('Flexitank', 'flexitank', rec.flexitank) + '</div><div>' + campo('Tara flexi (kg)', 'taraFlexi', nkg(rec.taraFlexi), { mode: 'numeric' }) + '</div></div>' +
      '<div class="lin"><div>' + campo('Litragem do flexi (L)', 'litragem', nkg(rec.litragem), { mode: 'numeric' }) + '</div><div>' + campo('Data retirada', 'dataRetirada', rec.dataRetirada) + '</div></div></div>' : '') +
    '<div class="etapa" id="et-outras"><div class="cab">Outras fotos (opcional)</div>' + fotosHtml(F, 'outra', undefined, 'Outra', false) + '</div>' +
    '<p class="muted">Densidade usada no ticket: <b>' + (dens ? String(dens).replace('.', ',') + ' kg/L' : 'informar na hora do ticket') + '</b> · aberto em ' + dataHora(rec.inicio) + (rec.conclusao ? ' · concluído em ' + dataHora(rec.conclusao) : '') + '</p>' +
    '<button class="btn sec" id="bDetalhe">Ver detalhe / gerar ticket</button>' +
    '<datalist id="lProd">' + (p.produto ? '<option value="' + esc(p.produto) + '">' : '') + '</datalist>' +
    '<div class="acoes"><button class="btn sec" id="bParcial">Salvar parcial</button><button class="btn prim" id="bFinal">Finalizar</button></div>';

  ligarForm(F);
  mostrarFaltas(F);
  avisoMgw(F);
  window.scrollTo(0, y);
}

/** Quadro "peso que tem que bater na balança" (some quando a carreta é encerrada). */
function balancaHtml(F, c) {
  if (c.encerrada || !soNF(c.nf)) return '';
  const pad = F.p.padrao;
  const b = Regras.balanca(F.rec, c, APP.dadosProcesso.nfsCliente, pad);
  if (!b) return '';
  const origem = !pad ? '' : pad.origem === 'fixo' ? 'padrão do cliente: ' + kg(pad.bruto) : 'padrão = média de ' + pad.n + ' tank(s) lacrado(s) ' + (pad.origem === 'processo' ? 'deste processo' : 'do ' + F.p.cliente);
  if (b.cheioJa) return '<div class="bal enche"><small>Este tank já está no peso padrão (' + kg(b.cheio) + ' de carga). Confira antes de carregar mais.</small></div>';
  if (b.tara === null) return '<div class="bal"><small>⚖ Preencha a <b>TARA REAL</b> (etapa 2) para ver o peso que tem que bater na balança.</small></div>';
  const parcelas = (b.zera ? 'Saldo da NF ' + esc(c.nf) + ' ' + kg(b.saldo) : 'Tank cheio ' + kg(b.cheio)) + ' + tara real ' + kg(b.tara) + (b.zera && b.outros ? ' + já no tank ' + kg(b.outros) : '');
  if (b.cheio === null) return '<div class="bal"><small>⚖ Se esta carreta <b>zerar</b> a NF ' + esc(c.nf) + ', a balança tem que marcar</small><b>' + kg(b.alvo) + '</b><small>' + parcelas + '</small>' +
    '<small>Ainda não há tank lacrado de referência para saber se a NF cabe toda neste tank.</small></div>';
  return '<div class="bal ' + (b.zera ? 'zera' : 'enche') + '"><small>⚖ ' + (b.zera ? 'Peso que tem que bater na balança' : 'Carregar até a balança marcar') + '</small>' +
    '<b>' + kg(b.alvo) + '</b><small>' + parcelas + '</small>' +
    '<small>' + (b.zera ? 'Esta carreta <b>zera</b> a NF ' + esc(c.nf) + '.' : 'A NF ' + esc(c.nf) + ' <b>não zera</b> neste tank: carrega ~' + kg(b.carrega) + ' e sobram ~' + kg(b.sobra) + ' para o próximo.') +
    (origem && !b.zera ? ' (' + origem + ')' : '') + '</small></div>';
}

function carretaHtml(F, c, i, saldo, lwart) {
  const nova = Regras.nfNova(F.rec, c, APP.dadosProcesso.nfsCliente);
  const srv = APP.dadosProcesso.nfsCliente[soNF(c.nf)];
  const sobraNormal = (APP.sobraNormal || ['JF ANDRADE', 'LWART']).indexOf(F.p.cliente) >= 0;
  let alerta = '';
  if (c.encerrada && saldo !== null && saldo !== undefined) {
    if (saldo < 0) alerta = '<div class="avisos">SOBRA: carregou ' + kg(Math.abs(saldo)) + ' a mais que o saldo da NF ' + esc(c.nf) + ', confira.</div>';
    else if (saldo > 0) alerta = '<div class="' + (sobraNormal ? 'okbox' : 'avisos') + '">Faltou ' + kg(saldo) + ' na NF ' + esc(c.nf) + ': a carreta acabou antes de atingir o peso da NF' + (sobraNormal ? ' (registrado)' : ', confira') + '.</div>';
    else if (saldo === 0) alerta = '<div class="okbox">NF zerada ✓</div>';
  }
  return '<div class="carreta" data-ci="' + i + '"><div class="cab">Carreta ' + (i + 1) +
    ((F.rec.carretas.length > 1 || !c.liquido) ? ' <button class="lnk" data-delcar="' + i + '">remover</button>' : '') + '</div>' +
    '<div class="lin"><div><label class="l">Data <b>*</b></label><input type="date" data-c="data" value="' + esc(brParaIso(c.data)) + '"></div>' +
    '<div><label class="l">Placa <b>*</b></label><input type="text" data-c="placa" autocapitalize="characters" value="' + esc(c.placa || '') + '"></div></div>' +
    '<div class="lin"><div><label class="l">Nota fiscal <b>*</b></label><input type="text" data-c="nf" inputmode="numeric" value="' + esc(c.nf || '') + '"></div>' +
    '<div>' + (nova ? '<label class="l">Peso total da NF (kg) <b>*</b></label><input type="text" data-c="pesoNf" inputmode="numeric" value="' + esc(nkg(c.pesoNf)) + '">'
      : '<label class="l">NF já lançada — saldo atual</label><input type="text" readonly value="' + esc(srv ? nkg(srv.saldo) + ' de ' + nkg(srv.pesoTotal) : 'ver carreta acima') + '">') + '</div></div>' +
    (!nova && srv && ((srv.processos || []).length || srv.consumidoFora)
      ? '<p class="okbox" style="margin:8px 0 0">NF com saldo vindo de outro processo' + ((srv.processos || []).length ? ': <b>' + esc(srv.processos.join(', ')) + '</b>' : '') +
        '. Saldo disponível: <b>' + kg(srv.saldo) + '</b> (peso da NF ' + kg(srv.pesoTotal) + ').</p>' : '') +
    '<div class="lin"><div><label class="l">Usina <b>*</b></label><input type="text" data-c="usina" autocapitalize="characters" value="' + esc(c.usina || '') + '"></div>' +
    '<div><label class="l">Peso líquido no tank (kg) <b>*</b></label><input type="text" data-c="liquido" inputmode="numeric" value="' + esc(nkg(c.liquido)) + '"></div></div>' +
    (lwart ? '<label class="l">Produto <b>*</b></label><input type="text" data-c="produto" list="lProd" autocapitalize="characters" value="' + esc(c.produto || '') + '">' +
      (c.produto && F.p.produto && Regras.avisosProduto({ carretas: [c] }).length ? '<div class="avisos">Este não é o produto do processo (' + esc(F.p.produto) + ').</div>' : '') : '') +
    '<p class="muted" style="margin:8px 0 0">Saldo da NF depois desta carreta: <b data-saldo="' + i + '">' + (saldo === null || saldo === undefined ? '—' : kg(saldo)) + '</b></p>' +
    '<div data-bal="' + i + '">' + balancaHtml(F, c) + '</div>' +
    '<label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-size:15px"><input type="checkbox" data-c="encerrada" ' + (c.encerrada ? 'checked' : '') + ' style="width:22px;height:22px"> Carreta descarregada / NF encerrada</label>' + alerta +
    (c.divergenciaNF && !c.encerrada ? '<div class="avisos">⚠️ Divergência registrada: a NF zerou pelas contas mas não acabou. Obs: ' + esc(c.divergenciaNF.obs) + '</div>' : '') +
    '<label class="l">Foto da balança / NF <b>*</b></label>' + fotosHtml(F, 'balanca', c.id, 'Balança', true) + '</div>';
}

function ligarForm(F) {
  const rec = F.rec;
  // operador do tank (fica como padrão do celular para o próximo tank)
  $('#opTank').onchange = () => {
    const n = $('#opTank').value;
    if (!n) return;
    F.op = n; APP.operador = n;
    $('#menuOperador').textContent = n;
    APP.guardarSessao();
    guardar(F); desenharForm(F);
    toast('Operador: ' + n, 'ok', 1500);
  };
  // campos simples
  $$('input[data-k]').forEach(inp => inp.oninput = () => {
    const k = inp.dataset.k;
    const numericos = ['tara', 'taraReal', 'taraFlexi', 'litragem', 'mgw'];
    rec[k] = numericos.indexOf(k) >= 0 ? num(inp.value) : (k === 'densidade' ? inp.value.replace(',', '.') : inp.value);
    guardar(F); atualizarParcial(F);
  });
  $$('#segTipo button').forEach(b => b.onclick = () => { rec.tipo = b.dataset.t; guardar(F); desenharForm(F); });
  // carretas
  $$('.carreta').forEach(div => {
    const c = rec.carretas[Number(div.dataset.ci)];
    $$('input[data-c]', div).forEach(inp => {
      const k = inp.dataset.c;
      const ev = inp.type === 'checkbox' || inp.type === 'date' ? 'onchange' : 'oninput';
      inp[ev] = () => {
        if (k === 'encerrada') { c.encerrada = inp.checked; if (inp.checked) delete c.divergenciaNF; }
        else if (k === 'data') c.data = isoParaBr(inp.value);
        else if (k === 'placa') c.placa = soPlaca(inp.value);
        else if (k === 'nf') c.nf = inp.value.toUpperCase().replace(/[^\dA-Z\/]/g, ''); // normaliza ao sair do campo
        else if (k === 'pesoNf' || k === 'liquido') c[k] = num(inp.value);
        else c[k] = inp.value.toUpperCase();
        guardar(F);
        if (k === 'encerrada' || k === 'produto') desenharForm(F); else atualizarParcial(F);
      };
      if (k === 'nf') inp.onblur = () => { c.nf = soNF(c.nf); guardar(F); const ant = Regras.nfNova(rec, c, APP.dadosProcesso.nfsCliente); consultarNF(F, c).then(() => { if (ant !== Regras.nfNova(rec, c, APP.dadosProcesso.nfsCliente)) desenharForm(F); }); desenharForm(F); };
    });
  });
  $$('[data-delcar]').forEach(b => b.onclick = () => {
    if (!confirm('Remover a carreta ' + (Number(b.dataset.delcar) + 1) + '?')) return;
    rec.carretas.splice(Number(b.dataset.delcar), 1); guardar(F); desenharForm(F);
  });
  $('#bAddCar').onclick = () => {
    const ult = rec.carretas[rec.carretas.length - 1];
    rec.carretas.push({ id: uid(), data: hoje(), placa: ult ? ult.placa : '', nf: '', pesoNf: null, usina: ult ? ult.usina : '', produto: ult ? ult.produto : '', liquido: null, encerrada: false, criado: new Date().toISOString() });
    guardar(F); desenharForm(F);
  };
  // lacres
  $$('input[data-lacre]').forEach(inp => inp.oninput = () => { rec.lacres[Number(inp.dataset.lacre)] = inp.value.trim(); guardar(F); atualizarParcial(F); });
  $$('[data-dellacre]').forEach(b => b.onclick = () => { rec.lacres.splice(Number(b.dataset.dellacre), 1); guardar(F); desenharForm(F); });
  $('#bAddLacre').onclick = () => { rec.lacres = rec.lacres || []; rec.lacres.push(''); guardar(F); desenharForm(F); setTimeout(() => { const l = $$('input[data-lacre]'); if (l.length) l[l.length - 1].focus(); }, 50); };
  // fotos
  $$('[data-foto]').forEach(b => b.onclick = () => tirarFoto(F, b.dataset.foto, b.dataset.car));
  $$('[data-ver]').forEach(b => b.onclick = () => verFoto(F, b.dataset.ver));
  $$('[data-delfoto]').forEach(b => b.onclick = ev => { ev.stopPropagation(); apagarFoto(F, b.dataset.delfoto); });
  // ações
  $('#bParcial').onclick = () => salvar(F, false);
  $('#bFinal').onclick = () => salvar(F, true);
  $('#bDetalhe').onclick = () => APP.ir('detalhe', { container: rec.container });
}

/** Atualiza só os números (sem redesenhar, para não perder o foco do teclado). */
function atualizarParcial(F) {
  const calc = Regras.calc(F.rec);
  $('#cBruto').textContent = kg(calc.bruto);
  $('#cTotal').textContent = kg(calc.total);
  const s = Regras.saldos(F.rec, APP.dadosProcesso.nfsCliente);
  F.rec.carretas.forEach((c, i) => {
    const el = $('[data-saldo="' + i + '"]'); if (el) el.textContent = s[c.id] === null || s[c.id] === undefined ? '—' : kg(s[c.id]);
    const bl = $('[data-bal="' + i + '"]'); if (bl) bl.innerHTML = balancaHtml(F, c);
  });
  avisoMgw(F);
  const falt = Regras.faltas(F.rec);
  ['container', 'tara', 'carga', 'lacres'].forEach(k => {
    const el = $('#et-' + k);
    if (!el) return;
    el.classList.toggle('ok', !falt[k].length); el.classList.toggle('falta', !!falt[k].length);
    $('.st', el).textContent = falt[k].length ? falt[k].length + ' pendência(s)' : '✓ ok';
  });
  mostrarFaltas(F);
}

function avisoMgw(F) {
  const el = $('#avisoMgw');
  if (!el) return;
  const m = num(F.rec.mgw);
  const baixo = F.rec.tipo !== 'dry' && m !== null && m < Regras.MGW_MIN;
  el.innerHTML = baixo ? '<div class="faltas" style="margin-top:8px">⚠ MGW de ' + kg(m) + ' é menor que 33.000 kg. Confira no container — o app não deixa seguir assim.</div>' : '';
  const inp = $('input[data-k="mgw"]'); if (inp) inp.classList.toggle('erro', baixo);
}

function mostrarFaltas(F) {
  const el = $('#caixaFaltas');
  if (!el) return;
  const f = Regras.todasFaltas(F.rec);
  el.innerHTML = F.mostrarFaltas && f.length ? '<div class="faltas"><b>Para finalizar falta:</b><ul>' + f.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '';
}

async function consultarNF(F, c) {
  if (!c.nf || !navigator.onLine) return;
  try {
    const r = await API.chamar('nf', { cliente: F.p.cliente, nf: c.nf });
    if (r.existe) APP.dadosProcesso.nfsCliente[soNF(c.nf)] = { pesoTotal: r.pesoTotal, saldo: r.saldo, status: r.status, consumidoFora: r.consumidoFora,
      processos: (r.processos || []).filter(n => n !== F.p.nome) };
    if (r.existe && r.pesoTotal) { c.pesoNf = r.pesoTotal; guardar(F); }
  } catch (e) {}
}

async function tirarFoto(F, tipo, carretaId) {
  if (!F.op) return toast('Escolha o operador deste tank (no topo)', 'erro');
  const file = await pegarFoto(false);
  if (!file) return;
  try {
    toast('Preparando foto...', null, 1500);
    const b64 = await comprimir(file, 1600, 0.85);
    const thumb = 'data:image/jpeg;base64,' + await comprimir(file, 260, 0.7);
    const localId = uid();
    F.rec.fotos = F.rec.fotos || [];
    F.rec.fotos.push({ localId, tipo, carretaId: carretaId || '', thumb, enviada: false });
    F.rec.sujo = true;
    await DB.rascunho.set(F.rec);
    await API.enfileirar({ tipo: 'foto', processoId: F.p.processoId, container: F.rec.container, tipoContainer: F.rec.tipo, tipoFoto: tipo, localId, base64: b64, operador: F.op });
    desenharForm(F);
    toast(navigator.onLine ? 'Foto guardada, enviando...' : 'Foto guardada no aparelho. Envia quando o sinal voltar.', 'ok');
  } catch (e) { toast('Não consegui ler a foto: ' + e.message, 'erro'); }
}

// apaga uma foto (ex.: repetida). Enviada: vai para a lixeira do Drive. Ainda na fila: sai da fila.
async function apagarFoto(F, id) {
  const f = (F.rec.fotos || []).find(x => x.id === id || x.localId === id);
  if (!f) return;
  if (!confirm('Apagar esta foto' + (f.nome ? ' (' + f.nome + ')' : '') + '?')) return;
  try {
    if (f.id) {
      if (!navigator.onLine) return toast('Sem sinal. Para apagar uma foto já enviada precisa de internet.', 'erro');
      toast('Apagando foto...', null, 1500);
      await API.chamar('apagarFoto', { processoId: F.p.processoId, container: F.rec.container, tipoContainer: F.rec.tipo, id: f.id, operador: F.op });
    } else {
      const itens = await DB.fila.todos();
      for (const it of itens) if (it.tipo === 'foto' && it.localId === f.localId) await DB.fila.del(it.id);
      window.dispatchEvent(new CustomEvent('fila-mudou'));
    }
    F.rec.fotos = F.rec.fotos.filter(x => x !== f);
    await DB.rascunho.set(F.rec);
    desenharForm(F);
    toast('Foto apagada', 'ok');
  } catch (e) { toast('Não consegui apagar: ' + e.message, 'erro', 5000); }
}

async function verFoto(F, id) {
  const f = (F.rec.fotos || []).find(x => x.id === id || x.localId === id);
  if (!f) return;
  if (!f.id) return visor(f.thumb);
  visor(f.thumb || '');
  try { const r = await API.chamar('foto', { id: f.id }); const img = $('.visor img'); if (img) img.src = r.src; } catch (e) {}
}

async function carregarMiniaturas(F) {
  const faltam = (F.rec.fotos || []).filter(f => f.id && !f.thumb).map(f => f.id);
  if (!faltam.length || !navigator.onLine) return;
  try {
    for (let i = 0; i < faltam.length; i += 15) {
      const r = await API.chamar('miniaturas', { ids: faltam.slice(i, i + 15) });
      r.forEach(x => { const f = F.rec.fotos.find(y => y.id === x.id); if (f) f.thumb = x.src; });
    }
    await DB.rascunho.set(F.rec);
    if (APP.atual.tela === 'container' && APP._form === F) desenharForm(F);
  } catch (e) {}
}

/** Janela obrigatória: "A NF zerou pelas contas. Acabou mesmo?" → {encerrada:true} | {obs} | null (cancelou). */
function perguntarFimNF(c, saldo) {
  return new Promise(res => {
    const txtSaldo = saldo === 0 ? 'zerou' : saldo < 0 ? 'ficou em ' + kg(saldo) + ' (carregou ' + kg(Math.abs(saldo)) + ' a mais)' : 'ficou em ' + kg(saldo);
    Modal.abrir('<h2>🧾 NF ' + esc(c.nf) + ' acabou?</h2>' +
      '<p>Pelas contas, o saldo da NF <b>' + esc(c.nf) + '</b>' + (c.placa ? ' (placa ' + esc(c.placa) + ')' : '') + ' <b>' + txtSaldo + '</b> neste tank.</p>' +
      '<p class="muted">Confirme se a carreta foi descarregada e a NF encerrou.</p>' +
      '<button class="btn prim" id="mFimSim">✅ Sim, NF encerrada</button>' +
      '<button class="btn" id="mFimNao" style="margin-top:8px">⚠️ Não acabou — registrar divergência</button>' +
      '<div id="mFimObs" hidden style="margin-top:10px"><label class="l">Observação (obrigatória) <b>*</b></label>' +
      '<textarea id="mObs" rows="3" placeholder="Ex.: carreta ainda tem produto, peso da NF diferente, ficou resto no caminhão..."></textarea>' +
      '<button class="btn prim" id="mFimDiv" style="margin-top:8px">Registrar divergência e finalizar</button></div>' +
      '<button class="lnk" id="mFimCancela" style="margin-top:12px">cancelar</button>', true);
    const fim = v => { Modal.fechar(); res(v); };
    $('#mFimSim').onclick = () => fim({ encerrada: true });
    $('#mFimNao').onclick = () => { $('#mFimObs').hidden = false; $('#mObs').focus(); };
    $('#mFimDiv').onclick = () => {
      const obs = $('#mObs').value.trim();
      if (obs.length < 5) { $('#mObs').classList.add('erro'); return toast('Escreva a observação da divergência', 'erro'); }
      fim({ obs });
    };
    $('#mFimCancela').onclick = () => fim(null);
  });
}

async function salvar(F, finalizar) {
  if (!F.op) { window.scrollTo(0, 0); return toast('Escolha o operador deste tank (no topo)', 'erro'); }
  const mgw = num(F.rec.mgw);
  if (F.rec.tipo !== 'dry' && mgw !== null && mgw < Regras.MGW_MIN) {
    const el = $('#et-tara'); if (el) el.scrollIntoView({ behavior: 'smooth' });
    return toast('MGW menor que 33.000 kg. Confira e corrija antes de seguir.', 'erro', 5000);
  }
  if (finalizar) {
    const f = Regras.todasFaltas(F.rec);
    if (f.length) {
      F.mostrarFaltas = true; desenharForm(F); window.scrollTo(0, 0);
      return toast(f[0] + (f.length > 1 ? ' (+' + (f.length - 1) + ')' : ''), 'erro', 5000);
    }
    const av = Regras.avisosProduto(F.rec);
    if (av.length && !confirm(av.join('\n') + '\n\nFinalizar mesmo assim?')) return;
    // NF que zerou pelas contas: o operador TEM que dizer se a NF acabou (encerrada) ou registrar divergência com obs
    const sald = Regras.saldos(F.rec, APP.dadosProcesso.nfsCliente);
    const ultimaDaNF = {};
    (F.rec.carretas || []).forEach(c => { if (soNF(c.nf)) ultimaDaNF[soNF(c.nf)] = c; });
    for (const nf of Object.keys(ultimaDaNF)) {
      const c = ultimaDaNF[nf], s = sald[c.id];
      if (c.encerrada || c.divergenciaNF || s === null || s === undefined || s > Regras.TOL_BALANCA) continue;
      const r = await perguntarFimNF(c, s);
      if (!r) return;                         // cancelou: volta para o formulário
      if (r.encerrada) c.encerrada = true;
      else c.divergenciaNF = { obs: r.obs, saldo: s, operador: F.op, quando: new Date().toISOString() };
      guardar(F);
    }
  }
  F.rec.operador = F.op;
  const dens = Regras.densidade(F.rec, F.p);
  if (dens) F.rec.densidade = dens;
  F.rec.calc = Regras.calc(F.rec);
  await DB.rascunho.set(F.rec);
  await API.enfileirar({ tipo: 'salvar', processoId: F.p.processoId, container: F.rec.container, finalizar, operador: F.op });
  toast(navigator.onLine ? (finalizar ? 'Finalizando...' : 'Salvando...') : 'Guardado no aparelho. Envia quando o sinal voltar.', navigator.onLine ? null : 'aviso');
  DB.kv.set('nav', { cliente: F.p.cliente, processoId: F.p.processoId, nome: F.p.nome });
  APP.voltar();
}

// ---------- detalhe ----------
TELAS.detalhe = async ({ container }) => {
  carregando();
  const dp = await garantirDadosProcesso();
  const p = dp.processo;
  APP.titulo(container, p.nome);
  let rec = null;
  try { rec = await API.chamar('container', { processoId: p.processoId, container }); } catch (e) { if (!e.rede) throw e; }
  const local = await DB.rascunho.get(p.processoId, container);
  if (!rec) rec = local || (dp.containers || []).find(c => c.container === container);
  if (!rec) throw new Error('Container sem dados ainda');
  if (local) { const th = {}; (local.fotos || []).forEach(f => { if (f.id && f.thumb) th[f.id] = f.thumb; }); (rec.fotos || []).forEach(f => { if (th[f.id]) f.thumb = th[f.id]; }); }
  const calc = rec.calc || Regras.calc(rec);
  const st = STATUS[rec.status] || { t: rec.status, c: '' };
  const tipos = (APP.tiposFoto || {})[rec.tipo || 'iso'] || [];
  const nomeTipo = k => (tipos.find(t => t.k === k) || {}).t || k;
  T().innerHTML = '<div class="card"><div class="chips" style="margin:0 0 10px"><span class="chip ' + st.c + '">' + esc(st.t) + '</span></div><div class="grade">' +
    '<div><small>Container</small><b>' + esc(rec.container) + '</b></div><div><small>Tipo</small>' + (rec.tipo === 'dry' ? 'Dry / flexitank' : 'Isotank') + '</div>' +
    '<div><small>Tara</small>' + kg(rec.tara) + '</div><div><small>Tara real</small>' + kg(rec.taraReal) + '</div>' +
    '<div><small>Lacres</small>' + esc((rec.lacres || []).join(' / ') || '—') + '</div><div><small>Flexitank</small>' + esc(rec.flexitank || '—') + '</div>' +
    '<div><small>Operador</small>' + esc(rec.operador || '—') + '</div><div><small>Data retirada</small>' + esc(rec.dataRetirada || '—') + '</div>' +
    '<div><small>Início</small>' + dataHora(rec.inicio) + '</div><div><small>Conclusão</small>' + dataHora(rec.conclusao) + '</div>' +
    '</div><div class="calc"><div><small>P.Bruto</small><b>' + kg(calc.bruto) + '</b></div><div><small>Tara real</small><b>' + kg(rec.taraReal) + '</b></div><div><small>P.Total</small><b>' + kg(calc.total) + '</b></div></div></div>' +
    (rec.aprovacao ? '<p class="muted">Aprovação "cheio, só falta lacrar": <b>' + (rec.aprovacao.resposta === 'sim' ? 'Sim' : 'Não') + '</b> — ' + esc(rec.aprovacao.operador) + ' em ' + dataHora(rec.aprovacao.quando) + (rec.aprovacao.diferenca !== null && rec.aprovacao.diferenca !== undefined ? ' (diferença ' + kg(rec.aprovacao.diferenca) + ')' : '') + '</p>' : '') +
    '<h3>Carretas</h3>' + ((rec.carretas || []).length ? '<table class="t"><tr><th>Data / placa</th><th>NF</th><th class="n">Líquido</th><th class="n">Saldo NF</th></tr>' +
      rec.carretas.map(c => '<tr><td>' + esc(c.data || '') + '<br><small>' + esc(c.placa || '') + ' · ' + esc(c.usina || '') + (c.produto ? ' · ' + esc(c.produto) : '') + '</small></td><td>' + esc(c.nf || '') + '<br><small>' + nkg(c.pesoNf) + ' kg</small></td><td class="n">' + nkg(c.liquido) + '</td><td class="n">' + nkg(c.saldo) + (c.encerrada ? '<br><small>encerrada</small>' : '') + '</td></tr>').join('') + '</table>' : '<p class="muted">Sem carga lançada.</p>') +
    '<button class="btn prim" id="bTicket">🧾 Gerar ticket para compartilhar</button>' +
    '<h3>Fotos (' + (rec.fotos || []).length + ')</h3><div class="fotos">' + (rec.fotos || []).map(f => '<button class="foto" data-id="' + esc(f.id || '') + '" style="background-image:url(' + (f.thumb || '') + ')"><span class="tag">' + esc(f.nome || nomeTipo(f.tipo)) + '</span></button>').join('') + '</div>' +
    ((rec.historico || []).length ? '<h3>Histórico</h3>' + rec.historico.slice().reverse().map(h => '<p class="muted" style="margin:4px 0">' + dataHora(h.quando) + ' — ' + esc(h.operador) + ' — ' + esc(h.acao) + '</p>').join('') : '') +
    '<div class="acoes"><button class="btn sec" id="bEditar">' + (rec.status === 'concluido' ? 'Editar' : 'Completar / editar') + '</button></div>';
  $('#bEditar').onclick = () => APP.ir('container', { container });
  $('#bTicket').onclick = () => Ticket.escolher(rec, p);
  $$('.foto[data-id]').forEach(b => b.onclick = async () => {
    const f = rec.fotos.find(x => x.id === b.dataset.id);
    visor(f && f.thumb || '');
    try { const r = await API.chamar('foto', { id: b.dataset.id }); const img = $('.visor img'); if (img) img.src = r.src; } catch (e) {}
  });
  // miniaturas que faltam
  const faltam = (rec.fotos || []).filter(f => f.id && !f.thumb).map(f => f.id);
  for (let i = 0; i < faltam.length && navigator.onLine; i += 15) {
    try {
      const r = await API.chamar('miniaturas', { ids: faltam.slice(i, i + 15) });
      r.forEach(x => { const f = rec.fotos.find(y => y.id === x.id); if (f) f.thumb = x.src; const b = $('.foto[data-id="' + x.id + '"]'); if (b) b.style.backgroundImage = 'url(' + x.src + ')'; });
    } catch (e) { break; }
  }
};
