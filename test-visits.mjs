// Scheduled visits: the pump-off email two days before, the reminder, short notice, moves, cancels, and done on save.
import { DatabaseSync } from 'node:sqlite';
import { runDaily, etDate, addDays } from "./worker/billing.js";
import worker from './worker/index.js';
const sql = new DatabaseSync(':memory:');
const mk = (q, args = []) => ({ bind: (...a) => mk(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => { const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; } });
const DB = { prepare: q => mk(q), batch: async st => { for (const s of st) await s.run(); return []; } };
const store = new Map();
const FILES = { put: async (k, v) => store.set(k, v), get: async k => store.has(k) ? { arrayBuffer: async () => store.get(k) } : null, delete: async k => store.delete(k) };
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const mkTok = async (email, aud = 'AUD') => { const h = b({ alg: 'RS256', kid: 'k1' }), p = b({ iss: 'https://t.cloudflareaccess.com', aud: [aud], exp: Math.floor(Date.now() / 1000) + 600, email }); return `${h}.${p}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p))).toString('base64url')}`; };
const sent = [];
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('resend')) { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({}) }; }
  if (u.includes('turnstile')) return { ok: true, json: async () => ({ success: true }) };
  return { ok: true, json: async () => ({ keys: [jwk] }) };
};
const O = 'https://overwatchseptic.com';
const env = { OPERATOR_NAME: 'Joshua Klein', OPERATOR_CERT: 'SS-1019571', DB, FILES, ASSETS: { fetch: async r => { const p = new URL(r.url).pathname; return p === '/c/index.html' ? new Response(null, { status: 307, headers: { location: '/c/' } }) : new Response('A:' + p); } }, ACCESS_TEAM_DOMAIN: 't.cloudflareaccess.com', ACCESS_AUD: 'AUD', ADMIN_EMAILS: 'joshua@overwatchseptic.com', ALLOWED_ORIGINS: O, TURNSTILE_SECRET: 's', RESEND_API_KEY: 'k', MAIL_TO: 'joshua@overwatchseptic.com', MAIL_FROM: 'O <joshua@overwatchseptic.com>' };
const call = (path, o = {}) => worker.fetch(new Request(O + path, o), env);
const tok = await mkTok('Joshua@overwatchseptic.com');
const adm = (path, body, extra = {}) => call(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'cf-access-jwt-assertion': tok, origin: O, 'content-type': 'application/json', ...extra }, body: body === undefined ? undefined : (body instanceof ArrayBuffer ? body : JSON.stringify(body)) });
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? 'PASS' : 'FAIL', m); };
const J = async r => r.json();


