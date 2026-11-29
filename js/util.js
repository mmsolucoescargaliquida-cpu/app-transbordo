/* Utilitários gerais */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** "22.120", "22,120", "22120" → 22120 */
function num(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v).replace(/[^\d.,\-]/g, '');
  if (!s) return null;
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return isFinite(n) ? n : null;
}
const kg = v => (v === null || v === undefined || v === '' || isNaN(v)) ? '—' : Math.round(Number(v)).toLocaleString('pt-BR') + ' kg';
const nkg = v => (v === null || v === undefined || v === '' || isNaN(v)) ? '' : Math.round(Number(v)).toLocaleString('pt-BR');
const hoje = () => { const d = new Date(); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); };
const isoParaBr = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : s; };
const brParaIso = s => { const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
function dataHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function haQuanto(iso) {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (isNaN(min)) return '';
  if (min < 60) return min + ' min';
  if (min < 48 * 60) return Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
  return Math.floor(min / 1440) + ' dias';
}
const soContainer = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const soPlaca = s => String(s || '').toUpperCase().replace(/[\s\-]/g, '');
const soNF = s => String(s || '').split(/[\/;,+&\s]+/).map(p => p.replace(/[^\dA-Za-z]/g, '').replace(/^0+(?=\d)/, '')).filter(Boolean).join('/');

/** Dígito verificador ISO 6346 */
function containerValido(c) {
  c = soContainer(c);
  if (!/^[A-Z]{4}\d{7}$/.test(c)) return false;
  const vals = {};
  let n = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (n % 11 === 0) n++; vals[ch] = n++; }
  let soma = 0;
  for (let i = 0; i < 10; i++) soma += (/[A-Z]/.test(c[i]) ? vals[c[i]] : Number(c[i])) * Math.pow(2, i);
  return (soma % 11) % 10 === Number(c[10]);
}

/** Reduz a foto para no máx. 1600 px (JPEG 0,85), igual ao app atual. Retorna base64 sem prefixo. */
function comprimir(file, max = 1600, q = 0.85) {
  return new Promise((ok, erro) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width, h = img.height;
      if (Math.max(w, h) > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      ok(cv.toDataURL('image/jpeg', q).split(',')[1]);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = erro;
    img.src = URL.createObjectURL(file);
  });
}

function toast(t, cor, ms) {
  const m = $('#toast');
  m.textContent = t;
  m.style.background = cor === 'ok' ? 'var(--ok)' : cor === 'erro' ? 'var(--erro)' : cor === 'aviso' ? 'var(--aviso)' : '#333';
  m.style.display = 'block';
  clearTimeout(m._t);
  m._t = setTimeout(() => m.style.display = 'none', ms || 3500);
}

/** Abre a câmera (ou galeria) e devolve o arquivo escolhido. */
function pegarFoto(galeria) {
  return new Promise(ok => {
    const inp = galeria ? $('#galeria') : $('#camera');
    inp.value = '';
    const fn = () => { inp.removeEventListener('change', fn); ok(inp.files && inp.files[0]); };
    inp.addEventListener('change', fn);
    inp.click();
  });
}

function visor(src) {
  const v = document.createElement('div');
  v.className = 'visor';
  v.innerHTML = '<img alt=""><button aria-label="Fechar">✕</button>';
  $('img', v).src = src;
  $('button', v).onclick = () => v.remove();
  document.body.appendChild(v);
}
