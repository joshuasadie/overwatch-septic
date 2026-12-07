// Payments: Stripe checkout and webhook, the 3 business day hold, locking and release, and the unpaid sequence with a movable clock.
import { DatabaseSync } from 'node:sqlite';
import worker from './worker/index.js';
import { addBusinessDays, addDays, etDate, runDaily, verifyStripe, sendNotice } from './worker/billing.js';
const sql = new DatabaseSync(':memory:');
const mk = (q, args = []) => ({ bind: (...a) => mk(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => { const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; } });
const DB = { prepare: q => mk(q), batch: async st => { for (const s of st) await s.run(); return []; } };
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const h = b({ alg: 'RS256', kid: 'k1' }), p = b({ iss: 'https://t.cloudflareaccess.com', aud: ['AUD'], exp: Math.floor(Date.now() / 1000) + 3600, email: 'joshua@overwatchseptic.com' });
const tok = `${h}.${p}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p))).toString('base64url')}`;
const sent = [], stripeCalls = [];
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('resend')) { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({}) }; }
  if (u.includes('turnstile')) return { ok: true, json: async () => ({ success: true }) };
  if (u.includes('api.stripe.com')) { stripeCalls.push({ u, body: String(o.body), auth: o.headers.authorization }); return { ok: true, json: async () => ({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }) }; }
  return { ok: true, json: async () => ({ keys: [jwk] }) };
};
const O = 'https://overwatchseptic.com', WH = 'whsec_test';
const env = { DB, FILES: { put: async () => {}, get: async () => null, delete: async () => {} }, ASSETS: { fetch: async () => new Response('A') }, ACCESS_TEAM_DOMAIN: 't.cloudflareaccess.com', ACCESS_AUD: 'AUD', ADMIN_EMAILS: 'joshua@overwatchseptic.com', ALLOWED_ORIGINS: O, TURNSTILE_SECRET: 's', RESEND_API_KEY: 'k', MAIL_TO: 'joshua@overwatchseptic.com', MAIL_FROM: 'O <j@overwatchseptic.com>', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: WH };
const call = (path, o = {}) => worker.fetch(new Request(O + path, o), env);
const adm = (path, body) => call(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'cf-access-jwt-assertion': tok, origin: O, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const J = r => r.json();
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? 'PASS' : 'FAIL', m); };
const hook = async (type, obj, goodSig = true) => {
  const raw = JSON.stringify({ type, data: { object: obj } }), t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(goodSig ? WH : 'wrong'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${raw}`))).toString('hex');
  return call('/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${mac}` }, body: raw });
};
const day0 = new Date(`${etDate()}T16:00:00Z`), at = n => new Date(day0.getTime() + n * 864e5);
const wk = n => { while ([0, 6].includes(new Date(etDate(at(n)) + 'T12:00:00Z').getUTCDay())) n++; return n; }; // the first weekday on or after day n
const invs = async () => (await J(await adm('/admin/api/invoices'))).invoices;
const emailsTo = a => sent.filter(m => m.to[0] === a);

// business days
ok(addBusinessDays('2026-10-23', 3) === '2026-10-28', 'Fri + 3 business days = Wed');
ok(addBusinessDays('2026-11-09', 3) === '2026-11-13', 'skips Veterans Day (Nov 11)');
ok(addBusinessDays('2026-11-24', 3) === '2026-11-30', 'skips Thanksgiving and the weekend');
ok(addBusinessDays('2026-12-23', 3) === '2026-12-29', 'skips Christmas');
ok(addBusinessDays('2027-07-01', 3) === '2027-07-07', 'skips observed July 4 (Sunday, so Monday July 5)');
ok(addBusinessDays('2027-12-30', 1) === '2028-01-03', 'skips observed New Year (Fri Dec 31, 2027) and the weekend');
// signature checker
ok(!(await verifyStripe('{}', 't=1,v1=ab', 'x')), 'old or bad signature refused');