const at = d => new Date(d + 'T12:30:00Z'); // the morning run (7:30 AM in New York)
const today = etDate(new Date());
const mkc = async (name, email) => { const r = await J(await adm('/admin/api/customer', { name, email, phone: '9195550100', address: '7 Oak Ln, Pittsboro, NC', county: 'Chatham', sys_type: 'V', permit: 'P9' })); return r.id || (await J(await adm('/admin/api/customers'))).customers.find(c => c.name === name).id; };
const ann = await mkc('Ann Home', 'ann@example.com');
const toAnn = () => sent.filter(m => m.to[0] === 'ann@example.com');
// five days out: nothing yet
const day = addDays(today, 5);
let r = await J(await adm('/admin/api/visit', { customer_id: ann, day, slot: 'morning', pump_off: true, note: 'Please unlock the side gate.' }));
ok(r.ok && !r.sent && toAnn().length === 0 && /^Pump-off email sends /.test(r.visit.plan), 'five days out: nothing sent yet, the plan says when');
await runDaily(env, at(addDays(today, 2)));
ok(toAnn().length === 0, 'three days before: still nothing');
await runDaily(env, at(addDays(today, 3)));
let m = toAnn().at(-1);
ok(toAnn().length === 1 && /please turn off your pump tomorrow/.test(m.subject) && /Tomorrow \(\w+day\), please turn off the pump to your drain field/.test(m.text) && /H-O-A switch/.test(m.text) && /in the morning/.test(m.text) && /side gate/.test(m.text) && /high-water alarm/.test(m.text), 'two days before: the pump-off email, with how-to, the alarm warning and your note');
ok(sent.some(x => /^\[Copy\] Septic visit/.test(x.subject)), 'you get a copy');
await runDaily(env, at(addDays(today, 3)));
ok(toAnn().length === 1, 'the morning run twice in a day sends it once');
await runDaily(env, at(addDays(today, 4)));
ok(toAnn().length === 2 && /^Reminder: please turn off your pump today/.test(toAnn().at(-1).subject), 'the day before: the reminder');
await runDaily(env, at(day));
ok(toAnn().length === 2, 'the day of the visit: nothing more');
// short notice: tomorrow
const bo = await mkc('Bo Short', 'bo@example.com');
r = await J(await adm('/admin/api/visit', { customer_id: bo, day: addDays(today, 1), pump_off: true }));
const toBo = () => sent.filter(m => m.to[0] === 'bo@example.com');
ok(r.ok && r.sent === 'first' && /please turn off your pump today/.test(toBo().at(-1).subject) && /Today, please turn off the pump/.test(toBo().at(-1).text), 'scheduled for tomorrow: the email goes at once and says today');
await runDaily(env, at(today));
ok(toBo().length === 1, 'and no separate reminder');
ok((await adm('/admin/api/visit', { customer_id: bo, day: addDays(today, 1) })).status === 400, 'one visit a day per customer');
ok((await adm('/admin/api/visit', { customer_id: bo, day: addDays(today, -1) })).status === 400, 'a past date is refused');
// moved after the email went: a "moved" note, then the emails again for the new date
const cy = await mkc('Cy Move', 'cy@example.com'), toCy = () => sent.filter(m => m.to[0] === 'cy@example.com');
r = await J(await adm('/admin/api/visit', { customer_id: cy, day: addDays(today, 2), pump_off: true }));
ok(r.sent === 'first' && toCy().length === 1, 'two days out: the first email goes at once');
const rv2 = await J(await adm('/admin/api/visit-change', { id: r.id, day: addDays(today, 9) }));
ok(rv2.ok && rv2.sent === 'moved' && /moved to/.test(toCy().at(-1).subject) && /turn it back on/.test(toCy().at(-1).text), 'moved a week: a short note to turn the pump back on for now');
await runDaily(env, at(addDays(today, 7)));
ok(/please turn off your pump tomorrow/.test(toCy().at(-1).subject) && toCy().length === 3, 'two days before the new date: the pump-off email again');
const rv3 = await J(await adm('/admin/api/visit-cancel', { id: r.id }));
ok(rv3.ok && rv3.sent === 'canceled' && /canceled/.test(toCy().at(-1).subject) && /turn it back on now/.test(toCy().at(-1).text), 'canceled after the email: told to turn the pump back on');
ok((await J(await adm('/admin/api/visit-cancel', { id: r.id }))).ok && toCy().length === 4, 'canceling twice sends nothing more');
// no pump-off: a plain "see you" email
const di = await mkc('Di Plain', 'di@example.com');
r = await J(await adm('/admin/api/visit', { customer_id: di, day: addDays(today, 2), pump_off: false }));
const dm = sent.filter(m => m.to[0] === 'di@example.com').at(-1);
ok(r.sent === 'first' && /^Septic visit /.test(dm.subject) && !/pump/i.test(dm.text), 'without the pump box: a plain visit email');
// a customer with no email: scheduled, nothing sent, and the admin is told
const ed = await mkc('Ed NoMail', 'ed@example.com'); await DB.prepare("UPDATE customers SET email = '' WHERE id = ?").bind(ed).run();
r = await J(await adm('/admin/api/visit', { customer_id: ed, day: addDays(today, 1) }));
ok(r.ok && r.noEmail && !r.sent, 'no email address: scheduled, nothing sent, and it says so');
// the list, and an inspection on the day completes the visit
let L = await J(await adm('/admin/api/visits?customer_id=' + bo));
ok(L.visits.length === 1 && L.visits[0].status === 'scheduled' && /sent/.test(L.visits[0].plan), 'the customer page lists the visit and what was sent');
const sv = await J(await adm('/admin/api/inspection', { customer_id: bo, visit_date: addDays(today, 1), data: {}, system: {} }));
L = await J(await adm('/admin/api/visits?customer_id=' + bo));
ok(sv.ok && L.visits[0].status === 'done', 'saving the inspection that day marks the visit done');
// Admin > Emails: wording and timing you change are what customers get
env.MAIL_TO = 'joshua@overwatchseptic.com';
let E = await J(await adm('/admin/api/emails'));
const first0 = E.emails.find(x => x.k === 'visit_first');
ok(E.ok && E.emails.filter(x => x.group === 'Visits').length === 5 && first0.days_now === 2 && !first0.edited, 'the emails page lists the visit emails with their timing');
let sv2 = await J(await adm('/admin/api/emails', { k: 'visit_remind', on: true, days: 3, subject: 'x', body: 'y' }));
ok(!sv2.ok && /after the pump-off request/.test(sv2.error), 'the reminder cannot go before the first email');
sv2 = await J(await adm('/admin/api/emails', { k: 'visit_first', on: true, days: 4, subject: 'Visit {visit date}: pump off {turn off when}', body: 'Hey {first name}, see you {visit date and time}. {turn off day}, pump off please. {bogus}' }));
ok(!sv2.ok && /\{bogus\} is not a blank/.test(sv2.error), 'an unknown blank is refused');
sv2 = await J(await adm('/admin/api/emails', { k: 'visit_first', on: true, days: 4, subject: 'Visit {visit date}: pump off {turn off when}', body: 'Hey {first name}, see you {visit date and time}.\n\n{turn off day}, pump off please.\n\n{your note}\n\n{signature}' }));
ok(sv2.ok && sv2.emails.find(x => x.k === 'visit_first').edited, 'new wording and 4 days are saved');
const pv = await J(await adm('/admin/api/email-preview', { k: 'visit_first', days: 4, subject: 'Visit {visit date}', body: 'Hey {first name}.' }));
ok(pv.ok && /^Visit \w{3}, \w{3} \d+$/.test(pv.subject) && /^Hey \w+\.$/.test(pv.text), 'preview fills in the blanks');
sent.length = 0; const tst = await J(await adm('/admin/api/email-test', { k: 'visit_first', days: 4, subject: 'Visit {visit date}', body: 'Hey {first name}.' }));
ok(tst.ok && sent.length === 1 && sent[0].to[0] === 'joshua@overwatchseptic.com' && /^\[Test\]/.test(sent[0].subject), 'a test goes only to you');
const cy4 = await mkc('Cy Four', 'cy4@example.com'); const toCy4 = () => sent.filter(m => m.to[0] === 'cy4@example.com');
r = await J(await adm('/admin/api/visit', { customer_id: cy4, day: addDays(today, 6), slot: 'afternoon', pump_off: true }));
await runDaily(env, at(addDays(today, 2)));
ok(toCy4().length === 1 && /^Visit .*: pump off on /.test(toCy4()[0].subject) && /^Hey Cy, see you .* in the afternoon\./.test(toCy4()[0].text) && /On \w+day, \w+ \d+, pump off please/.test(toCy4()[0].text), 'four days before: the new wording goes, and says which day to turn it off');
await J(await adm('/admin/api/emails', { k: 'visit_remind', on: false, days: 1, subject: E.emails.find(x => x.k === 'visit_remind').subject, body: E.emails.find(x => x.k === 'visit_remind').body }));
await runDaily(env, at(addDays(today, 5)));
ok(toCy4().length === 1, 'a turned-off reminder is not sent');
sv2 = await J(await adm('/admin/api/emails', { k: 'visit_first', reset: true }));
ok(sv2.ok && sv2.emails.find(x => x.k === 'visit_first').days_now === 2 && !sv2.emails.find(x => x.k === 'visit_first').edited, 'back to original restores the wording and timing');
// invoice and report emails: wording you save is what goes out; ones that must reach the owner cannot be turned off
E = await J(await adm('/admin/api/emails'));
const ro = E.emails.find(x => x.k === 'report_owner');
ok(E.emails.length === 13 && ro.fixed && E.emails.find(x => x.k === 'bill_remind').days_now === 15, 'the invoice and report emails are listed; the owner report is always on');
sv2 = await J(await adm('/admin/api/emails', { k: 'report_owner', on: false, subject: 'Your report for {visit date}', body: 'Hi {name}, here is your report from {visit date}.\n\n{payment due}\n\nThanks, Josh' }));
ok(sv2.ok && sv2.emails.find(x => x.k === 'report_owner').on === true, 'the owner report cannot be turned off');
const pv2 = await J(await adm('/admin/api/email-preview', { k: 'bill_remind', days: 20, subject: 'Reminder: {invoice number}', body: 'Hi {name}, {invoice number} {due status}.\n\n{pay online}' }));
ok(pv2.ok && /^Reminder: INV-/.test(pv2.subject) && /Pay online: https:/.test(pv2.text), 'invoice email preview uses sample details');
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
