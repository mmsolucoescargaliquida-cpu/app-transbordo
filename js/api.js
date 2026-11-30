/* Comunicação com o Apps Script + fila de envio (rede ruim no terminal). */
const API = (() => {
  let PIN = null;
  const setPin = p => { PIN = p; };

  async function chamar(acao, dados, opts) {
    if (!CONFIG.API_URL || /COLE_AQUI/.test(CONFIG.API_URL)) throw new Error('App sem endereço do servidor (config.js)');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), (opts && opts.timeout) || 60000);
    let r;
    try {
      r = await fetch(CONFIG.API_URL, {
        method: 'POST', redirect: 'follow', signal: ctrl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ acao, pin: (opts && opts.pin) || PIN }, dados || {}))
      });
    } catch (e) {
      const err = new Error(navigator.onLine ? 'Sem resposta do servidor' : 'Sem internet');
      err.rede = true;
      throw err;
    } finally { clearTimeout(t); }
    let j;
    try { j = await r.json(); } catch (e) { const err = new Error('Resposta inválida do servidor'); err.rede = true; throw err; }
    if (!j.ok) throw new Error(j.erro || 'Erro no servidor');
    return j.dados;
  }

  // ---------- fila ----------
  let rodando = false;
  const avisar = (tipo, detail) => window.dispatchEvent(new CustomEvent(tipo, { detail }));

  async function enfileirar(item) {
    await DB.fila.add(item);
    avisar('fila-mudou');
    sincronizar();
  }

  async function sincronizar() {
    if (rodando || !PIN) return;
    rodando = true;
    try {
      const itens = await DB.fila.todos();
      for (const it of itens) {
        try {
          await processar(it);
          await DB.fila.del(it.id);
          avisar('fila-mudou');
        } catch (e) {
          if (e.rede) break; // sem sinal: tenta de novo depois, na mesma ordem
          it.tentativas = (it.tentativas || 0) + 1;
          it.erro = e.message;
          await DB.fila.put(it);
          avisar('fila-erro', { item: it, erro: e.message });
          if (it.tentativas >= 5) { await DB.fila.del(it.id); await DB.kv.set('falha-' + it.id, it); }
          avisar('fila-mudou');
          break;
        }
      }
    } finally { rodando = false; }
  }

  async function processar(it) {
    if (it.tipo === 'foto') {
      const antes = await DB.rascunho.get(it.processoId, it.container);
      if (antes && !(antes.fotos || []).some(x => x.localId === it.localId)) return;   // operador apagou a foto antes de subir
      const r = await chamar('salvarFoto', { processoId: it.processoId, container: it.container, tipoContainer: it.tipoContainer,
        tipo: it.tipoFoto, base64: it.base64, operador: it.operador }, { timeout: 120000 });
      const ras = await DB.rascunho.get(it.processoId, it.container);
      if (ras) {
        const f = (ras.fotos || []).find(x => x.localId === it.localId);
        if (f) { f.id = r.id; f.nome = r.nome; f.enviada = true; }
        await DB.rascunho.set(ras);
      }
      avisar('foto-enviada', { processoId: it.processoId, container: it.container, localId: it.localId, id: r.id, nome: r.nome });
      return;
    }
    if (it.tipo === 'salvar') {
      const ras = await DB.rascunho.get(it.processoId, it.container);
      if (!ras) return;
      const rec = JSON.parse(JSON.stringify(ras));
      rec.fotos = (rec.fotos || []).filter(f => f.id).map(f => ({ tipo: f.tipo, nome: f.nome, id: f.id, carretaId: f.carretaId || '' }));
      delete rec.faltando;
      const r = await chamar('salvarContainer', { rec, finalizar: !!it.finalizar, operador: it.operador }, { timeout: 120000 });
      const atual = await DB.rascunho.get(it.processoId, it.container) || ras;
      if (r.ok && r.rec) {
        const pendentes = (atual.fotos || []).filter(f => !f.id);
        const thumbs = {};
        (atual.fotos || []).forEach(f => { if (f.id && f.thumb) thumbs[f.id] = f.thumb; });
        const novo = Object.assign({}, r.rec, { fotos: (r.rec.fotos || []).map(f => Object.assign({}, f, thumbs[f.id] ? { thumb: thumbs[f.id] } : {})).concat(pendentes) });
        novo.base = JSON.parse(JSON.stringify(r.rec.carretas || [])); // versão que o servidor já conhece (p/ saldo provisório)
        novo.sujo = false;
        await DB.rascunho.set(novo);
      }
      avisar('salvo', { processoId: it.processoId, container: it.container, finalizar: it.finalizar, resposta: r });
      return;
    }
    if (it.tipo === 'aprovacao') {
      const r = await chamar('responderAprovacao', { processoId: it.processoId, container: it.container, resposta: it.resposta, operador: it.operador });
      const ras = await DB.rascunho.get(it.processoId, it.container);
      if (ras) { ras.status = r.status; await DB.rascunho.set(ras); }
      avisar('aprovado', { processoId: it.processoId, container: it.container, status: r.status });
      return;
    }
  }

  window.addEventListener('online', sincronizar);
  setInterval(() => { if (navigator.onLine) sincronizar(); }, 20000);

  return { chamar, enfileirar, sincronizar, setPin };
})();
