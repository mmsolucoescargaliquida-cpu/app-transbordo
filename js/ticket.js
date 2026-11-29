/* Weight ticket em PDF, igual aos tickets da equipe (ex.: GDF1D66.pdf):
 *  página 1 — dados, local da descarga, medidor Promass, assinatura e carimbo
 *  página 2 — fotos do medidor (recortadas no painel de pesagem)
 * O carimbo assinado não fica no GitHub: vem da API (com PIN) e fica guardado no aparelho. */

/* ---------- PDF mínimo (A4, Helvetica, imagens JPEG) ---------- */
class MiniPDF {
  constructor() { this.W = 595.28; this.H = 841.89; this.paginas = []; this.imgs = []; }
  pagina() { this.cur = []; this.paginas.push(this.cur); return this; }
  static bytes(s) { // texto → WinAnsi (latin-1 + alguns símbolos)
    const mapa = { '—': 0x97, '–': 0x96, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '•': 0x95, '€': 0x80 };
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out[i] = c < 256 ? c : (mapa[s[i]] || 63); }
    return out;
  }
  static esc(s) { return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }
  largura(txt, tam, negrito) { // mede com a fonte do sistema mais parecida (só para centralizar/quebrar)
    const g = MiniPDF._g || (MiniPDF._g = document.createElement('canvas').getContext('2d'));
    g.font = (negrito ? 'bold ' : '') + '100px Helvetica, Arial, sans-serif';
    return g.measureText(txt).width * tam / 100;
  }
  texto(x, yTopo, txt, tam, negrito) { // yTopo = linha de base medida de cima para baixo
    this.cur.push('BT /' + (negrito ? 'F2' : 'F1') + ' ' + tam + ' Tf ' + x.toFixed(2) + ' ' + (this.H - yTopo).toFixed(2) + ' Td (' + MiniPDF.esc(String(txt)) + ') Tj ET');
  }
  linha(x1, y1, x2, y2, esp) {
    this.cur.push((esp || 0.75) + ' w ' + x1.toFixed(2) + ' ' + (this.H - y1).toFixed(2) + ' m ' + x2.toFixed(2) + ' ' + (this.H - y2).toFixed(2) + ' l S');
  }
  retangulo(x, y, w, h, esp) { this.cur.push((esp || 0.75) + ' w ' + x.toFixed(2) + ' ' + (this.H - y - h).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re S'); }
  imagem(img, x, y, w, h) { // img = { jpeg: Uint8Array, w, h }
    let i = this.imgs.indexOf(img);
    if (i < 0) { this.imgs.push(img); i = this.imgs.length - 1; }
    this.cur.push('q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + x.toFixed(2) + ' ' + (this.H - y - h).toFixed(2) + ' cm /Im' + i + ' Do Q');
  }
  gerar() {
    const partes = [], offs = [];
    let tam = 0;
    const put = p => { const b = typeof p === 'string' ? MiniPDF.bytes(p) : p; partes.push(b); tam += b.length; };
    const obj = (n, corpo, stream) => {
      offs[n] = tam;
      put(n + ' 0 obj\n' + corpo + '\n');
      if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
      put('endobj\n');
    };
    const nImg0 = 5, nPag0 = nImg0 + this.imgs.length;
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = this.paginas.map((_, i) => (nPag0 + i * 2) + ' 0 R').join(' ');
    obj(2, '<< /Type /Pages /Kids [' + kids + '] /Count ' + this.paginas.length + ' >>');
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.imgs.forEach((im, i) => obj(nImg0 + i, '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.jpeg.length + ' >>', im.jpeg));
    const recImgs = this.imgs.map((_, i) => '/Im' + i + ' ' + (nImg0 + i) + ' 0 R').join(' ');
    this.paginas.forEach((ops, i) => {
      const conteudo = MiniPDF.bytes(ops.join('\n'));
      const nP = nPag0 + i * 2;
      obj(nP, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + this.W + ' ' + this.H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ' + recImgs + ' >> >> /Contents ' + (nP + 1) + ' 0 R >>');
      obj(nP + 1, '<< /Length ' + conteudo.length + ' >>', conteudo);
    });
    const total = nPag0 + this.paginas.length * 2;
    const xref = tam;
    let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (let n = 1; n < total; n++) x += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
    put(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    const out = new Uint8Array(tam); let p = 0;
    partes.forEach(b => { out.set(b, p); p += b.length; });
    return out;
  }
}

const Ticket = {
  LOCAL: ['Terminal Tecnitainer', 'Rodovia Padre Manoel da Nóbrega, km 286 - S/N - Samarita, São Vicente - SP, 11346-300'],
  MEDIDOR: ['Measurement performed by Endress+Hauser Promass 500 mass meter - Certified and', 'calibrated.'],

  escolher(rec, proc) {
    const cs = (rec.carretas || []).filter(c => c.nf || num(c.liquido));
    if (!cs.length) return toast('Lance a carga antes de gerar o ticket', 'erro');
    const dens = Regras.densidade(rec, proc) || rec.densidade ||(proc && proc.densidade) || localStorage.getItem('tk-dens-' + (proc ? proc.cliente : '')) || '';
    Modal.abrir('<h2>🧾 Weight ticket</h2>' +
      '<label class="l">Carreta / NF</label><select id="tkCar">' + cs.map((c, i) => '<option value="' + i + '">NF ' + esc(c.nf || '?') + ' — ' + esc(c.placa || '') + ' — ' + nkg(c.liquido) + ' kg</option>').join('') + '</select>' +
      '<label class="l">Densidade (kg/L)</label><input type="text" id="tkDens" inputmode="decimal" placeholder="ex.: 0,85" value="' + esc(String(dens).replace('.', ',')) + '">' +
      '<button class="btn prim" id="tkOk">Continuar</button><button class="btn sec" id="tkX">Cancelar</button>');
    $('#tkX').onclick = () => Modal.fechar();
    $('#tkOk').onclick = async () => {
      const d = $('#tkDens').value.trim();
      if (!d) return toast('Informe a densidade', 'erro');
      if (proc) localStorage.setItem('tk-dens-' + proc.cliente, d);
      const c = cs[Number($('#tkCar').value)];
      $('#tkOk').disabled = true; $('#tkOk').innerHTML = '<span class="spin"></span>Buscando fotos...';
      try {
        const fotos = await this.fotosBalanca(rec, c);
        const recortes = [];
        for (let i = 0; i < fotos.length; i++) recortes.push(await this.recortar(fotos[i], i + 1, fotos.length));
        Modal.abrir('<h2>🧾 Weight ticket</h2><p><span class="spin"></span>Gerando o PDF...</p>');
        await this.gerar(rec, c, d, recortes.filter(Boolean));
        Modal.fechar();
      } catch (e) { if (e.message !== 'cancelado') toast('Erro ao gerar: ' + e.message, 'erro'); Modal.fechar(); }
    };
  },

  carregarImg(src) {
    return new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  },

  async fotosBalanca(rec, carreta) {
    const todas = (rec.fotos || []).filter(f => f.tipo === 'balanca');
    let fs = todas.filter(f => f.carretaId === carreta.id);
    if (!fs.length && (rec.carretas || [])[0] && rec.carretas[0].id === carreta.id) fs = todas.filter(f => !f.carretaId);
    if (!fs.length && (rec.carretas || []).length === 1) fs = todas;
    const out = [];
    for (const f of fs.slice(0, 2)) {
      let src = null;
      if (!f.id && f.localId) { // foto ainda não enviada: está na fila do aparelho
        const it = (await DB.fila.todos()).find(x => x.localId === f.localId && x.base64);
        if (it) src = 'data:image/jpeg;base64,' + it.base64;
      }
      if (!src && f.id && navigator.onLine) { try { src = (await API.chamar('foto', { id: f.id })).src; } catch (e) {} }
      if (!src) src = f.thumb || null;
      const img = await this.carregarImg(src);
      if (img) out.push(img);
    }
    return out;
  },

  /** Tela de recorte: o operador ajusta o quadro em volta do painel da balança. Devolve um canvas recortado. */
  recortar(img, n, total) {
    return new Promise((ok, falha) => {
      Modal.abrir('<h2>✂️ Recorte o painel da balança' + (total > 1 ? ' (' + n + '/' + total + ')' : '') + '</h2>' +
        '<p class="dica">Arraste o quadro para cima do visor e puxe os cantos até ficar só o painel.</p>' +
        '<div class="recorte" id="rcArea"><img id="rcImg" alt=""><div class="rc-quadro" id="rcQ"><i data-c="nw"></i><i data-c="ne"></i><i data-c="sw"></i><i data-c="se"></i></div></div>' +
        '<button class="btn prim" id="rcOk">Usar recorte</button>' +
        '<div class="linha2"><button class="btn sec" id="rcInteira">Foto inteira</button><button class="btn sec" id="rcPular">Sem esta foto</button></div>' +
        '<button class="btn sec" id="rcX">Cancelar ticket</button>', true);
      $('#modal .caixa').classList.add('larga');
      const el = $('#rcImg'), area = $('#rcArea'), q = $('#rcQ');
      el.src = img.src;
      // quadro em frações da imagem; começa no centro (onde o operador costuma enquadrar o visor)
      const r = this.sugestao(img);
      const desenhar = () => { q.style.left = r.x * 100 + '%'; q.style.top = r.y * 100 + '%'; q.style.width = r.w * 100 + '%'; q.style.height = r.h * 100 + '%'; };
      desenhar();
      let arr = null;
      const ponto = e => { const b = area.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }; };
      area.addEventListener('pointerdown', e => {
        e.preventDefault();
        const p = ponto(e), canto = e.target.dataset && e.target.dataset.c;
        arr = { p, c: canto || (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h ? 'mover' : 'novo'), r0: Object.assign({}, r) };
        if (arr.c === 'novo') { r.x = p.x; r.y = p.y; r.w = 0.01; r.h = 0.01; arr.c = 'se'; arr.r0 = Object.assign({}, r); }
        area.setPointerCapture(e.pointerId);
      });
      area.addEventListener('pointermove', e => {
        if (!arr) return;
        const p = ponto(e), dx = p.x - arr.p.x, dy = p.y - arr.p.y, a = arr.r0, min = 0.05;
        const lim = v => Math.max(0, Math.min(1, v));
        if (arr.c === 'mover') { r.x = lim(Math.min(a.x + dx, 1 - a.w)); r.y = lim(Math.min(a.y + dy, 1 - a.h)); }
        else {
          let x1 = a.x, y1 = a.y, x2 = a.x + a.w, y2 = a.y + a.h;
          if (arr.c.indexOf('w') >= 0) x1 = lim(Math.min(a.x + dx, x2 - min)); else x2 = lim(Math.max(x2 + dx, x1 + min));
          if (arr.c.indexOf('n') >= 0) y1 = lim(Math.min(a.y + dy, y2 - min)); else y2 = lim(Math.max(y2 + dy, y1 + min));
          r.x = x1; r.y = y1; r.w = x2 - x1; r.h = y2 - y1;
        }
        desenhar();
      });
      const solta = () => { arr = null; };
      area.addEventListener('pointerup', solta); area.addEventListener('pointercancel', solta);
      const corta = (x, y, w, h) => {
        const cv = document.createElement('canvas');
        const sx = x * img.naturalWidth, sy = y * img.naturalHeight, sw = w * img.naturalWidth, sh = h * img.naturalHeight;
        const esc = Math.min(1, 1400 / Math.max(sw, sh));
        cv.width = Math.round(sw * esc); cv.height = Math.round(sh * esc);
        cv.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        return cv;
      };
      $('#rcOk').onclick = () => ok(corta(r.x, r.y, r.w, r.h));
      $('#rcInteira').onclick = () => ok(corta(0, 0, 1, 1));
      $('#rcPular').onclick = () => ok(null);
      $('#rcX').onclick = () => falha(new Error('cancelado'));
    });
  },

  /** Sugestão inicial do recorte: procura a área mais clara e uniforme (visor iluminado); se não achar, centro. */
  sugestao(img) {
    try {
      const N = 48, cv = document.createElement('canvas');
      const k = N / Math.max(img.naturalWidth, img.naturalHeight);
      cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = cv.getContext('2d'); g.drawImage(img, 0, 0, cv.width, cv.height);
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      const lum = []; let soma = 0;
      for (let i = 0; i < d.length; i += 4) { const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; lum.push(l); soma += l; }
      const media = soma / lum.length, lim = media + (255 - media) * 0.45;
      let x1 = cv.width, y1 = cv.height, x2 = -1, y2 = -1, n = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (lum[y * cv.width + x] >= lim) { n++; x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
      const area = (x2 - x1 + 1) * (y2 - y1 + 1), tot = cv.width * cv.height;
      if (n > tot * 0.03 && area < tot * 0.7 && n / area > 0.35) {
        const m = 0.03;
        const r = { x: x1 / cv.width - m, y: y1 / cv.height - m, w: (x2 - x1 + 1) / cv.width + 2 * m, h: (y2 - y1 + 1) / cv.height + 2 * m };
        r.x = Math.max(0, r.x); r.y = Math.max(0, r.y); r.w = Math.min(1 - r.x, r.w); r.h = Math.min(1 - r.y, r.h);
        return r;
      }
    } catch (e) {}
    return { x: 0.12, y: 0.3, w: 0.76, h: 0.3 };
  },

  /** Converte imagem/canvas em JPEG para o PDF (fundo branco, para logos com transparência). */
  async jpeg(fonte, maxLado) {
    const w0 = fonte.naturalWidth || fonte.width, h0 = fonte.naturalHeight || fonte.height;
    const k = Math.min(1, (maxLado || 1600) / Math.max(w0, h0));
    const cv = document.createElement('canvas'); cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(fonte, 0, 0, cv.width, cv.height);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.9));
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height };
  },

  async carimbo() {
    let src = await DB.kv.get('ativo-carimbo');
    if (navigator.onLine) {
      try { const r = await API.chamar('ativo', { nome: 'carimbo' }); if (r && r.src) { src = r.src; await DB.kv.set('ativo-carimbo', src); } } catch (e) {}
    }
    return this.carregarImg(src);
  },

  async gerar(rec, c, densTxt, recortes) {
    const [logoI, ehI, carI] = await Promise.all([this.carregarImg('img/logo-mm.png'), this.carregarImg('img/endress-hauser.jpg'), this.carimbo()]);
    const logo = logoI && await this.jpeg(logoI), eh = ehI && await this.jpeg(ehI), carimbo = carI && await this.jpeg(carI);
    const fotos = [];
    for (const r of recortes) fotos.push(await this.jpeg(r, 1400));
    const pdf = this.montar(rec, c, densTxt, { logo, eh, carimbo, fotos });
    await this.compartilhar(pdf, rec, c, !!carimbo);
  },

  /** Monta as 2 páginas no layout do ticket da equipe (medidas tiradas do GDF1D66.pdf). */
  montar(rec, c, densTxt, { logo, eh, carimbo, fotos }) {
    const pdf = new MiniPDF(), F = 9.5, inteiro = v => (v === null || v === undefined || v === '') ? '' : String(Math.round(num(v)));
    // ---- página 1 ----
    pdf.pagina();
    if (logo) pdf.imagem(logo, 36, 40.6, 103.7, 110);
    pdf.texto(200, 118.4, 'WEIGHT TICKET', 17);
    const campos = [
      ['NOTA FISCAL (FISCAL NOTE):', c.nf || ''],
      ['PESO NOTA FISCAL (FN WEIGHT):', inteiro(c.pesoNf)],
      ['PLACA DO VEÍCULO (TRUCK PLATE):', c.placa || ''],
      ['ISOTANK / CONTAINER NUMBER:', rec.container || ''],
      ['DENSIDADE (DENSITY):', String(densTxt).replace('.', ',') + ' kg/L'],
      ['PESO MEDIDO (MEASURED WEIGHT):', inteiro(c.liquido)]
    ];
    campos.forEach((l, i) => {
      const y = 195 + i * 30.1;
      pdf.texto(40.5, y, l[0], F);
      pdf.texto(224.4, y, l[1], F);
      pdf.linha(222.4, y + 4, 535, y + 4);
    });
    pdf.texto(40.5, 381, 'LOCAL DA DESCARGA (PLACE OF DISCHARGE):', F);
    pdf.texto(40.5, 397, this.LOCAL[0], F);
    pdf.texto(40.5, 413.5, this.LOCAL[1], F);
    pdf.texto(62, 454, this.MEDIDOR[0], F, true);
    pdf.texto(62, 466, this.MEDIDOR[1], F, true);
    pdf.retangulo(37.3, 495.2, 496, 14.4);
    const ass = 'SIGNATURE AND STAMP';
    pdf.texto(37.3 + (496 - pdf.largura(ass, 10)) / 2, 507, ass, 10);
    if (carimbo) pdf.imagem(carimbo, 149, 513.5, 250, 127.6);
    pdf.linha(37.3, 668.6, 533, 668.6);
    pdf.texto(90, 681, this.LOCAL[1], F);
    if (eh) pdf.imagem(eh, 373, 717, 157, 62);
    // ---- página 2 ----
    pdf.pagina();
    if (logo) pdf.imagem(logo, 38, 60, 102.4, 108.6);
    pdf.texto(203, 125.6, 'FOTOS DO MEDIDOR (METER PICTURES):', 12);
    const bloco = (n, y0, foto, maxH) => {
      pdf.texto(40.5, y0, 'PICTURE ' + n, F);
      pdf.texto(40.5, y0 + 13.6, 'FISCAL NOTE: ' + (foto ? (c.nf || '') : ''), F);
      pdf.linha(38, y0 + 15, 533, y0 + 15);
      if (foto) {
        const k = Math.min(205 / foto.w, maxH / foto.h); // mesma largura da foto nos tickets da equipe
        pdf.imagem(foto, 35.3, y0 + 24, foto.w * k, foto.h * k);
      }
    };
    bloco(1, 197, fotos[0], 320);
    pdf.linha(38, 551, 533, 551);
    bloco(2, 562.6, fotos[1], 125);
    if (eh) pdf.imagem(eh, 373, 717, 157, 62);
    return pdf;
  },

  async compartilhar(pdf, rec, c, temCarimbo) {
    const blob = new Blob([pdf.gerar()], { type: 'application/pdf' });
    const nome = (c.placa || rec.container || 'ticket').toUpperCase().replace(/[^A-Z0-9]/g, '') + '.pdf';
    const file = new File([blob], nome, { type: 'application/pdf' });
    if (!temCarimbo) toast('Ticket sem o carimbo (abra o app com internet uma vez para baixar o carimbo)', 'erro', 6000);
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nome }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    toast('Ticket baixado: ' + nome, 'ok');
  }
};
