// Scheduled visits, and the emails that go with them.
// Two days before a visit (with the morning run, about 7 AM), the customer is told the date and, if you ticked it,
// asked to turn off the pump to the drain field the next day so water builds up for the flow tests.
// The day before, a short reminder. Scheduled with less notice, the first email goes at once, worded for the days left.
// Changing the date re-times the emails; canceling tells them to turn the pump back on if they had been asked to turn it off.
import { clean, sendMail } from './lib.js';
import { etDate, addDays, daysBetween } from './billing.js';
import { fmtPhone } from './inspection.js';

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
const HOW = 'Switch the pump\'s H-O-A switch in the control panel to OFF, or turn off its breaker. This lets water build up in the pump tank so I can test the pump and the field.';
function easy(env) { return `Until I arrive, please go easy on water: shorter showers, and hold laundry and the dishwasher if you can. If the high-water alarm sounds, turn the pump back on (switch to AUTO) and ${callMe(env)}.`; }

// the emails. d = days until the visit when it is sent.
function firstMail(env, c, v, d, changed) {
  const lead = changed ? `My visit has moved: I'll now be at ${c.address} on ${when(v)}.` : `I'll be at ${c.address} on ${when(v)} for your scheduled septic visit.`;
  const note = v.note ? `\n\n${v.note}` : '';
  if (!v.pump_off) return { subject: `Septic visit ${shortDay(v.day)}`, text: `Hi ${first(c.name)},\n\n${lead}${note}\n\nIf that day doesn't work, just reply to this email.\n\n${sign(env)}` };
  const ask = d >= 2 ? `Tomorrow (${weekday(addDays(v.day, -1))}), please turn off the pump to your drain field.` : `Today, please turn off the pump to your drain field.`;
  return {
    subject: `Septic visit ${shortDay(v.day)}: please turn off your pump ${d >= 2 ? 'tomorrow' : 'today'}`,
    text: `Hi ${first(c.name)},\n\n${lead}\n\n${ask}\n${HOW}\n\n${easy(env)}${note}\n\nI'll turn the pump back on before I leave. If ${weekday(v.day)} doesn't work, just reply to this email.\n\n${sign(env)}`
  };
}
function remindMail(env, c, v) {
  return { subject: `Reminder: please turn off your pump today (septic visit ${shortDay(v.day)})`, text: `Hi ${first(c.name)},\n\nA reminder that I'll be there ${v.slot ? 'tomorrow ' + v.slot : 'tomorrow'}, ${longDay(v.day)}.\n\nToday, please turn off the pump to your drain field if you haven't already.\n${HOW}\n\n${easy(env)}\n\n${sign(env)}` };
}
function movedMail(env, c, v) {
  return { subject: `Septic visit moved to ${shortDay(v.day)}`, text: `Hi ${first(c.name)},\n\nMy visit has moved to ${when(v)}.${v.pump_off ? `\n\nIf you already turned off the pump to your drain field, please turn it back on (switch to AUTO) for now. I'll email you two days before the new date with when to turn it off.` : ''}\n\n${sign(env)}` };
}
function cancelMail(env, c, v) {
  return { subject: `Septic visit ${shortDay(v.day)} canceled`, text: `Hi ${first(c.name)},\n\nMy visit on ${longDay(v.day)} is canceled.${v.pump_off ? `\n\nIf you turned off the pump to your drain field, please turn it back on now (switch the H-O-A switch to AUTO, or turn its breaker back on).` : ''} I'll be in touch to set a new date.\n\n${sign(env)}` };
}

// to the customer, with a copy to you so you have a record of what they were sent
async function mail(env, c, m) {
  if (!c.email) return false;
  const ok = await sendMail(env, c.email, m.subject, m.text, env.MAIL_TO);
  if (ok && env.MAIL_TO && c.email.toLowerCase() !== String(env.MAIL_TO).toLowerCase()) await sendMail(env, env.MAIL_TO, `[Copy] ${m.subject} (sent to ${c.name})`, `Sent to ${c.name} <${c.email}> on ${new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })}.\n\n----- What they received -----\n\n${m.text}`);
  return ok;
}

// what the visit has sent, and what it will send next, in words for the admin
function plan(v, today) {
  if (v.status !== 'scheduled') return '';
  const d = daysBetween(today, v.day);
  if (d < 0) return 'Past: no inspection saved for this day';
  const next = !v.sent_first ? (d <= 2 ? 'sends with the next morning run' : 'sends ' + shortDay(addDays(v.day, -2))) : v.pump_off && !v.sent_remind && d >= 1 ? 'reminder sends ' + shortDay(addDays(v.day, -1)) : '';
  const kind = v.pump_off ? 'Pump-off email' : 'Visit email';
  if (v.sent_first) return kind + ' sent' + (next ? '; ' + next : v.sent_remind ? '; reminder sent' : '');
  return d === 0 ? 'Today' : kind + ' ' + next;
}
const row = (v, today) => ({ ...v, pump_off: !!v.pump_off, plan: plan(v, today) });

export async function listVisits(env, customerId, now = new Date()) {
  const today = etDate(now);
  return (await env.DB.prepare("SELECT * FROM visits WHERE customer_id = ? AND (status = 'scheduled' OR day >= ?) ORDER BY day").bind(customerId, addDays(today, -30)).all()).results.map(v => row(v, today));
}
// the visits from one day to another, for every customer (the Today screen)
export async function visitsBetween(env, from, to, now = new Date()) {
  const today = etDate(now);
  return (await env.DB.prepare("SELECT v.*, c.name AS customer_name, c.address FROM visits v JOIN customers c ON c.id = v.customer_id WHERE v.status = 'scheduled' AND v.day >= ? AND v.day <= ? ORDER BY v.day, v.slot").bind(from, to).all()).results.map(v => row(v, today));
}

// send what is due now for one visit. Returns what was sent.
async function due(env, v, c, today, changed) {
  const d = daysBetween(today, v.day); let sent = '';
  if (v.status !== 'scheduled' || d < 1 || !c.email) return sent;
  const now = new Date().toISOString();
  if (!v.sent_first && d <= 2) {
    if (await mail(env, c, firstMail(env, c, v, d, changed))) {
      v.sent_first = now; sent = 'first';
      if (d === 1) v.sent_remind = now; // the first email already says "today"
      await env.DB.prepare('UPDATE visits SET sent_first = ?, sent_remind = ?, updated_at = ? WHERE id = ?').bind(v.sent_first, v.sent_remind, now, v.id).run();
    }
  } else if (v.pump_off && v.sent_first && !v.sent_remind && d === 1) {
    if (await mail(env, c, remindMail(env, c, v))) { v.sent_remind = now; sent = 'remind'; await env.DB.prepare('UPDATE visits SET sent_remind = ?, updated_at = ? WHERE id = ?').bind(now, now, v.id).run(); }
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
  const sent = await due(env, v, c, today, false);
  return { ok: true, id: v.id, sent, noEmail: !c.email, visit: row(v, today) };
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
  if (moved && told) { sent = await due(env, v, c, today, true); if (!sent && c.email && await mail(env, c, movedMail(env, c, v))) sent = 'moved'; }
  else if (moved) sent = await due(env, v, c, today, false);
  return { ok: true, sent, visit: row(v, today) };
}

export async function cancelVisit(env, who, b, now = new Date()) {
  const v = ID.test(String(b.id || '')) && await env.DB.prepare("SELECT * FROM visits WHERE id = ? AND status = 'scheduled'").bind(String(b.id)).first();
  if (!v) return { ok: true, gone: true };
  const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(v.customer_id).first();
  await env.DB.prepare("UPDATE visits SET status = 'canceled', updated_at = ? WHERE id = ?").bind(now.toISOString(), v.id).run();
  await audit(env, who, 'visit-cancel', v.customer_id, v.day);
  const sent = v.sent_first && c && c.email && daysBetween(etDate(now), v.day) >= 0 ? await mail(env, c, cancelMail(env, c, v)) : false;
  return { ok: true, sent: sent ? 'canceled' : '' };
}

// an inspection saved for that customer on that day completes the visit
export async function visitDone(env, customerId, day) {
  await env.DB.prepare("UPDATE visits SET status = 'done', updated_at = ? WHERE customer_id = ? AND day = ? AND status = 'scheduled'").bind(new Date().toISOString(), customerId, day).run();
}

// the morning run: emails that are due today
export async function runVisits(env, now = new Date()) {
  const today = etDate(now); let n = 0;
  const vs = (await env.DB.prepare("SELECT * FROM visits WHERE status = 'scheduled' AND day > ? AND day <= ?").bind(today, addDays(today, 2)).all()).results;
  for (const v of vs) { const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(v.customer_id).first(); if (c && await due(env, v, c, today, false)) n++; }
  return n;
}
