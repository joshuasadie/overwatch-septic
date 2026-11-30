// Time tracking: your hours, and helpers' hours on the jobs you add them to.
// Entries are made on the phone (a timer, or typed in) and reach here through the outbox, so a save may come
// more than once: each entry carries its own id from the phone, and saving it again replaces it.
// Time reaches an invoice only when you press "Add to an invoice": that makes a draft invoice of labor lines.
import { clean } from './lib.js';
import { saveBill } from './bills.js';
import { caseNo } from './cases.js';

const ID = /^[a-z0-9-]{8,64}$/, DAY = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const audit = (env, who, action, target, detail = '') => env.DB.prepare('INSERT INTO audit (at, who, action, target, detail) VALUES (?, ?, ?, ?, ?)').bind(new Date().toISOString(), who, action, target, detail).run();

// rates: yours, a default for helpers, and one per helper. null = not set yet.
export async function getRates(env) {
  const r = await env.DB.prepare("SELECT v FROM settings WHERE k = 'rates'").first();
  let o = {}; try { o = JSON.parse(r ? r.v : '{}') || {}; } catch (e) { o = {}; }
  const num = x => (x === null || x === undefined || x === '' || !(Number(x) > 0)) ? null : Math.round(Number(x) * 100) / 100;
  const by = {}; for (const k of Object.keys(o.by || {})) if (ID.test(k) && num(o.by[k]) !== null) by[k] = num(o.by[k]);
  return { me: o.me === undefined ? 125 : num(o.me), helper: num(o.helper), by };
}
export async function setRates(env, who, b) {
  const num = x => (x === null || x === undefined || String(x).trim() === '') ? null : Number(String(x).replace(/[$,\s]/g, ''));
  const out = { me: num(b.me), helper: num(b.helper), by: {} };
  for (const k of ['me', 'helper']) if (out[k] !== null && !(out[k] > 0 && out[k] < 10000)) return { error: 'Enter a rate in dollars an hour, like 125, or leave it blank.' };
  for (const [k, v] of Object.entries(b.by || {})) { const x = num(v); if (!ID.test(k)) continue; if (x === null) continue; if (!(x > 0 && x < 10000)) return { error: 'Enter each helper rate in dollars an hour, like 75, or leave it blank.' }; out.by[k] = x; }
  await env.DB.prepare("INSERT INTO settings (k, v) VALUES ('rates', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(out)).run();
  await audit(env, who, 'rates', 'rates', JSON.stringify(out));
  return { ok: true, rates: await getRates(env) };
}

export async function helpers(env) {
  return (await env.DB.prepare("SELECT id, name, phone FROM contacts WHERE kind = 'Helper' ORDER BY name").all()).results;
}

// the entries from one day to another (inclusive), with names to show
export async function listTime(env, from, to) {
  if (!DAY.test(from || '') || !DAY.test(to || '')) return { error: 'Choose the dates.' };
  const entries = (await env.DB.prepare(`SELECT t.*, COALESCE(c.name, '') AS customer_name, COALESCE(k.name, '') AS helper_name, COALESCE(s.num, 0) AS case_num, COALESCE(s.title, '') AS case_title,
      COALESCE(b.num, 0) AS bill_num FROM time_entries t LEFT JOIN customers c ON c.id = t.customer_id LEFT JOIN contacts k ON k.id = t.who LEFT JOIN cases s ON s.id = t.case_id
      LEFT JOIN bills b ON b.invoice_id = t.invoice_id WHERE t.day >= ? AND t.day <= ? ORDER BY t.day DESC, t.start DESC, t.created_at DESC`).bind(from, to).all()).results.map(t => ({ ...t, case_no: t.case_num ? caseNo(t.case_num) : '' }));
  return { ok: true, entries, helpers: await helpers(env), rates: await getRates(env) };
}

export async function saveTime(env, who, b) {
  const e = { id: String(b.id || ''), who: String(b.who || 'me'), customer_id: clean(b.customer_id, 40), case_id: clean(b.case_id, 40), day: String(b.day || ''),
    start: String(b.start || ''), end: String(b.end || ''), minutes: Math.round(Number(b.minutes)), note: clean(b.note, 300), billable: b.billable === false || b.billable === 0 ? 0 : 1 };
  if (!ID.test(e.id)) return { error: 'This time entry has no id. Make it again.' };
  if (!DAY.test(e.day)) return { error: 'Choose the date.' };
  if (e.start && !HM.test(e.start) || e.end && !HM.test(e.end)) return { error: 'Enter the start and end like 9:15 AM.' };
  if (!(e.minutes >= 1 && e.minutes <= 24 * 60)) return { error: 'Enter the time worked, between 1 minute and 24 hours.' };
  if (e.who !== 'me') { const k = ID.test(e.who) && await env.DB.prepare('SELECT 1 AS x FROM contacts WHERE id = ?').bind(e.who).first(); if (!k) return { error: 'That helper is no longer in your contacts. Choose who worked again.' }; }
  if (e.customer_id && !(await env.DB.prepare('SELECT 1 AS x FROM customers WHERE id = ?').bind(e.customer_id).first())) return { error: 'That customer no longer exists. Choose the customer again.' };
  if (e.case_id) { const k = await env.DB.prepare('SELECT customer_id FROM cases WHERE id = ?').bind(e.case_id).first(); if (!k) e.case_id = ''; else if (!e.customer_id) e.customer_id = k.customer_id; }
  if (!e.customer_id) e.billable = 0; // time with no customer (paperwork, errands) has no one to bill
  const cur = await env.DB.prepare('SELECT invoice_id FROM time_entries WHERE id = ?').bind(e.id).first();
  if (cur && cur.invoice_id) return { error: 'This time is already on an invoice. Change it on the invoice instead.', status: 409 };
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO time_entries (id, who, customer_id, case_id, day, start, "end", minutes, note, billable, invoice_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)
    ON CONFLICT(id) DO UPDATE SET who = excluded.who, customer_id = excluded.customer_id, case_id = excluded.case_id, day = excluded.day, start = excluded.start, "end" = excluded."end",
    minutes = excluded.minutes, note = excluded.note, billable = excluded.billable, updated_at = excluded.updated_at WHERE time_entries.invoice_id = ''`)
    .bind(e.id, e.who, e.customer_id, e.case_id, e.day, e.start, e.end, e.minutes, e.note, e.billable, now, now).run();
  return { ok: true, id: e.id };
}

export async function deleteTime(env, who, b) {
  const t = await env.DB.prepare('SELECT invoice_id FROM time_entries WHERE id = ?').bind(String(b.id || '')).first();
  if (!t) return { ok: true, gone: true }; // already deleted (a resend from the outbox)
  if (t.invoice_id) return { error: 'This time is already on an invoice, so it stays.', status: 409 };
  await env.DB.prepare("DELETE FROM time_entries WHERE id = ? AND invoice_id = ''").bind(String(b.id)).run();
  return { ok: true };
}

// "Add to an invoice": the customer's unbilled, billable hours become labor lines on a new draft invoice.
//   b: { customer_id, ids: [entry ids], rates: { me: 125, <helper id>: 75 } }. Someone with no rate is left off.
export async function billTime(env, who, b) {
  const c = await env.DB.prepare('SELECT id, name, email, address FROM customers WHERE id = ?').bind(String(b.customer_id || '')).first();
  if (!c) return { status: 404, error: 'Not found.' };
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter(x => ID.test(x)).slice(0, 200);
  if (!ids.length) return { error: 'Choose the time to bill.' };
  const rows = (await env.DB.prepare(`SELECT t.*, COALESCE(k.name, '') AS helper_name FROM time_entries t LEFT JOIN contacts k ON k.id = t.who
    WHERE t.customer_id = ? AND t.billable = 1 AND t.invoice_id = '' AND t.id IN (${ids.map(() => '?').join(',')}) ORDER BY t.day, t.start`).bind(c.id, ...ids).all()).results;
  const rate = w => { const x = Number(String((b.rates || {})[w] ?? '').replace(/[$,\s]/g, '')); return x > 0 && x < 10000 ? x : null; };
  const use = rows.filter(t => rate(t.who) !== null);
  if (!use.length) return { error: 'Enter an hourly rate for at least one person.' };
  const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const lines = use.map(t => {
    const h = Math.round(t.minutes / 60 * 100) / 100, r = rate(t.who);
    return { date: day(t.day), desc: `Labor${t.who === 'me' ? '' : ` (${t.helper_name || 'helper'})`}: ${t.note || 'on-site work'}, ${h} h at $${r}/h`, amount: (Math.round(h * r * 100) / 100).toFixed(2) };
  });
  if (lines.length > 30) return { error: 'That is more than 30 lines. Bill a shorter stretch of time.' };
  const r = await saveBill(env, who, { bill_name: c.name, bill_email: c.email, bill_address: c.address, customer_id: c.id, job: 'Labor', per_line: true, terms: 30, lines });
  if (r.error) return { error: r.error === 'Enter a valid email address for the invoice.' ? 'This customer has no email address. Add one to the customer first.' : r.error };
  await env.DB.batch(use.map(t => env.DB.prepare("UPDATE time_entries SET invoice_id = ?, updated_at = ? WHERE id = ? AND invoice_id = ''").bind(r.id, new Date().toISOString(), t.id)));
  return { ok: true, id: r.id, no: r.no, billed: use.length, left: rows.length - use.length };
}
