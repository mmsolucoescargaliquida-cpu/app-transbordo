/* IndexedDB: rascunhos dos containers, fila de envio e dados guardados (nada se perde se o app fechar). */
const DB = (() => {
  let dbp = null;
  function abrir() {
    if (dbp) return dbp;
    dbp = new Promise((ok, erro) => {
      const r = indexedDB.open('transbordo-mm', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('kv');
        db.createObjectStore('rascunhos');
        db.createObjectStore('fila', { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    });
    return dbp;
  }
  const req = r => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
  async function get(store, k) { const db = await abrir(); return req(db.transaction(store).objectStore(store).get(k)); }
  async function put(store, v, k) { const db = await abrir(); const t = db.transaction(store, 'readwrite'); t.objectStore(store).put(v, k); return new Promise((ok, e) => { t.oncomplete = ok; t.onerror = () => e(t.error); }); }
  async function del(store, k) { const db = await abrir(); const t = db.transaction(store, 'readwrite'); t.objectStore(store).delete(k); return new Promise((ok, e) => { t.oncomplete = ok; t.onerror = () => e(t.error); }); }
  async function todos(store) { const db = await abrir(); return req(db.transaction(store).objectStore(store).getAll()); }
  async function chaves(store) { const db = await abrir(); return req(db.transaction(store).objectStore(store).getAllKeys()); }
  return {
    get, put, del, todos, chaves,
    kv: { get: k => get('kv', k), set: (k, v) => put('kv', v, k), del: k => del('kv', k) },
    rascunho: {
      chave: (p, c) => p + '|' + c,
      get: (p, c) => get('rascunhos', p + '|' + c),
      set: (r) => put('rascunhos', r, r.processoId + '|' + r.container),
      del: (p, c) => del('rascunhos', p + '|' + c),
      todos: () => todos('rascunhos')
    },
    fila: {
      add: item => put('fila', Object.assign({ id: uid(), criado: new Date().toISOString(), tentativas: 0 }, item)),
      todos: async () => (await todos('fila')).sort((a, b) => a.criado < b.criado ? -1 : 1),
      del: id => del('fila', id),
      put: item => put('fila', item)
    }
  };
})();
