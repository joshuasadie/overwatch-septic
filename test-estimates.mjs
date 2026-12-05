// Estimates: pricing, private cost/markup, send, portal accept/decline/question, repair invoice.
import { DatabaseSync } from 'node:sqlite';
import { runDaily } from "./worker/billing.js";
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
const mkC = async (name, email) => (await J(await adm('/admin/api/customer', { name, email, address: '1 Main St, Moncure, NC', county: 'Chatham', sys_type: 'Vd' }))).id;
const ann = await mkC('Ann Smith', 'ann@home.com'), bob = await mkC('Bob Jones', 'bob@home.com');
let d = await J(await adm('/admin/api/customer/' + ann));
ok(d.est_defaults.rate === 150 && !d.est_defaults.under_contract && d.est_defaults.markup === 30, 'no agreement: labor defaults to $150/hr, 30% markup');
sql.prepare("INSERT INTO contracts (id, customer_id, created_at, status, terms, text_hash, owner_token, expires_at) VALUES ('c1', ?, '2026-10-01', 'complete', '{}', 'h', 't', '2027-01-01')").run(bob);
ok((await J(await adm('/admin/api/customer/' + bob))).est_defaults.rate === 125, 'signed agreement: labor defaults to $125/hr');
const annC = d.people[0].id;
let k = await J(await adm('/admin/api/case', { customer_id: ann, contact_id: annC, title: 'Lids and pump block' }));
const lines = [{ type: 'part', desc: 'Riser lid', qty: 3, cost: 45, markup: 30 }, { type: 'labor', desc: 'Replace lids, pack soil', qty: 2.5, rate: 150 }, { type: 'other', desc: 'Trip charge', qty: 1, unit: 40 }, { type: 'free', desc: 'Reset zone valve' }];
ok((await adm('/admin/api/estimate', { customer_id: ann, title: '', lines })).status === 400, 'an estimate needs a title');
ok((await adm('/admin/api/estimate', { customer_id: ann, title: 'X', lines: [] })).status === 400, 'an estimate needs a line');
ok((await adm('/admin/api/estimate', { customer_id: ann, title: 'X', case_id: (await J(await adm('/admin/api/case', { customer_id: bob, contact_id: (await J(await adm('/admin/api/customer/' + bob))).people[0].id, title: 'b' }))).id, lines })).status === 400, "can't link another account's case");
let j = await J(await adm('/admin/api/estimate', { customer_id: ann, contact_id: annC, case_id: k.id, title: 'Lid replacement', valid_until: '2099-12-31', notes: 'Approval needed.', lines }));
ok(j.ok && j.no === 'EST-00101', 'first estimate is EST-00101'); const e1 = j.id;
let e = (await J(await adm('/admin/api/estimate/' + e1))).estimate;
ok(e.lines[0].unit === 58.5 && e.lines[0].amount === 175.5 && e.lines[1].amount === 375 && e.lines[3].amount === 0, 'parts price = cost + markup; labor = hours × rate; no-charge line is $0');
ok(e.subtotal === 590.5 && e.tax === 0 && e.total === 590.5, 'subtotal and total, tax off by default');
await adm('/admin/api/estimate', { id: e1, title: 'Lid replacement', valid_until: '2099-12-31', lines, tax_on: true, tax_rate: 7 });
e = (await J(await adm('/admin/api/estimate/' + e1))).estimate; ok(e.tax === 12.29 && e.total === 602.79, 'tax applies to parts only');
await adm('/admin/api/estimate', { id: e1, title: 'Lid replacement', valid_until: '2099-12-31', lines, notes: 'Approval needed.' });
j = await J(await adm('/admin/api/estimate', { customer_id: ann, title: 'Second', lines })); ok(j.no === 'EST-00102', 'numbers count up');
await adm('/admin/api/estimate-void', { id: j.id });
const signIn = async email => { sent.length = 0; await call('/login/api/request', { method: 'POST', headers: { origin: O, 'content-type': 'application/json', 'cf-connecting-ip': '3.3.3.' + email.length }, body: JSON.stringify({ email, token: 't' }) }); const t = sent[0].text.match(/verify\?t=([A-Za-z0-9_-]+)/)[1]; const r = await call('/login/verify', { method: 'POST', headers: { origin: O, 'content-type': 'application/x-www-form-urlencoded' }, body: 't=' + t }); const ck = r.headers.get('set-cookie').split(';')[0]; return (p, o = {}) => call(p, { ...o, headers: { cookie: ck, origin: O, 'content-type': 'application/json' } }); };
const annP = await signIn('ann@home.com'), bobP = await signIn('bob@home.com');
const post = (P, p, body) => P(p, { method: 'POST', body: JSON.stringify(body) });
ok((await J(await annP('/portal/api/estimates'))).estimates.length === 0, 'drafts and void estimates are hidden from the customer');
sent.length = 0; j = await J(await adm('/admin/api/estimate-send', { id: e1 }));
ok(j.ok && sent.some(m => m.to.includes('ann@home.com') && /Estimate EST-00101/.test(m.subject) && /\$590\.50/.test(m.text) && /\/login\//.test(m.text)) && sent.some(m => /^\[Copy\] Estimate EST-00101/.test(m.subject)), 'send emails the customer a portal link, and you a copy');
let pe = await J(await annP('/portal/api/estimates')); const raw = JSON.stringify(pe);
ok(pe.estimates.length === 1 && pe.estimates[0].total === 590.5 && pe.estimates[0].status === 'sent', 'the customer sees the sent estimate');
ok(!/"cost"|"markup"|"rate"|[:,\[]45(\.0+)?[,}\]]/.test(raw), 'cost and markup never reach the portal');
ok((await J(await bobP('/portal/api/estimates'))).estimates.length === 0 && (await post(bobP, '/portal/api/estimate-accept', { id: e1, name: 'Bob Jones' })).status === 404, "another customer can't see or accept it");
ok((await adm('/admin/api/estimate-invoice', { id: e1 })).status === 409, 'only an accepted estimate can be invoiced');
sent.length = 0; j = await J(await post(annP, '/portal/api/estimate-question', { id: e1, body: 'Do the lids come in green?' }));
ok(j.ok && (await J(await adm('/admin/api/case/' + k.id))).case.comments.some(c => c.visibility === 'public' && /About EST-00101: Do the lids/.test(c.body)), 'a question lands on the linked case as a public comment');
ok((await post(annP, '/portal/api/estimate-accept', { id: e1, name: '' })).status === 400, 'accepting needs a typed name');
sent.length = 0; j = await J(await post(annP, '/portal/api/estimate-accept', { id: e1, name: 'Ann Smith' }));
e = (await J(await adm('/admin/api/estimate/' + e1))).estimate;
ok(j.ok && e.status === 'accepted' && e.accepted_name === 'Ann Smith' && e.accepted_at && sent.some(m => /\[EST-00101\] Accepted by Ann Smith/.test(m.subject)), 'accept records name and time and emails you');
ok((await post(annP, '/portal/api/estimate-decline', { id: e1 })).status === 409, "an accepted estimate can't be declined");
ok((await adm('/admin/api/estimate', { id: e1, title: 'Changed', lines })).status === 409, "an accepted estimate can't be edited");
sent.length = 0; j = await J(await adm('/admin/api/estimate-invoice', { id: e1 }));
const inv = sql.prepare("SELECT * FROM invoices WHERE kind = 'repair'").get();
ok(j.ok && inv && inv.amount_cents === 59050 && sent.some(m => /repair work/.test(m.subject) && /EST-00101/.test(m.text)), 'create invoice makes a repair invoice for the total and emails it');
ok((await adm('/admin/api/estimate-invoice', { id: e1 })).status === 409, "can't invoice twice");
ok((await J(await annP('/portal/api/me'))).invoices.some(i => i.kind === 'repair' && i.est_no === 'EST-00101'), 'the portal shows the repair invoice with its estimate number');
ok((await J(await adm('/admin/api/invoices'))).invoices.some(i => i.kind === 'repair' && i.est_no === 'EST-00101'), 'admin invoice list shows the estimate number');
// unpaid repair: reminders but never a termination notice
const day = n => new Date(new Date(inv.created_date + 'T17:00:00Z').getTime() + n * 864e5);
const wd = n => { while ([0, 6].includes(day(n).getUTCDay())) n++; return n; }; // reminders go on weekdays only
sent.length = 0; await runDaily(env, day(wd(2))); ok(sent.some(m => /Reminder/.test(m.subject) && !/agreement/i.test(m.text) && !/report/i.test(m.text)), 'repair reminder has no agreement or report wording');
sent.length = 0; await runDaily(env, day(wd(16))); ok(sent.some(m => /past due/.test(m.subject) && !/terminat/i.test(m.text)), 'day 15 notice has no termination wording');
sent.length = 0; await runDaily(env, day(31)); const i2 = sql.prepare('SELECT notice_state FROM invoices WHERE id = ?').get(inv.id);
ok(i2.notice_state === 'alerted' && sent.some(m => /Repair invoice unpaid 30 days/.test(m.subject)) && !sent.some(m => /terminat/i.test(m.subject + m.text)), 'day 30 alerts you; no termination notice is drafted');
await adm('/admin/api/invoice-paid', { id: inv.id }); await adm('/admin/api/invoice-release', { id: inv.id });
ok(sql.prepare('SELECT released_at FROM invoices WHERE id = ?').get(inv.id).released_at !== '' && sql.prepare('SELECT COUNT(*) AS n FROM report_state WHERE report_id != \'a7c3e9d1f2b4a6c8e0d2\'').get().n === 0, 'releasing a repair invoice touches no report');
// decline
j = await J(await adm('/admin/api/estimate', { customer_id: ann, title: 'Pump block', lines }));
await adm('/admin/api/estimate-send', { id: j.id }); sent.length = 0;
ok((await J(await post(annP, '/portal/api/estimate-decline', { id: j.id, reason: 'Doing it myself' }))).ok && sent.some(m => /Declined/.test(m.subject) && /Doing it myself/.test(m.text)), 'decline records a reason and emails you');
j = await J(await adm('/admin/api/estimate', { customer_id: ann, title: 'Old', valid_until: '2020-01-01', lines })); await adm('/admin/api/estimate-send', { id: j.id });
ok((await post(annP, '/portal/api/estimate-accept', { id: j.id, name: 'Ann Smith' })).status === 409, "an expired estimate can't be accepted");
j = await J(await adm('/admin/api/estimate', { customer_id: ann, title: 'Q', lines })); await adm('/admin/api/estimate-send', { id: j.id });
ok((await J(await post(annP, '/portal/api/estimate-question', { id: j.id, body: 'How long?' }))).ok && (await J(await adm('/admin/api/estimate/' + j.id))).estimate.case_no, 'a question on an unlinked estimate opens a case and links it');
// pending: a blank cost or hours is left out of the total and shown as Pending
j = await J(await adm('/admin/api/estimate', { customer_id: ann, title: 'Pend', lines: [{ type: 'part', desc: 'Lid', qty: 2, cost: 45, markup: 30 }, { type: 'part', desc: 'Control part', qty: 1, cost: '', markup: 30 }, { type: 'labor', desc: 'Fill soil', qty: '', rate: 150 }] }));
e = (await J(await adm('/admin/api/estimate/' + j.id))).estimate;
ok(e.total === 117 && e.pending === 2 && e.lines[1].pending && e.lines[1].cost === '' && e.lines[2].qty === '' && e.lines[2].pending, 'blank cost or hours is pending and left out of the total');
sent.length = 0; await adm('/admin/api/estimate-send', { id: j.id }); ok(sent.some(m => /plus 2 items still to be priced/.test(m.text)), 'the email says items are still to be priced');
pe = (await J(await annP('/portal/api/estimates'))).estimates.find(x => x.id === j.id); ok(pe.pending === 2 && pe.view === 'summary' && pe.lines.length === 0 && pe.summary.pending.length === 2 && pe.summary.parts === 117 && !('scope' in pe), 'summary by default: the portal gets totals and pending names, no line items');
await adm('/admin/api/estimate', { id: j.id, title: 'Pend', view: 'itemized', lines: [{ type: 'part', desc: 'Lid', qty: 2, cost: 45, markup: 30 }, { type: 'part', desc: 'Control part', qty: 1, cost: '', markup: 30 }, { type: 'labor', desc: 'Fill soil', qty: '', rate: 150 }] });
pe = (await J(await annP('/portal/api/estimates'))).estimates.find(x => x.id === j.id); ok(pe.view === 'itemized' && pe.lines[1].pending && !('cost' in pe.lines[1]) && !('markup' in pe.lines[0]), 'itemized: the portal gets lines with prices, still without cost or markup');
// summary math
j = await J(await adm('/admin/api/estimate', { customer_id: ann, title: 'Sum', scope: 'Replace lids\n\n  Pack soil  ', lines: [{ type: 'part', desc: 'Lid', qty: 4, cost: 45, markup: 30 }, { type: 'labor', desc: 'Install lids', qty: 1, rate: 125 }, { type: 'labor', desc: 'Pack soil', qty: 1.5, rate: 125 }, { type: 'other', desc: 'Trip', qty: 1, unit: 40 }, { type: 'free', desc: 'Valve reset' }, { type: 'labor', desc: 'Find valves', qty: '', rate: 125 }] }));
e = (await J(await adm('/admin/api/estimate/' + j.id))).estimate;
ok(e.view === 'summary' && e.summary.labor_hours === 2.5 && e.summary.labor_rate === 125 && e.summary.labor === 312.5 && e.summary.parts === 234 && e.summary.other === 40 && e.summary.free[0] === 'Valve reset' && e.summary.pending[0] === 'Find valves' && e.summary.scope.join('|') === 'Replace lids|Pack soil', 'summary: hours and labor total, parts total, other, no-charge and pending by name, your scope lines');
await adm('/admin/api/estimate', { id: j.id, title: 'Sum', scope: '', lines: [{ type: 'labor', desc: 'Install lids', qty: 1, rate: 125 }, { type: 'labor', desc: 'Pack soil', qty: 1, rate: 150 }] });
e = (await J(await adm('/admin/api/estimate/' + j.id))).estimate; ok(e.summary.scope.join('|') === 'Install lids|Pack soil' && e.summary.labor_rate === null && e.summary.labor_hours === 2, 'blank scope falls back to the labor lines; mixed rates show hours without one rate');

console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
