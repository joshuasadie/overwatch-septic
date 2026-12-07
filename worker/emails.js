// Emails the site sends on its own, with wording and timing you can change in the admin (Admin > Emails).
// Each email is a subject and message with blanks in braces, like {first name}, filled in for each customer.
// What you save is kept in settings ('emails'); anything not saved uses the original wording below.
import { clean } from './lib.js';

const VISIT_VARS = ['first name', 'address', 'visit date', 'visit day', 'visit date and time', 'turn off day', 'turn off when', 'your note', 'call me', 'your phone', 'first email days', 'moved', 'signature'];
const INV_VARS = ['name', 'amount', 'what', 'pay link', 'pay by check', 'invoice number', 'notice date', 'after payment'];
const BILL_VARS = ['name', 'invoice number', 'amount', 'for job', 'job in brackets', 'job dash', 'due', 'due status', 'pay online', 'pay by check', 'signature'];
export const DEFS = [
  { k: 'visit_first', group: 'Visits', title: 'Pump-off request', days: { def: 2, min: 2, max: 14, label: 'days before the visit, with the morning run (about 7 AM)' },
    note: 'Sent when you tick "turn off the pump" on a visit. Scheduled with less notice, it goes right away.', vars: VISIT_VARS,
    subject: 'Septic visit {visit date}: please turn off your pump {turn off when}',
    body: "Hi {first name},\n\n{moved}I'll be at {address} on {visit date and time} for your scheduled septic visit.\n\n{turn off day}, please turn off the pump to your drain field.\nSwitch the pump's H-O-A switch in the control panel to OFF, or turn off its breaker. This lets water build up in the pump tank so I can test the pump and the field.\n\nUntil I arrive, please go easy on water: shorter showers, and hold laundry and the dishwasher if you can. If the high-water alarm sounds, turn the pump back on (switch to AUTO) and {call me}.\n\n{your note}\n\nI'll turn the pump back on before I leave. If {visit day} doesn't work, just reply to this email.\n\n{signature}" },
  { k: 'visit_remind', group: 'Visits', title: 'Pump-off reminder', days: { def: 1, min: 1, max: 13, label: 'days before the visit (fewer than the pump-off request)' },
    note: 'A short reminder after the pump-off request. Not sent when the request already went out this close to the visit.', vars: VISIT_VARS,
    subject: 'Reminder: please turn off your pump {turn off when} (septic visit {visit date})',
    body: "Hi {first name},\n\nA reminder that I'll be there {visit date and time}.\n\n{turn off day}, please turn off the pump to your drain field if you haven't already.\nSwitch the pump's H-O-A switch in the control panel to OFF, or turn off its breaker. This lets water build up in the pump tank so I can test the pump and the field.\n\nUntil I arrive, please go easy on water: shorter showers, and hold laundry and the dishwasher if you can. If the high-water alarm sounds, turn the pump back on (switch to AUTO) and {call me}.\n\n{signature}" },
  { k: 'visit_plain', group: 'Visits', title: '"See you" note', same: 'visit_first',
    note: 'Sent instead of the pump-off request when the pump does not need to be off. Goes the same day the pump-off request would.', vars: VISIT_VARS,
    subject: 'Septic visit {visit date}',
    body: "Hi {first name},\n\n{moved}I'll be at {address} on {visit date and time} for your scheduled septic visit.\n\n{your note}\n\nIf that day doesn't work, just reply to this email.\n\n{signature}" },
  { k: 'visit_moved', group: 'Visits', title: 'Visit moved', when: 'When you change the date of a visit they were already emailed about', vars: VISIT_VARS,
    note: 'The pump paragraph only goes to customers who were asked to turn the pump off.',
    subject: 'Septic visit moved to {visit date}',
    body: "Hi {first name},\n\nMy visit has moved to {visit date and time}.\n\n{pump back on}\n\n{signature}",
    extra: { k: 'pump back on', label: 'Pump paragraph', def: "If you already turned off the pump to your drain field, please turn it back on (switch to AUTO) for now. I'll email you {first email days} days before the new date with when to turn it off." } },
  { k: 'visit_cancel', group: 'Visits', title: 'Visit canceled', when: 'When you cancel a visit they were already emailed about', vars: VISIT_VARS,
    note: 'The pump paragraph only goes to customers who were asked to turn the pump off.',
    subject: 'Septic visit {visit date} canceled',
    body: "Hi {first name},\n\nMy visit on {visit date} is canceled.\n\n{pump back on}\n\nI'll be in touch to set a new date.\n\n{signature}",
    extra: { k: 'pump back on', label: 'Pump paragraph', def: 'If you turned off the pump to your drain field, please turn it back on now (switch the H-O-A switch to AUTO, or turn its breaker back on).' } },
  // ---- invoices to customers (agreement and repair invoices). Their timing follows your agreement, so only the wording and on/off change here.
  { k: 'inv_daily', group: 'Invoices', title: 'Invoice reminder (first week)', when: 'Weekdays, up to 7 reminders, starting the day after the first day late (invoices are due on receipt), while unpaid', vars: INV_VARS,
    note: 'To customers with an unpaid agreement, visit or repair invoice.',
    subject: 'Reminder: your septic invoice ({amount})',
    body: 'Hello {name},\n\nYour invoice of {amount} for the {what} has not been paid yet.\n{after payment}\n\nPay here: {pay link}\n{pay by check}\n\nIf you already paid, or have a question, reply to this email.\n\nOverwatch Septic, LLC' },
  { k: 'inv_15', group: 'Invoices', title: '15-day reminder (agreement)', when: '15 days after billing (the next weekday if that is a weekend), while unpaid', vars: INV_VARS,
    note: 'For agreement and visit invoices. Your agreement sends a notice at 30 days, so this warns them first.',
    subject: 'Your invoice is due on {notice date}',
    body: 'Hello {name},\n\nYour invoice of {amount} for the {what} has not been paid. If it is still unpaid thirty days after billing, on {notice date}, we will send a written notice that your agreement may be terminated, with a copy to your county health department.\n\nPay here: {pay link}\n{pay by check}\n\nIf you already paid, or have a question, reply to this email.\n\nOverwatch Septic, LLC' },
  { k: 'inv_15_repair', group: 'Invoices', title: '15-day reminder (repair)', when: '15 days after billing (the next weekday if that is a weekend), while unpaid', vars: INV_VARS,
    note: 'For repair invoices. No notice goes to the county for repair work.',
    subject: 'Your invoice is past due ({amount})',
    body: 'Hello {name},\n\nYour invoice of {amount} for the {what} has not been paid yet.\n\nPay here: {pay link}\n{pay by check}\n\nIf you already paid, or have a question, reply to this email.\n\nOverwatch Septic, LLC' },
  { k: 'inv_notice', group: 'Invoices', title: 'Weekly reminder after the notice', when: 'Once a week after the notice of intent to terminate, on a weekday, until the end date', vars: INV_VARS.concat(['end date']),
    subject: 'Reminder: agreement ends {end date}',
    body: 'Hello {name},\n\nYour invoice of {amount} for the {what} is still unpaid. Your agreement will end on {end date} unless we receive payment before then.\n\nPay here: {pay link}\n{pay by check}\n\nIf you already paid, or have a question, reply to this email.\n\nOverwatch Septic, LLC' },
  // ---- invoices you make for anyone (Jack and other contacts)
  { k: 'bill_send', group: 'Invoices', title: 'Invoice to a contact', when: 'When you press Send on an invoice', fixed: true, vars: BILL_VARS,
    note: 'The invoice PDF is attached. The pay-online and check lines only show when that way to pay is ticked on the invoice.',
    subject: 'Invoice {invoice number} from Overwatch Septic{job dash}',
    body: 'Hello {name},\n\nAttached is invoice {invoice number} for {amount}{for job}. {due}\n\n{pay online}\n\n{pay by check}\n\nIf you have any questions, reply to this email or call 919-525-1455.\n\nThank you,\n{signature}' },
  { k: 'bill_remind', group: 'Invoices', title: 'Reminder to a contact', days: { def: 15, min: 5, max: 45, label: 'days after the invoice is sent, while unpaid (the next weekday if that is a weekend)', tail: 'after the invoice is sent' }, vars: BILL_VARS,
    note: 'One reminder, with the PDF attached. Each invoice can also turn its reminder off.',
    subject: 'Reminder: invoice {invoice number} ({amount})',
    body: 'Hello {name},\n\nA friendly reminder that invoice {invoice number} for {amount}{job in brackets} {due status}. A copy is attached.\n\n{pay online}\n\n{pay by check}\n\nIf you have any questions, reply to this email or call 919-525-1455.\n\nThank you,\n{signature}' },
  // ---- reports and agreements (these must reach the owner, so they cannot be turned off)
  { k: 'report_owner', group: 'Reports', title: 'Report to the owner', when: 'When the report is released (or by day 25, if payment is still due)', fixed: true, vars: ['name', 'visit date', 'where', 'portal', 'payment due'],
    note: 'For an inspection, the report itself follows this message in the email. The payment line only shows when the report goes out before payment.',
    subject: 'Your septic inspection report, {visit date}',
    body: 'Hello {name},\n\nYour report from the visit on {visit date} is {where}. Please keep a copy for your records. {portal}\n\n{payment due}\n\nOverwatch Septic, LLC' },
  { k: 'agreement_ready', group: 'Reports', title: 'Signed agreement available', when: 'When the agreement fee is paid and cleared', fixed: true, vars: ['name', 'portal link'],
    subject: 'Your signed agreement is available',
    body: 'Hello {name},\n\nYour fully signed Inspection and Maintenance Agreement is now available. Sign in to your customer portal to read and download it:\n\n{portal link}\n\nOverwatch Septic, LLC' }
];
const BY = Object.fromEntries(DEFS.map(d => [d.k, d]));

