/**
 * Drive: processos (pastas), planilha do processo, pastas de fotos e fotos.
 * Estrutura atual: EM ANDAMENTO - CLIENTE / <processo> / { planilha .xlsx | Planilha Google, <pasta de fotos>/<CONTAINER>/, TICKETS ... }
 */

function listarProcessosDrive_(cliente) {
  const id = CLIENTES[cliente];
  if (!id) throw new Error('Cliente desconhecido: ' + cliente);
  const it = DriveApp.getFolderById(id).getFolders();
  const out = [];
  while (it.hasNext()) {
    const f = it.next();
    out.push({ id: f.getId(), nome: f.getName().trim(), criado: f.getDateCreated().getTime() });
  }
  out.sort((a, b) => b.criado - a.criado);
  return out;
}

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Acha a planilha do processo (Planilha Google tem preferência sobre .xlsx). */
function planilhaDoProcesso_(pasta) {
  const cand = [];
  const it = pasta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (/^(c[óo]pia de|copy of|\[temp|\[teste)/i.test(f.getName().trim())) continue; // cópias não são a planilha do processo
    const mt = f.getMimeType();
    if (mt === MimeType.GOOGLE_SHEETS) cand.push({ f, tipo: 'gsheet', pri: 0 });
    else if (mt === MIME_XLSX || /\.xlsx$/i.test(f.getName())) cand.push({ f, tipo: 'xlsx', pri: 1 });
  }
  if (!cand.length) return null;
  cand.sort((a, b) => a.pri - b.pri || b.f.getLastUpdated() - a.f.getLastUpdated());
  return { id: cand[0].f.getId(), nome: cand[0].f.getName(), tipo: cand[0].tipo };
}

/** Pasta de fotos do processo (igual ao app atual): única subpasta que não é TICKETS, ou a que começa pelo booking. */
function pastaFotos_(proc, criar) {
  const partes = proc.getName().split(' - ').map(normaliza_);
  const booking = partes[0];
  const lote = partes.length >= 3 ? partes[partes.length - 2] : '';
  const cand = [];
  const it = proc.getFolders();
  while (it.hasNext()) {
    const f = it.next();
    if (!/^TICKETS/i.test(f.getName().trim())) cand.push(f);
  }
  if (cand.length === 1) return cand[0];
  for (const f of cand) if (normaliza_(f.getName()).indexOf(booking) === 0) return f;
  if (lote) for (const f of cand) if (normaliza_(f.getName()).indexOf(lote) >= 0) return f;
  if (criar === false) return null;
  return proc.createFolder(lote ? booking + ' - ' + lote : booking);
}

function pastaContainer_(processoId, container, criar) {
  const fotos = pastaFotos_(DriveApp.getFolderById(processoId), criar);
  if (!fotos) return null;
  const it = fotos.getFoldersByName(container);
  if (it.hasNext()) return it.next();
  return criar === false ? null : fotos.createFolder(container);
}

function existe_(pasta, nome) { return pasta.getFilesByName(nome).hasNext(); }

function nomeLivre_(pasta, base) {
  if (!existe_(pasta, base + '.jpeg')) return base + '.jpeg';
  for (let i = 2; i < 200; i++) {
    const n = base + ' (' + i + ').jpeg';
    if (!existe_(pasta, n)) return n;
  }
  return base + ' ' + Date.now() + '.jpeg';
}

function tipoFoto_(tipoContainer, k) {
  const lista = TIPOS_FOTO[tipoContainer] || TIPOS_FOTO.iso;
  return lista.filter(t => t.k === k)[0] || lista.filter(t => t.k === 'outra')[0];
}

/** Salva a foto com o nome padrão da equipe. Retorna {id, nome}. */
function salvarFotoDrive_(processoId, container, tipoContainer, k, base64) {
  const pasta = pastaContainer_(processoId, container, true);
  const def = tipoFoto_(tipoContainer, k);
  const nome = nomeLivre_(pasta, def.base || container);
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', nome);
  const arq = pasta.createFile(blob);
  return { id: arq.getId(), nome: arq.getName() };
}

function sem_(s) { return semAcento_(String(s).toLowerCase()); }

/** Classifica um arquivo já existente pelo nome (fotos antigas do "Fotos de carregamento" ou subidas à mão). */
function classificaFoto_(nome, container, tipoContainer) {
  const lista = TIPOS_FOTO[tipoContainer] || TIPOS_FOTO.iso;
  const n = sem_(nome).replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '').trim();
  if (container && n.indexOf(sem_(container)) === 0) return 'frente';
  if (/^\d{12,}/.test(n) && lista.some(t => t.k === 'etiqueta')) return 'etiqueta';
  if (/^\d{5,}/.test(n)) return 'lacre';
  let melhor = null, tam = 0;
  lista.forEach(t => {
    if (!t.base) return;
    const b = sem_(t.base);
    if (n.indexOf(b) === 0 && b.length > tam) { melhor = t.k; tam = b.length; }
  });
  if (melhor) return melhor;
  if (n.indexOf('tara') >= 0) return 'tara';
  if (n.indexOf('lacre') >= 0) return 'lacre';
  if (n.indexOf('balan') >= 0 || n.indexOf('nf') === 0) return 'balanca';
  return 'outra';
}

/** Lista as fotos da pasta do container, já classificadas. */
function fotosDoContainer_(processoId, container, tipoContainer) {
  const pasta = pastaContainer_(processoId, container, false);
  if (!pasta) return [];
  const out = [];
  const it = pasta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (!/^image\//.test(f.getMimeType()) || f.isTrashed()) continue;
    out.push({ id: f.getId(), nome: f.getName(), tipo: classificaFoto_(f.getName(), container, tipoContainer), quando: f.getDateCreated().toISOString() });
  }
  out.sort((a, b) => a.nome.localeCompare(b.nome));
  return out;
}

function miniatura_(id) {
  const f = DriveApp.getFileById(id);
  let blob;
  try { blob = f.getThumbnail(); } catch (e) { blob = null; }
  if (!blob) blob = f.getBlob();
  return 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

/** Imagens privadas do ticket (ex.: carimbo assinado): ficam na pasta do app no Drive, id na Config ATIVO_<NOME>. */
function ativo_(nome) {
  const chave = 'ATIVO_' + String(nome || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const id = config_(chave, '');
  return id ? fotoInteira_(id) : null;
}

function apiSalvarAtivo_(r) {
  const nome = String(r.nome || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!nome || !r.base64) throw new Error('Faltou nome ou imagem');
  const blob = Utilities.newBlob(Utilities.base64Decode(r.base64), r.mime || 'image/jpeg', 'ticket_' + nome.toLowerCase() + (r.mime === 'image/png' ? '.png' : '.jpg'));
  const f = DriveApp.getFolderById(PASTA_APP_ID).createFile(blob);
  const chave = 'ATIVO_' + nome;
  const ex = linhas_('Config').filter(x => x.chave === chave)[0];
  const linha = { chave, valor: f.getId(), obs: 'Imagem do ticket (' + nome + ') guardada no Drive' };
  if (ex) gravarLinha_('Config', ex._linha, linha); else anexar_('Config', linha);
  return { id: f.getId() };
}

function fotoInteira_(id) {
  const blob = DriveApp.getFileById(id).getBlob();
  return 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
}
