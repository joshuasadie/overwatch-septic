/* Shared helpers for the signing page, customer portal and admin portal. Exposed as window.OW. */
(function () {
  var OW = window.OW = {};
  OW.$ = function (id) { return document.getElementById(id); };
  OW.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  OW.date = function (iso) { if (!iso) return ''; var d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
  OW.api = function (url, body, opts) {
    opts = opts || {};
    var init = { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: {} };
    if (body !== undefined) { if (opts.raw) { init.body = body; init.headers['content-type'] = opts.type; } else { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; } }
    return fetch(url, init).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; if (!r.ok && !j.error) j.error = 'Something went wrong. Please try again.'; return j; }); }).catch(function () { return { ok: false, error: 'Could not reach the server. Check your connection and try again.' }; });
  };
  var tt; OW.toast = function (m) { var t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 3500); };
  OW.money = function (c) { return '$' + (c / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  OW.invFor = function (i) { return i.kind === 'bill' ? (i.inv_no || 'Invoice') + (i.job ? ', ' + i.job : '') : i.kind === 'origination' ? 'Origination fee' : i.kind === 'repair' ? 'Repair' + (i.est_no ? ', ' + i.est_no : '') : 'Visit ' + OW.date(i.visit_date); };
  OW.STATUS = { terminated: ['Cancelled for nonpayment', 'bad'], sent: ['Waiting on customer', 'warn'], owner_signed: ['Needs your signature', 'warn'], complete: ['Signed', 'good'], void: ['Cancelled', 'mute'], none: ['Not sent', 'bad'] };
  OW.pill = function (s, forCustomer) { var x = OW.STATUS[s] || OW.STATUS.none; var label = x[0]; if (forCustomer) label = { sent: 'Needs your signature', owner_signed: 'Signed by you, waiting on us', complete: 'Signed', terminated: 'Cancelled for nonpayment', void: 'Cancelled' }[s] || label; return '<span class="pill ' + x[1] + '">' + OW.esc(label) + '</span>'; };
  OW.LOGO = '<svg width="40" height="40" viewBox="0 0 100 100" fill="none" stroke="var(--brz)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="var(--slate)"/><g stroke="var(--onslate)"><path d="M30 23 50 11 70 23Z"/><path d="M38 23V34M62 23V34"/><path d="M38 34 31 62M62 34 69 62M36 54 64 40M64 54 36 40" stroke-width="2.2"/></g><path d="M40 29Q50 21 60 29Q50 37 40 29Z" stroke-width="2"/><circle cx="50" cy="29" r="2.4" fill="var(--brz)" stroke="none"/><rect x="26" y="62" width="48" height="12" rx="6"/><path d="M42 62v-3M58 62v-3M16 68h10M74 68h10M30 81h40M36 87h28M41 93h18" stroke-width="2.2"/></svg>';
  OW.CONTACT = { phone: '', email: 'Joshua@overwatchseptic.com', site: 'overwatchseptic.com' };
  OW.brand = function (href) { return '<a class="brand" href="' + (href || '/') + '">' + OW.LOGO + '<span><b>OVERWATCH</b><i>SEPTIC SYSTEMS</i></span></a>'; };

  // ---- contract text as HTML
  OW.contractHtml = function (t) {
    var h = '<h1>' + OW.esc(t.title) + '</h1>';
    t.intro.forEach(function (p) { h += '<p>' + OW.esc(p) + '</p>'; });
    t.sections.forEach(function (s) { h += '<h2>' + OW.esc(s.h) + '</h2>'; s.p.forEach(function (p) { h += '<p>' + OW.esc(p) + '</p>'; }); });
    return h + '<p>' + OW.esc(t.closing) + '</p>';
  };

  // ---- charts: one small line chart per reading, oldest to newest
  OW.READINGS = [
    { k: 'pdr_eff', t: 'Pump flow compared with design', u: 'percent of design. Within 10% of 100 is normal', col: '--c1', band: [90, 110], w: 'Why it matters: the pump rate compared with what the system was designed for. Staying within 10% of 100% means the pump and pipes work as intended. Outside that range needs attention.' },
    { k: 'pdr', t: 'Pump delivery rate (PDR)', u: 'gallons per minute', col: '--c2', w: 'Why it matters: how fast the pump moves water to the drain field. A slow climb or drop over several visits shows wear, a clog or a leak before the system fails.' },
    { k: 'sludge_pct', t: 'Sludge, share of tank depth', u: 'percent of the liquid depth. Pump at 33% or more', col: '--c3', th: 100 / 3, w: 'Why it matters: solids settle in the tank over time. At one third of the tank depth or more they can carry over into the drain field and ruin it. At 33% the line turns red and it is time to pump.' },
    { k: 'events_day', t: 'Dose events per day', u: 'times the pump turns on per day', col: '--c2', ds: 'events_design', w: 'Why it matters: how many times a day the pump turns on, compared with the design (design flow divided by dose volume). Much higher than design means more water is entering than the system was built for, such as a leak. Much lower can mean a stuck float or little use.' },
    { k: 'et_day', t: 'Elapsed time (ET), hours per day', u: 'hours the pump ran per day', col: '--c1', w: 'Why it matters: how many hours a day the pump runs. A sudden rise can mean a leaking toilet or a failing float. A steady line means steady water use.' },
    { k: 'lat1_head', t: 'Lateral 1 head', u: 'feet of pressure at the end of the pipe', col: '--c3', w: 'Why it matters: the water pressure at the end of a drain field pipe. Even pressure means the pipes spread effluent evenly. A drop can mean a clog, and a rise can mean a blocked or crushed pipe.' },
    { k: 'pump_min', t: 'Pump run time', u: 'minutes per cycle', col: '--c1' },
    { k: 'sludge_in', t: 'Sludge depth', u: 'inches in tank', col: '--c2' },
    { k: 'water_gpd', t: 'Water use', u: 'gallons per day', col: '--c3' }
  ];
  function chart(def, pts, extra) {
    var W = 300, H = 150, L = 38, R = 10, T = 12, B = 26, ex = extra || [];
    var vs = pts.map(function (p) { return p.v; }).concat(ex.map(function (e) { return e.v; })), mx = Math.max.apply(null, vs), mn = Math.min(0, Math.min.apply(null, vs));
    if (mx === mn) mx = mn + 1; mx = mx + (mx - mn) * 0.12;
    var n = pts.length, x = function (i) { return n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1); }, y = function (v) { return T + (1 - (v - mn) / (mx - mn)) * (H - T - B); };
    var g = ''; [mn, (mn + mx) / 2, mx].forEach(function (t) { g += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text class="lab" x="' + (L - 5) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + (Math.round(t * 10) / 10) + '</text>'; });
    ex.forEach(function (e) { g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(e.v) + '" y2="' + y(e.v) + '" stroke="var(' + e.col + ')" stroke-width="1.5" stroke-dasharray="5 4"/><text class="lab" x="' + (e.right ? W - R : L + 4) + '" y="' + (y(e.v) + (e.below ? 13 : -4)) + '" text-anchor="' + (e.right ? 'end' : 'start') + '" style="fill:var(' + e.col + ');font-weight:600">' + OW.esc(e.label) + '</text>'; });
    var step = Math.ceil(n / 5), lx = pts.map(function (p, i) { return (i % step === 0 || i === n - 1) ? '<text class="lab" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="' + (n > 1 && i === n - 1 ? 'end' : 'middle') + '">' + OW.esc(new Date(p.d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: '2-digit' })) + '</text>' : ''; }).join('');
    var line = n > 1 ? '<polyline points="' + pts.map(function (p, i) { return x(i) + ',' + y(p.v); }).join(' ') + '" fill="none" stroke="var(' + def.col + ')" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>' : '';
    var dots = pts.map(function (p, i) { return '<circle cx="' + x(i) + '" cy="' + y(p.v) + '" r="' + (i === n - 1 ? 4.5 : 3) + '" fill="var(' + def.col + ')"><title>' + OW.esc(OW.date(p.d)) + ': ' + p.v + '</title></circle>'; }).join('');
    var last = pts[n - 1];
    return '<div class="ch"><h3>' + def.t + '</h3><small>' + def.u + '</small><svg class="c" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + def.t + ', latest ' + last.v + ' ' + def.u + '">' + g + line + dots + lx + '<text class="lab" x="' + x(n - 1) + '" y="' + (y(last.v) - 9) + '" text-anchor="' + (n > 1 ? 'end' : 'middle') + '" style="font-weight:600">' + last.v + '</text></svg>' + (def.w ? '<p class="why">' + OW.esc(def.w) + '</p>' : '') + '</div>';
  }
  OW.charts = function (reports) {
    var out = OW.READINGS.map(function (def) {
      var rs = reports.filter(function (r) { return r.readings && r.readings[def.k] != null; }).sort(function (a, b) { return a.visit_date < b.visit_date ? -1 : 1; });
      var pts = rs.map(function (r) { return { d: r.visit_date, v: Number(r.readings[def.k]) }; });
      if (!pts.length) return '';
      var ex = [];
      if (def.th) ex.push({ v: def.th, col: '--bad', label: 'Pump at 33%', right: true });
      if (def.band) { ex.push({ v: def.band[1], col: '--good', label: '110%', right: true }); ex.push({ v: def.band[0], col: '--good', label: '90%', right: true, below: true }); }
      if (def.ds) { var dv = rs[rs.length - 1].readings[def.ds]; if (dv != null) ex.push({ v: Number(dv), col: '--good', label: 'Design ' + dv, below: true }); }
      return chart(def, pts, ex);
    }).join('');
    return out || '<p class="mute">Graphs appear after the first visit report with readings.</p>';
  };

  // ---- PDFs (built in the browser with pdf-lib so the Worker stays light)
  function layout(PDFLib, title) {
    var doc, fonts = {}, page, y, M = 56, W = 612, H = 792, f, fb, fi;
    return PDFLib.PDFDocument.create().then(function (d) {
      doc = d; return Promise.all([doc.embedFont(PDFLib.StandardFonts.TimesRoman), doc.embedFont(PDFLib.StandardFonts.TimesRomanBold), doc.embedFont(PDFLib.StandardFonts.TimesRomanItalic)]);
    }).then(function (F) {
      f = F[0]; fb = F[1]; fi = F[2]; doc.setTitle(title); doc.setAuthor('Overwatch Septic, LLC');
      var L = {
        add: function () { page = doc.addPage([W, H]); y = H - M; },
        need: function (h) { if (y - h < M) L.add(); },
        // Standard fonts only cover WinAnsi; replace anything outside it so a stray character cannot break the PDF.
        safe: function (s) { return String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?'); },
        text: function (s, o) {
          o = o || {}; var font = o.bold ? fb : o.italic ? fi : f, size = o.size || 11, lead = size * 1.38, ind = o.indent || 0;
          var words = L.safe(s).split(/\s+/), line = '', lines = [], maxw = W - 2 * M - ind;
          words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t, size) > maxw && line) { lines.push(line); line = w; } else line = t; });
          if (line) lines.push(line);
          lines.forEach(function (ln) { L.need(lead); var lx = M + ind + (o.center ? (maxw - font.widthOfTextAtSize(ln, size)) / 2 : 0); page.drawText(ln, { x: lx, y: y - size, size: size, font: font, color: PDFLib.rgb(0.1, 0.1, 0.1) }); if (o.underline) page.drawLine({ start: { x: lx, y: y - size - 1.8 }, end: { x: lx + font.widthOfTextAtSize(ln, size), y: y - size - 1.8 }, thickness: 0.9, color: PDFLib.rgb(0.1, 0.1, 0.1) }); y -= lead; });
          y -= o.after == null ? 5 : o.after;
        },
        gap: function (n) { y -= n; },
        // A table row: the first cell wraps in its width, the rest are right-aligned at their right edges.
        row: function (cells, o) {
          o = o || {}; var font = o.bold ? fb : f, size = o.size || 10, lead = size * 1.35, w0 = o.w0 || 290, words = L.safe(cells[0]).split(/\s+/), line = '', lines = [];
          words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t, size) > w0 && line) { lines.push(line); line = w; } else line = t; }); if (line) lines.push(line);
          L.need(lead * lines.length + 4);
          lines.forEach(function (ln, i) { page.drawText(ln, { x: M, y: y - size - i * lead, size: size, font: font, color: PDFLib.rgb(0.1, 0.1, 0.1) }); });
          (o.right || []).forEach(function (rx, i) { var t = L.safe(cells[i + 1] == null ? '' : cells[i + 1]); page.drawText(t, { x: M + rx - font.widthOfTextAtSize(t, size), y: y - size, size: size, font: font, color: PDFLib.rgb(0.1, 0.1, 0.1) }); });
          y -= lead * lines.length + 4;
        },
        image: function (bytes) { return doc.embedJpg(bytes).then(function (img) { var sc = Math.min(250 / img.width, 180 / img.height, 1), w = img.width * sc, h = img.height * sc; L.need(h + 8); page.drawImage(img, { x: M, y: y - h, width: w, height: h }); y -= h + 8; }); },
        letterhead: function (lines) {
          var h = 48, tx = M + (L.logo ? h + 10 : 0);
          if (L.logo) page.drawImage(L.logo, { x: M, y: y - h, width: h, height: h });
          page.drawText('OVERWATCH', { x: tx, y: y - 22, size: 18, font: fb, color: PDFLib.rgb(0.12, 0.1, 0.08) });
          page.drawText('SEPTIC, LLC', { x: tx, y: y - 36, size: 9, font: fb, color: PDFLib.rgb(0.66, 0.45, 0.12) });
          (lines || []).filter(Boolean).forEach(function (t, i) { var tt = L.safe(t), w = f.widthOfTextAtSize(tt, 9); page.drawText(tt, { x: W - M - w, y: y - 11 - i * 11, size: 9, font: f, color: PDFLib.rgb(0.25, 0.22, 0.18) }); });
          y -= h + 8; L.rule(); y -= 2;
        },
        rule: function () { L.need(10); page.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 0.6, color: PDFLib.rgb(0.7, 0.65, 0.55) }); y -= 10; },
        save: function () {
          var pages = doc.getPages();
          pages.forEach(function (p, i) { p.drawText('Overwatch Septic, LLC  |  page ' + (i + 1) + ' of ' + pages.length, { x: M, y: 30, size: 8, font: f, color: PDFLib.rgb(0.45, 0.4, 0.33) }); });
          return doc.save();
        }
      };
      L.add();
      return fetch('/logo-pdf.png', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) { return b ? doc.embedPng(b) : null; }).catch(function () { return null; }).then(function (img) { L.logo = img; return L; });
    });
  }
  // ---- estimates: the customer's copy (prices only)
  function d2(n) { return '$' + Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  OW.d2 = d2;
  OW.EST_FROM = ['Overwatch Septic, LLC', '374 Hubert Herndon Rd, Chapel Hill, NC 27516'];
  // the customer's summary (the server sends e.summary to the portal; the admin preview works it out from the lines)
  OW.estSummary = function (e) {
    if (e.summary && !e.lines.length) return e.summary;
    var L = e.lines, lab = L.filter(function (l) { return l.type === 'labor'; }), lp = lab.filter(function (l) { return !l.pending; }), r2 = function (x) { return Math.round(x * 100) / 100; };
    var sum = function (a) { return r2(a.reduce(function (s, l) { return s + (l.amount || 0); }, 0)); }, rates = lp.map(function (l) { return Number(l.rate); }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    var sc = String(e.scope || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    return { scope: sc.length ? sc : lab.map(function (l) { return l.desc; }).filter(Boolean), labor_hours: r2(lp.reduce(function (s, l) { return s + (Number(l.qty) || 0); }, 0)), labor_rate: rates.length === 1 ? rates[0] : null, labor: sum(lp), parts: sum(L.filter(function (l) { return l.type === 'part' && !l.pending; })), other: sum(L.filter(function (l) { return l.type === 'other' && !l.pending; })), free: L.filter(function (l) { return l.type === 'free'; }).map(function (l) { return l.desc.replace(/\s*\(done\)\s*$/i, ''); }), pending: L.filter(function (l) { return l.pending; }).map(function (l) { return l.desc; }) };
  };
  function sumRows(e) {
    var S = OW.estSummary(e), rows = [];
    if (S.labor || S.labor_hours) rows.push(['Labor', S.labor_hours ? 'about ' + S.labor_hours + ' hour' + (S.labor_hours === 1 ? '' : 's') + (S.labor_rate ? ' at ' + d2(S.labor_rate).replace('.00', '') + '/hr' : '') : '', d2(S.labor)]);
    if (S.parts) rows.push(['Parts and materials', '', d2(S.parts)]);
    if (S.other) rows.push(['Other charges', '', d2(S.other)]);
    if (S.pending.length) rows.push(['Pending', S.pending.join('; '), 'To be priced']);
    return { S: S, rows: rows };
  }
  OW.estimateHtml = function (e, cust) {
    var E = OW.esc, summ = e.view !== 'itemized', SR = summ ? sumRows(e) : null;
    var body = summ ?
      (SR.S.scope.length ? '<h3 style="margin:8px 0 4px;font-size:16px">Scope of work</h3><ul style="margin:0 0 10px 20px;padding:0">' + SR.S.scope.map(function (x) { return '<li style="margin:3px 0">' + E(x) + '</li>'; }).join('') + '</ul>' : '') +
      (SR.S.free.length ? '<p style="margin:0 0 10px;font-size:14px"><b>Already done, no charge:</b> ' + E(SR.S.free.join('; ')) + '</p>' : '') +
      '<div class="tw"><table class="esttab"><tbody>' + SR.rows.map(function (r) { return '<tr><td>' + (r[0] === 'Pending' ? '<span class="warn">Pending:</span> ' + E(r[1]) : E(r[0]) + (r[1] ? ' <span class="mute">(' + E(r[1]) + ')</span>' : '')) + '</td><td class="r">' + E(r[2]) + '</td></tr>'; }).join('') + '</tbody></table></div>'
      : null;
    return '<div class="estdoc"><div class="estdoc-h"><div><b style="font-size:17px">' + E(OW.EST_FROM[0]) + '</b><br>' + E(OW.EST_FROM[1]) + '<br>' + E([OW.CONTACT.phone, OW.CONTACT.email].filter(Boolean).join(' · ')) + '</div><div style="text-align:right"><b style="font-size:17px">ESTIMATE</b><br>' + E(e.no) + '<br>' + E(OW.date(e.sent_at || e.created_at)) + (e.valid_until ? '<br>Valid until ' + E(OW.date(e.valid_until)) : '') + '</div></div>' +
      '<p style="margin:12px 0 4px"><b>For:</b> ' + E(cust.name) + (cust.address ? ', ' + E(cust.address) : '') + '</p>' + (e.title ? '<p style="margin:0 0 8px"><b>Work:</b> ' + E(e.title) + (e.case_no ? ' <span class="mute">(' + E(e.case_no) + ')</span>' : '') + '</p>' : '') +
      (summ ? body : '<div class="tw"><table class="esttab"><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr></thead><tbody>' +
      e.lines.map(function (l) { return '<tr><td>' + (l.type === 'labor' ? 'Labor: ' : '') + E(l.desc) + '</td><td class="r">' + (l.qty === '' ? '—' : E(l.qty) + (l.type === 'labor' ? ' h' : '')) + '</td><td class="r">' + (l.pending && !l.unit ? 'Pending' : d2(l.unit)) + '</td><td class="r">' + (l.type === 'free' ? 'No charge' : l.pending ? 'Pending' : d2(l.amount)) + '</td></tr>'; }).join('') +
      '</tbody></table></div>') + '<div class="esttot">' + (e.tax ? '<div><span>Subtotal</span><span>' + d2(e.subtotal) + '</span></div><div><span>Sales tax on parts (' + E(e.tax_rate) + '%)</span><span>' + d2(e.tax) + '</span></div>' : '') + '<div><b>Total' + (e.pending ? ' so far' : '') + '</b><b>' + d2(e.total) + '</b></div>' + (e.pending ? '<p class="mute" style="font-size:13px;margin:2px 0 0;text-align:right">Items marked Pending are not priced yet and are not in this total.</p>' : '') + '</div>' +
      (e.notes ? '<p class="mute" style="white-space:pre-wrap;font-size:14px;margin:12px 0 0">' + E(e.notes) + '</p>' : '') +
      (e.accepted_at ? '<p class="good" style="margin:10px 0 0"><b>Accepted</b> by ' + E(e.accepted_name) + ' on ' + E(new Date(e.accepted_at).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })) + '</p>' : '') + '</div>';
  };
  // ---- invoices to anyone (INV-00101…). b: the bill from /admin/api/bill; sent date and due date fill in when it is sent.
  OW.billPdf = function (b) {
    var sent = b.sent_date || new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
    var due = b.due_date || (function () { var d = new Date(sent + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(b.terms || 0)); return d.toISOString().slice(0, 10); })();
    return layout(window.PDFLib, 'Invoice ' + b.no).then(function (L) {
      L.letterhead([OW.EST_FROM[1], '919-525-1455', OW.CONTACT.email, OW.CONTACT.site]);
      L.text('INVOICE ' + b.no, { bold: true, size: 15, center: true, after: 8 });
      L.text('Date: ' + OW.date(sent) + '   |   Due: ' + (Number(b.terms) === 0 ? 'on receipt' : OW.date(due) + ' (Net ' + b.terms + ')'), {});
      L.gap(4); L.text('Bill to', { bold: true, after: 1 });
      [b.bill_name, b.bill_company, b.bill_address, b.bill_email].filter(Boolean).forEach(function (x) { L.text(x, { after: 0 }); });
      if (b.job) { L.gap(6); L.text('Project: ' + b.job, { after: 4 }); }
      L.gap(6); var R = [500];
      L.row(['Description', 'Amount'], { bold: true, right: R, w0: 400 }); L.rule();
      b.lines.forEach(function (l) { L.row([(l.date ? (/^\d{4}-\d{2}-\d{2}$/.test(l.date) ? OW.date(l.date) : l.date) + ':  ' : '') + l.desc, b.per_line ? d2((l.cents || 0) / 100) : ''], { right: R, w0: 400 }); });
      L.rule();
      L.row(['Total due', d2(b.total_cents / 100)], { bold: true, size: 12, right: R, w0: 400 });
      L.gap(10); L.text('How to pay', { bold: true, after: 2 });
      if (b.pay_online) L.text('Online by card or bank: ' + location.origin + '/pay/' + b.id, { size: 10, after: 2 });
      if (b.pay_check) L.text((b.pay_online ? 'Or by check' : 'By check') + ' payable to Overwatch Septic, LLC, mailed to ' + OW.EST_FROM[1] + '. Please write ' + b.no + ' on the check.', { size: 10, after: 2 });
      if (b.notes) { L.gap(6); L.text(b.notes, { size: 10 }); }
      L.gap(14); L.text('Thank you for your business.', { italic: true, size: 10, center: true });
      return L.save();
    });
  };
  OW.estimatePdf = function (e, cust) {
    return layout(window.PDFLib, 'Estimate ' + e.no).then(function (L) {
      L.letterhead([OW.EST_FROM[1], OW.CONTACT.phone, OW.CONTACT.email]);
      L.text('ESTIMATE ' + e.no, { bold: true, size: 15, center: true, after: 8 });
      L.text('Date: ' + OW.date(e.sent_at || e.created_at) + (e.valid_until ? '    Valid until: ' + OW.date(e.valid_until) : ''), {});
      L.text('For: ' + cust.name + (cust.address ? ', ' + cust.address : ''), {});
      if (e.title) L.text('Work: ' + e.title + (e.case_no ? ' (' + e.case_no + ')' : ''), { after: 8 });
      var R = [350, 420, 500];
      if (e.view !== 'itemized') {
        var SR = sumRows(e);
        if (SR.S.scope.length) { L.text('Scope of work', { bold: true, after: 2 }); SR.S.scope.forEach(function (x) { L.text('- ' + x, { indent: 10, after: 0 }); }); L.gap(6); }
        if (SR.S.free.length) L.text('Already done, no charge: ' + SR.S.free.join('; '), { size: 10, after: 6 });
        L.rule(); SR.rows.forEach(function (r) { L.row([r[0] === 'Pending' ? 'Pending: ' + r[1] : r[0] + (r[1] ? ' (' + r[1] + ')' : ''), '', '', r[2]], { right: R }); }); L.rule();
      } else {
      L.row(['Description', 'Qty', 'Price', 'Total'], { bold: true, right: R }); L.rule();
      e.lines.forEach(function (l) { L.row([(l.type === 'labor' ? 'Labor: ' : '') + l.desc, l.qty === '' ? '-' : l.qty + (l.type === 'labor' ? ' h' : ''), l.pending && !l.unit ? 'Pending' : d2(l.unit), l.type === 'free' ? 'No charge' : l.pending ? 'Pending' : d2(l.amount)], { right: R }); });
      L.rule();
      }
      if (e.tax) { L.row(['Subtotal', '', '', d2(e.subtotal)], { right: R }); L.row(['Sales tax on parts (' + e.tax_rate + '%)', '', '', d2(e.tax)], { right: R }); }
      L.row([e.pending ? 'Total so far' : 'Total', '', '', d2(e.total)], { bold: true, size: 12, right: R });
      if (e.pending) L.text('Items marked Pending are not priced yet and are not in this total.', { size: 9, italic: true });
      if (e.notes) { L.gap(8); L.text(e.notes, { size: 10 }); }
      if (e.accepted_at) { L.gap(6); L.text('Accepted by ' + e.accepted_name + ' on ' + new Date(e.accepted_at).toLocaleString('en-US', { timeZone: 'America/New_York' }) + ' in the customer portal.', { italic: true, size: 10 }); }
      else { L.gap(14); L.text('Accepted by: ______________________________    Date: ______________', { size: 10 }); }
      return L.save();
    });
  };
  OW.contractPdf = function (c) {
    var t = c.text;
    return layout(window.PDFLib, t.title).then(function (L) {
      L.letterhead([OW.CONTACT.phone, OW.CONTACT.email, OW.CONTACT.site]);
      L.text(t.title, { bold: true, size: 15, center: true, after: 10 });
      t.intro.forEach(function (p) { L.text(p, {}); });
      t.sections.forEach(function (s) { L.gap(4); L.text(s.h, { bold: true }); s.p.forEach(function (p) { L.text(p, { indent: /^([a-z]\)|\d\)|\([a-z]\)|\d+\.)/.test(p) ? 14 : 0 }); }); });
      L.gap(6); L.text(t.closing, {}); L.gap(8);
      function sig(role, who, name, when) {
        L.need(90); L.text(role, { bold: true, after: 2 });
        L.text(name ? name : '(not yet signed)', { italic: true, size: 16, after: 1 });
        L.rule();
        L.text(who + (when ? '   Signed electronically on ' + OW.date(when) : ''), { size: 9.5, after: 12 });
      }
      sig('OWNER', c.owner_label, c.owner.name, c.owner.signed_at);
      sig(((c.text && c.text.party) || 'Contractor').toUpperCase(), c.contractor_label, c.contractor.signed_at ? c.contractor.name : '', c.contractor.signed_at);
      L.text('Each signature above was entered by the named person typing their name in this agreement\'s secure signing page.', { size: 9, italic: true });
      return L.save();
    });
  };
  OW.reportPdf = function (r, cust) {
    return layout(window.PDFLib, 'Septic visit report').then(function (L) {
      L.letterhead([OW.CONTACT.phone, OW.CONTACT.email, OW.CONTACT.site]);
      L.text('SEPTIC VISIT REPORT', { bold: true, size: 15, center: true, after: 10 });
      L.text('Customer: ' + cust.name, {}); L.text('Property: ' + cust.address, {}); if (cust.sys_type) L.text('System: Type ' + cust.sys_type, {});
      L.text('Visit date: ' + OW.date(r.visit_date), { after: 8 }); L.rule();
      var any = false; L.text('Readings', { bold: true });
      OW.READINGS.forEach(function (d) { if (r.readings && r.readings[d.k] != null) { any = true; L.text(d.t + ': ' + r.readings[d.k] + ' ' + d.u, { indent: 10, after: 2 }); } });
      if (!any) L.text('None recorded.', { indent: 10 });
      L.gap(6); L.text('Checks', { bold: true });
      var lab = { pass: 'Pass', repair: 'Needs repair (by a licensed contractor)', na: 'Not applicable' };
      (r.checks || []).forEach(function (c) { L.text(c.label + ': ' + lab[c.status], { indent: 10, after: 2 }); });
      if (!(r.checks || []).length) L.text('None recorded.', { indent: 10 });
      if (r.notes) { L.gap(6); L.text('Notes', { bold: true }); L.text(r.notes, { indent: 10 }); }
      L.gap(8); L.text('Overwatch Septic, LLC provides inspection and maintenance. Repairs and pumping are done by licensed contractors.', { size: 9, italic: true });
      return L.save();
    });
  };

  // ---- inspection reports: the homeowner copy and the county copy
  function v(x, u) { return x === null || x === undefined || x === '' ? '-' : x + (u ? ' ' + u : ''); }
  function permitLines(d) {
    var p = (d.sysinfo && d.sysinfo.permit) || {}, pi = OWI.permitInfo(p, '0000-00-00'), r = [];
    var nos = [p.ca_no && 'Construction auth. ' + p.ca_no, p.ip_no && 'Improvement permit ' + p.ip_no, p.other_no].filter(Boolean).join('; ');
    if (p.parcel) r.push(['Parcel', p.parcel]); if (p.lot) r.push(['Subdivision and lot', p.lot]); if (p.mail) r.push(['Owner mailing address', p.mail]); if (nos) r.push(['Permit numbers', nos]);
    if (p.issued) r.push(['Operation permit', 'Issued ' + OW.date(p.issued) + (pi.expires ? ', valid until ' + OW.date(pi.expires) : '')]);
    if (p.bedrooms || p.occupants) r.push(['Design capacity', [p.bedrooms && p.bedrooms + ' bedrooms', p.occupants && 'up to ' + p.occupants + ' occupants'].filter(Boolean).join(', ')]);
    var fr = OWI.FREQ.filter(function (f) { return f[0] === p.freq; })[0]; if (fr && fr[0]) r.push(['Inspection frequency', fr[1]]);
    var ad = d.sysinfo && d.sysinfo.addresses; if (ad && ad.length > 1) r.push(['System addresses', ad.join('; ')]);
    return r;
  }
  OW.inspHomePdf = function (rep, cust, op, photos) {
    var d = rep.insp.data, c = rep.insp.calc, ov = OWI.overall(d.status);
    return layout(window.PDFLib, 'Your septic system check-up').then(function (L) {
      L.letterhead([op.name + ', certified operator', op.cert, OW.CONTACT.phone, OW.CONTACT.email, OW.CONTACT.site]);
      L.text('YOUR SEPTIC SYSTEM CHECK-UP', { bold: true, size: 16, center: true, after: 6 });
      if (d.drip && d.drip.simple) {
        L.text(cust.name + ', ' + cust.address + '. Checked ' + OW.date(rep.visit_date) + '.', { center: true, after: 8 });
        L.text(ov[1], { bold: true, size: 13, after: 2 }); L.text(ov[2], { after: 6 });
        L.text('WHAT YOU NEED TO DO', { bold: true, size: 13, after: 3 }); L.text(d.recs || 'Nothing needed right now. See you at your next check-up.', { indent: 10, after: 6 });
        L.text('Next check-up due: ' + (d.next_due ? OW.date(d.next_due) : 'to be scheduled'), { bold: true });
        L.gap(4); L.rule(); dripPdf(L, rep, cust, op, null, true);
        var ch = Promise.resolve();
        if (photos && photos.length) { ch = ch.then(function () { L.gap(4); L.text('Photos from the visit', { bold: true, size: 13 }); }); photos.forEach(function (b) { ch = ch.then(function () { return L.image(b); }); }); }
        return ch.then(function () { return L.save(); });
      }
      L.text(cust.name + ', ' + cust.address + '. Checked ' + OW.date(rep.visit_date) + '.', { center: true, after: 8 });
      var acts = OWI.actions(d, c);
      L.text('WHAT YOU NEED TO DO', { bold: true, size: 13, after: 3 });
      if (acts.length) {
        acts.forEach(function (a, i) { L.text((i + 1) + '. ' + a, { indent: 10, after: 3, underline: true }); });
        if (d.recs) L.text(d.recs, { indent: 10 });
        L.text('Overwatch does not do repairs or pumping. We can tell you what to ask the contractor for, and we will confirm the fix at your next visit.', { italic: true, size: 9.5 });
      } else {
        L.text('Nothing needed right now. See you at your next check-up.', { indent: 10, underline: true, after: 3 });
        if (d.recs) L.text(d.recs, { indent: 10 });
      }
      L.gap(4); L.rule(); L.text(ov[1], { bold: true, size: 13, after: 2 }); L.text(ov[2], { after: 8 });
      L.gap(4); L.text('What we checked', { bold: true, size: 13 });
      var nmz = (d.sysinfo && d.sysinfo.names) || {}, X = OWI.extras(d, c);
      [['septic', nmz.septic || 'Septic tank'], ['pumptank', nmz.pump || 'Pump tank, floats, alarm'], ['panel', 'Control panel'], ['field', 'Drain field']].forEach(function (p) {
        var r = OWI.wordRow(d, p[0]); if (!r) return; L.text(p[1] + ': ' + r.label, { bold: true, indent: 10, after: 1 }); L.text(r.text, { indent: 20, after: 6 });
      });
      X.tanks.concat(X.cards).forEach(function (x) { var q = OWI.plainExtra(x); L.text((x.name || x.title) + ': ' + q[0], { bold: true, indent: 10, after: 1 }); L.text(q[2], { indent: 20, after: 6 }); });
      L.text('Your numbers, in plain terms', { bold: true, size: 13 });
      var f = OWI.wordRow(d, 'flow'), s = OWI.wordRow(d, 'solids'), t = OWI.wordRow(d, 'runtime');
      if (f) { L.text('Pump flow: ' + (c.pdr !== null ? c.pdr + ' gallons per minute' + (d.flow.design_pdr ? ' (designed for ' + d.flow.design_pdr + ')' : '') : '-'), { bold: true, indent: 10, after: 1 }); L.text(f.text, { indent: 20, after: 6 }); }
      if (s) { L.text('Solids in the septic tank: ' + (c.sludge_pct !== null ? Math.round(c.sludge_pct) + '% of the tank depth (' + v(d.septic.sludge) + ' in of ' + v(d.liquid_depth) + ' in)' : '-'), { bold: true, indent: 10, after: 1 }); L.text(s.text, { indent: 20, after: 6 }); }
      var zf = OWI.zoneFlush(d); if (zf) { var zq = OWI.zoneFlushPlain(zf); L.text('Drip zone flush test: ' + zq[0], { bold: true, indent: 10, after: 1 }); L.text(zq[2], { indent: 20, after: 6 }); }
      if (t) { L.text('How often the pump runs: ' + (c.events_day !== null ? c.events_day + ' times a day' + (c.events_design !== null ? ' (designed for ' + c.events_design + ')' : '') : '-'), { bold: true, indent: 10, after: 1 }); L.text(t.text, { indent: 20, after: 6 }); }
      X.tanks.forEach(function (x) {
        if (x.kind === 'pump' && x.k.pdr != null) { L.text(x.name + ' flow: ' + x.k.pdr + ' gallons per minute' + (x.t.design_pdr ? ' (designed for ' + x.t.design_pdr + ')' : ''), { bold: true, indent: 10, after: 1 }); L.text(x.k.eff_ok === false ? OWI.plainExtra(x)[2] : 'About what it was designed to move.', { indent: 20, after: 6 }); }
        if (x.kind === 'septic' && x.k.sludge_pct != null) { L.text('Solids in ' + x.name + ': ' + Math.round(x.k.sludge_pct) + '% of the tank depth (' + v(x.t.sludge) + ' in of ' + v(x.t.liquid_depth) + ' in)', { bold: true, indent: 10, after: 1 }); L.text(x.k.pump_now ? OWI.plainExtra(x)[2] : 'Below one third of the tank, so no pumping is needed yet.', { indent: 20, after: 6 }); }
      });
      L.text('Next check-up due: ' + (d.next_due ? OW.date(d.next_due) : 'to be scheduled'), { bold: true });
      var chain = Promise.resolve();
      if (photos && photos.length) { chain = chain.then(function () { L.gap(4); L.text('Photos from the visit', { bold: true, size: 13 }); }); photos.forEach(function (b) { chain = chain.then(function () { return L.image(b); }); }); }
      return chain.then(function () { L.gap(6); L.text(op.name + ', certified operator, certificate ' + op.cert + '. A technical copy of this report is filed with the county. Overwatch Septic, LLC provides inspection and maintenance. Repairs and pumping are done by licensed contractors.', { size: 9, italic: true }); return L.save(); });
    });
  };
  // the drip supplemental form, in the paper form's order and wording
  function dripPdf(L, rep, cust, op, sys, first) {
    var d = rep.insp.data;
    // the drip supplemental form on its own page, in the paper form's order and wording
    if (!first) L.add(); L.text('Supplemental Report Form', { bold: true, size: 13, center: true, after: 1 }); L.text('For Wastewater Drip System', { size: 11, center: true, after: 8 });
    var dc = Object.assign({}, cust, { design_flow: cust.design_flow != null ? cust.design_flow : sys && sys.design_flow });
    OWI.dripBlocks(rep, dc, op).forEach(function (b) {
      if (b.gap) L.gap(4);
      if (b.p) L.text(b.p.map(function (q) { return q[0] + ': ' + (q[1] === '' || q[1] == null ? '____' : q[1]); }).join('  |  '), { size: 10, after: 2 });
      else if (b.t) { L.gap(4); L.text(b.h, { bold: true, size: 10, after: 2 }); var rt = b.t[0].length === 5 ? [220, 330, 420, 490] : [190, 280, 370, 430, 490]; L.row(['Zone'].concat(b.t[0].slice(1)), { bold: true, size: 9, w0: 110, right: rt }); (b.t[1].length ? b.t[1] : [['Not measured'].concat(b.t[0].slice(1).map(function () { return ''; }))]).forEach(function (r) { L.row(r.map(function (x, i) { return i && !x ? '-' : x; }), { size: 9, w0: 110, right: rt }); }); }
      else if (b.h) { L.gap(4); L.text(b.h, { bold: true, size: 10, after: 2 }); L.text(b.note || '-', { size: 10 }); }
    });
    L.gap(6); L.text('Certified Operator: ' + op.name + (op.cert ? ', ' + op.cert : '') + '. Overwatch Septic, LLC', { size: 10 });
  }
  OW.inspCountyPdf = function (rep, cust, op, sys) {
    var d = rep.insp.data, c = rep.insp.calc, yn = { yes: 'Yes', no: 'No', na: 'N/A' };
    return layout(window.PDFLib, 'Certified operator maintenance/monitoring report').then(function (L) {
      L.letterhead([op.name + ', certified operator', op.cert, OW.CONTACT.phone, OW.CONTACT.email, OW.CONTACT.site]);
      if (d.drip && d.drip.simple) {
        dripPdf(L, rep, cust, op, sys, true);
        L.gap(5); L.text('Status of system: ' + d.status + '.  Next inspection due: ' + (d.next_due ? OW.date(d.next_due) : '-'), { bold: true });
        if (d.recs) L.text('Recommendations for owner: ' + d.recs);
        if (rep.sent_owner) L.text('Copy sent to owner ' + OW.date(rep.sent_owner.slice(0, 10)) + '.', { size: 10 });
        return L.save();
      }
      L.text('CERTIFIED OPERATOR MAINTENANCE/MONITORING REPORT', { bold: true, size: 13, center: true, after: 8 });
      [['Owner', cust.name], ['Permit #', cust.permit], ['Location', cust.address + (cust.county ? '. ' + cust.county + ' County' : '')], ['System', ((sys && sys.sys_desc) || (cust.sys_type ? 'Type ' + cust.sys_type : '')) + (sys && sys.design_flow ? '. Design flow ' + sys.design_flow + ' gpd' : '')], ['Date of inspection', OW.date(rep.visit_date)], ['Last inspection', c.last ? OW.date(c.last) + ' (' + c.days + ' days earlier)' : '-'], ['Owner phone', cust.phone], ['Type of inspection', d.inspect_type], ['Operator (ORC)', op.name + ', ' + op.cert + ', Overwatch Septic, LLC, ' + OW.CONTACT.phone]].concat(permitLines(d)).forEach(function (p) { L.text(p[0] + ': ' + (p[1] || '-'), { size: 10, after: 1 }); });
      var X = OWI.extras(d, c), nmz = (d.sysinfo && d.sysinfo.names) || {}, zw = (d.sysinfo && d.sysinfo.zone_word) || 'Lateral';
      L.gap(4); L.rule();
      OWI.REPORT_SECTIONS().forEach(function (sec) {
        L.text(sec.k === 'septic' ? (nmz.septic || sec.t) : sec.k === 'pump' ? (nmz.pump || sec.t) : sec.t, { bold: true, after: 2 });
        sec.items.forEach(function (it) { var a = (d.checks[sec.k] || {})[it[0]]; L.text(it[1] + ': ' + (yn[a] || '-'), { size: 10, indent: 10, after: 0, bold: (a === 'no' && !it[2]) || (a === 'yes' && it[2] === 'x') }); });
        if (sec.k === 'septic' || sec.k === 'pump') { var x = d[sec.k]; L.text('Tank ' + v(sec.k === 'septic' ? d.septic_gal : d.pump_gal, 'gal') + (sec.k === 'septic' ? ', liquid depth ' + v(d.liquid_depth, 'in') : ', ' + v(d.gpi, 'gal/in')) + '. Scum ' + v(x.scum, 'in') + ', sludge ' + v(x.sludge, 'in') + (sec.k === 'septic' && c.sludge_pct !== null ? ' (' + c.sludge_pct + '% of liquid depth)' : '') + '. Last pumpout ' + (x.pumped ? OW.date(x.pumped) : '-') + '. Pumping needed: ' + x.pump_needed + '.' + (sec.k === 'septic' && d.sysinfo && d.sysinfo.units && d.sysinfo.units.septic ? ' Effluent filter: ' + d.sysinfo.units.septic + '.' : ''), { size: 10, indent: 10 }); }
        if (sec.k === 'controls') L.text('Float settings (inches above tank bottom, lowest to highest): pump off ' + v(d.floats.off) + (d.floats.timed != null ? ', timed float ' + v(d.floats.timed) : '') + ', pump on ' + v(d.floats.on) + ', alarm ' + v(d.floats.alarm) + '.' + (d.sysinfo && d.sysinfo.units && d.sysinfo.units.pump ? ' Pump: ' + d.sysinfo.units.pump + '.' : '') + (d.amps != null ? ' Pump running amps: ' + v(d.amps) + '.' : ''), { size: 10, indent: 10 });
        L.gap(3);
      });
      if ((d.laterals || []).length) { L.text(zw + ' readings', { bold: true, after: 2 }); d.laterals.forEach(function (l) { L.text(zw + ' ' + l.n + ': length ' + v(l.length) + ', design head ' + v(l.design) + ', turnup height ' + v(l.turnup) + ', last time ' + v(l.last) + ', baseline ' + v(l.baseline) + ', valves left at ' + v(l.left) + ', off design ' + (OWI.latPct(l) === null ? '-' : OWI.latPct(l) + '%') + ', adjusted to ' + v(l.adjusted), { size: 10, indent: 10, after: 1 }); }); L.gap(3); }
      var zf = OWI.zoneFlush(d);
      if (zf) { L.text('Zone flush test', { bold: true, after: 2 }); zf.rows.forEach(function (x) { var z = x.z; L.text('Zone ' + z.n + ': dose ' + v(z.dose, 'gpm') + (z.design_dose != null ? ' (design ' + z.design_dose + ')' : '') + ', flush ' + v(z.flush, 'gpm') + (z.design_flush != null ? ' (design ' + z.design_flush + ')' : '') + ', inlet ' + v(z.in_psi, 'psi') + ', outlet ' + v(z.out_psi, 'psi') + (z.last_in != null || z.last_flush != null ? '; last time ' + v(z.last_in) + ' / ' + v(z.last_out) + ' psi, ' + v(z.last_flush) + ' gpm' : '') + '. ' + x.r.text + '.', { size: 10, indent: 10, after: 0, bold: x.r.bad }); }); L.text('Filters cleaned before the test: ' + (zf.filters ? 'Yes' : 'No') + '. Zone valves close fully: ' + (zf.valves ? 'Yes' : 'No') + '.' + (zf.notes ? ' ' + zf.notes : ''), { size: 10, indent: 10 }); L.gap(3); }
      L.text('Flow test and meters', { bold: true, after: 2 });
      [['Water level, pump off (start)', v(d.flow.off, 'in')], ['Water level, pump on (after run)', v(d.flow.on, 'in')], ['Depth pumped', v(c.depth, 'in')], ['Volume pumped (depth x ' + v(d.flow.gpi || d.gpi) + ' gal/in)', v(c.vol, 'gal')], ['Run time of test', v(d.flow.min, 'min')], ['Measured PDR (pump delivery rate)', v(c.pdr, 'gpm')], ['Design PDR', v(d.flow.design_pdr, 'gpm') + (d.flow.design_head != null ? ' @ ' + v(d.flow.design_head, 'ft head') : '')], ['PDR efficiency', c.eff === null ? '-' : c.eff + '%' + (c.eff_ok ? '' : ' (outside 10% of design)')], ['Dose volume / drawdown', v(d.flow.dose, 'gal') + ' / ' + v(d.flow.drawdown, 'in')], ['ET (elapsed time) hours', v(d.meters.et) + (c.et_used !== null ? ' (used ' + c.et_used + ', ' + v(c.et_day) + ' per day)' : '')], ['Events', v(d.meters.events) + (c.ev_used !== null ? ' (used ' + c.ev_used + ', ' + v(c.events_day) + ' per day, design ' + v(c.events_design) + ')' : '')], ['Flow meter (gallons)', v(d.meters.flow) + (c.flow_used != null ? ' (used ' + c.flow_used + ', ' + c.flow_day + ' gpd)' : '')], ['7-day / 30-day flow', (d.meters.flow7 != null ? d.meters.flow7 + ' gal (' + c.flow7_day + ' gpd)' : '-') + ' / ' + (d.meters.flow30 != null ? d.meters.flow30 + ' gal (' + c.flow30_day + ' gpd)' : '-')], ['Average daily flow' + (c.flow_day != null ? ' (meter)' : ''), (c.flow_day != null ? c.flow_day + ' gpd' : c.gpd_avg != null ? c.gpd_avg + ' gpd' : '-') + (sys && sys.design_flow ? ' (design ' + sys.design_flow + ' gpd)' : '')]].forEach(function (p) { L.text(p[0] + ': ' + p[1], { size: 10, indent: 10, after: 0 }); });
      X.tanks.forEach(function (x) {
        var t = x.t, k = x.k; L.gap(3); L.text(x.name, { bold: true, after: 2 });
        x.checks.forEach(function (q) { L.text(q.l + ': ' + (yn[q.a] || '-'), { size: 10, indent: 10, after: 0, bold: q.bad }); });
        if (x.kind === 'septic') L.text('Tank ' + v(t.gal, 'gal') + ', liquid depth ' + v(t.liquid_depth, 'in') + '. Scum ' + v(t.scum, 'in') + ', sludge ' + v(t.sludge, 'in') + (k.sludge_pct != null ? ' (' + k.sludge_pct + '% of liquid depth)' : '') + '. Last pumpout ' + (t.pumped ? OW.date(t.pumped) : '-') + '. Pumping needed: ' + t.pump_needed + '.' + (t.unit ? ' Effluent filter: ' + t.unit + '.' : ''), { size: 10, indent: 10 });
        else {
          L.text('Tank ' + v(t.gal, 'gal') + ', ' + v(k.gpi, 'gal/in') + '. Floats (in, lowest to highest): off ' + v(t.floats.off) + (t.floats.timed != null ? ', timed ' + v(t.floats.timed) : '') + ', on ' + v(t.floats.on) + ', alarm ' + v(t.floats.alarm) + '.' + (t.unit ? ' Pump: ' + t.unit + '.' : '') + (t.amps != null ? ' Pump running amps: ' + v(t.amps) + '.' : ''), { size: 10, indent: 10, after: 1 });
          L.text('Water level off ' + v(t.flow.off, 'in') + ', on ' + v(t.flow.on, 'in') + '; depth pumped ' + v(k.depth, 'in') + '; volume ' + v(k.vol, 'gal') + '; run time ' + v(t.flow.min, 'min') + '; PDR ' + v(k.pdr, 'gpm') + ' (design ' + v(t.design_pdr, 'gpm') + '); efficiency ' + (k.eff == null ? '-' : k.eff + '%' + (k.eff_ok ? '' : ' (outside 10% of design)')) + '; dose ' + v(k.dose, 'gal') + ', drawdown ' + v(k.drawdown, 'in') + '.', { size: 10, indent: 10 });
        }
        Object.keys(k.formulas || {}).forEach(function (q) { L.text(k.formulas[q], { size: 9, indent: 10, after: 0 }); });
      });
      X.cards.forEach(function (x) { L.gap(3); L.text(x.title, { bold: true, after: 2 }); x.rows.forEach(function (q) { L.text(q.l + ': ' + (yn[q.a] || '-'), { size: 10, indent: 10, after: 0, bold: q.bad }); }); });
      var fm = c.formulas || {}, fl = [['Depth pumped', fm.depth], ['Volume pumped', fm.vol], ['Measured PDR', fm.pdr], ['PDR efficiency', fm.eff], ['Sludge, % of liquid depth', fm.sludge], ['Days since last inspection', fm.days], ['ET (elapsed time)', fm.et], ['Flow meter', fm.flow], ['7-day flow', fm.flow7], ['30-day flow', fm.flow30], ['Average daily flow from run time', fm.gpd], ['Events', fm.events], ['Design events per day', fm.events_design], ['Dose volume', fm.dose], ['Gallons per inch', fm.gpi]].filter(function (x) { return x[1]; });
      if (fl.length) { L.gap(3); L.text('How the numbers were calculated', { bold: true, size: 10, after: 1 }); fl.forEach(function (x) { L.text(x[0] + ': ' + x[1], { size: 9, indent: 10, after: 0 }); }); }
      if (X.malfunction) { L.gap(4); L.text('Malfunction found at this visit. County notified: ' + (X.malfunction.notified || 'not yet recorded') + '.', { bold: true }); }
      L.gap(5); L.text('Status of system: ' + d.status + '.  Next inspection due: ' + (d.next_due ? OW.date(d.next_due) : '-'), { bold: true });
      if (d.recs) L.text('Recommendations for owner: ' + d.recs);
      L.gap(4); L.text('Certified operator: ' + op.name + ', ' + op.cert + ', ' + OW.date(rep.visit_date) + '. Repairs and pumping are performed by licensed contractors.' + (rep.sent_owner ? ' Copy sent to owner ' + OW.date(rep.sent_owner.slice(0, 10)) + '.' : ''), { size: 9, italic: true });
      if (d.drip) dripPdf(L, rep, cust, op, sys);
      return L.save();
    });
  };
  OW.download = function (bytes, name) { var u = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); var a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); };
})();
