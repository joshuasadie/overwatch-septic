// A one-page invoice PDF for customer invoices (agreement, visit, repair), made on the server so it can go
// with every invoice email, including the ones the daily run sends. Plain Times text: no fonts or images to load.
import { BUSINESS } from './estimates.js';

const esc = s => String(s == null ? '' : s).replace(/[^\x20-\x7e]/g, c => ({ '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '·': '-' }[c] || '')).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
// rough Times width per character, to right-align and wrap
const cw = c => /[0-9$]/.test(c) ? 0.5 : /[A-Z]/.test(c) ? 0.68 : /[a-z]/.test(c) ? 0.45 : /[ .,:|]/.test(c) ? 0.25 : 0.4;
const W = (s, size) => [...String(s)].reduce((t, c) => t + cw(c), 0) * size;
function wrap(text, size, width) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) { const t = line ? line + ' ' + w : w; if (W(t, size) > width && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out;
}

// d: { no, date, due, billName, billAddress, lines: [[desc, amount]], total, payUrl, corrected, note }
export function invoicePdf(d) {
  const ops = [], L = 54, R = 558;
  const text = (x, y, s, size = 11, bold = false) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(s)}) Tj ET`);
  const right = (y, s, size = 11, bold = false) => text(R - W(s, size) * (bold ? 1.08 : 1), y, s, size, bold);
  const rule = (y, g = 0.8) => ops.push(`${g} G 0.7 w ${L} ${y} m ${R} ${y} l S 0 G`);
  let y = 740;
  text(L, y, BUSINESS.name.toUpperCase(), 16, true); right(y, d.corrected ? 'CORRECTED INVOICE' : 'INVOICE', 16, true); y -= 18;
  const addr = BUSINESS.address.split(', '), city = addr.slice(1).join(', ');
  text(L, y, addr[0], 10.5); right(y, d.no, 10.5); y -= 14;
  text(L, y, city, 10.5); right(y, d.date, 10.5); y -= 14;
  text(L, y, '919-525-1455  |  Joshua@OverwatchSeptic.com', 10.5); right(y, d.due, 10.5); y -= 34;
  text(L, y, 'Bill to', 11, true); y -= 15;
  text(L, y, d.billName, 11); y -= 14;
  for (const a of wrap(d.billAddress || '', 11, 300)) { text(L, y, a, 11); y -= 14; }
  y -= 18; rule(y + 14, 0.3);
  text(L, y, 'Description', 11, true); right(y, 'Amount', 11, true); y -= 8; rule(y);
  for (const [desc, amt] of d.lines) { y -= 16; const ls = wrap(desc, 11, 380); ls.forEach((l, i) => { if (i) y -= 14; text(L, y, l, 11); }); right(y, amt, 11); y -= 8; rule(y); }
  y -= 18; text(L, y, 'Total due', 12, true); right(y, d.total, 12, true); y -= 10; rule(y, 0.3);
  if (d.corrected) { y -= 20; for (const l of wrap('This corrected invoice replaces the earlier one' + (d.note ? `. Reason: ${d.note}` : '') + '.', 10.5, 500)) { text(L, y, l, 10.5); y -= 14; } y += 14; }
  y -= 34; text(L, y, 'How to pay', 12, true); y -= 17;
  if (d.payUrl) { for (const l of wrap('Online: ' + d.payUrl, 10.5, 500)) { text(L, y, l, 10.5); y -= 14; } y -= 2; }
  for (const l of wrap(`By check: payable to ${BUSINESS.name}, mailed to ${BUSINESS.address}. Please write ${d.no} on the check.`, 10.5, 500)) { text(L, y, l, 10.5); y -= 14; }
  y -= 24; for (const l of wrap('Thank you for your business. Questions about this invoice: reply to the email it came with, or call 919-525-1455.', 9.5, 500)) { text(L, y, l, 9.5); y -= 12; }
  const stream = ops.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>'
  ];
  let out = '%PDF-1.4\n', offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return btoa(out); // ASCII only, so btoa is safe
}
