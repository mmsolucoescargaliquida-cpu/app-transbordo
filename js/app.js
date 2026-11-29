/* Estado, navegação, login, operador e a pergunta obrigatória de aprovação. */
const APP = {
  pin: null, nivel: null, operador: null, operadores: [], clientes: [], tiposFoto: null,
  cliente: null, processo: null, dadosProcesso: null, pilha: [],

  titulo(t, sub) { $('#titulo').textContent = t || 'Transbordo'; $('#subtitulo').textContent = sub || 'MM Inspeções'; },

  /** Navega para uma tela. */
  ir(tela, params, substituir) {
    if (!substituir && this.atual) this.pilha.push(this.atual);
    this.atual = { tela, params: params || {} };
    history.pushState({ n: this.pilha.length }, '');
    this.render();
  },
  voltar() {
    if (Modal.travado) return;
    const ant = this.pilha.pop();
    if (!ant) return;
    this.atual = ant;
    this.render();
  },
  async render() {
    $('#menu').hidden = true;
    $('#bVoltar').hidden = !this.pilha.length;
    window.scrollTo(0, 0);
    const fn = TELAS[this.atual.tela];
    try { await fn(this.atual.params); }
    catch (e) { console.error(e); $('#tela').innerHTML = '<div class="faltas">' + esc(e.message) + '</div><button class="btn" onclick="APP.render()">Tentar de novo</button>'; }
  },

  async iniciar() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    $('#bVoltar').onclick = () => history.back();
    window.addEventListener('popstate', () => { if (Modal.travado) { history.pushState({}, ''); return; } this.voltar(); });
    $('#bMenu').onclick = () => { $('#menu').hidden = !$('#menu').hidden; this.contadores(); };
    $('#menu').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ir) { this.pilha = []; this.atual = null; this.ir(b.dataset.ir); }
      if (b.dataset.acao === 'sair') this.sair();
      if (b.dataset.acao === 'trocarOperador') { this.pilha = []; this.atual = null; this.ir('operador'); }
    });
    const rede = () => $('#rede').classList.toggle('off', !navigator.onLine);
    window.addEventListener('online', rede); window.addEventListener('offline', rede); rede();
    window.addEventListener('fila-mudou', () => this.contadores());
    window.addEventListener('salvo', e => this.aoSalvar(e.detail));
    window.addEventListener('fila-erro', e => toast('Erro ao enviar: ' + e.detail.erro, 'erro', 6000));

    const s = await DB.kv.get('sessao');
    if (s && s.pin) {
      Object.assign(this, s);
      API.setPin(s.pin);
      this.depoisLogin(true);
      try { // atualiza lista de operadores/clientes em segundo plano
        const d = await API.chamar('login', {}, { pin: s.pin });
        Object.assign(this, { nivel: d.nivel, operadores: d.operadores, clientes: d.clientes, tiposFoto: d.tiposFoto });
        this.guardarSessao();
      } catch (e) { if (!e.rede) { this.sair(); return; } }
    } else this.ir('pin', {}, true);
  },

  guardarSessao() {
    DB.kv.set('sessao', { pin: this.pin, nivel: this.nivel, operador: this.operador, operadores: this.operadores, clientes: this.clientes, tiposFoto: this.tiposFoto });
  },

  async entrar(pin) {
    const d = await API.chamar('login', {}, { pin });
    Object.assign(this, { pin, nivel: d.nivel, operadores: d.operadores, clientes: d.clientes, tiposFoto: d.tiposFoto });
    API.setPin(pin);
    this.guardarSessao();
    this.depoisLogin();
  },

  async depoisLogin(retomando) {
    $('#bMenu').hidden = false;
    $('#mGestor').hidden = this.nivel !== 'admin';
    $('#menuOperador').textContent = this.operador || '—';
    this.pilha = []; this.atual = null;
    if (!this.operador) { this.ir('operador'); return; }
    API.sincronizar();
    this.contadores();
    // retoma onde parou (app fechado no meio)
    const nav = retomando ? await DB.kv.get('nav') : null;
    if (nav && nav.processoId && nav.cliente) {
      this.cliente = nav.cliente;
      this.pilha = [{ tela: 'clientes', params: {} }, { tela: 'processos', params: { cliente: nav.cliente } }];
      const proc = { tela: 'processo', params: { cliente: nav.cliente, processoId: nav.processoId, nome: nav.nome } };
      if (nav.container) {
        this.pilha.push(proc);
        this.processo = { processoId: nav.processoId, cliente: nav.cliente, nome: nav.nome };
        this.atual = { tela: 'container', params: { container: nav.container, retomar: true } };
      } else this.atual = proc;
      history.pushState({}, '');
      this.render();
    } else this.ir('clientes');
    Modal.retomarAprovacoes();
  },

  definirOperador(nome) {
    this.operador = nome;
    $('#menuOperador').textContent = nome;
    this.guardarSessao();
    this.depoisLogin();
  },

  async sair() {
    const fila = await DB.fila.todos();
    if (fila.length && !confirm('Ainda há ' + fila.length + ' envio(s) pendente(s). Eles ficam guardados neste aparelho. Sair mesmo assim?')) return;
    await DB.kv.del('sessao');
    this.pin = null; this.operador = null;
    API.setPin(null);
    $('#bMenu').hidden = true;
    this.pilha = []; this.atual = null;
    this.ir('pin', {}, true);
  },

  async contadores() {
    const fila = await DB.fila.todos();
    $('#cFila').textContent = fila.length || '';
    const p = await DB.kv.get('pendencias');
    if (p) { $('#cParciais').textContent = p.parciais.length || ''; $('#cLacres').textContent = p.lacres.length || ''; }
    if (navigator.onLine && this.pin && (!this._ultPend || Date.now() - this._ultPend > 60000)) {
      this._ultPend = Date.now();
      try {
        const d = await API.chamar('pendencias');
        await DB.kv.set('pendencias', d);
        $('#cParciais').textContent = d.parciais.length || '';
        $('#cLacres').textContent = d.lacres.length || '';
      } catch (e) {}
    }
  },

  /** Resposta do servidor depois de salvar (pode chegar bem depois, se estava sem sinal). */
  aoSalvar(d) {
    const r = d.resposta || {};
    if (r.ok === false && r.faltando) { toast('Não finalizou: ' + r.faltando[0], 'erro', 6000); }
    else if (r.ok) {
      const st = STATUS[r.rec.status] || {};
      toast((d.finalizar ? 'Finalizado' : 'Salvo') + ' — ' + d.container + ' — ' + (st.t || r.rec.status), 'ok');
      if (r.avisos && r.avisos.length) Modal.avisos(d.container, r.avisos);
      if (r.pedirAprovacao) Modal.aprovacao(Object.assign({ cliente: APP.cliente }, r.pedirAprovacao));
    }
    this._ultPend = 0;
    this.contadores();
    if (this.atual && ['processo', 'container', 'detalhe'].indexOf(this.atual.tela) >= 0 && d.processoId === (this.processo && this.processo.processoId)) {
      if (this.atual.tela !== 'container') this.render();
      else window.dispatchEvent(new CustomEvent('rascunho-atualizado', { detail: d }));
    }
  }
};

