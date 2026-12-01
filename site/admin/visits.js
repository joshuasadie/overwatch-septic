// Scheduled visits on the customer page: schedule, change the date, cancel.
// The emails themselves go from the server (two days before, the day before); this only sets the date.
(function () {
  var A = window.OWA, $ = OW.$, E = OW.esc, V = { c: null, list: [], edit: null };
  function pad(n) { return ('0' + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nice(s) { return new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function addD(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
  var SENT = { first: 'The first email went to the customer.', remind: 'The reminder went to the customer.', moved: 'The customer was told about the new date.', canceled: 'The customer was told the visit is canceled.' };

  function load(c) { V.c = c; V.edit = null; return OW.api('/admin/api/visits?customer_id=' + c.id).then(function (j) { V.list = j.ok ? j.visits : []; draw(); }); }
  function form(v) { V.edit = v || { id: '', day: addD(ymd(new Date()), 2), slot: '', pump_off: true, note: '' }; draw(); var b = $('visitsBox'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  // what will happen, in plain words, before you press Schedule
  function preview() {
    var day = $('vs_d').value, pump = $('vs_p').checked, slot = $('vs_s').value, t = ymd(new Date()); if (!day) return '';
    var d = Math.round((new Date(day + 'T12:00:00') - new Date(t + 'T12:00:00')) / 864e5), at = slot ? ' ' + slot : '';
    if (d < 0) return '<li>That date has passed.</li>';
    if (!V.c.email) return '<li>This customer has no email address, so no emails will go out. Add one under Edit.</li>';
    if (d === 0) return '<li>Today: no emails go out for a same-day visit.</li>';
    var out = [];
    if (pump) {
      if (d >= 2) out.push('<li><b>' + (d === 2 ? 'Right away' : nice(addD(day, -2)) + ', about 7 AM') + ':</b> email asking them to turn off the pump tomorrow, and saying you\'ll be there ' + nice(day) + at + '.</li>', '<li><b>' + nice(addD(day, -1)) + ', about 7 AM:</b> short reminder to turn off the pump today.</li>');
      else out.push('<li><b>Right away:</b> email asking them to turn off the pump today, and saying you\'ll be there tomorrow' + at + '.</li>');
    } else out.push('<li><b>' + (d <= 2 ? 'Right away' : nice(addD(day, -2)) + ', about 7 AM') + ':</b> email saying you\'ll be there ' + nice(day) + at + '.</li>');
    out.push('<li><b>' + nice(day) + ':</b> saving an inspection that day completes the visit.</li>');
    return out.join('');
  }
  function draw() {
    var b = $('visitsBox'); if (!b || !V.c) return;
    var v = V.edit, h = '';
    if (v) h += '<div class="card" style="border:2px solid var(--amber);margin-top:10px"><h3 style="margin:0 0 6px">' + (v.id ? 'Change the visit' : 'Schedule a visit') + '</h3>' +
      '<div class="two"><div><label for="vs_d">Date on site</label><input id="vs_d" type="date" value="' + E(v.day) + '" min="' + ymd(new Date()) + '"></div><div><label for="vs_s">Time (optional)</label><select id="vs_s"><option value="">Any time</option><option value="morning"' + (v.slot === 'morning' ? ' selected' : '') + '>Morning</option><option value="afternoon"' + (v.slot === 'afternoon' ? ' selected' : '') + '>Afternoon</option></select></div></div>' +
      '<label class="ck"><input type="checkbox" id="vs_p"' + (v.pump_off ? ' checked' : '') + '> <span><b>Ask them to turn off the pump to the drain field the day before</b><br><span class="mute sm">So water builds up in the pump tank for the flow tests.</span></span></label>' +
      '<div class="vplan"><b>What happens</b><ul id="vs_plan">' + '</ul></div>' +
      '<label for="vs_n">Note for the customer (optional)</label><input id="vs_n" maxlength="300" value="' + E(v.note) + '" placeholder="For example: please unlock the side gate.">' +
      '<div class="row" style="margin-top:10px"><button type="button" class="b" data-vs="save">' + (v.id ? 'Save the new date' : 'Schedule') + '</button><button type="button" class="b alt" data-vs="x">Cancel</button></div><div class="msg" id="vsM" role="status"></div></div>';
    var up = V.list.filter(function (x) { return x.status === 'scheduled'; });
    if (up.length) h += '<h3 style="margin:16px 0 4px">Visits</h3><ul class="list">' + up.map(function (x) {
      return '<li><span><b>' + E(nice(x.day)) + (x.slot ? ' · ' + E(x.slot[0].toUpperCase() + x.slot.slice(1)) : '') + '</b><small>' + E(x.plan || '') + (x.pump_off ? '' : ' · no pump-off request') + '</small></span><span class="row"><span class="pill warn">Scheduled</span>' +
        '<button type="button" class="b alt" data-vchg="' + E(x.id) + '">Change date</button><button type="button" class="b alt" data-vcan="' + E(x.id) + '">Cancel visit</button></span></li>';
    }).join('') + '</ul>';
    b.innerHTML = h;
    if (v) $('vs_plan').innerHTML = preview();
  }
  document.addEventListener('change', function (e) { if (/^vs_[dsp]$/.test(e.target.id) && $('vs_plan')) $('vs_plan').innerHTML = preview(); });
  document.addEventListener('input', function (e) { if (e.target.id === 'vs_d' && $('vs_plan')) $('vs_plan').innerHTML = preview(); });
  document.addEventListener('click', function (e) {
    var t = e.target, a;
    if ((a = t.closest('[data-vs]'))) {
      if (a.getAttribute('data-vs') === 'x') { V.edit = null; return draw(); }
      var m = $('vsM'), body = { day: $('vs_d').value, slot: $('vs_s').value, pump_off: $('vs_p').checked, note: $('vs_n').value.trim() };
      if (!body.day) { m.className = 'msg err'; m.textContent = 'Choose the date you will be on site.'; return; }
      m.className = 'msg'; m.textContent = 'Saving…'; a.disabled = true;
      var p = V.edit.id ? OW.api('/admin/api/visit-change', Object.assign({ id: V.edit.id }, body)) : OW.api('/admin/api/visit', Object.assign({ customer_id: V.c.id }, body));
      return p.then(function (j) {
        a.disabled = false;
        if (!j.ok) { m.className = 'msg err'; m.textContent = j.offline ? 'Scheduling needs signal, because it may email the customer right away. Try again when you have signal.' : j.error; return; }
        OW.toast((V.edit.id ? 'Visit changed. ' : 'Visit scheduled. ') + (SENT[j.sent] || (j.noEmail ? 'No emails will go out: the customer has no email address.' : 'Emails will go out on schedule.')));
        load(V.c);
      });
    }
    if ((a = t.closest('[data-vchg]'))) { var v = V.list.filter(function (x) { return x.id === a.getAttribute('data-vchg'); })[0]; if (v) form(Object.assign({}, v)); return; }
    if ((a = t.closest('[data-vcan]'))) {
      // canceling may email the customer, so it takes two taps
      if (a.getAttribute('data-armed') !== '1') { a.setAttribute('data-armed', '1'); a.textContent = 'Tap again to cancel'; a.classList.add('red'); return; }
      return OW.api('/admin/api/visit-cancel', { id: a.getAttribute('data-vcan') }).then(function (j) {
        if (!j.ok) return OW.toast(j.offline ? 'Canceling needs signal.' : j.error);
        OW.toast('Visit canceled. ' + (SENT[j.sent] || 'Nothing had been sent, so the customer was not emailed.')); load(V.c);
      });
    }
  });
  window.OWV = { load: load, form: form };
})();