export async function getEmails(env) {
  const r = await env.DB.prepare("SELECT v FROM settings WHERE k = 'emails'").first();
  let s = {}; try { s = r ? JSON.parse(r.v) : {}; } catch (e) {}
  return s && typeof s === 'object' ? s : {};
}
// one email's settings, saved over the original
export function cfg(saved, k) {
  const d = BY[k], s = (saved && saved[k]) || {};
  const o = { on: d.fixed ? true : s.on !== false, subject: s.subject || d.subject, body: s.body || d.body, extra: d.extra ? (s.extra || d.extra.def) : '' };
  if (d.days) o.days = Number.isInteger(s.days) ? s.days : d.days.def;
  if (d.same) o.days = cfg(saved, d.same).days;
  return o;
}
// the timing in use: the reminder always goes after (closer to the visit than) the first email
export function timing(saved) {
  const first = cfg(saved, 'visit_first').days, remind = Math.min(cfg(saved, 'visit_remind').days, first - 1);
  return { first, remind: Math.max(1, remind) };
}

// fill the blanks; a blank line left by an empty blank is dropped
export function fill(text, vars) {
  return String(text || '').replace(/\{([a-z ]+)\}/g, (m, k) => Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : m)
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function render(saved, k, vars) {
  const c = cfg(saved, k); if (!c.on) return null;
  const v = { ...vars }; if (BY[k].extra) v[BY[k].extra.k] = vars.pump_off ? fill(c.extra, v) : '';
  delete v.pump_off;
  return { subject: fill(c.subject, v).replace(/\s+/g, ' '), text: fill(c.body, v) };
}

const days = n => n + (n === 1 ? ' day' : ' days');
// what the admin page shows: each email, its timing and wording, and whether you changed it
export async function listEmails(env) {
  const saved = await getEmails(env), t = timing(saved);
  return { ok: true, emails: DEFS.map(d => { const c = cfg(saved, d.k); return { k: d.k, group: d.group, title: d.title, note: d.note || '', when: d.days ? days(d.k === 'visit_remind' ? t.remind : c.days) + ' ' + (d.days.tail || 'before the visit') : d.same ? days(t.first) + ' before, when the pump stays on' : d.when, fixed: !!d.fixed, days: d.days || null, vars: d.vars, on: c.on, days_now: d.days ? c.days : null, subject: c.subject, body: c.body, extra: d.extra ? { label: d.extra.label, text: c.extra, def: d.extra.def } : null, orig: { subject: d.subject, body: d.body }, edited: !!(saved[d.k] && (saved[d.k].subject || saved[d.k].body || saved[d.k].extra || saved[d.k].days != null)) }; }) };
}
export async function saveEmail(env, who, b) {
  const d = BY[String(b.k || '')]; if (!d) return { error: 'Not found.', status: 404 };
  const saved = await getEmails(env);
  if (b.reset) delete saved[d.k];
  else {
    const o = { on: d.fixed ? true : b.on !== false };
    const subject = clean(b.subject, 200), body = String(b.body == null ? '' : b.body).replace(/\r/g, '').slice(0, 4000);
    if (!subject || !body.trim()) return { error: 'The subject and the message both need some words.' };
    const bad = (subject + body + (b.extra || '')).match(/\{([^}]*)\}/g)?.filter(x => !d.vars.concat(d.extra ? [d.extra.k] : []).includes(x.slice(1, -1)));
    if (bad && bad.length) return { error: `${bad[0]} is not a blank this email can fill. Tap one of the blue blanks to add it.` };
    if (subject !== d.subject) o.subject = subject; if (body !== d.body) o.body = body;
    if (d.extra) { const x = clean(b.extra, 600); if (x && x !== d.extra.def) o.extra = x; }
    if (d.days) {
      const n = Number(b.days);
      if (!Number.isInteger(n) || n < d.days.min || n > d.days.max) return { error: `Choose ${d.days.min} to ${d.days.max} days.` };
      if (d.k === 'visit_remind' && n >= cfg(saved, 'visit_first').days) return { error: `The reminder has to go after the pump-off request, so fewer than ${cfg(saved, 'visit_first').days} days before the visit.` };
      if (d.k === 'visit_first' && n <= cfg(saved, 'visit_remind').days) return { error: `The pump-off request has to go before the reminder (${cfg(saved, 'visit_remind').days} days before). Change the reminder first.` };
      if (n !== d.days.def) o.days = n;
    }
    saved[d.k] = o;
  }
  await env.DB.prepare("INSERT INTO settings (k, v) VALUES ('emails', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(saved)).run();
  await env.DB.prepare('INSERT INTO audit (at, who, action, target, detail) VALUES (?, ?, ?, ?, ?)').bind(new Date().toISOString(), who, b.reset ? 'email-reset' : 'email-saved', d.k, d.title).run();
  return { ok: true, ...(await listEmails(env)) };
}

// sample blanks for a preview or test of the invoice and report emails, using a real customer's name when there is one
export function sampleVars(k, c, env, origin) {
  const name = (c && c.name) || 'Ann Home', link = origin + '/pay/sample';
  if (k.startsWith('inv_')) return { name, amount: '$250.00', what: 'inspection visit on Dec 3, 2026', 'pay link': link, 'pay by check': 'Or mail a check payable to Overwatch Septic, LLC to 374 Hubert Herndon Rd, Chapel Hill, NC 27516. Please write INV-00112 on the check.', 'invoice number': 'INV-00112', 'notice date': 'January 2, 2027', 'after payment': 'Your visit report is available after payment clears.', 'end date': 'January 17, 2027' };
  if (k.startsWith('bill_')) return { name: 'Jack', 'invoice number': 'INV-00101', amount: '$2,500.00', 'for job': ' for Williams Bros. Trucking, New Hill', 'job in brackets': ' (Williams Bros. Trucking, New Hill)', 'job dash': ' – Williams Bros. Trucking, New Hill', due: 'It is due January 2, 2027.', 'due status': 'is due January 2, 2027', 'pay online': 'Pay online: ' + link, 'pay by check': 'Or mail a check payable to Overwatch Septic, LLC, with the invoice number.', signature: 'Joshua Klein\nOverwatch Septic, LLC | Septic O&M\nJoshua@OverwatchSeptic.com | 919-525-1455\nhttps://overwatchseptic.com/' };
  if (k === 'report_owner') return { name, 'visit date': '2026-12-03', where: 'below', portal: 'You can also sign in to your customer portal: ' + origin + '/login/', 'payment due': '' };
  return { name, 'portal link': origin + '/login/' };
}
// an email's text as HTML paragraphs, with a "Pay online: link" line shown as a button
export function textHtml(text) {
  const e = x => String(x).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  return String(text).split(/\n{2,}/).map(p => { const m = /^Pay online: (https?:\/\/\S+)$/.exec(p.trim()); return m ? `<p><a href="${e(m[1])}" style="display:inline-block;background:#a8741f;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:6px">Pay online</a></p>` : `<p>${e(p).replace(/\n/g, '<br>')}</p>`; }).join('');
}
