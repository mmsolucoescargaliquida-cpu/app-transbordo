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
    if (!$('#menu').hidden) { this.fecharMenu(); history.pushState({}, ''); return; }
    const ant = this.pilha.pop();
    if (!ant) return;
    this.atual = ant;
    this._voltando = true;
    this.render();
  },
  ABA_DA_TELA: { clientes: 'clientes', processos: 'clientes', processo: 'clientes', parciais: 'parciais', lacres: 'lacres', fila: 'fila', gestor: 'mais', vazios: 'clientes' },
  SEM_ABAS: ['pin', 'operador', 'container', 'detalhe'], // telas com barra de ações própria embaixo
  async render() {
    this.fecharMenu();
    const tela = this.atual.tela, raiz = ['clientes', 'parciais', 'lacres', 'fila', 'gestor'].indexOf(tela) >= 0;
    $('#bVoltar').hidden = !this.pilha.length || raiz;
    $('#topoLogo').hidden = !$('#bVoltar').hidden;
    const abas = !!(this.pin && this.operador) && this.SEM_ABAS.indexOf(tela) < 0;
    $('#abas').hidden = !abas;
    document.body.classList.toggle('com-abas', abas);
    $$('#abas button').forEach(b => b.classList.toggle('sel', b.dataset.aba === this.ABA_DA_TELA[tela]));
    window.scrollTo(0, 0);
    const t = $('#tela');
    t.classList.remove('entra', 'volta'); void t.offsetWidth; t.classList.add(this._voltando ? 'volta' : 'entra');
    this._voltando = false;
    const fn = TELAS[tela];
    try { await fn(this.atual.params); }
    catch (e) { console.error(e); t.innerHTML = '<div class="faltas">' + esc(e.message) + '</div><button class="btn" onclick="APP.render()">Tentar de novo</button>'; }
    const sp = $('#splash'); if (sp && !sp.classList.contains('some')) { sp.classList.add('some'); setTimeout(() => sp.remove(), 400); }
  },
  abrirMenu() { $('#menu').hidden = false; $('#menuFundo').hidden = false; requestAnimationFrame(() => document.body.classList.add('menu-aberto')); this.contadores(); },
  fecharMenu() { document.body.classList.remove('menu-aberto'); $('#menu').hidden = true; $('#menuFundo').hidden = true; },

  // ---- instalar como app (tela cheia, ícone na tela inicial) ----
  instalado() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; },
  prepararInstalacao() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const mostrar = () => {
      if (this.instalado() || localStorage.getItem('inst-fechado') > Date.now() - 3 * 864e5) return;
      $('#instalar').hidden = false; $('#mInstalar').hidden = false;
    };
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); this._inst = e; mostrar(); });
    window.addEventListener('appinstalled', () => { $('#instalar').hidden = true; $('#mInstalar').hidden = true; toast('App instalado! Abra pelo ícone "Transbordo MM".', 'ok', 5000); });
    if (ios && !this.instalado()) { $('#instTexto').textContent = 'No Safari: toque em Compartilhar ⬆️ e depois em "Adicionar à Tela de Início".'; $('#bInstalar').textContent = 'Como'; mostrar(); }
    const instalar = async () => {
      if (this._inst) { this._inst.prompt(); const r = await this._inst.userChoice; this._inst = null; if (r.outcome === 'accepted') $('#instalar').hidden = true; }
      else Modal.abrir('<h2>Instalar o app</h2>' + (ios
        ? '<ol class="passos"><li>Abra este link no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (quadrado com seta ⬆️).</li><li>Toque em <b>Adicionar à Tela de Início</b>.</li></ol>'
        : '<ol class="passos"><li>Abra este link no <b>Chrome</b>.</li><li>Toque nos <b>⋮</b> (canto de cima).</li><li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li></ol>') +
        '<button class="btn prim" onclick="Modal.fechar()">Entendi</button>');
    };
    $('#bInstalar').onclick = instalar;
    $('#bInstFechar').onclick = () => { $('#instalar').hidden = true; localStorage.setItem('inst-fechado', Date.now()); };
    this._instalar = instalar;
    document.body.classList.toggle('instalado', this.instalado());
  },

  async iniciar() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    $('#bVoltar').onclick = () => history.back();
    window.addEventListener('popstate', () => { if (Modal.travado) { history.pushState({}, ''); return; } this.voltar(); });
    const navega = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.acao === 'mais') { if ($('#menu').hidden) this.abrirMenu(); else this.fecharMenu(); return; }
      if (b.dataset.ir) { if (navigator.vibrate) navigator.vibrate(8); this.pilha = []; this.atual = null; this.ir(b.dataset.ir); }
      if (b.dataset.acao === 'sair') this.sair();
      if (b.dataset.acao === 'instalar') { this.fecharMenu(); this._instalar(); }
      if (b.dataset.acao === 'trocarOperador') { this.pilha = []; this.atual = null; this.ir('operador'); }
    };
    $('#menu').addEventListener('click', navega);
    $('#abas').addEventListener('click', navega);
    $('#menuFundo').onclick = () => this.fecharMenu();
    this.prepararInstalacao();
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
        // tela inicial aberta: redesenha com os números novos (totais e quadro por cliente)
        if (this.atual && this.atual.tela === 'clientes' && JSON.stringify(d) !== JSON.stringify(p)) TELAS.clientes();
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
