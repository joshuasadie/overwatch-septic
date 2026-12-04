// Admin > Emails: the emails the site sends on its own. Wording, timing and an on/off switch for each.
(function () {
  var $ = OW.$, E = OW.esc, L = null, cur = null, loaded = false;
  function load() { return OW.api('/admin/api/emails').then(function (j) { if (!j.ok) return; L = j.emails; draw(); }); }
  var sw = function (on, id) { return '<button type="button" class="esw' + (on ? '' : ' off') + '" role="switch" aria-checked="' + !!on + '"' + (id ? ' id="' + id + '"' : '') + ' aria-label="Send this email"></button>'; };
  function draw() {
    var b = $('emBody'); if (!b || !L) return;
    if (!cur) {
      var groups = {}; L.forEach(function (x) { (groups[x.group] = groups[x.group] || []).push(x); });
      b.innerHTML = '<p class="mute" style="margin:0 0 6px">The emails the site sends by itself. Tap one to change its wording or timing. Every email to a customer still sends you a copy.</p>' +
        Object.keys(groups).map(function (g) { return '<h3 class="emg">' + E(g) + '</h3><ul class="list">' + groups[g].map(function (x) { return '<li class="emi" data-em="' + x.k + '" tabindex="0"><span><b>' + E(x.title) + (x.edited ? ' <span class="pill mute">edited</span>' : '') + '</b><small>' + E(x.on ? x.when : 'Turned off') + '</small></span>' + (x.fixed ? '<span class="pill mute">Always sent</span>' : '<span class="esw' + (x.on ? '' : ' off') + '" aria-hidden="true"></span>') + '</li>'; }).join('') + '</ul>'; }).join('') ;
      return;
    }
    var x = cur;
    b.innerHTML = '<div class="row" style="justify-content:space-between;align-items:center"><h3 style="margin:0">' + E(x.title) + '</h3>' + (x.fixed ? '<span class="pill mute">Always sent</span>' : '<span class="row" style="gap:8px;align-items:center"><span class="sm">Send this email</span>' + sw(x.on, 'em_on') + '</span>') + '</div>' +
      (x.note ? '<p class="mute sm" style="margin:4px 0">' + E(x.note) + '</p>' : '') +
      (x.days ? '<label for="em_days">When</label><div class="row" style="align-items:center;gap:8px"><input id="em_days" inputmode="numeric" style="width:70px" value="' + x.days_now + '"><span>' + E(x.days.label) + '</span></div>' : '<p class="sm" style="margin:6px 0"><b>When:</b> ' + E(x.when) + '</p>') +
      '<label for="em_s">Subject</label><input id="em_s" maxlength="200" value="' + E(x.subject) + '">' +
      '<label for="em_b">Message</label><textarea id="em_b" maxlength="4000" style="min-height:260px">' + E(x.body) + '</textarea>' +
      (x.extra ? '<label for="em_x">' + E(x.extra.label) + '</label><textarea id="em_x" maxlength="600" style="min-height:80px">' + E(x.extra.text) + '</textarea>' : '') +
      '<label>Tap to add a blank where the cursor is</label><div class="row emchips" style="gap:4px">' + x.vars.map(function (v) { return '<button type="button" class="emchip" data-v="' + E(v) + '">' + E(v) + '</button>'; }).join('') + '</div>' +
      '<p class="mute sm">Blanks in braces, like {first name}, fill in for each customer. A blank with nothing to fill (no note, say) disappears.</p>' +
      '<div class="row" style="margin-top:10px"><button type="button" class="b" id="em_save">Save</button><button type="button" class="b alt" id="em_pv">Preview</button><button type="button" class="b alt" id="em_test">Send me a test</button>' + (x.edited ? '<button type="button" class="b alt" id="em_reset">Back to original</button>' : '') + '<button type="button" class="b alt" id="em_x0">Back</button></div><div class="msg" id="em_m" role="status"></div><div id="em_view"></div>';
    var last = $('em_b');
    ['em_s', 'em_b', 'em_x'].forEach(function (id) { if ($(id)) $(id).addEventListener('focus', function () { last = $(id); }); });
    b.querySelectorAll('.emchip').forEach(function (c) { c.onclick = function () { var t = last, v = '{' + c.getAttribute('data-v') + '}', s = t.selectionStart == null ? t.value.length : t.selectionStart, e = t.selectionEnd == null ? s : t.selectionEnd; t.value = t.value.slice(0, s) + v + t.value.slice(e); t.focus(); t.selectionStart = t.selectionEnd = s + v.length; }; });
    if ($('em_on')) $('em_on').onclick = function () { var on = this.classList.toggle('off') === false; this.setAttribute('aria-checked', String(on)); };
    var body = function () { return { k: x.k, on: x.fixed || !$('em_on').classList.contains('off'), days: x.days ? Number($('em_days').value) : undefined, subject: $('em_s').value, body: $('em_b').value, extra: $('em_x') ? $('em_x').value : undefined }; };
    var msg = function (t, err) { $('em_m').className = 'msg' + (err ? ' err' : ''); $('em_m').textContent = t; };
    var show = function (j) { $('em_view').innerHTML = '<div class="empv"><div class="mute sm">Preview, filled in for ' + E(j.to) + '</div><b>' + E(j.subject) + '</b><div style="white-space:pre-wrap;margin-top:6px">' + E(j.text) + '</div></div>'; };
    $('em_pv').onclick = function () { msg('Loading…'); OW.api('/admin/api/email-preview', body()).then(function (j) { if (!j.ok) return msg(j.error, true); msg(''); show(j); }); };
    $('em_test').onclick = function () { msg('Sending…'); OW.api('/admin/api/email-test', body()).then(function (j) { j.ok ? msg('Test sent to ' + j.sent + '.') : msg(j.error, true); }); };
    $('em_save').onclick = function () { msg('Saving…'); OW.api('/admin/api/emails', body()).then(function (j) { if (!j.ok) return msg(j.error, true); L = j.emails; cur = null; draw(); OW.toast('Saved. The next ' + x.title.toLowerCase() + ' uses it.'); }); };
    if ($('em_reset')) $('em_reset').onclick = function () { if (!confirm('Put back the original wording and timing for this email?')) return; OW.api('/admin/api/emails', { k: x.k, reset: true }).then(function (j) { if (!j.ok) return msg(j.error, true); L = j.emails; cur = L.filter(function (q) { return q.k === x.k; })[0]; draw(); OW.toast('Back to the original.'); }); };
    $('em_x0').onclick = function () { cur = null; draw(); };
  }
  document.addEventListener('click', function (e) {
    var li = e.target.closest && e.target.closest('#emBody .emi'); if (!li) return;
    cur = L.filter(function (q) { return q.k === li.getAttribute('data-em'); })[0]; draw(); $('emBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('emi')) e.target.click(); });
  var box = $('emBox'); if (box) box.addEventListener('toggle', function () { if (box.open && !loaded) { loaded = true; load(); } });
  window.OWE = { load: load };
})();
