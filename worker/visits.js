// Scheduled visits, and the emails that go with them.
// Two days before a visit (with the morning run, about 7 AM), the customer is told the date and, if you ticked it,
// asked to turn off the pump to the drain field the next day so water builds up for the flow tests.
// The day before, a short reminder. Scheduled with less notice, the first email goes at once, worded for the days left.
// Changing the date re-times the emails; canceling tells them to turn the pump back on if they had been asked to turn it off.
import { clean, sendMail, siteOrigin } from './lib.js';
import { etDate, addDays, daysBetween } from './billing.js';
import { fmtPhone } from './inspection.js';
import { DEFS, cfg, getEmails, render, timing, sampleVars } from './emails.js';

const ID = /^[a-z0-9]{20}$/, DAY = /^\d{4}-\d{2}-\d{2}$/, SLOTS = ['', 'morning', 'afternoon'];
const newId = () => [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('');
const audit = (env, who, action, target, detail = '') => env.DB.prepare('INSERT INTO audit (at, who, action, target, detail) VALUES (?, ?, ?, ?, ?)').bind(new Date().toISOString(), who, action, target, detail).run();
const longDay = s => new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const weekday = s => new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const shortDay = s => new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const first = n => String(n || '').split(/[\s,&]+/)[0] || 'there';
const when = v => longDay(v.day) + (v.slot ? ' in the ' + v.slot : '');

function sign(env) { const ph = fmtPhone(env.PHONE_NUMBER || env.OPERATOR_PHONE); return `Thanks,\n${env.OPERATOR_NAME || 'Joshua Klein'}\nOverwatch Septic, LLC | Septic O&M${ph ? '\n' + ph : ''}`; }
function callMe(env) { const ph = fmtPhone(env.PHONE_NUMBER || env.OPERATOR_PHONE); return ph ? `call me at ${ph}` : 'reply to this email'; }

// the emails: wording and timing come from Admin > Emails (emails.js). d = days until the visit when it is sent.
function vars(env, c, v, d, changed, t) {
  const off = addDays(v.day, -1), od = d - 1, ph = fmtPhone(env.PHONE_NUMBER || env.OPERATOR_PHONE);
  return { 'first name': first(c.name), address: c.address || 'your property', 'visit date': shortDay(v.day), 'visit day': weekday(v.day), 'visit date and time': when(v),
    'turn off day': od <= 0 ? 'Today' : od === 1 ? `Tomorrow (${weekday(off)})` : `On ${longDay(off)}`, 'turn off when': od <= 0 ? 'today' : od === 1 ? 'tomorrow' : 'on ' + shortDay(off),
    'your note': v.note || '', 'call me': callMe(env), 'your phone': ph, 'first email days': String(t.first), moved: changed ? 'My visit has moved. ' : '', signature: sign(env), pump_off: !!v.pump_off };
}
function firstMail(env, saved, c, v, d, changed) { return render(saved, v.pump_off ? 'visit_first' : 'visit_plain', vars(env, c, v, d, changed, timing(saved))); }
function remindMail(env, saved, c, v, d) { return render(saved, 'visit_remind', vars(env, c, v, d, false, timing(saved))); }
function movedMail(env, saved, c, v, d) { return render(saved, 'visit_moved', vars(env, c, v, d, true, timing(saved))); }
function cancelMail(env, saved, c, v, d) { return render(saved, 'visit_cancel', vars(env, c, v, d, false, timing(saved))); }

// Admin > Emails: an email as a customer would get it, with your unsaved changes. test: send it to you only.
export async function previewEmail(env, b, test, now = new Date()) {
  const k = String(b.k || ''); if (!DEFS.some(d => d.k === k)) return { error: 'Not found.', status: 404 };
  const saved = await getEmails(env), draft = { ...saved, [k]: { on: true, subject: b.subject, body: b.body, extra: b.extra, days: Number(b.days) || undefined } };
  const t = timing(draft), today = etDate(now);
  const def = DEFS.find(x => x.k === k);
  if (def.group !== 'Visits') {
    const c0 = await env.DB.prepare("SELECT * FROM customers WHERE email != '' ORDER BY created_at DESC LIMIT 1").first();
    const m0 = render({ ...draft, [k]: { ...draft[k], on: true } }, k, sampleVars(k, c0, env, siteOrigin(env)));
    if (!test) return { ok: true, to: k.startsWith('bill_') ? 'Jack' : (c0 ? c0.name : 'Ann Home'), subject: m0.subject, text: m0.text };
    if (!env.MAIL_TO) return { error: 'There is no email address set up to send a test to.' };
    return (await sendMail(env, env.MAIL_TO, '[Test] ' + m0.subject, `This is a test of the "${def.title}" email, with sample details. It was sent only to you.\n\n----- What they would get -----\n\n${m0.text}`)) ? { ok: true, sent: env.MAIL_TO } : { error: 'The test email did not send.' };
  }
  const c = await env.DB.prepare("SELECT c.* FROM visits v JOIN customers c ON c.id = v.customer_id WHERE v.status = 'scheduled' AND c.email != '' ORDER BY v.day LIMIT 1").first()
    || await env.DB.prepare("SELECT * FROM customers WHERE email != '' ORDER BY created_at DESC LIMIT 1").first() || { name: 'Ann Home', address: '100 Test Rd', email: '' };
  const d = k === 'visit_remind' ? t.remind : k === 'visit_first' || k === 'visit_plain' ? t.first : 5;
  const v = { day: addDays(today, d), slot: 'morning', pump_off: k !== 'visit_plain', note: '' };
  const m = render(draft, k, vars(env, c, v, d, false, t));
  if (!m) return { error: 'Nothing to show.' };
  if (!test) return { ok: true, to: c.name, subject: m.subject, text: m.text };
  if (!env.MAIL_TO) return { error: 'There is no email address set up to send a test to.' };
  const ok = await sendMail(env, env.MAIL_TO, '[Test] ' + m.subject, `This is a test of the "${DEFS.find(x => x.k === k).title}" email, filled in for ${c.name}. It was sent only to you.\n\n----- What the customer would get -----\n\n${m.text}`);
  return ok ? { ok: true, sent: env.MAIL_TO } : { error: 'The test email did not send.' };
}

// to the customer, with a copy to you so you have a record of what they were sent
async function mail(env, c, m) {
  if (!c.email || !m) return false;
  const ok = await sendMail(env, c.email, m.subject, m.text, env.MAIL_TO);
  if (ok && env.MAIL_TO && c.email.toLowerCase() !== String(env.MAIL_TO).toLowerCase()) await sendMail(env, env.MAIL_TO, `[Copy] ${m.subject} (sent to ${c.name})`, `Sent to ${c.name} <${c.email}> on ${new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })}.\n\n----- What they received -----\n\n${m.text}`);
  return ok;
}

// what the visit has sent, and what it will send next, in words for the admin
function plan(v, today, saved) {
  if (v.status !== 'scheduled') return '';
  const d = daysBetween(today, v.day), t = timing(saved), on = k => cfg(saved, k).on;
  if (d < 0) return 'Past: no inspection saved for this day';
  if (!v.sent_first && !on(v.pump_off ? 'visit_first' : 'visit_plain')) return d === 0 ? 'Today' : (v.pump_off ? 'Pump-off email' : 'Visit email') + ' is turned off in Emails';
  const next = !v.sent_first ? (d <= t.first ? 'sends with the next morning run' : 'sends ' + shortDay(addDays(v.day, -t.first))) : v.pump_off && !v.sent_remind && d >= 1 && on('visit_remind') ? 'reminder sends ' + shortDay(addDays(v.day, -t.remind)) : '';
  const kind = v.pump_off ? 'Pump-off email' : 'Visit email';
  if (v.sent_first) return kind + ' sent' + (next ? '; ' + next : v.sent_remind ? '; reminder sent' : '');
  return d === 0 ? 'Today' : kind + ' ' + next;
}
const row = (v, today, saved) => ({ ...v, pump_off: !!v.pump_off, plan: plan(v, today, saved) });

export async function listVisits(env, customerId, now = new Date()) {
  const today = etDate(now);
  const rows = (await env.DB.prepare("SELECT * FROM visits WHERE customer_id = ? AND (status = 'scheduled' OR day >= ?) ORDER BY day").bind(customerId, addDays(today, -30)).all()).results, saved = await getEmails(env);
  return rows.map(v => row(v, today, saved));
}
// the visits from one day to another, for every customer (the Today screen)
export async function visitsBetween(env, from, to, now = new Date()) {
  const today = etDate(now);
  const rows = (await env.DB.prepare("SELECT v.*, c.name AS customer_name, c.address FROM visits v JOIN customers c ON c.id = v.customer_id WHERE v.status = 'scheduled' AND v.day >= ? AND v.day <= ? ORDER BY v.day, v.slot").bind(from, to).all()).results, saved = await getEmails(env);
  return rows.map(v => row(v, today, saved));
}

// send what is due now for one visit. Returns what was sent.
async function due(env, v, c, today, changed, saved) {
  const d = daysBetween(today, v.day); let sent = '';
  if (v.status !== 'scheduled' || d < 1 || !c.email) return sent;
  saved = saved || await getEmails(env); const t = timing(saved), now = new Date().toISOString();
  if (!v.sent_first && d <= t.first) {
    if (await mail(env, c, firstMail(env, saved, c, v, d, changed))) {
      v.sent_first = now; sent = 'first';
      if (d <= t.remind) v.sent_remind = now; // the first email already says when to turn the pump off
      await env.DB.prepare('UPDATE visits SET sent_first = ?, sent_remind = ?, updated_at = ? WHERE id = ?').bind(v.sent_first, v.sent_remind, now, v.id).run();
    }
  } else if (v.pump_off && v.sent_first && !v.sent_remind && d <= t.remind) {
    if (await mail(env, c, remindMail(env, saved, c, v, d))) { v.sent_remind = now; sent = 'remind'; await env.DB.prepare('UPDATE visits SET sent_remind = ?, updated_at = ? WHERE id = ?').bind(now, now, v.id).run(); }
  }
  return sent;
}

function fields(b) {
  const f = { day: String(b.day || ''), slot: SLOTS.includes(b.slot) ? b.slot : '', pump_off: b.pump_off === false || b.pump_off === 0 ? 0 : 1, note: clean(b.note, 300) };
  if (!DAY.test(f.day)) return { error: 'Choose the date you will be on site.' };
  return f;
}

export async function scheduleVisit(env, who, b, now = new Date()) {
  const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(String(b.customer_id || '')).first();
  if (!c) return { status: 404, error: 'Not found.' };
  const f = fields(b); if (f.error) return f;
  const today = etDate(now);
  if (f.day < today) return { error: 'That date has passed. Choose today or later.' };
  if (await env.DB.prepare("SELECT 1 AS x FROM visits WHERE customer_id = ? AND day = ? AND status = 'scheduled'").bind(c.id, f.day).first()) return { error: 'A visit is already scheduled that day. Change it instead.' };
  const v = { id: newId(), customer_id: c.id, ...f, status: 'scheduled', sent_first: '', sent_remind: '', created_at: now.toISOString(), updated_at: now.toISOString() };
  await env.DB.prepare('INSERT INTO visits (id, customer_id, day, slot, pump_off, note, status, sent_first, sent_remind, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(v.id, v.customer_id, v.day, v.slot, v.pump_off, v.note, v.status, '', '', v.created_at, v.updated_at).run();
  await audit(env, who, 'visit-schedule', c.id, v.day);
  const saved = await getEmails(env), sent = await due(env, v, c, today, false, saved);
  return { ok: true, id: v.id, sent, noEmail: !c.email, visit: row(v, today, saved) };
}

export async function changeVisit(env, who, b, now = new Date()) {
  const v = ID.test(String(b.id || '')) && await env.DB.prepare("SELECT * FROM visits WHERE id = ? AND status = 'scheduled'").bind(String(b.id)).first();
  if (!v) return { status: 404, error: 'That visit is no longer scheduled.' };
  const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(v.customer_id).first();
  const f = fields({ ...v, ...b }); if (f.error) return f;
  const today = etDate(now);
  if (f.day < today) return { error: 'That date has passed. Choose today or later.' };
  if (f.day !== v.day && await env.DB.prepare("SELECT 1 AS x FROM visits WHERE customer_id = ? AND day = ? AND status = 'scheduled' AND id != ?").bind(v.customer_id, f.day, v.id).first()) return { error: 'A visit is already scheduled that day.' };
  const told = !!v.sent_first, moved = f.day !== v.day || f.slot !== v.slot;
  Object.assign(v, f, { updated_at: now.toISOString() });
  if (moved) { v.sent_first = ''; v.sent_remind = ''; }
  await env.DB.prepare('UPDATE visits SET day = ?, slot = ?, pump_off = ?, note = ?, sent_first = ?, sent_remind = ?, updated_at = ? WHERE id = ?').bind(v.day, v.slot, v.pump_off, v.note, v.sent_first, v.sent_remind, v.updated_at, v.id).run();
  await audit(env, who, 'visit-change', v.customer_id, v.day);
  // already told the old date: the new date's first email if it is due now, otherwise a short "moved" note
  let sent = '';
  const saved = await getEmails(env), d = daysBetween(today, v.day);
  if (moved && told) { sent = await due(env, v, c, today, true, saved); if (!sent && c.email && await mail(env, c, movedMail(env, saved, c, v, d))) sent = 'moved'; }
  else if (moved) sent = await due(env, v, c, today, false, saved);
  return { ok: true, sent, visit: row(v, today, saved) };
}

export async function cancelVisit(env, who, b, now = new Date()) {
  const v = ID.test(String(b.id || '')) && await env.DB.prepare("SELECT * FROM visits WHERE id = ? AND status = 'scheduled'").bind(String(b.id)).first();
  if (!v) return { ok: true, gone: true };
  const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(v.customer_id).first();
  await env.DB.prepare("UPDATE visits SET status = 'canceled', updated_at = ? WHERE id = ?").bind(now.toISOString(), v.id).run();
  await audit(env, who, 'visit-cancel', v.customer_id, v.day);
  const sent = v.sent_first && c && c.email && daysBetween(etDate(now), v.day) >= 0 ? await mail(env, c, cancelMail(env, await getEmails(env), c, v, daysBetween(etDate(now), v.day))) : false;
  return { ok: true, sent: sent ? 'canceled' : '' };
}

// an inspection saved for that customer on that day completes the visit
export async function visitDone(env, customerId, day) {
  await env.DB.prepare("UPDATE visits SET status = 'done', updated_at = ? WHERE customer_id = ? AND day = ? AND status = 'scheduled'").bind(new Date().toISOString(), customerId, day).run();
}

// the morning run: emails that are due today
export async function runVisits(env, now = new Date()) {
  const today = etDate(now); let n = 0;
  const saved = await getEmails(env), t = timing(saved);
  const vs = (await env.DB.prepare("SELECT * FROM visits WHERE status = 'scheduled' AND day > ? AND day <= ?").bind(today, addDays(today, t.first)).all()).results;
  for (const v of vs) { const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(v.customer_id).first(); if (c && await due(env, v, c, today, false, saved)) n++; }
  return n;
}
