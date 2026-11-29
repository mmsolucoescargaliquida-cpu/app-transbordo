/* Ticket de pesagem para compartilhar (só quando o operador pede).
 * Segue o modelo "Tickets de Pesagem - MODELO.docx". Não substitui a automação de tickets. */
const Ticket = {
  LOCAL: ['Terminal Tecnitainer', 'Rodovia Padre Manoel da Nóbrega, km 286 - S/N - Samarita,', 'São Vicente - SP, 11346-300'],
  MEDIDOR: 'Measurement performed by Endress+Hauser Promass 500 mass meter - Certified and calibrated.',

  escolher(rec, proc) {
    const cs = (rec.carretas || []).filter(c => c.nf || num(c.liquido));
    if (!cs.length) return toast('Lance a carga antes de gerar o ticket', 'erro');
    const dens = rec.densidade || (proc && proc.densidade) || '1,24';
    Modal.abrir('<h2>🧾 Gerar ticket</h2>' +
      '<label class="l">Carreta / NF</label><select id="tkCar">' + cs.map((c, i) => '<option value="' + i + '">Carreta ' + (i + 1) + ' — NF ' + esc(c.nf || '?') + ' — ' + esc(c.placa || '') + ' — ' + nkg(c.liquido) + ' kg</option>').join('') + '</select>' +
      '<label class="l">Densidade (kg/L)</label><input type="text" id="tkDens" inputmode="decimal" value="' + esc(String(dens).replace('.', ',')) + '">' +
      '<button class="btn prim" id="tkOk">Gerar e compartilhar</button><button class="btn sec" id="tkX">Cancelar</button>');
    $('#tkX').onclick = () => Modal.fechar();
    $('#tkOk').onclick = async () => {
      $('#tkOk').disabled = true; $('#tkOk').innerHTML = '<span class="spin"></span>Gerando...';
      try { await this.gerar(rec, proc, cs[Number($('#tkCar').value)], $('#tkDens').value); Modal.fechar(); }
      catch (e) { toast('Erro ao gerar: ' + e.message, 'erro'); $('#tkOk').disabled = false; $('#tkOk').textContent = 'Gerar e compartilhar'; }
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
      let src = f.thumb || null;
      if (f.id && navigator.onLine) { try { src = (await API.chamar('foto', { id: f.id })).src; } catch (e) {} }
      const img = await this.carregarImg(src);
      if (img) out.push(img);
    }
    return out;
  },

  async gerar(rec, proc, c, densTxt) {
    const W = 1240, H = 1754, M = 80;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    // topo
    g.fillStyle = '#1d1d1d'; g.fillRect(0, 0, W, 150);
    g.fillStyle = '#F26B1D'; g.fillRect(0, 150, W, 10);
    const logo = await this.carregarImg('icons/icon-192.png');
    if (logo) g.drawImage(logo, M, 25, 100, 100);
    g.fillStyle = '#fff'; g.font = 'bold 58px Arial'; g.textBaseline = 'middle';
    g.fillText('WEIGHT TICKET', M + 130, 62);
    g.font = '28px Arial'; g.fillStyle = '#F26B1D'; g.fillText('MM Inspeções — Transbordo', M + 130, 112);
    // tabela
    const linhas = [
      ['NOTA FISCAL (FISCAL NOTE):', c.nf || ''],
      ['PESO NOTA FISCAL (FN WEIGHT):', c.pesoNf ? nkg(c.pesoNf) + ' kg' : ''],
      ['PLACA DO VEÍCULO (TRUCK PLATE):', c.placa || ''],
      ['ISOTANK / CONTAINER NUMBER:', rec.container],
      ['DENSIDADE (DENSITY):', String(densTxt || '').replace('.', ',') + ' kg/L'],
      ['PESO MEDIDO (MEASURED WEIGHT):', c.liquido !== null && c.liquido !== undefined ? nkg(c.liquido) + ' kg' : '']
    ];
    let y = 210;
    const rh = 74, cx = W * 0.55;
    g.strokeStyle = '#1d1d1d'; g.lineWidth = 2;
    linhas.forEach((l, i) => {
      g.fillStyle = i % 2 ? '#fff' : '#fff6ef'; g.fillRect(M, y, W - 2 * M, rh);
      g.strokeRect(M, y, W - 2 * M, rh);
      g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + rh); g.stroke();
      g.fillStyle = '#1d1d1d'; g.font = 'bold 27px Arial'; g.textAlign = 'center';
      g.fillText(l[0], (M + cx) / 2, y + rh / 2);
      g.font = 'bold 34px Arial'; g.fillText(l[1], (cx + W - M) / 2, y + rh / 2);
      g.textAlign = 'left';
      y += rh;
    });
    // local
    y += 50;
    g.font = 'bold 28px Arial'; g.fillStyle = '#1d1d1d'; g.fillText('LOCAL DA DESCARGA (PLACE OF DISCHARGE):', M, y);
    g.font = '27px Arial';
    this.LOCAL.forEach((t, i) => g.fillText(t, M, y + 42 + i * 36));
    y += 42 + this.LOCAL.length * 36 + 20;
    g.font = 'italic 24px Arial'; g.fillStyle = '#444'; g.fillText(this.MEDIDOR, M, y);
    // fotos do medidor
    y += 55;
    g.font = 'bold 28px Arial'; g.fillStyle = '#1d1d1d'; g.fillText('FOTOS DO MEDIDOR (METER PICTURES):', M, y);
    y += 25;
    const fotos = await this.fotosBalanca(rec, c);
    const fw = (W - 2 * M - 40) / 2, fh = 560;
    for (let i = 0; i < 2; i++) {
      const x = M + i * (fw + 40);
      g.strokeStyle = '#999'; g.lineWidth = 2; g.strokeRect(x, y, fw, fh);
      const img = fotos[i];
      if (img) {
        const s = Math.min(fw / img.width, fh / img.height);
        const w = img.width * s, h = img.height * s;
        g.drawImage(img, x + (fw - w) / 2, y + (fh - h) / 2, w, h);
      } else { g.fillStyle = '#aaa'; g.font = '26px Arial'; g.textAlign = 'center'; g.fillText('PICTURE ' + (i + 1), x + fw / 2, y + fh / 2); g.textAlign = 'left'; }
      g.fillStyle = '#1d1d1d'; g.font = 'bold 24px Arial'; g.textAlign = 'center';
      g.fillText('PICTURE ' + (i + 1) + ' — FISCAL NOTE: ' + (c.nf || ''), x + fw / 2, y + fh + 32);
      g.textAlign = 'left';
    }
    y += fh + 90;
    // assinatura
    g.strokeStyle = '#1d1d1d'; g.beginPath(); g.moveTo(M, y); g.lineTo(M + 520, y); g.stroke();
    g.font = '24px Arial'; g.fillStyle = '#1d1d1d'; g.fillText('SIGNATURE AND STAMP', M, y + 30);
    // rodapé
    g.fillStyle = '#1d1d1d'; g.fillRect(0, H - 70, W, 70);
    g.fillStyle = '#fff'; g.font = '22px Arial';
    g.fillText((proc ? proc.cliente + ' · ' + proc.nome + ' · ' : '') + 'Data: ' + (c.data || '') + ' · Operador: ' + (rec.operador || APP.operador || '') +
      ' · Gerado em ' + new Date().toLocaleString('pt-BR'), M, H - 35);

    const blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
    const nome = 'Ticket ' + rec.container + ' NF ' + (c.nf || '') + '.png';
    const file = new File([blob], nome, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Weight ticket ' + rec.container, text: 'Weight ticket — ' + rec.container + ' — NF ' + (c.nf || '') }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    toast('Ticket baixado: ' + nome, 'ok');
  }
};