// setup customer and contract with an origination fee
let j = await J(await adm('/admin/api/customer', { name: 'Ann Home', email: 'ann@home.com', address: '12 Oak St, Pittsboro', county: 'Chatham', sys_type: 'V', permit: 'P-1' })); const cid = j.id;
const terms = { contractor_name: 'Overwatch Septic, LLC', contractor_address: 'PO Box 1', health_dept: 'Chatham County EH', annual_fee: '500', origination_fee: '100' };
ok((await adm('/admin/api/contract', { customer_id: cid, terms: { ...terms, origination_fee: 'abc' } })).status === 400, 'origination fee must be numeric');
sent.length = 0; await adm('/admin/api/contract', { customer_id: cid, terms });
const t1 = sent[0].text.match(/\/c\/([A-Za-z0-9_-]+)/)[1];
await call('/api/contract/' + t1 + '/sign', { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Ann Home', agree: true }) });
j = await J(await adm('/admin/api/customer/' + cid)); const kid = j.contracts[0].id;
sent.length = 0; ok((await adm('/admin/api/contract-sign', { id: kid, name: 'Joshua Klein' })).status === 200, 'countersigned');
let list = await invs(); const i1 = list[0];
ok(list.length === 1 && i1.kind === 'origination' && i1.amount_cents === 10000 && i1.status === 'open', 'origination invoice created for $100');
ok(emailsTo('ann@home.com').length === 1 && emailsTo('ann@home.com')[0].text.includes('/pay/' + i1.id) && !/portal.*signed copy.*now/.test(emailsTo('ann@home.com')[0].text), 'customer gets the invoice, not the signed copy');
{ const k0 = (await J(await adm('/admin/api/customer/' + cid))).contracts[0]; ok(k0.signed && !k0.signed.paid, 'Send signed copy waits for payment');
  ok((await adm('/admin/api/contract-send-signed', { id: kid, to: ['ann@home.com'], pdf: btoa('%PDF-1.4' + 'x'.repeat(300)) })).status === 409, 'send refused while unpaid'); }
j = await J(await call('/api/contract/' + t1)); ok(j.contract.locked === true && j.contract.text === null && j.contract.status === 'complete', 'signing link no longer shows the completed copy while unpaid');

// customer portal
sent.length = 0; await call('/login/api/request', { method: 'POST', headers: { origin: O, 'content-type': 'application/json', 'cf-connecting-ip': '5.5.5.5' }, body: JSON.stringify({ email: 'ann@home.com', token: 't' }) });
const lt = sent[0].text.match(/verify\?t=([A-Za-z0-9_-]+)/)[1];
const cookie = (await call('/login/verify', { method: 'POST', headers: { origin: O, 'content-type': 'application/x-www-form-urlencoded' }, body: 't=' + lt })).headers.get('set-cookie').split(';')[0];
const me = (path = '/portal/api/me', o = {}) => call(path, { ...o, headers: { cookie, origin: O, 'content-type': 'application/json' } });
j = await J(await me()); ok(j.contracts[0].locked && j.contracts[0].text === null && j.invoices.length === 1 && j.invoices[0].amount_cents === 10000, 'portal shows locked agreement and the open invoice');
j = await J(await me('/portal/api/invoices/' + i1.id + '/pay', { method: 'POST', body: '{}' })); ok(j.ok && j.url.startsWith('https://checkout.stripe.com/'), 'portal Pay now opens Stripe checkout');
ok(stripeCalls.at(-1).body.includes('unit_amount%5D=10000') && stripeCalls.at(-1).body.includes('client_reference_id=' + i1.id) && stripeCalls.at(-1).auth === 'Bearer sk_test_x', 'Stripe asked for $100.00 with the invoice id');
let r = await call('/pay/' + i1.id); ok(r.status === 303 && r.headers.get('location').startsWith('https://checkout.stripe.com/'), 'emailed pay link redirects to Stripe');
ok((await call('/pay/aaaaaaaaaaaaaaaaaaaa')).status === 404, 'unknown pay link 404');

// webhook and hold
ok((await hook('checkout.session.completed', { client_reference_id: i1.id, payment_status: 'paid', payment_intent: 'pi_1' }, false)).status === 400, 'webhook with wrong signature refused');
sent.length = 0; ok((await hook('checkout.session.completed', { client_reference_id: i1.id, payment_status: 'paid', payment_intent: 'pi_1' })).status === 200, 'webhook accepted');
list = await invs(); const paid1 = list.find(x => x.id === i1.id);
const expectRelease = addBusinessDays(etDate(), 3);
ok(paid1.status === 'paid' && paid1.release_date === expectRelease && !paid1.released, 'paid, hold set to 3 business days: ' + expectRelease);
ok(emailsTo('ann@home.com').some(m => /Payment received/.test(m.subject)), 'receipt emailed');
await hook('checkout.session.completed', { client_reference_id: i1.id, payment_status: 'paid', payment_intent: 'pi_1' }); ok(emailsTo('ann@home.com').filter(m => /Payment received/.test(m.subject)).length === 1, 'duplicate webhook does nothing');
sent.length = 0; await runDaily(env, new Date(`${addDays(expectRelease, -1)}T16:00:00Z`));
j = await J(await me()); ok(j.contracts[0].locked, 'still locked the day before release');
await runDaily(env, new Date(`${expectRelease}T16:00:00Z`));
j = await J(await me()); ok(!j.contracts[0].locked && j.contracts[0].text && j.contracts[0].text.title, 'released on the release day: customer can read the signed agreement');
ok(emailsTo('ann@home.com').some(m => /signed agreement is available/.test(m.subject)), 'customer told it is available');
j = await J(await call('/api/contract/' + t1)); ok(j.contract.locked === false && j.contract.text, 'signing link shows the copy after release');
// Send signed copy, once paid
{ const cty0 = (await J(await adm('/admin/api/counties'))).counties || []; await adm('/admin/api/county', { name: 'Chatham County', email: 'eh@chatham.gov' });
  const k1 = (await J(await adm('/admin/api/customer/' + cid))).contracts.find(x => x.id === kid); ok(k1.signed.paid && k1.signed.options.some(o => o.kind === 'county' && o.email === 'eh@chatham.gov') && k1.signed.options.some(o => o.kind === 'you'), 'once paid: county, you and the customer offered');
  const pdf = btoa('%PDF-1.4\n' + 'x'.repeat(400)); sent.length = 0;
  ok((await adm('/admin/api/contract-send-signed', { id: kid, to: ['stranger@x.com'], pdf })).status === 400, 'only listed people can be picked');
  const js = await J(await adm('/admin/api/contract-send-signed', { id: kid, to: ['eh@chatham.gov', 'joshua@overwatchseptic.com', 'ann@home.com'], pdf }));
  const ce = emailsTo('eh@chatham.gov')[0], ae = emailsTo('ann@home.com')[0], ye = emailsTo('joshua@overwatchseptic.com').find(m => /^\[Copy\] Signed O&M agreement/.test(m.subject));
  ok(js.ok && js.sent.length === 3 && ce && /signed Maintenance and Inspection Agreement/.test(ce.text) && ce.attachments[0].content === pdf && /\.pdf$/.test(ce.attachments[0].filename) && ae && ae.attachments.length === 1 && ye, 'signed PDF emailed to the county, the customer and you');
  ok((await J(await adm('/admin/api/customer/' + cid))).contracts.find(x => x.id === kid).signed.sends.length === 1, 'the send is recorded');
  await adm('/admin/api/county', { name: 'chatham', remove: true }); for (const x of cty0) await adm('/admin/api/county', { name: x.name, email: x.email }); sent.length = 0; }

// refund during the hold stops release
const rep = async (date, amount) => { const x = await J(await adm('/admin/api/report', { customer_id: cid, visit_date: date, readings: { pump_min: 4.2, sludge_in: 9 }, checks: [{ label: 'Alarm', status: 'pass' }] })); return { id: x.id, fin: await J(await adm('/admin/api/report-finish', { id: x.id, amount })) }; };
ok((await J(await adm('/admin/api/customer-contact', { customer_id: cid, name: 'Bob Home', role: 'Co-owner', email: 'bob@home.com', copy_invoices: true }))).ok, 'a second person is copied on invoices');
sent.length = 0; const rA = await rep('2026-10-20', '250'); ok(rA.fin.ok && rA.fin.invoice, 'report finished: $250 invoice');
{ const inv = emailsTo('ann@home.com').find(m => /^Invoice: \$250\.00/.test(m.subject)), pdf = inv && inv.attachments && inv.attachments[0];
  const raw = pdf ? atob(pdf.content) : '';
  ok(inv && inv.cc && inv.cc[0] === 'bob@home.com' && /^INV-\d{5}\.pdf$/.test(pdf.filename) && raw.startsWith('%PDF-1.4') && raw.includes('%%EOF') && raw.includes('Total due') && raw.includes('$250.00'), 'invoice email: PDF attached, second person copied');
  ok(/Or mail a check payable to Overwatch Septic, LLC to 374 Hubert Herndon Rd/.test(inv.text) && inv.text.includes(pdf.filename.replace('.pdf', '')), 'invoice email: how to pay by check, with the invoice number');
  const row = (await invs()).find(x => x.id === rA.fin.invoice); ok(row.inv_no === pdf.filename.replace('.pdf', ''), 'the admin invoice list shows the same INV number'); }
{ const cp = emailsTo('joshua@overwatchseptic.com').find(m => /^\[Copy\] Invoice: \$250\.00 for your septic visit \(sent to /.test(m.subject)); ok(cp && /What they received/.test(cp.text) && /Pay here:/.test(cp.text), 'you get a copy of the invoice email'); }
{ sent.length = 0; await runDaily(env, new Date(`${addDays(etDate(), 1)}T16:00:00Z`)); ok(!emailsTo('joshua@overwatchseptic.com').some(m => /Reminder: your septic invoice/.test(m.subject)), 'due on receipt: no reminder the day after billing'); }
{ sent.length = 0; let dd = 2; while ([0, 6].includes(new Date(addDays(etDate(), dd) + 'T12:00:00Z').getUTCDay())) dd++; await runDaily(env, new Date(`${addDays(etDate(), dd)}T16:00:00Z`)); ok(emailsTo('joshua@overwatchseptic.com').some(m => /^\[Copy\] Reminder: your septic invoice/.test(m.subject)), 'reminders start after the first day late, and you get a copy of each'); }
{ const rm = emailsTo('ann@home.com').find(m => /Reminder: your septic invoice/.test(m.subject)); ok(rm && rm.cc && rm.cc[0] === 'bob@home.com' && rm.attachments && /^INV-/.test(rm.attachments[0].filename) && /mail a check/.test(rm.text), 'reminders: PDF, check line, and the copied person'); }
j = await J(await me()); ok(j.reports.find(x => x.id === rA.id).locked === true && !j.reports.find(x => x.id === rA.id).readings, 'portal: report is locked, no readings leaked');
ok((await me('/portal/api/reports/' + rA.id + '/pdf')).status === 404, 'locked report PDF refused');
ok((await adm('/admin/api/report-notify', { id: rA.id })).status === 400, 'admin cannot email a held report');
ok((await adm('/admin/api/report-finish', { id: rA.id, amount: '250' })).status === 409, 'cannot finish twice');
// change the amount of an unpaid invoice, and email it again by hand
{ sent.length = 0; const ch = await J(await adm('/admin/api/invoice-amount', { id: rA.fin.invoice, amount: '275', reason: 'Added second tank inspection', email: true }));
  ok(ch.ok && ch.amount_cents === 27500 && ch.emailed, 'amount changed and the corrected invoice emailed');
  const ce = emailsTo('ann@home.com').find(m => /^Corrected invoice INV-\d{5}: \$275\.00/.test(m.subject)), raw = ce && atob(ce.attachments[0].content);
  ok(ce && ce.cc[0] === 'bob@home.com' && /-corrected\.pdf$/.test(ce.attachments[0].filename) && raw.includes('CORRECTED INVOICE') && raw.includes('$275.00') && raw.includes('Added second tank inspection') && /replaces the earlier invoice/.test(ce.text), 'corrected invoice: PDF marked corrected with the reason, copied person included');
  const row = (await J(await adm('/admin/api/invoices'))).invoices.find(x => x.id === rA.fin.invoice);
  ok(row.amount_cents === 27500 && row.corrected && row.amt_reason === 'Added second tank inspection' && row.last_sent_at && row.copies.join() === 'Bob Home', 'invoice list: new amount, reason, last emailed, who is copied');
  ok((await adm('/admin/api/invoice-amount', { id: rA.fin.invoice, amount: '275' })).status === 400, 'same amount refused');
  ok((await adm('/admin/api/invoice-amount', { id: rA.fin.invoice, amount: 'abc' })).status === 400, 'bad amount refused');
  sent.length = 0; const q = await J(await adm('/admin/api/invoice-amount', { id: rA.fin.invoice, amount: '260', email: false })); ok(q.ok && !q.emailed && !emailsTo('ann@home.com').length, 'changed quietly: no email');
  ok((await adm('/admin/api/invoice-amount', { id: rA.fin.invoice, amount: '250', email: false })).status === 200, 'changed back to $250');
  sent.length = 0; const rs = await J(await adm('/admin/api/invoice-send', { id: rA.fin.invoice })); const re = emailsTo('ann@home.com')[0];
  ok(rs.ok && re && /\$250\.00/.test(re.subject) && re.cc[0] === 'bob@home.com' && re.attachments[0].content && /Pay here:/.test(re.text) && /mail a check/.test(re.text), 'Email invoice: sent again with the PDF, check line and copied person'); }
sent.length = 0; await hook('checkout.session.completed', { client_reference_id: rA.fin.invoice, payment_status: 'paid', payment_intent: 'pi_2', amount_total: 27500 });
ok(emailsTo('joshua@overwatchseptic.com').some(m => /Paid a different amount/.test(m.subject)), 'paid the old amount after a change: you are told');
ok((await adm('/admin/api/invoice-amount', { id: rA.fin.invoice, amount: '300' })).status === 400 && (await adm('/admin/api/invoice-send', { id: rA.fin.invoice })).status === 400, 'paid: amount and resend refused');
sent.length = 0; await hook('charge.refunded', { payment_intent: 'pi_2' });
ok(emailsTo('joshua@overwatchseptic.com').some(m => /refunded/.test(m.subject)), 'you are alerted to the refund');
await runDaily(env, new Date(`${addBusinessDays(etDate(), 5)}T16:00:00Z`));
ok(!(await invs()).find(x => x.id === rA.fin.invoice).released, 'refunded payment is not released');
// manual override
ok((await adm('/admin/api/invoice-release', { id: rA.fin.invoice })).status === 200, 'you can release it yourself');

// county copy
{ const cs = (await J(await adm('/admin/api/counties'))).counties.map(c => c.name + ' ' + c.email).join(';');
  ok(cs.includes('harnett khinson@harnett.org') && cs.includes('randolph eh-info@randolphcountync.gov') && cs.includes('wake ominspect@wake.gov') && cs.includes('chatham brad.jones@chathamcountync.gov') && cs.includes('lee envhealth@leecountync.gov') && cs.includes('orange ehapplications@orangecountync.gov') && cs.includes('durham healthinspector@dconc.gov') && cs.includes('alamance eh.admin@alamancecountync.gov'), 'county report addresses are filled in'); }
await adm('/admin/api/county', { name: 'chatham', remove: true });
const rB = await rep('2026-10-21', '250'); sent.length = 0;
await adm('/admin/api/invoice-paid', { id: rB.fin.invoice });
await runDaily(env, new Date(`${addBusinessDays(etDate(), 3)}T16:00:00Z`));
ok(emailsTo('joshua@overwatchseptic.com').some(m => /County email missing/.test(m.subject)), 'no county email: you are told, customer still released');
ok((await adm('/admin/api/county', { name: 'Chatham County', email: 'eh@chatham.gov' })).status === 200, 'county saved');
sent.length = 0; j = await J(await adm('/admin/api/report-county-send', { id: rB.id })); ok(j.ok, 'county copy sent on demand');
const cm = emailsTo('eh@chatham.gov')[0]; const link = cm.text.match(/\/r\/([A-Za-z0-9_-]+)/)[1];
r = await call('/r/' + link); const html = await r.text(); ok(r.status === 200 && html.includes('12 Oak St') && html.includes('Pump run time'), 'county page shows the report');
ok((await call('/r/aaaaaaaaaaaaaaaaaaaaaaaa')).status === 404, 'bad county link 404');

// waive
const rC = await rep('2026-10-22', '250'); sent.length = 0;
ok((await adm('/admin/api/invoice-waive', { id: rC.fin.invoice })).status === 200, 'waive');
j = await J(await me()); ok(!j.reports.find(x => x.id === rC.id).locked, 'waived: released at once, no hold');
ok(emailsTo('eh@chatham.gov').length === 1, 'waived: county copy sent at once');
ok((await adm('/admin/api/invoice-amount', { id: rC.fin.invoice, amount: '100' })).status === 400, 'waived: amount cannot change');
const rD = await rep('2026-10-23', '0'); ok(rD.fin.released, 'amount 0 releases immediately');

// the unpaid sequence
const rE = await rep('2026-10-24', '250'); const ie = rE.fin.invoice; sent.length = 0;
let count = 0;
for (let d = 1; d <= 14; d++) { await runDaily(env, at(d)); }
const rem = emailsTo('ann@home.com').filter(m => /Reminder: your septic invoice/.test(m.subject)); ok(rem.length === 7, 'seven daily reminders on days 1 to 7 (got ' + rem.length + ')');
await runDaily(env, at(14)); ok(emailsTo('ann@home.com').filter(m => !/inspection report/.test(m.subject)).length === 7, 'no payment emails on days 8 to 14 (a report copy may go by day 25)');
{ const w = wk(15); await runDaily(env, at(w)); await runDaily(env, at(w)); } ok(emailsTo('ann@home.com').filter(m => /due on/.test(m.subject)).length === 1, 'one plain reminder on day 15, not repeated');
for (let d = 16; d <= 29; d++) await runDaily(env, at(d)); ok((await invs()).find(x => x.id === ie).notice_state === 'none', 'nothing happens before day 30');
sent.length = 0; await runDaily(env, at(30));
ok((await invs()).find(x => x.id === ie).notice_state === 'drafted' && emailsTo('joshua@overwatchseptic.com').some(m => /ready for your OK/.test(m.subject)), 'day 30: notice drafted, you are alerted');
ok(emailsTo('eh@chatham.gov').length === 0 && emailsTo('ann@home.com').length === 0, 'nothing sent to owner or county without your OK');
j = await J(await adm('/admin/api/invoice-letter?id=' + ie + '&kind=notice')); ok(j.ok && /30\) days|thirty \(30\)/.test(j.owner.body) && j.county.body.includes('12 Oak St'), 'letters drafted for owner and county');
await adm('/admin/api/county', { name: 'chatham', remove: true });
ok((await adm('/admin/api/invoice-notice', { id: ie })).status === 400, 'cannot send notice without a county email');
await adm('/admin/api/county', { name: 'Chatham', email: 'eh@chatham.gov' });
sent.length = 0; ok((await sendNotice(env, 'joshua@overwatchseptic.com', ie, 'notice', '9407 1000 0000', at(30))).ok, 'you approve: notice sent (the admin button calls this)');
ok(emailsTo('ann@home.com').length === 1 && emailsTo('eh@chatham.gov').length === 1, 'owner and county both notified');
let ine = (await invs()).find(x => x.id === ie); ok(ine.notice_state === 'sent' && ine.term_date === addDays(etDate(at(30)), 30) && ine.tracking === '9407 1000 0000', 'termination date is 30 days out: ' + ine.term_date);
ok((await adm('/admin/api/invoice-notice', { id: ie })).status === 400, 'cannot send the notice twice');
ok((await adm('/admin/api/invoice-amount', { id: ie, amount: '100' })).status === 400, 'notice sent: amount cannot change');
sent.length = 0; await runDaily(env, at(wk(44))); ok(emailsTo('ann@home.com').length === 1, 'weekly reminder while the notice runs');
sent.length = 0; await runDaily(env, at(60));
ok((await invs()).find(x => x.id === ie).notice_state === 'final_drafted' && emailsTo('joshua@overwatchseptic.com').some(m => /Final notice ready/.test(m.subject)), 'day 60: final notice drafted for your OK');
ok(emailsTo('eh@chatham.gov').length === 0, 'county not told until you approve');
sent.length = 0; ok((await adm('/admin/api/invoice-final', { id: ie })).status === 200, 'you approve the final notice');
ok(emailsTo('eh@chatham.gov').length === 1 && emailsTo('ann@home.com').length === 1, 'final: owner and county told');
j = await J(await adm('/admin/api/customer/' + cid)); ok(j.contracts[0].status === 'terminated', 'agreement marked terminated');

// pause and paid-after-notice
const rF = await rep('2026-10-25', '250'); const iF = rF.fin.invoice; await adm('/admin/api/invoice-pause', { id: iF, paused: true }); sent.length = 0;
await runDaily(env, at(3)); ok(emailsTo('ann@home.com').filter(m => !/inspection report/.test(m.subject)).length === 0, 'paused invoice gets no reminders');
await adm('/admin/api/invoice-pause', { id: iF, paused: false });
const rG = await rep('2026-10-26', '250'); const iG = rG.fin.invoice; await runDaily(env, at(30)); sent.length = 0;
await hook('checkout.session.completed', { client_reference_id: iG, payment_status: 'paid', payment_intent: 'pi_9' });
ok(emailsTo('joshua@overwatchseptic.com').some(m => /Paid after notice/.test(m.subject)), 'paid after the notice was drafted: you are told');
// bank payment not yet confirmed
const rH = await rep(addDays(etDate(), -3), '250'); await hook('checkout.session.completed', { client_reference_id: rH.fin.invoice, payment_status: 'unpaid', payment_intent: 'pi_10' });
ok((await invs()).find(x => x.id === rH.fin.invoice).status === 'open', 'bank payment started but unconfirmed stays open');
await hook('checkout.session.async_payment_succeeded', { client_reference_id: rH.fin.invoice, payment_status: 'paid', payment_intent: 'pi_10' });
ok((await invs()).find(x => x.id === rH.fin.invoice).status === 'paid', 'bank payment confirmed later marks paid');
// Stripe not set up
const saved = env.STRIPE_SECRET_KEY; delete env.STRIPE_SECRET_KEY; r = await call('/pay/' + rE.fin.invoice); ok(r.status === 503, 'pay link says payments are unavailable when Stripe is not set up'); env.STRIPE_SECRET_KEY = saved;
// report copies: the county by day 25 whether or not paid; the owner by email once paid, with the PDF attached
{ const store = new Map(); env.FILES = { put: async (k, v) => { store.set(k, v); }, get: async k => store.has(k) ? { arrayBuffer: async () => store.get(k) } : null, delete: async () => {} };
  const today = etDate(), visit = addDays(today, -26);
  const rE = await rep(visit, '250');
  const pdf = new TextEncoder().encode('%PDF-1.4\n' + 'x'.repeat(200));
  ok((await call('/admin/api/reports/' + rE.id + '/pdf', { method: 'POST', headers: { 'cf-access-jwt-assertion': tok, origin: O, 'content-type': 'application/pdf' }, body: pdf })).status === 200, 'report PDF uploaded');
  sent.length = 0; await runDaily(env, new Date(`${today}T16:00:00Z`));
  ok(emailsTo('eh@chatham.gov').length === 1, 'unpaid at day 26: county copy goes');
  const due = emailsTo('ann@home.com').find(m => m.subject === `Your septic inspection report, ${visit}`);
  ok(due && /still due/.test(due.text) && due.text.includes('/pay/' + rE.fin.invoice) && due.attachments && due.attachments[0].filename === `septic-report-${visit}.pdf`, 'unpaid at day 26: owner gets the report too, marked payment still due, with the pay link');
  ok(emailsTo('joshua@overwatchseptic.com').some(m => /Report sent before payment/.test(m.subject)), 'you are told the report went before payment');
  sent.length = 0; await runDaily(env, new Date(`${today}T16:00:00Z`)); ok(emailsTo('eh@chatham.gov').length === 0 && emailsTo('ann@home.com').every(m => !/inspection report/.test(m.subject)), 'neither copy is sent twice');
  await adm('/admin/api/invoice-paid', { id: rE.fin.invoice }); sent.length = 0;
  await runDaily(env, new Date(`${addBusinessDays(today, 3)}T16:00:00Z`));
  ok(!emailsTo('ann@home.com').some(m => m.subject === `Your septic inspection report, ${visit}`), 'on payment, an owner who already has the report is not sent it again');
  ok(!emailsTo('eh@chatham.gov').some(m => m.text.includes(visit)), 'the county is not sent a second copy on payment'); }

console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
