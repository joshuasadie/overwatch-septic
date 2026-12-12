// The customer map: where each customer is, and what is due there.
// Each address is looked up once (US Census geocoder, then OpenStreetMap) and the spot is kept in customer_geo.
// If you move a pin by hand, that spot is kept until the address changes.
import { etDate } from './billing.js';
import { CLOSED } from './cases.js';

const LOOKUPS_PER_LOAD = 8; // addresses looked up per map load, so the page never waits long
const NC = { s: 33.7, n: 36.7, w: -84.4, e: -75.3 }; // a found spot outside North Carolina is treated as a miss
const inNC = (lat, lng) => lat > NC.s && lat < NC.n && lng > NC.w && lng < NC.e;

const addMonths = (day, m) => {
  const d = new Date(day + 'T12:00:00Z'), want = d.getUTCMonth() + m;
  d.setUTCDate(1); d.setUTCMonth(want);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(Number(day.slice(8, 10)), last));
  return d.toISOString().slice(0, 10);
};
const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

async function census(address) {
  const u = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=' + encodeURIComponent(address);
  const r = await fetch(u, { headers: { accept: 'application/json' } });
  if (!r.ok) return null;
  const m = ((await r.json()).result || {}).addressMatches || [];
  return m.length ? { lat: Number(m[0].coordinates.y), lng: Number(m[0].coordinates.x), source: 'census' } : null;
}
async function osm(address) {
  const u = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=' + encodeURIComponent(address);
  const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'OverwatchSeptic/1.0 (joshua@overwatchseptic.com)' } });
  if (!r.ok) return null;
  const m = await r.json();
  return m.length ? { lat: Number(m[0].lat), lng: Number(m[0].lon), source: 'osm' } : null;
}
export async function geocode(address) {
  const a = String(address || '').trim();
  if (a.length < 5) return null;
  const withState = /\bNC\b|North Carolina/i.test(a) ? a : a + ', NC';
  for (const f of [census, osm]) {
    try { const p = await f(withState); if (p && inNC(p.lat, p.lng)) return p; } catch { /* try the next one */ }
  }
  return null;
}

// What is due at each customer, from the signed contract, the last report, scheduled visits and open cases.
function dueFor(c, k, today) {
  if (!k) return { state: 'nocontract', label: 'No signed contract yet' };
  let terms = {}; try { terms = JSON.parse(k.terms || '{}'); } catch { /* old contract */ }
  const v = String(terms.visits || '2'), start = (k.op_signed_at || k.created_at || '').slice(0, 10) || today;
  const months = v === '4' ? 3 : v === '1' ? 12 : v === 'q1s' ? (days(start, today) < 365 ? 3 : 6) : 6;
  const last = c.last_report || '';
  const due = addMonths(last && last >= start ? last : start, months);
  const lateCases = c.cases.filter(x => x.due_date && x.due_date < today);
  if (lateCases.length) return { state: 'overdue', due, label: 'Case past due', late_cases: lateCases.length };
  if (c.next_visit) return { state: 'scheduled', due, label: 'Visit scheduled', late_cases: 0 };
  if (due < today) return { state: 'overdue', due, label: due < today ? 'Visit overdue' : 'Case past due', late_cases: lateCases.length };
  if (days(today, due) <= 30) return { state: 'soon', due, label: 'Visit due soon', late_cases: 0 };
  return { state: 'ok', due, label: 'Up to date', late_cases: 0 };
}

export async function mapData(env) {
  const today = etDate();
  const customers = (await env.DB.prepare('SELECT id, name, address, county, sys_type, phone FROM customers ORDER BY name COLLATE NOCASE').all()).results;
  const geo = new Map((await env.DB.prepare('SELECT * FROM customer_geo').all()).results.map(g => [g.customer_id, g]));
  const contracts = new Map((await env.DB.prepare("SELECT customer_id, terms, op_signed_at, created_at FROM contracts WHERE status = 'complete' ORDER BY created_at").all()).results.map(k => [k.customer_id, k]));
  const last = new Map((await env.DB.prepare('SELECT customer_id, MAX(visit_date) AS d FROM reports GROUP BY customer_id').all()).results.map(r => [r.customer_id, r.d]));
  const visits = new Map((await env.DB.prepare("SELECT customer_id, MIN(day) AS d FROM visits WHERE status = 'scheduled' AND day >= ? GROUP BY customer_id").bind(today).all()).results.map(r => [r.customer_id, r.d]));
  const cases = (await env.DB.prepare('SELECT customer_id, num, title, status, due_date FROM cases').all()).results.filter(x => !CLOSED.has(x.status));

  let looked = 0;
  const out = [], missing = [];
  for (const c of customers) {
    let g = geo.get(c.id);
    if ((!g || g.address !== c.address) && looked < LOOKUPS_PER_LOAD) {
      looked++;
      const p = await geocode(c.address), now = new Date().toISOString();
      await env.DB.prepare('INSERT INTO customer_geo (customer_id, address, lat, lng, source, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(customer_id) DO UPDATE SET address = excluded.address, lat = excluded.lat, lng = excluded.lng, source = excluded.source, updated_at = excluded.updated_at')
        .bind(c.id, c.address, p ? p.lat : null, p ? p.lng : null, p ? p.source : 'none', now).run();
      g = { address: c.address, lat: p ? p.lat : null, lng: p ? p.lng : null, source: p ? p.source : 'none' };
    }
    const row = { ...c, last_report: last.get(c.id) || '', next_visit: visits.get(c.id) || '', cases: cases.filter(x => x.customer_id === c.id).map(x => ({ num: x.num, title: x.title, due_date: x.due_date })) };
    const item = { id: c.id, name: c.name, address: c.address, county: c.county, sys_type: c.sys_type, phone: c.phone, open_cases: row.cases.length, next_visit: row.next_visit, last_report: row.last_report, ...dueFor(row, contracts.get(c.id), today) };
    if (g && g.lat != null && g.address === c.address) out.push({ ...item, lat: g.lat, lng: g.lng, placed: g.source === 'manual' });
    else missing.push({ ...item, pending: !g || g.address !== c.address });
  }
  return { ok: true, today, customers: out, missing };
}

// Put a customer's pin where you clicked (a long rural driveway, say). Kept until the address changes.
export async function setPin(env, b) {
  const c = await env.DB.prepare('SELECT id, address FROM customers WHERE id = ?').bind(String(b.id || '')).first();
  if (!c) return { status: 404, error: 'Not found.' };
  if (b.reset) { await env.DB.prepare('DELETE FROM customer_geo WHERE customer_id = ?').bind(c.id).run(); return { ok: true }; }
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inNC(lat, lng)) return { error: 'That spot is outside North Carolina.' };
  await env.DB.prepare("INSERT INTO customer_geo (customer_id, address, lat, lng, source, updated_at) VALUES (?, ?, ?, ?, 'manual', ?) ON CONFLICT(customer_id) DO UPDATE SET address = excluded.address, lat = excluded.lat, lng = excluded.lng, source = 'manual', updated_at = excluded.updated_at")
    .bind(c.id, c.address, lat, lng, new Date().toISOString()).run();
  return { ok: true };
}
