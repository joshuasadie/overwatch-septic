// The customer map: address lookups, what is due at each customer, moving a pin, and the directions links.
import { DatabaseSync } from 'node:sqlite';
import { etDate, addDays } from "./worker/billing.js";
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

const looked = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('geocoding.geo.census.gov')) {
    const a = decodeURIComponent(new URL(u).searchParams.get('address')); looked.push(['census', a]);
    if (/Nowhere|Hidden/.test(a)) return { ok: true, json: async () => ({ result: { addressMatches: [] } }) };
    if (/Faraway/.test(a)) return { ok: true, json: async () => ({ result: { addressMatches: [{ coordinates: { x: -118.2, y: 34.05 } }] } }) };
    const n = looked.length;
    return { ok: true, json: async () => ({ result: { addressMatches: [{ coordinates: { x: -79.17 + n / 1000, y: 35.72 + n / 1000 } }] } }) };
  }
  if (u.includes('nominatim.openstreetmap.org')) {
    const a = new URL(u).searchParams.get('q'); looked.push(['osm', a, o.headers['user-agent']]);
    return { ok: true, json: async () => (/Hidden/.test(a) ? [{ lat: '35.60', lon: '-79.30' }] : []) };
  }
  return realFetch(u, o);
};
const today = etDate(new Date());
const mkc = async (name, email, address) => { const r = await J(await adm('/admin/api/customer', { name, email, phone: '9195550100', address, county: 'Chatham', sys_type: 'V', permit: 'P9' })); return r.id; };
const ids = {};
for (const [k, a] of [['none', '1 Oak Ln, Pittsboro, NC'], ['over', '2 Oak Ln, Pittsboro, NC'], ['soon', '3 Oak Ln, Pittsboro'], ['ok', '4 Oak Ln, Pittsboro, NC'], ['sched', '5 Oak Ln, Pittsboro, NC'], ['case', '6 Oak Ln, Pittsboro, NC'], ['hid', '9 Hidden Rd, Moncure, NC'], ['gone', '1 Nowhere Rd, Bear Creek, NC'], ['far', '1 Faraway St, Siler City, NC']])
  ids[k] = await mkc('Cust ' + k, k + '@example.com', a);
ok(Object.values(ids).every(Boolean), 'customers made');
const signed = addDays(today, -220) + 'T15:00:00.000Z';
for (const k of ['over', 'soon', 'ok', 'sched', 'case'])
  sql.prepare("INSERT INTO contracts (id, customer_id, created_at, status, terms, text_hash, owner_token, expires_at, op_signed_at) VALUES (?, ?, ?, 'complete', ?, 'h', ?, '2099-01-01', ?)").run('k_' + k, ids[k], signed, JSON.stringify({ visits: '2' }), 't_' + k, signed);
sql.prepare("INSERT INTO reports (id, customer_id, visit_date, kind, created_at) VALUES ('r1', ?, ?, 'form', ?)").run(ids.soon, addDays(today, -170), signed);
sql.prepare("INSERT INTO reports (id, customer_id, visit_date, kind, created_at) VALUES ('r2', ?, ?, 'form', ?)").run(ids.ok, addDays(today, -30), signed);
sql.prepare("INSERT INTO reports (id, customer_id, visit_date, kind, created_at) VALUES ('r3', ?, ?, 'form', ?)").run(ids.case, addDays(today, -30), signed);
sql.prepare("INSERT INTO visits (id, customer_id, day, created_at, updated_at) VALUES ('v1', ?, ?, ?, ?)").run(ids.sched, addDays(today, 9), signed, signed);
sql.prepare("INSERT INTO cases (id, num, customer_id, title, status, due_date, created_at, updated_at) VALUES ('kc1', 901, ?, 'Replace float', 'Open', ?, ?, ?)").run(ids.case, addDays(today, -3), signed, signed);
sql.prepare("INSERT INTO cases (id, num, customer_id, title, status, due_date, created_at, updated_at) VALUES ('kc2', 902, ?, 'Old one', 'Done', ?, ?, ?)").run(ids.ok, addDays(today, -3), signed, signed);

