// Time tracking: a timer on a visit or case (you, plus any helpers you add), and the week's hours.
// The running timer lives on this phone, so it keeps counting with no signal or with the app closed.
// When it stops, each person's time becomes an entry that goes through the outbox (saved here first, then sent).
// Hours reach an invoice only from "Bill", which makes a draft invoice of labor lines.
(function () {
  var A = window.OWA, $ = OW.$, E = OW.esc, LS = A.LS, T = { week: monday(new Date()), all: false, data: null, edit: null, bill: null };
  var KEY = 'ow_timer';

  // ---- small helpers
  function pad(n) { return ('0' + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function monday(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function hrs(min) { return (Math.round(min / 60 * 10) / 10).toFixed(1); }
  function clock(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); }
  function ampm(t) { if (!t) return ''; var h = +t.slice(0, 2); return (h % 12 || 12) + ':' + t.slice(3) + (h < 12 ? ' AM' : ' PM'); }
  function niceDay(s) { return new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function cached(k) { try { return JSON.parse(LS.get(k) || 'null'); } catch (e) { return null; } }
  function helpers() { return (T.data && T.data.helpers) || cached('ow_helpers') || []; }
  function rates() { return (T.data && T.data.rates) || cached('ow_rates') || { me: 125, helper: null, by: {} }; }
  function nameOf(who) { if (who === 'me') return 'You'; var h = helpers().filter(function (x) { return x.id === who; })[0]; return h ? h.name : 'Helper'; }

  // ---- the running timer
  function load() { return cached(KEY); }
  function store(t) { try { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); } catch (e) {} }
  function spent(p, now) { return p.segs.reduce(function (s, g) { return s + ((g[1] || now) - g[0]); }, 0); }
  function on(p) { return p.segs.length && !p.segs[p.segs.length - 1][1]; }
  function start(job) {
    if (load()) { OW.toast('A timer is already running. Stop it first.'); bar(); $('timerBar').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    var now = Date.now();
    store({ customer_id: job.customer_id || '', customer_name: job.customer_name || '', case_id: job.case_id || '', case_no: job.case_no || '', label: job.label || '', note: '', billable: !!job.customer_id, paused: false, people: [{ who: 'me', segs: [[now, null]], done: false }] });
    bar(); $('timerBar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function mutate(fn) { var t = load(); if (!t) return; fn(t, Date.now()); store(t); bar(); }
  function stopAll() {
    var t = load(); if (!t) return; var now = Date.now(), made = [];
    t.people.forEach(function (p) {
      if (on(p)) p.segs[p.segs.length - 1][1] = now;
      var min = Math.round(spent(p, now) / 60000); if (min < 1) return;
      var s = new Date(p.segs[0][0]), e = new Date(p.segs[p.segs.length - 1][1]);
      made.push({ id: OWQC.uid(), who: p.who, customer_id: t.customer_id, case_id: t.case_id, day: ymd(s), start: hm(s), end: ymd(e) === ymd(s) ? hm(e) : '', minutes: min, note: t.note || t.label, billable: t.billable });
    });
    store(null); bar();
    if (!made.length) { OW.toast('Under a minute, so nothing was saved.'); return; }
    send(made.map(function (x) { return ['time', { entry: x }, 'Time, ' + nameOf(x.who) + ', ' + (t.customer_name || 'no customer') + ', ' + hrs(x.minutes) + ' h']; }));
  }
  // save entries through the outbox, then refresh the week
  function send(list) {
    return list.reduce(function (p, a) { return p.then(function (res) { return OWQ.add(a[0], a[1], a[2]).then(function (o) { res.push(o.result); return res; }); }); }, Promise.resolve([])).then(function (res) {
      var bad = res.filter(function (r) { return r !== 'sent'; });
      if (!bad.length) OW.toast('Time saved.');
      else if (bad.indexOf('error') >= 0) OW.toast('The server did not accept some of this time. Tap the status at the top to see why.');
      else OW.toast('Time saved on this phone. It sends when it can.');
      week();
    });
  }
  function bar() {
    var t = load(), el = $('timerBar'); if (!el) return;
    if (!t) { el.hidden = true; el.innerHTML = ''; return; }
    var now = Date.now(), lead = t.people[0], running = t.people.some(on);
    var hs = helpers().filter(function (h) { return !t.people.some(function (p) { return p.who === h.id; }); });
    el.hidden = false;
    el.innerHTML = '<div class="row" style="justify-content:space-between;align-items:flex-start"><div><small class="mute">' + (t.paused ? 'Paused' : 'Timer running') + '</small><h2 style="margin:0">' + E(t.customer_name || 'No customer') + '</h2>' +
      (t.case_no || t.label ? '<small class="mute">' + E([t.case_no, t.label].filter(Boolean).join(' · ')) + '</small>' : '') + '</div><div class="tclock" id="tClock">' + clock(spent(lead, now)) + '</div></div>' +
      '<ul class="tpeople">' + t.people.map(function (p, i) {
        if (!p.segs.length) return '<li><span class="tav">+</span><span><b>' + E(nameOf(p.who)) + '</b><small>Helper · starts when you resume</small></span><span class="tt">0:00</span></li>';
        var started = new Date(p.segs[0][0]), last = p.segs[p.segs.length - 1];
        return '<li><span class="tav">' + E(i ? nameOf(p.who).split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase() : 'Me') + '</span><span><b>' + E(nameOf(p.who)) + '</b><small>' + (i ? 'Helper · ' : '') +
          (p.done ? ampm(hm(started)) + ' to ' + ampm(hm(new Date(last[1]))) : 'since ' + ampm(hm(started))) + '</small></span><span class="tt" data-tp="' + i + '">' + clock(spent(p, now)).replace(/:\d\d$/, '') + '</span>' +
          (i ? (p.done ? '<button type="button" class="b alt sm2" data-tm="back" data-i="' + i + '">Back on</button>' : '<button type="button" class="b alt sm2" data-tm="stop1" data-i="' + i + '">Stop</button>') : '') + '</li>';
      }).join('') + '</ul>' +
      '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">' + (hs.length ? '<select id="tHelp" aria-label="Add a helper"><option value="">+ Helper</option>' + hs.map(function (h) { return '<option value="' + E(h.id) + '">' + E(h.name) + '</option>'; }).join('') + '</select>' : helpers().length ? '' : '<small class="mute">To add a helper, add them in Contacts as type Helper.</small>') +
      '<label class="ck" style="margin:0"><input type="checkbox" id="tBill"' + (t.billable ? ' checked' : '') + (t.customer_id ? '' : ' disabled') + '> Billable</label></div>' +
      '<label for="tNote">What was done</label><input id="tNote" maxlength="300" value="' + E(t.note) + '" placeholder="' + E(t.label || 'For example: set pump block, checked float') + '">' +
      '<div class="row" style="margin-top:10px;gap:8px"><button type="button" class="b red" data-tm="stopall">Stop' + (t.people.length > 1 ? ' all' : '') + ' and save</button><button type="button" class="b alt" data-tm="' + (running ? 'pause' : 'resume') + '">' + (running ? 'Pause' : 'Resume') + '</button><button type="button" class="b alt" data-tm="cancel">Discard</button></div>';
  }
  // the clock ticks without redrawing the form, so typing in "What was done" is never interrupted
  setInterval(function () { var t = load(); if (!t || !$('tClock')) return; var now = Date.now(); $('tClock').textContent = clock(spent(t.people[0], now)); t.people.forEach(function (p, i) { var c = document.querySelector('[data-tp="' + i + '"]'); if (c) c.textContent = clock(spent(p, now)).replace(/:\d\d$/, ''); }); }, 1000);

  // ---- the week
  function week() {
    var box = $('timeL'); if (!box) return;
    var from = ymd(T.week), to = ymd(addDays(T.week, 6));
    $('timeW').textContent = 'Week of ' + T.week.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return Promise.all([OW.api('/admin/api/time?from=' + from + '&to=' + to), OWQ.all().catch(function () { return []; })]).then(function (r) {
      var j = r[0], q = r[1];
      if (j.ok) { T.data = j; LS.set('ow_helpers', JSON.stringify(j.helpers)); LS.set('ow_rates', JSON.stringify(j.rates)); }
      var list = (j.ok ? j.entries : []).slice();
      // what is still on this phone counts too: new and changed entries, and deletes not sent yet
      q.forEach(function (x) {
        if (x.kind === 'time' && x.entry.day >= from && x.entry.day <= to) { list = list.filter(function (e) { return e.id !== x.entry.id; }); list.push(Object.assign({ waiting: true, customer_name: custName(x.entry.customer_id), helper_name: nameOf(x.entry.who) }, x.entry)); }
        if (x.kind === 'time-del') list = list.filter(function (e) { return e.id !== x.del; });
      });
      T.list = list; drawWeek(!j.ok);
    });
  }
  function custName(id) { var c = (A.S.list || []).filter(function (x) { return x.id === id; })[0]; return c ? c.name : ''; }
  function drawWeek(offline) {
    var list = T.list.filter(function (e) { return T.all || e.who === 'me'; }), by = {};
    list.forEach(function (e) {
      var k = e.customer_id || ''; var r = by[k] || (by[k] = { id: k, name: e.customer_name || (k ? custName(k) : 'No customer (paperwork, errands)'), min: 0, bill: 0, open: 0, ids: [] });
      r.min += +e.minutes; if (+e.billable) { r.bill += +e.minutes; if (!e.invoice_id && !e.waiting) { r.open += +e.minutes; r.ids.push(e.id); } }
    });
    var rows = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.min - a.min; }), tot = rows.reduce(function (s, r) { return [s[0] + r.min, s[1] + r.bill, s[2] + r.open]; }, [0, 0, 0]);
    $('timeL').innerHTML = (offline ? '<p class="mute">No signal: showing only time saved on this phone.</p>' : '') +
      (rows.length ? '<div class="tw"><table><thead><tr><th>Customer</th><th class="n">Hours</th><th class="n">Billable</th><th class="n">Not billed</th><th></th></tr></thead><tbody>' + rows.map(function (r) {
        return '<tr><td>' + E(r.name) + '</td><td class="n">' + hrs(r.min) + '</td><td class="n">' + hrs(r.bill) + '</td><td class="n">' + hrs(r.open) + '</td><td>' + (r.open && r.id ? '<button type="button" class="b alt sm2" data-tbill="' + E(r.id) + '">Bill</button>' : '') + '</td></tr>';
      }).join('') + '<tr><td><b>Total</b></td><td class="n"><b>' + hrs(tot[0]) + '</b></td><td class="n"><b>' + hrs(tot[1]) + '</b></td><td class="n"><b>' + hrs(tot[2]) + '</b></td><td></td></tr></tbody></table></div>' : '<p class="mute">No time this week' + (T.all ? '' : ' for you') + '. Start a timer from a customer or a case, or add time by hand.</p>') +
      (list.length ? '<ul class="list tentries">' + list.slice().sort(function (a, b) { return (b.day + b.start) < (a.day + a.start) ? -1 : 1; }).map(function (e) {
        return '<li data-tedit="' + E(e.id) + '" style="cursor:pointer"><span><b>' + E(niceDay(e.day)) + ' · ' + (e.start ? E(ampm(e.start)) + (e.end ? ' to ' + E(ampm(e.end)) : '') + ' · ' : '') + hrs(e.minutes) + ' h</b><small>' +
          E([e.who === 'me' ? '' : (e.helper_name || nameOf(e.who)) + ' (helper)', e.customer_name || 'No customer', e.case_no, e.note].filter(Boolean).join(' · ')) + '</small></span><span class="row" style="gap:6px">' +
          (e.waiting ? '<span class="pill warn">On this phone</span>' : '') + (e.invoice_id ? '<span class="pill">On INV-' + ('0000' + e.bill_num).slice(-5) + '</span>' : +e.billable ? '<span class="pill good">Billable</span>' : '<span class="pill">Not billable</span>') + '</span></li>';
      }).join('') + '</ul>' : '');
    drawSide();
  }

  // ---- add or edit one entry
  function editor(e) {
    T.bill = null; T.edit = e || { id: '', who: 'me', customer_id: (A.S.d && A.S.d.customer.id) || '', case_id: '', day: ymd(new Date()), start: '', end: '', minutes: '', note: '', billable: 1 };
    drawSide();
  }
  function drawSide() {
    var el = $('timeSide'); if (!el) return;
    var e = T.edit;
    if (T.bill) return drawBill();
    if (!e) { el.innerHTML = ''; return; }
    var locked = !!e.invoice_id;
    el.innerHTML = '<div class="card" style="border:2px solid var(--amber);margin-top:10px"><h3 style="margin:0 0 6px">' + (e.id ? 'Time entry' : 'Add time') + '</h3>' + (locked ? '<p class="mute">This time is on an invoice, so it can no longer be changed here.</p>' : '') +
      '<div class="two"><div><label for="te_who">Who</label><select id="te_who"><option value="me">You</option>' + helpers().map(function (h) { return '<option value="' + E(h.id) + '"' + (e.who === h.id ? ' selected' : '') + '>' + E(h.name) + ' (helper)</option>'; }).join('') + '</select></div>' +
      '<div><label for="te_c">Customer</label><select id="te_c"><option value="">No customer (paperwork, errands)</option>' + (A.S.list || []).map(function (c) { return '<option value="' + E(c.id) + '"' + (e.customer_id === c.id ? ' selected' : '') + '>' + E(c.name) + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="te_d">Date</label><input id="te_d" type="date" value="' + E(e.day) + '"></div><div><label for="te_h">Hours</label><input id="te_h" inputmode="decimal" value="' + (e.minutes ? hrs(e.minutes) : '') + '" placeholder="1.5"></div>' +
      '<div><label for="te_s">Start (optional)</label><input id="te_s" type="time" value="' + E(e.start) + '"></div><div><label for="te_e">End (optional)</label><input id="te_e" type="time" value="' + E(e.end) + '"></div></div>' +
      '<p class="mute sm" style="margin:4px 0 0">With a start and an end, the hours fill in by themselves.</p>' +
      '<label for="te_n">What was done</label><input id="te_n" maxlength="300" value="' + E(e.note) + '">' +
      '<label class="ck"><input type="checkbox" id="te_b"' + (+e.billable ? ' checked' : '') + '> Billable</label>' + (e.case_no ? '<p class="mute sm">Case ' + E(e.case_no) + '</p>' : '') +
      '<div class="row" style="margin-top:10px"><button type="button" class="b" data-te="save"' + (locked ? ' disabled' : '') + '>Save</button><button type="button" class="b alt" data-te="x">Cancel</button>' + (e.id && !locked ? '<button type="button" class="b alt" data-te="del">Delete</button>' : '') + '</div><div class="msg" id="teM" role="status"></div></div>';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function fromInputs() {
    var s = $('te_s').value, en = $('te_e').value, h = OWI.n($('te_h').value), min = h !== null ? Math.round(h * 60) : null;
    if (s && en) { var a = +s.slice(0, 2) * 60 + +s.slice(3), b = +en.slice(0, 2) * 60 + +en.slice(3); if (b > a) min = b - a; }
    return { id: T.edit.id || OWQC.uid(), who: $('te_who').value, customer_id: $('te_c').value, case_id: T.edit.customer_id === $('te_c').value ? T.edit.case_id || '' : '', day: $('te_d').value, start: s, end: en, minutes: min, note: $('te_n').value.trim(), billable: $('te_b').checked && !!$('te_c').value };
  }

  // ---- bill a customer's unbilled hours
  function drawBill() {
    var b = T.bill, el = $('timeSide'), r = rates(), ids = {};
    var es = T.list.filter(function (e) { return e.customer_id === b.customer_id && +e.billable && !e.invoice_id && !e.waiting; });
    es.forEach(function (e) { ids[e.who] = (ids[e.who] || 0) + +e.minutes; });
    var rateOf = function (w) { return w === 'me' ? r.me : (r.by && r.by[w]) || r.helper; };
    el.innerHTML = '<div class="card" style="border:2px solid var(--amber);margin-top:10px"><h3 style="margin:0 0 6px">Bill ' + E(custName(b.customer_id)) + '</h3><p class="mute" style="margin:0 0 6px">Makes a draft invoice with a labor line for each entry. You can change it under Invoices before sending.</p>' +
      '<ul class="list">' + es.map(function (e) { return '<li><label class="ck" style="margin:0"><input type="checkbox" data-tb="' + E(e.id) + '" checked> ' + E(niceDay(e.day)) + ' · ' + E(e.who === 'me' ? 'You' : (e.helper_name || nameOf(e.who))) + ' · ' + hrs(e.minutes) + ' h' + (e.note ? ' · ' + E(e.note) : '') + '</label></li>'; }).join('') + '</ul>' +
      '<div class="two">' + Object.keys(ids).map(function (w) { var v = rateOf(w); return '<div><label for="tr_' + E(w) + '">' + E(w === 'me' ? 'Your rate' : nameOf(w) + "'s rate") + ' ($/h)</label><input id="tr_' + E(w) + '" data-trate="' + E(w) + '" inputmode="decimal" value="' + (v == null ? '' : v) + '" placeholder="' + (w === 'me' ? '125' : 'Leave blank to leave off') + '"></div>'; }).join('') + '</div>' +
      '<p class="mute sm">Anyone with no rate is left off the invoice.</p><div class="row" style="margin-top:10px"><button type="button" class="b" data-tbgo="1">Make draft invoice</button><button type="button" class="b alt" data-te="x">Cancel</button></div><div class="msg" id="tbM" role="status"></div></div>';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function drawRates() {
    var r = rates(), el = $('timeSide'); T.edit = null; T.bill = null;
    el.innerHTML = '<div class="card" style="border:2px solid var(--amber);margin-top:10px"><h3 style="margin:0 0 6px">Hourly rates</h3><p class="mute" style="margin:0 0 6px">Used to fill in "Bill". You can change them there for one invoice. Leave a helper blank until you decide.</p>' +
      '<div class="two"><div><label for="rt_me">Your rate ($/h)</label><input id="rt_me" inputmode="decimal" value="' + (r.me == null ? '' : r.me) + '"></div><div><label for="rt_h">Helpers, by default ($/h)</label><input id="rt_h" inputmode="decimal" value="' + (r.helper == null ? '' : r.helper) + '"></div>' +
      helpers().map(function (h) { return '<div><label for="rt_' + E(h.id) + '">' + E(h.name) + ' ($/h)</label><input id="rt_' + E(h.id) + '" data-rby="' + E(h.id) + '" inputmode="decimal" value="' + ((r.by || {})[h.id] == null ? '' : r.by[h.id]) + '" placeholder="Default"></div>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:10px"><button type="button" class="b" data-rsave="1">Save rates</button><button type="button" class="b alt" data-te="x">Cancel</button></div><div class="msg" id="rtM" role="status"></div></div>';
  }

  // ---- clicks and typing
  document.addEventListener('click', function (ev) {
    var t = ev.target, a;
    if ((a = t.closest('[data-tm]'))) {
      var k = a.getAttribute('data-tm'), i = +a.getAttribute('data-i');
      if (k === 'stopall') return stopAll();
      if (k === 'pause') return mutate(function (x, now) { x.paused = true; x.people.forEach(function (p) { if (on(p)) p.segs[p.segs.length - 1][1] = now; }); });
      if (k === 'resume') return mutate(function (x, now) { x.paused = false; x.people.forEach(function (p) { if (!p.done) p.segs.push([now, null]); }); });
      if (k === 'stop1') return mutate(function (x, now) { var p = x.people[i]; if (on(p)) p.segs[p.segs.length - 1][1] = now; p.done = true; });
      if (k === 'back') return mutate(function (x, now) { var p = x.people[i]; p.done = false; if (!x.paused) p.segs.push([now, null]); });
      // discarding takes two taps
      if (k === 'cancel') { if (a.getAttribute('data-armed') !== '1') { a.setAttribute('data-armed', '1'); a.textContent = 'Tap again to discard this time'; a.classList.add('red'); return; } store(null); bar(); OW.toast('Timer discarded.'); return; }
    }
    if (t.id === 'tPrev') { T.week = addDays(T.week, -7); return week(); }
    if (t.id === 'tNext') { T.week = addDays(T.week, 7); return week(); }
    if ((a = t.closest('[data-tall]'))) { T.all = a.getAttribute('data-tall') === '1'; document.querySelectorAll('[data-tall]').forEach(function (b) { b.classList.toggle('on', b === a); b.setAttribute('aria-pressed', b === a); }); return drawWeek(); }
    if (t.id === 'tAdd') return editor();
    if (t.id === 'tRates') return drawRates();
    if ((a = t.closest('[data-tedit]'))) { var e = T.list.filter(function (x) { return x.id === a.getAttribute('data-tedit'); })[0]; if (e) editor(Object.assign({}, e)); return; }
    if ((a = t.closest('[data-tbill]'))) { T.edit = null; T.bill = { customer_id: a.getAttribute('data-tbill') }; return drawSide(); }
    if ((a = t.closest('[data-te]'))) {
      var c = a.getAttribute('data-te');
      if (c === 'x') { T.edit = null; T.bill = null; $('timeSide').innerHTML = ''; return; }
      if (c === 'save') {
        var x = fromInputs(), m = $('teM');
        if (!x.day) { m.className = 'msg err'; m.textContent = 'Choose the date.'; return; }
        if (!(x.minutes >= 1)) { m.className = 'msg err'; m.textContent = 'Enter the hours, like 1.5, or a start and an end.'; return; }
        T.edit = null; $('timeSide').innerHTML = '';
        return send([['time', { entry: x }, 'Time, ' + nameOf(x.who) + ', ' + (custName(x.customer_id) || 'no customer') + ', ' + hrs(x.minutes) + ' h']]);
      }
      if (c === 'del') {
        if (a.getAttribute('data-armed') !== '1') { a.setAttribute('data-armed', '1'); a.textContent = 'Tap again to delete'; a.classList.add('red'); return; }
        var id = T.edit.id; T.edit = null; $('timeSide').innerHTML = '';
        return send([['time-del', { del: id }, 'Delete time entry']]);
      }
    }
    if (t.closest('[data-tbgo]')) {
      var ids = [].slice.call(document.querySelectorAll('[data-tb]')).filter(function (b) { return b.checked; }).map(function (b) { return b.getAttribute('data-tb'); }), rt = {};
      document.querySelectorAll('[data-trate]').forEach(function (inp) { if (inp.value.trim()) rt[inp.getAttribute('data-trate')] = inp.value.trim(); });
      var bm = $('tbM'); bm.className = 'msg'; bm.textContent = 'Making the invoice...';
      return OW.api('/admin/api/time-bill', { customer_id: T.bill.customer_id, ids: ids, rates: rt }).then(function (j) {
        if (!j.ok) { bm.className = 'msg err'; bm.textContent = j.offline ? 'Billing needs signal. Try again when you have it.' : j.error; return; }
        T.bill = null; $('timeSide').innerHTML = ''; OW.toast('Draft ' + j.no + ' made' + (j.left ? '; ' + j.left + ' entries with no rate were left off' : '') + '. Finish and send it under Invoices.'); week(); A.refresh();
      });
    }
    if (t.closest('[data-rsave]')) {
      var by = {}; document.querySelectorAll('[data-rby]').forEach(function (inp) { by[inp.getAttribute('data-rby')] = inp.value.trim(); });
      return OW.api('/admin/api/rates', { me: $('rt_me').value.trim(), helper: $('rt_h').value.trim(), by: by }).then(function (j) {
        if (!j.ok) { var rm = $('rtM'); rm.className = 'msg err'; rm.textContent = j.offline ? 'Saving rates needs signal.' : j.error; return; }
        if (T.data) T.data.rates = j.rates; LS.set('ow_rates', JSON.stringify(j.rates)); $('timeSide').innerHTML = ''; OW.toast('Rates saved.');
      });
    }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.id === 'tHelp' && t.value) { var w = t.value; return mutate(function (x, now) { x.people.push({ who: w, segs: x.paused ? [] : [[now, null]], done: false }); }); }
    if (t.id === 'tBill') return mutate(function (x) { x.billable = t.checked; });
    if (t.id === 'te_s' || t.id === 'te_e') { var s = $('te_s').value, e = $('te_e').value; if (s && e) { var a = +s.slice(0, 2) * 60 + +s.slice(3), b = +e.slice(0, 2) * 60 + +e.slice(3); if (b > a) $('te_h').value = hrs(b - a); } }
  });
  document.addEventListener('input', function (ev) { if (ev.target.id === 'tNote') { var t = load(); if (t) { t.note = ev.target.value; store(t); } } });
  OWQ.on(function (evn, x) { if (evn === 'sent' && x && /^time/.test(x.kind)) week(); });

  window.OWT = { start: start, week: week, bar: bar };
  bar(); setTimeout(week, 600);
})();
