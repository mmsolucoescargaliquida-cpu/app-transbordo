/* Regras no aparelho (as mesmas do servidor), para funcionar sem sinal. O servidor confere de novo. */
const Regras = {
  tipos(rec) { return (APP.tiposFoto && APP.tiposFoto[rec.tipo || 'iso']) || []; },
  fotos(rec, k) { return (rec.fotos || []).filter(f => f.tipo === k).length; },

  calc(rec) {
    const bruto = (rec.carretas || []).reduce((s, c) => s + (num(c.liquido) || 0), 0);
    return { bruto, total: bruto + (num(rec.taraReal) || 0) };
  },

  /** Saldo provisório de cada carreta: parte do saldo que o servidor conhece e desconta o que mudou aqui. */
  saldos(rec, nfsCliente) {
    const base = {};
    (rec.base || []).forEach(c => { if (c.nf) base[c.nf] = (base[c.nf] || 0) + (num(c.liquido) || 0); });
    const corrente = {};
    const out = {};
    (rec.carretas || []).forEach(c => {
      const nf = soNF(c.nf);
      if (!nf) return;
      if (corrente[nf] === undefined) {
        const srv = nfsCliente && nfsCliente[nf];
        if (srv && srv.saldo !== null && srv.saldo !== undefined) corrente[nf] = Number(srv.saldo) + (base[nf] || 0);
        else corrente[nf] = num(c.pesoNf);
      }
      if (corrente[nf] === null || corrente[nf] === undefined) { out[c.id] = null; return; }
      corrente[nf] -= (num(c.liquido) || 0);
      out[c.id] = corrente[nf];
    });
    return out;
  },

  /** Primeira vez que a NF aparece (no cliente todo e neste container)? */
  nfNova(rec, carreta, nfsCliente) {
    const nf = soNF(carreta.nf);
    if (!nf) return true;
    if (nfsCliente && nfsCliente[nf] && nfsCliente[nf].pesoTotal) return false;
    const idx = (rec.carretas || []).indexOf(carreta);
    return !(rec.carretas || []).slice(0, idx).some(c => soNF(c.nf) === nf && num(c.pesoNf));
  },

  lacrado(rec) { const n = (rec.lacres || []).length; return n > 0 && this.fotos(rec, 'lacre') >= n; },

  MGW_MIN: 33000,

  /** Densidade fixa por cliente/produto (kg/L). Lwart 0,85 · JF Andrade 0,93 · Milia 1,24 · amendoim 0,91. */
  densidade(rec, proc) {
    const cli = String((proc && proc.cliente) || (rec && rec.cliente) || '').toUpperCase();
    const txt = [cli, proc && proc.nome, proc && proc.produto].concat(((rec && rec.carretas) || []).map(c => c.produto)).join(' ').toUpperCase();
    if (/AMENDOIM/.test(txt)) return 0.91;
    if (cli === 'LWART') return 0.85;
    if (cli === 'MILIA' || /GLICERIN/.test(txt)) return 1.24;
    if (cli === 'JF ANDRADE') return 0.93;
    return null;
  },

  /** Lista do que falta, por etapa: { container:[], tara:[], carga:[], lacres:[] } */
  faltas(rec) {
    const f = { container: [], tara: [], carga: [], lacres: [] };
    const ts = this.tipos(rec);
    if (!containerValido(rec.container)) f.container.push('Nº do container não confere (dígito verificador)');
    if (!rec.tipo) f.container.push('Falta o tipo (dry ou isotank)');
    ts.filter(t => t.req && t.etapa === 'container').forEach(t => { if (!this.fotos(rec, t.k)) f.container.push('Falta foto: ' + t.t.toLowerCase()); });
    if (num(rec.tara) === null) f.tara.push('Falta a tara');
    if (num(rec.taraReal) === null) f.tara.push('Falta a tara real');
    if (num(rec.mgw) === null) f.tara.push('Falta o MGW');
    else if (num(rec.mgw) < this.MGW_MIN) f.tara.push('MGW menor que 33.000 kg — confira no container');
    if (!this.fotos(rec, 'tara')) f.tara.push('Falta foto da tara real');
    const cs = rec.carretas || [];
    if (!cs.length) f.carga.push('Falta lançar a carga (carreta)');
    cs.forEach((c, i) => {
      const n = 'Carreta ' + (i + 1) + ': ';
      if (!c.data) f.carga.push(n + 'falta a data');
      if (!c.placa) f.carga.push(n + 'falta a placa');
      if (!c.nf) f.carga.push(n + 'falta a nota fiscal');
      if (num(c.pesoNf) === null) f.carga.push(n + 'falta o peso total da NF');
      if (!c.usina) f.carga.push(n + 'falta a usina');
      if (num(c.liquido) === null) f.carga.push(n + 'falta o peso líquido');
      if (APP.processo && APP.processo.cliente === 'LWART' && !c.produto) f.carga.push(n + 'falta o produto');
    });
    if (this.fotos(rec, 'balanca') < Math.max(1, cs.length)) f.carga.push('Faltam fotos de balança/NF (uma por carreta)');
    if (!(rec.lacres || []).length) f.lacres.push('Falta digitar o lacre');
    if (this.fotos(rec, 'lacre') < Math.max(1, (rec.lacres || []).length)) f.lacres.push('Faltam fotos de lacre (uma por lacre)');
    return f;
  },
  todasFaltas(rec) { const f = this.faltas(rec); return [].concat(f.container, f.tara, f.carga, f.lacres); },

  avisosProduto(rec) {
    const prod = APP.processo && APP.processo.produto;
    if (!prod) return [];
    const k = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return (rec.carretas || []).filter(c => c.produto && k(c.produto) !== k(prod))
      .map(c => 'Produto "' + c.produto + '" não é o produto do processo (' + prod + ')');
  }
};

const STATUS = {
  concluido: { t: 'Concluído', c: 'ok' },
  pendente_lacre: { t: 'Pendente de lacração', c: 'lar' },
  aguardando_aprovacao: { t: 'Aguardando aprovação', c: 'erro' },
  parcial: { t: 'Parcial', c: 'aviso' },
  vazio: { t: 'Vazio', c: '' },
  faltando: { t: 'Faltando', c: '' }
};