/* ---------- janelas ---------- */
const Modal = {
  travado: false,
  abrir(html, trava) {
    const m = $('#modal');
    m.innerHTML = '<div class="caixa">' + html + '</div>';
    m.hidden = false;
    m.classList.toggle('trava', !!trava);
    this.travado = !!trava;
    m.onclick = e => { if (!trava && e.target === m) this.fechar(); };
    return m;
  },
  fechar() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; this.travado = false; this.proxima(); },

  avisos(container, lista) {
    this.abrir('<h2>⚠️ Confira — ' + esc(container) + '</h2><div class="avisos"><ul>' + lista.map(a => '<li>' + esc(a) + '</li>').join('') + '</ul></div>' +
      '<button class="btn prim" id="mOk">Entendi</button>');
    $('#mOk').onclick = () => this.fechar();
  },

  // ---- pergunta obrigatória "está cheio e só falta lacrar?" ----
  filaAprov: [],
  async aprovacao(info) {
    const pend = (await DB.kv.get('aprovacoes')) || [];
    if (!pend.some(p => p.processoId === info.processoId && p.container === info.container)) { pend.push(info); await DB.kv.set('aprovacoes', pend); }
    if (!this.filaAprov.some(p => p.processoId === info.processoId && p.container === info.container)) this.filaAprov.push(info);
    if (!this.travado) this.proxima();
  },
  async retomarAprovacoes() {
    const pend = (await DB.kv.get('aprovacoes')) || [];
    pend.forEach(p => { if (!this.filaAprov.some(x => x.processoId === p.processoId && x.container === p.container)) this.filaAprov.push(p); });
    if (!this.travado) this.proxima();
  },
  proxima() {
    const info = this.filaAprov[0];
    if (!info || this.travado) return;
    const comp = info.media === null || info.media === undefined
      ? '<p>Este processo ainda não tem nenhum container lacrado para comparar.</p>'
      : '<div class="grade"><div><small>Peso deste container</small><b>' + kg(info.bruto) + '</b></div><div><small>Média dos lacrados</small><b>' + kg(info.media) + '</b></div>' +
        '<div><small>Diferença</small><b>' + (info.diferenca > 0 ? '+' : '') + kg(info.diferenca) + '</b></div></div>';
    this.abrir('<h2>Container ' + esc(info.container) + '</h2>' + comp +
      '<p style="font-size:18px;font-weight:700;margin:18px 0 8px">Este container está cheio e só falta lacrar?</p>' +
      '<p class="muted">Responda para continuar usando o app.</p>' +
      '<button class="btn prim" id="aSim">Sim — cheio, só falta lacrar</button><button class="btn esc" id="aNao">Não — ainda é parcial</button>', true);
    const responder = async resp => {
      $('#aSim').disabled = $('#aNao').disabled = true;
      await API.enfileirar({ tipo: 'aprovacao', processoId: info.processoId, container: info.container, resposta: resp, operador: APP.operador });
      const pend = ((await DB.kv.get('aprovacoes')) || []).filter(p => !(p.processoId === info.processoId && p.container === info.container));
      await DB.kv.set('aprovacoes', pend);
      const ras = await DB.rascunho.get(info.processoId, info.container);
      if (ras) { ras.status = resp === 'sim' ? 'pendente_lacre' : 'parcial'; await DB.rascunho.set(ras); }
      this.filaAprov.shift();
      toast(resp === 'sim' ? 'Foi para Lacres pendentes' : 'Foi para Parciais', 'ok');
      this.travado = false;
      this.fechar();
      if (APP.atual && APP.atual.tela === 'processo') APP.render();
    };
    $('#aSim').onclick = () => responder('sim');
    $('#aNao').onclick = () => responder('nao');
  }
};

window.addEventListener('load', () => APP.iniciar());
