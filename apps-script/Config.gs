/**
 * MM Inspeções — App do Transbordo (backend)
 * Configuração geral e utilitários.
 */

// Planilha central do app (Drive: APP TRANSBORDO / Base Transbordo)
const BASE_ID = '1YAe7C3DsX8SyGcSMqEsL9NE32iJXIQA93db9V75uT4Y';
const PASTA_APP_ID = '103rHDz3oQWX2_tRN4CfdBi4AeJKrLloS';

// Pastas "EM ANDAMENTO" de cada cliente (as mesmas do app "Fotos de carregamento")
const CLIENTES = {
  'MILIA':      '1X4eHJmIUye8nJHh58J3HgJCUFQpi6Hmm',
  'LWART':      '1s-6gNkDPHd3HvE0Xf4pVTk0pFFfL8ay0',
  'CELENA':     '1yHllpLxKmksF6Hi5zEPNKlrTd4K_snQP',
  'JF ANDRADE': '1YQA9O0Z7-OgFGZAsyoMykp4UP8Aoq01c',
  'ALMAD':      '1oiryv7lIU7lxnDWcGsfOJ2HR5qRnKYWO'
};

// Clientes em que sobra de NF é normal (só registra, sem alerta)
const CLIENTES_SOBRA_NORMAL = ['JF ANDRADE', 'LWART'];

// Clientes sempre dry
const CLIENTES_SEMPRE_DRY = ['LWART'];

// "Peso igual" para Lacres pendentes (kg)
const TOLERANCIA_CHEIO_KG = 100;

// PINs padrão (usados só se a aba Config estiver vazia). Troque na aba Config.
const PIN_EQUIPE_PADRAO = null; // o PIN fica só na aba Config da base (o código é público no GitHub)

// Fotos: base = nome do arquivo sem .jpeg; frente usa o nº do container.
// Mesmos nomes que o app "Fotos de carregamento" já usa.
const TIPOS_FOTO = {
  iso: [
    { k: 'frente',  t: 'Container (nº do container)', base: null,          etapa: 'container', req: true },
    { k: 'tara',    t: 'Tara real',                    base: 'tara real',   etapa: 'tara',      req: true },
    { k: 'balanca', t: 'Balança / NF',                 base: 'balança',     etapa: 'carga',     req: true },
    { k: 'lacre',   t: 'Lacre',                        base: 'lacre',       etapa: 'lacres',    req: true },
    { k: 'parcial', t: 'Parcial',                      base: 'parcial',     etapa: 'carga',     req: false },
    { k: 'outra',   t: 'Outra foto',                   base: 'outra',       etapa: 'outras',    req: false }
  ],
  dry: [
    { k: 'frente',    t: 'Container (nº do container)',      base: null,                 etapa: 'container', req: true },
    { k: 'flexitank', t: 'Flexitank montado',                base: 'Flexitank',          etapa: 'container', req: true },
    { k: 'etiqueta',  t: 'Etiqueta do flexitank',            base: 'Etiqueta flexitank', etapa: 'container', req: true },
    { k: 'valvula',   t: 'Válvula',                          base: 'Válvula',            etapa: 'container', req: true },
    { k: 'ladod',     t: 'Lado direito',                     base: 'Lado direito',       etapa: 'container', req: true },
    { k: 'ladoe',     t: 'Lado esquerdo',                    base: 'Lado esquerdo',      etapa: 'container', req: true },
    { k: 'tara',      t: 'Tara real',                        base: 'tara real',          etapa: 'tara',      req: true },
    { k: 'balanca',   t: 'Balança / NF',                     base: 'balança',            etapa: 'carga',     req: true },
    { k: 'lacre',     t: 'Lacre',                            base: 'Lacre',              etapa: 'lacres',    req: true },
    { k: 'parcial',   t: 'Parcial',                          base: 'parcial',            etapa: 'carga',     req: false },
    { k: 'outra',     t: 'Outra foto',                       base: 'outra',              etapa: 'outras',    req: false }
  ]
};