let m = await J(await adm('/admin/api/map'));
ok(m.ok && m.customers.length + m.missing.length >= 9, 'map loads every customer');
const census = looked.filter(x => x[0] === 'census');
ok(census.length === 8 && m.missing.filter(c => c.pending).length >= 1, 'no more than 8 addresses looked up per load; the rest wait for the next one');
for (let i = 0; i < 3; i++) m = await J(await adm('/admin/api/map'));
const by = k => m.customers.find(c => c.id === ids[k]) || m.missing.find(c => c.id === ids[k]);
ok(m.missing.every(c => !c.pending), 'every address looked up after a few loads');
ok(looked.filter(x => x[0] === 'census').every(x => /\bNC\b/.test(x[1])) && looked.some(x => x[1] === '3 Oak Ln, Pittsboro, NC'), 'NC added to an address that leaves it off');
ok(by('ok').open_cases === 0, 'a closed case does not count');
ok(by('hid').lat === 35.6 && looked.some(x => x[0] === 'osm' && /Hidden/.test(x[1]) && /Overwatch/.test(x[2])), 'census misses, OpenStreetMap finds it (and is told who is asking)');
ok(m.missing.some(c => c.id === ids.gone) && m.missing.some(c => c.id === ids.far), 'not found, or found outside NC: listed as not on the map');
const n0 = looked.length; await adm('/admin/api/map'); ok(looked.length === n0, 'addresses are not looked up again');
ok(by('none').state === 'nocontract', 'no signed contract: gray');
ok(by('over').state === 'overdue' && by('over').due < today, 'signed 7 months ago, no visit: overdue');
ok(by('soon').state === 'soon' && by('soon').due > today, 'last visit 5½ months ago: due within 30 days');
ok(by('ok').state === 'ok', 'visited last month: up to date');
ok(by('sched').state === 'scheduled', 'visit on the calendar: scheduled');
ok(by('case').state === 'overdue' && by('case').label === 'Case past due' && by('case').open_cases === 1, 'open case past its due date: overdue');

// address change: looked up again
await adm('/admin/api/customer', { id: ids.ok, name: 'Cust ok', email: 'ok@example.com', phone: '9195550100', address: '40 Oak Ln, Pittsboro, NC', county: 'Chatham', sys_type: 'V', permit: 'P9' });
m = await J(await adm('/admin/api/map'));
ok(looked.some(x => x[1] === '40 Oak Ln, Pittsboro, NC') && m.customers.find(c => c.id === ids.ok).address === '40 Oak Ln, Pittsboro, NC', 'new address: looked up again');

// moving a pin by hand
let r = await J(await adm('/admin/api/map-pin', { id: ids.gone, lat: 35.5, lng: -79.4 }));
m = await J(await adm('/admin/api/map'));
ok(r.ok && by('gone').lat === 35.5 && by('gone').placed, 'placed on the map by hand');
ok((await adm('/admin/api/map-pin', { id: ids.gone, lat: 40.7, lng: -74 })).status === 400, 'a spot outside NC is refused');
const n1 = looked.length; await adm('/admin/api/map'); ok(looked.length === n1, 'a pin placed by hand is kept');
await adm('/admin/api/map-pin', { id: ids.gone, reset: true }); m = await J(await adm('/admin/api/map'));
ok(m.missing.some(c => c.id === ids.gone), 'reset: back to the address lookup');
ok((await adm('/admin/api/map-pin', { id: 'nope', lat: 35.5, lng: -79.4 })).status === 404, 'unknown customer');
ok((await call('/admin/api/map')).status !== 200, 'signed out: no map');

// the delete cleans up
await adm('/admin/api/customer-delete', { id: ids.hid, confirm: 'Cust hid' });
ok(!sql.prepare('SELECT 1 FROM customer_geo WHERE customer_id = ?').get(ids.hid), 'deleting a customer removes the pin');

// the page: directions links
const src = (await import('node:fs')).readFileSync('site/admin/map.js', 'utf8');
ok(/google\.com\/maps\/dir\/\?api=1&travelmode=driving&destination=/.test(src) && /waypoints=/.test(src) && /MAX = 9/.test(src), 'directions open Google Maps, a route takes up to 9 stops');
const hdr = (await import('node:fs')).readFileSync('site/_headers', 'utf8');
ok(/img-src 'self' data: https:\/\/tile\.openstreetmap\.org;/.test(hdr), 'map tiles allowed by the page rules');
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
