// Time tracking: entries from the phone (saved twice is one entry), helpers, rates, and labor onto a draft invoice.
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
let fail = 0, r2; const ok = (c, m) => { if (!c) fail++; console.log(c ? 'PASS' : 'FAIL', m); };
const J = async r => r.json();

// a customer and a helper
const cust = await J(await adm('/admin/api/customer', { name: 'Tess Time', email: 'tess@example.com', phone: '9195550100', address: '5 Field Rd, Pittsboro, NC', county: 'Chatham', sys_type: 'V', permit: 'P9' }));
const cid = cust.id || (await J(await adm('/admin/api/customers'))).customers.find(c => c.name === 'Tess Time').id;
ok(!!cid, 'a customer to log time for');
const kinds = (await J(await adm('/admin/api/contacts'))).kinds;
ok(kinds[0] === 'Helper', 'Helper is a contact type');
const hk = await J(await adm('/admin/api/contact', { name: 'Mike Rowe', kind: 'Helper', phone: '9195550111' }));
const hid = hk.id || (await J(await adm('/admin/api/contacts'))).contacts.find(c => c.name === 'Mike Rowe').id;
ok(!!hid, 'a helper in contacts');
// rates
let R = await J(await adm('/admin/api/rates'));
ok(R.rates.me === 125 && R.rates.helper === null, 'your rate starts at $125; the helper rate is not set');
ok((await adm('/admin/api/rates', { me: 'abc' })).status === 400, 'a rate that is not a number is refused');
R = await J(await adm('/admin/api/rates', { me: '130', helper: '', by: { [hid]: '$75' } }));
ok(R.ok && R.rates.me === 130 && R.rates.helper === null && R.rates.by[hid] === 75, 'rates are saved, a helper can have their own');
// entries, as the outbox sends them (twice)
const e1 = { id: 'aaaa1111bbbb2222', who: 'me', customer_id: cid, day: '2026-12-01', start: '09:14', end: '10:26', minutes: 72, note: 'Set pump block', billable: true };
const s1 = await J(await adm('/admin/api/time', e1)), s1b = await J(await adm('/admin/api/time', { ...e1, note: 'Set pump block, checked float' }));
const e2 = { id: 'aaaa1111bbbb3333', who: hid, customer_id: cid, day: '2026-12-01', start: '09:30', end: '10:26', minutes: 56, note: 'Helped set block', billable: true };
await adm('/admin/api/time', e2);
await adm('/admin/api/time', { id: 'aaaa1111bbbb4444', who: 'me', customer_id: '', day: '2026-11-30', minutes: 48, note: 'Paperwork', billable: true });
let T = await J(await adm('/admin/api/time?from=2026-11-30&to=2026-12-06'));
ok(s1.ok && s1b.ok && T.entries.length === 3, 'an entry saved twice is one entry');
const g1 = T.entries.find(e => e.id === e1.id), g2 = T.entries.find(e => e.id === e2.id), g3 = T.entries.find(e => e.id === 'aaaa1111bbbb4444');
ok(g1.note === 'Set pump block, checked float' && g1.customer_name === 'Tess Time' && g2.helper_name === 'Mike Rowe', 'the later save wins; names come back');
ok(g3.billable === 0, 'time with no customer is never billable');
ok(T.helpers.some(h => h.name === 'Mike Rowe') && T.rates.by[hid] === 75, 'the list carries helpers and rates');
ok((await adm('/admin/api/time', { ...e1, id: 'bad id!' })).status === 400 && (await adm('/admin/api/time', { ...e1, id: 'aaaa1111bbbb5555', minutes: 0 })).status === 400 && (await adm('/admin/api/time', { ...e1, id: 'aaaa1111bbbb6666', who: 'ffffffffffffffffffff' })).status === 400, 'bad ids, zero minutes and unknown helpers are refused');
// bill: no rate for the helper is left off; with a rate, both
let B = await J(await adm('/admin/api/time-bill', { customer_id: cid, ids: [e1.id, e2.id], rates: { me: 130 } }));
ok(B.ok && B.billed === 1 && B.left === 1 && /^INV-/.test(B.no), 'billing with no helper rate bills only your time');
let L2 = await J(await adm('/admin/api/bills')), bl = L2.bills.find(x => x.id === B.id);
ok(bl && bl.state === 'draft' && bl.customer_id === cid && bl.bill_email === 'tess@example.com' && bl.lines.length === 1 && bl.total_cents === 15600 && /1\.2 h at \$130\/h/.test(bl.lines[0].desc), 'a draft invoice with a labor line: 1.2 h at $130 = $156');
const B2 = await J(await adm('/admin/api/time-bill', { customer_id: cid, ids: [e1.id, e2.id], rates: { me: 130, [hid]: 75 } }));
L2 = await J(await adm('/admin/api/bills')); const bl2 = L2.bills.find(x => x.id === B2.id);
ok(B2.ok && B2.billed === 1 && bl2.total_cents === 6975 && /Mike Rowe/.test(bl2.lines[0].desc), 'billed time is not billed twice; the helper line is 0.93 h at $75 = $69.75');
ok((await adm('/admin/api/time', { ...e1, note: 'changed' })).status === 409 && (await adm('/admin/api/time-delete', { id: e1.id })).status === 409, 'time on an invoice cannot be changed or deleted');
T = await J(await adm('/admin/api/time?from=2026-11-30&to=2026-12-06'));
ok(T.entries.find(e => e.id === e1.id).bill_num > 100, 'an entry shows which invoice it is on');
ok((await J(await adm('/admin/api/time-delete', { id: 'aaaa1111bbbb4444' }))).ok && (await J(await adm('/admin/api/time-delete', { id: 'aaaa1111bbbb4444' }))).ok, 'deleting twice is fine');
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