// ---------- utilitários ----------
function normaliza_(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase(); }
function semAcento_(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function chaveTexto_(s) { return semAcento_(normaliza_(s)).replace(/[^A-Z0-9]/g, ''); }
function agora_() { return new Date().toISOString(); }
function tz_() { return Session.getScriptTimeZone() || 'America/Sao_Paulo'; }
function fmtData_(d, f) { return Utilities.formatDate(d, tz_(), f || 'dd/MM/yyyy'); }

/** Converte "22.120", "22,120", 22120, "3.680 kg" em número (kg). */
function num_(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v).replace(/[^\d.,\-]/g, '');
  if (!s) return null;
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');      // separador de milhar
  else if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // decimal com vírgula
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return isFinite(n) ? n : null;
}

/** Converte datas bagunçadas ("27/11", "26/11/2026", serial do Excel, Date) em "dd/MM/yyyy". */
function data_(v, referencia) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : fmtData_(v);
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return Utilities.formatDate(d, 'UTC', 'dd/MM/yyyy');
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/);
  if (m) {
    const ref = referencia || new Date();
    let ano = m[3] ? Number(m[3]) : ref.getFullYear();
    if (ano < 100) ano += 2000;
    const mes = Number(m[2]);
    if (!m[3] && mes > ref.getMonth() + 2) ano -= 1; // "27/12" lido em janeiro
    return ('0' + m[1]).slice(-2) + '/' + ('0' + mes).slice(-2) + '/' + ano;
  }
  m = s.match(/^(\d{1,2})-([A-Za-z]{3})/); // "25-Nov"
  if (m) {
    const meses = { JAN: 1, FEB: 2, FEV: 2, MAR: 3, APR: 4, ABR: 4, MAY: 5, MAI: 5, JUN: 6, JUL: 7, AUG: 8, AGO: 8, SEP: 9, SET: 9, OCT: 10, OUT: 10, NOV: 11, DEC: 12, DEZ: 12 };
    const mes = meses[m[2].toUpperCase()];
    if (mes) return data_(m[1] + '/' + mes, referencia);
  }
  return s;
}

function placa_(v) { return normaliza_(v).replace(/[\s\-]/g, ''); }
/** NF: só dígitos/letras; várias NFs na mesma carreta ficam "585977/585978". */
function nf_(v) {
  return String(v == null ? '' : v).replace(/\.0+$/, '').split(/[\/;,+&\s]+/)
    .map(p => p.replace(/[^\dA-Za-z]/g, '').replace(/^0+(?=\d)/, '')).filter(Boolean).join('/');
}

/** Nomes de cliente diferentes → chave da pasta. */
function clienteChave_(s) {
  const k = chaveTexto_(s);
  if (!k) return '';
  if (/^(JF|JRF|JRFANDRADE|JRFDEANDRADE|JFANDRADE|TRANSBORDOJFANDRADE)$/.test(k) || k.indexOf('ANDRADE') >= 0) return 'JF ANDRADE';
  for (const c in CLIENTES) if (k.indexOf(chaveTexto_(c)) >= 0) return c;
  return normaliza_(s);
}

/** Dígito verificador ISO 6346 (ex.: EIAU5101290). */
function containerValido_(c) {
  c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{4}\d{7}$/.test(c)) return false;
  const vals = {};
  let n = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (n % 11 === 0) n++; vals[ch] = n++; }
  let soma = 0;
  for (let i = 0; i < 10; i++) soma += (/[A-Z]/.test(c[i]) ? vals[c[i]] : Number(c[i])) * Math.pow(2, i);
  return (soma % 11) % 10 === Number(c[10]);
}

/** Dry quando o processo é "NNx20/x40" ou é da Lwart; isotank quando "NNTK". */
function ehDry_(nomeProcesso, cliente) {
  const n = String(nomeProcesso || '').toUpperCase();
  if (/\d+\s*TK\b/.test(n)) return false;
  if (/\d+\s*X\s*(20|40)\b/.test(n)) return true;
  return CLIENTES_SEMPRE_DRY.indexOf(cliente) >= 0;
}

/** Quantidade de containers pelo nome ("08TK", "10x20"). */
function qtdPeloNome_(nome) {
  const m = String(nome || '').match(/(\d+)\s*(TK|X\s*(20|40))/i);
  return m ? Number(m[1]) : 0;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
