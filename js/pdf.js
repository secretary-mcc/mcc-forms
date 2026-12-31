/* MCC Forms — builds the PDF copy of a completed form, on the iPad itself. */
(() => {
  'use strict';

  async function build({ cfg, form, summary, signatures, ref, when, applicant }) {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const doc = await PDFDocument.create();
    const reg = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    doc.setTitle(`${form.pdfTitle} — ${ref}`);
    doc.setAuthor(cfg.orgName);
    doc.setSubject(applicant || '');

    const W = 612, H = 792, M = 48, CW = W - 2 * M, GAP = 20, COL = (CW - GAP) / 2;
    const C = {
      ink: rgb(0.05, 0.12, 0.1), mute: rgb(0.4, 0.45, 0.43), green: rgb(0.06, 0.23, 0.19),
      line: rgb(0.85, 0.87, 0.85), soft: rgb(0.955, 0.96, 0.945), white: rgb(1, 1, 1), pale: rgb(0.8, 0.88, 0.84)
    };
    let page, y;
    const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
    const need = (h) => { if (y - h < M + 26) newPage(); };

    /* Helvetica can't draw Arabic, Urdu, etc. Those values are drawn as a picture instead. */
    const can = (font, s) => { try { font.encodeText(s); return true; } catch (e) { return false; } };
    const tidy = (s) => String(s == null ? '' : s).replace(/[\t\u00A0\u2009\u202F]/g, ' ').replace(/[\u200B-\u200F\u202A-\u202E]/g, '');
    async function textImage(s, sizePt) {
      const px = 48, c = document.createElement('canvas'), g = c.getContext('2d');
      const font = `500 ${px}px -apple-system, "Segoe UI", "Noto Sans", "Geeza Pro", sans-serif`;
      g.font = font;
      c.width = Math.ceil(g.measureText(s).width) + 12; c.height = Math.ceil(px * 1.5);
      const g2 = c.getContext('2d');
      g2.font = font; g2.fillStyle = '#0d1f1a'; g2.textBaseline = 'middle';
      g2.fillText(s, 6, c.height / 2);
      const img = await doc.embedPng(c.toDataURL('image/png'));
      const k = sizePt / px;
      return { img, w: c.width * k, h: c.height * k };
    }
    function wrap(font, size, text, maxW) {
      const lines = [];
      for (const para of tidy(text).split(/\r?\n/)) {
        let line = '';
        for (const word of para.split(/\s+/).filter(Boolean)) {
          const t = line ? `${line} ${word}` : word;
          if (font.widthOfTextAtSize(t, size) <= maxW) { line = t; continue; }
          if (line) lines.push(line);
          line = '';
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, size) > maxW) { lines.push(chunk); chunk = ch; } else chunk += ch;
          }
          line = chunk;
        }
        lines.push(line);
      }
      return lines;
    }
    const text = (s, x, yy, size, font = reg, color = C.ink) => page.drawText(tidy(s), { x, y: yy, size, font, color });

    /* A measured cell: label on top, value underneath. */
    async function cell(row, width) {
      const label = wrap(bold, 7, row.label.toUpperCase(), width);
      const v = tidy(row.value);
      if (can(reg, v.replace(/\s+/g, ' '))) {
        const lines = wrap(reg, 10.5, v, width);
        return { h: label.length * 9 + lines.length * 13.5 + 9, draw: (x, top) => {
          label.forEach((l, i) => text(l, x, top - 7 - i * 9, 7, bold, C.mute));
          lines.forEach((l, i) => text(l, x, top - label.length * 9 - 11 - i * 13.5, 10.5));
        } };
      }
      const pic = await textImage(v.replace(/\s*\n\s*/g, ' '), 10.5);
      const k = Math.min(1, width / pic.w);
      return { h: label.length * 9 + pic.h * k + 7, draw: (x, top) => {
        label.forEach((l, i) => text(l, x, top - 7 - i * 9, 7, bold, C.mute));
        page.drawImage(pic.img, { x, y: top - label.length * 9 - 2 - pic.h * k, width: pic.w * k, height: pic.h * k });
      } };
    }
    const heading = (title, follow = 40) => {
      need(34 + follow);
      y -= 12;
      text(title.toUpperCase(), M, y - 8, 8.5, bold, C.green);
      const tw = bold.widthOfTextAtSize(title.toUpperCase(), 8.5);
      page.drawLine({ start: { x: M + tw + 10, y: y - 5 }, end: { x: W - M, y: y - 5 }, thickness: 0.7, color: C.line });
      y -= 22;
    };

    /* ── header ── */
    newPage();
    page.drawRectangle({ x: 0, y: H - 82, width: W, height: 82, color: C.green });
    let hx = M;
    try {
      const logo = await doc.embedPng(await (await fetch('img/mcc-logo.png')).arrayBuffer());
      const lh = 52, lw = lh * logo.width / logo.height;
      page.drawCircle({ x: M + 33, y: H - 41, size: 35, color: C.white });
      page.drawImage(logo, { x: M + 33 - lw / 2, y: H - 41 - lh / 2, width: lw, height: lh });
      hx = M + 82;
    } catch (e) { /* no logo available: text-only header */ }
    text(cfg.orgName.toUpperCase(), hx, H - 40, 15, bold, C.white);
    text(`${cfg.address}  •  Tel ${cfg.phone}`, hx, H - 58, 8.5, reg, C.pale);
    y = H - 82 - 34;
    for (const l of wrap(bold, 17, form.pdfTitle, CW)) { text(l, M, y, 17, bold); y -= 21; }
    y -= 1;
    text(`Reference ${ref}   •   Submitted ${when}`, M, y, 9, reg, C.mute);
    y -= 10;

    /* ── answers ── */
    for (const sec of summary) {
      heading(sec.section);
      const rows = sec.rows.slice();
      while (rows.length) {
        const a = rows.shift();
        if (a.check) {
          const lines = wrap(reg, 9.5, a.label, CW - 20);
          const h = lines.length * 12.5 + 6;
          need(h);
          page.drawRectangle({ x: M, y: y - 10.5, width: 10, height: 10, borderColor: C.green, borderWidth: 1, color: a.on ? C.green : C.white });
          if (a.on) {
            page.drawLine({ start: { x: M + 2.2, y: y - 5.6 }, end: { x: M + 4.3, y: y - 7.8 }, thickness: 1.3, color: C.white });
            page.drawLine({ start: { x: M + 4.3, y: y - 7.8 }, end: { x: M + 8, y: y - 3 }, thickness: 1.3, color: C.white });
          }
          lines.forEach((l, i) => text(l, M + 18, y - 9 - i * 12.5, 9.5));
          y -= h;
          continue;
        }
        const single = can(reg, tidy(a.value)) ? reg.widthOfTextAtSize(tidy(a.value).split('\n')[0], 10.5) : 0;
        const b = rows[0];
        const pair = !a.wide && single <= COL && b && !b.check && !b.wide && !/\n/.test(a.value) &&
          (can(reg, tidy(b.value)) ? reg.widthOfTextAtSize(tidy(b.value), 10.5) <= COL : true);
        if (pair) {
          rows.shift();
          const ca = await cell(a, COL), cb = await cell(b, COL);
          const h = Math.max(ca.h, cb.h);
          need(h);
          ca.draw(M, y); cb.draw(M + COL + GAP, y);
          y -= h;
        } else {
          const ca = await cell(a, CW);
          need(ca.h);
          ca.draw(M, y);
          y -= ca.h;
        }
      }
    }

    /* ── signatures ── */
    if (signatures.length) {
      heading('Signatures', 112);
      const BH = 98;
      for (let i = 0; i < signatures.length; i += 2) {
        need(BH + 10);
        for (let j = 0; j < 2 && i + j < signatures.length; j++) {
          const s = signatures[i + j], x = M + j * (COL + GAP), top = y;
          page.drawRectangle({ x, y: top - BH, width: COL, height: BH, borderColor: C.line, borderWidth: 0.8, color: C.white });
          if (s.sig) {
            const img = await doc.embedPng(s.sig.png);
            const maxW = COL - 24, maxH = 54;
            const iw = Math.min(maxW, maxH * s.sig.aspect), ih = iw / s.sig.aspect;
            page.drawImage(img, { x: x + 12, y: top - 8 - maxH + (maxH - ih) / 2, width: iw, height: ih });
          } else {
            text('Not signed on device — sign in ink', x + 12, top - 40, 8, reg, C.mute);
          }
          page.drawLine({ start: { x: x + 12, y: top - 66 }, end: { x: x + COL - 12, y: top - 66 }, thickness: 0.7, color: C.mute });
          text(s.role.toUpperCase(), x + 12, top - 77, 7, bold, C.mute);
          if (s.name) {
            if (can(reg, s.name)) text(wrap(reg, 9.5, s.name, COL - 24)[0], x + 12, top - 89, 9.5);
            else { const p = await textImage(s.name, 9.5); page.drawImage(p.img, { x: x + 12, y: top - 93, width: p.w, height: p.h }); }
          }
          if (s.sig) {
            const stamp = `Signed ${s.sig.at}`;
            text(stamp, x + COL - 12 - reg.widthOfTextAtSize(stamp, 7), top - 77, 7, reg, C.mute);
          }
        }
        y -= BH + 10;
      }
      need(14);
      text('Signed electronically on the MCC forms kiosk. Each signer confirmed the information above is true and correct.', M, y - 6, 7.5, reg, C.mute);
      y -= 16;
    }

    /* ── office use ── */
    if (form.office && form.office.length) {
      const rowsN = Math.ceil(form.office.length / 2), boxH = 30 + rowsN * 26;
      need(boxH + 14);
      y -= 8;
      page.drawRectangle({ x: M, y: y - boxH, width: CW, height: boxH, color: C.soft, borderColor: C.line, borderWidth: 0.8 });
      text('FOR OFFICE USE ONLY', M + 14, y - 18, 8.5, bold, C.green);
      form.office.forEach((label, i) => {
        const x = M + 14 + (i % 2) * (COL + GAP - 4), yy = y - 44 - Math.floor(i / 2) * 26;
        text(label, x, yy, 8, reg, C.mute);
        const lw = reg.widthOfTextAtSize(label, 8) + 6;
        page.drawLine({ start: { x: x + lw, y: yy - 1.5 }, end: { x: x + COL - 24, y: yy - 1.5 }, thickness: 0.6, color: C.mute });
      });
      y -= boxH;
    }

    /* ── footers ── */
    const pages = doc.getPages();
    pages.forEach((p, i) => {
      p.drawLine({ start: { x: M, y: 40 }, end: { x: W - M, y: 40 }, thickness: 0.6, color: C.line });
      p.drawText(`${cfg.orgName}  •  ${cfg.address}`, { x: M, y: 28, size: 7.5, font: reg, color: C.mute });
      const r = `${ref}  •  Page ${i + 1} of ${pages.length}`;
      p.drawText(r, { x: W - M - reg.widthOfTextAtSize(r, 7.5), y: 28, size: 7.5, font: reg, color: C.mute });
    });

    return doc.save();
  }

  window.MCC_PDF = { build };
})();
