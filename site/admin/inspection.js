/* Admin: the inspection report form (modeled on the certified operator maintenance/monitoring report) and the report previews. */
(function () {
  var $ = OW.$, E = OW.esc, A = window.OWA, OWI = window.OWI;
  var D = null, ctx = null, draftKey = '', timer = null, photos = [], secN = 0, EDIT = null;

  var tri = function (s, k) { return '<span class="tri" data-s="' + s + '" data-i="' + k + '"><button type="button" data-v="yes" aria-pressed="false">Yes</button><button type="button" data-v="no" aria-pressed="false">No</button><button type="button" data-v="na" aria-pressed="false">N/A</button></span>'; };
  var fld = function (id, label, extra, cls) { return '<div><label for="' + id + '">' + label + '</label><input id="' + id + '" ' + (extra || '') + (cls ? ' class="' + cls + '"' : '') + '></div>'; };
  var dec = 'inputmode="decimal" autocomplete="off"';
  var fm = function (id) { return '<div class="fm" id="FM_' + id + '"></div>'; };
  var auto = function (id, label) { return '<div><label for="' + id + '">' + label + '</label><input id="' + id + '" readonly tabindex="-1" class="auto">' + fm(id) + '</div>'; };
  var val = function (id) { var e = $(id); return e ? e.value.trim() : ''; };
  var num = function (id) { return OWI.n(val(id)); };
  // sections are collected first, then laid out: drip systems use the order of the drip supplemental form
  var SEC = [];
  var det = function (title, body, open, id) { SEC.push({ t: title, b: body, o: open, id: id || '' }); return ''; };
  var secHtml = function (x) { return '<details class="fcard"' + (x.o ? ' open' : '') + '><summary><h3>' + (++secN) + '. ' + x.t + '</h3><span class="pill mute" id="' + x.id + '"></span></summary><div class="fbody">' + x.b + '</div></details>'; };
  var today = function () { return new Date().toISOString().slice(0, 10); };
  var addDays = function (iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  function checklist(sec) { return sec.items.map(function (it) { return '<div class="item"><span>' + E(it[1]) + '</span>' + tri(sec.k, it[0]) + '</div>'; }).join(''); }
  function latRow(i, l) {
    l = l || {}; var f = function (k, v, c) { return '<td><input id="lat_' + k + '_' + i + '" ' + dec + (c ? ' class="' + c + '"' : '') + ' value="' + E(v == null ? '' : v) + '" aria-label="Lateral ' + (i + 1) + ' ' + k + '"></td>'; };
    return '<tr data-lat="' + i + '"><td>' + (i + 1) + '</td>' + f('len', l.length) + f('des', l.design) + f('tu', '') + f('last', l.last) + f('base', l.baseline) + f('left', '') + f('adj', '') + '<td id="lat_pc_' + i + '" class="sm"></td></tr>';
  }

  function permitBanner(sys) {
    var pi = OWI.permitInfo(sys.permit, today()); if (pi.expired) return '<div class="note" role="alert"><b>The operation permit expired ' + E(OW.date(pi.expires)) + '.</b> Ask the owner and the county about renewal (the owner applies within 30 days of expiry). This shows on every visit until the permit date is updated in System setup.</div>';
    if (pi.days !== null && pi.days <= 90) return '<div class="note"><b>The operation permit expires ' + E(OW.date(pi.expires)) + ' (in ' + pi.days + ' days).</b> Remind the owner to apply for renewal.</div>';
    return '';
  }
  function tankBody(t, simple) {
    var id = t.id, f = function (k, label, v, extra) { return fld('x_' + id + '_' + k, label, dec + ' value="' + E(v == null ? '' : v) + '"' + (extra || '')); }, fl = t.floats || {};
    var h = OWI.TANK_ITEMS[t.kind].map(function (it) { return '<div class="item"><span>' + E(it[1]) + '</span>' + tri('t_' + id, it[0]) + '</div>'; }).join('');
    h += '<h4>Tank details (saved for next time)</h4><div class="two">' + f('gal', 'Tank size (gal)', t.gal) + '<div><label for="x_' + id + '_shape">Shape</label><select id="x_' + id + '_shape"><option value="rect"' + (t.shape === 'round' ? '' : ' selected') + '>Rectangular</option><option value="round"' + (t.shape === 'round' ? ' selected' : '') + '>Round</option></select></div>' + f('a', 'Inside length or diameter (in)', t.a) + '<div id="x_' + id + '_bw">' + f('b', 'Inside width (in)', t.b) + '</div></div>';
    if (t.kind === 'septic' && simple) return '<div class="three">' + fld('x_' + id + '_sl', 'Sludge (in)', dec) + fld('x_' + id + '_sc', 'Scum (in)', dec) + fld('x_' + id + '_td', 'Total depth (in)', dec) + '</div>' + pickPump('x_' + id + '_pn', 'Needs pumping, or O.K. for now') + '<div hidden>' + h + f('ld', 'Liquid depth (in)', t.liquid_depth) + auto('x_' + id + '_slp', 'Sludge, % of liquid depth') + fld('x_' + id + '_pd', 'Date of last pumpout', 'type="date"') + '</div>';
    if (t.kind === 'septic') return h + '<div class="two">' + f('ld', 'Liquid depth (in)', t.liquid_depth) + '</div><div class="three">' + fld('x_' + id + '_sc', 'Scum (in)', dec) + fld('x_' + id + '_sl', 'Sludge (in)', dec) + auto('x_' + id + '_slp', 'Sludge, % of liquid depth') + '</div><div class="two">' + fld('x_' + id + '_pd', 'Date of last pumpout', 'type="date"') + '<div><label for="x_' + id + '_pn">Pumping needed?</label><select id="x_' + id + '_pn"><option>No</option><option>Yes</option></select></div></div>';
    return h + '<div class="two"><div><label for="x_' + id + '_gpi">Gallons per inch</label><input id="x_' + id + '_gpi" ' + dec + ' value="' + E(t.gpi == null ? '' : t.gpi) + '">' + fm('x_' + id + '_gpi') + '</div>' + f('dpdr', 'Design PDR, pump delivery rate (gpm)', t.design_pdr) + '</div>' +
      '<h4>Float settings (inches above tank bottom, lowest to highest)</h4><div class="two">' + f('foff', 'Pump off', fl.off) + f('ft', 'Timed float (if there is one)', fl.timed) + f('fon', 'Pump on', fl.on) + f('fa', 'Alarm', fl.alarm) + '</div><div class="two">' + fld('x_' + id + '_amps', 'Pump running amps (A)', dec) + '</div><div class="two">' + auto('x_' + id + '_draw', 'Drawdown (in)') + auto('x_' + id + '_dose', 'Dose volume (gal)') + '</div>' +
      '<h4>Pump rate test</h4><div class="calc">' + calcRow('x_' + id + '_off', 'Water level, pump off (start)', 'in', false) + calcRow('x_' + id + '_on', 'Water level, pump on (after run)', 'in', false) + calcRow('x_' + id + '_dp', 'Depth pumped', 'in', true) + calcRow('x_' + id + '_vol', 'Volume pumped', 'gal', true) + calcRow('x_' + id + '_min', 'Divided by minutes', 'min', false) + calcRow('x_' + id + '_pdr', 'Measured PDR (pump delivery rate)', 'gpm', true) + calcRow('x_' + id + '_eff', 'PDR efficiency', '%', true) + '</div><p class="note" id="x_' + id + '_warn" hidden></p>';
  }
  function cardRow(l, i, extra) { return '<div class="item" data-row="' + i + '"' + (extra ? ' data-new="1"' : '') + '><span class="rl">' + E(l) + '</span>' + tri('k_' + cardRow.cid, i) + '</div>'; }
  function cardBody(cd) {
    cardRow.cid = cd.id;
    return '<div data-card="' + E(cd.id) + '" class="kcard">' + (cd.items || []).map(function (l, i) { return cardRow(l, i); }).join('') + '</div><div class="row" style="margin-top:8px"><input id="kn_' + E(cd.id) + '" maxlength="120" placeholder="Add a check for this system" aria-label="New check for ' + E(cd.title) + '" style="flex:1 1 220px"><button type="button" class="b alt" data-addrow="' + E(cd.id) + '">Add check</button></div><p class="mute sm">A check you add is kept for this system\'s future visits. Remove it in System setup.</p>';
  }
  function build(sys, prev) {
    sys = sys || {}; secN = 0; SEC = []; var drip = sys.zone_word === 'Zone'; var h = '<h2>New inspection</h2><p class="mute" style="margin:0 0 6px">' + (drip ? 'Drip system: this is the Supplemental Report Form for Wastewater Drip Systems. ' : '') + 'Blue boxes fill in by themselves. Your answers are saved on this device as you go.</p><div class="row" style="justify-content:space-between"><span class="pill good" id="saved">Not saved yet</span><span class="pill warn" id="needs">0 items need attention</span></div>' + permitBanner(sys) + '<form id="inf" novalidate>';
    h += det('System and visit', '<div class="two">' + fld('i_date', 'Date of inspection', 'type="date" value="' + today() + '"') + '<div><label for="i_type">Type of inspection</label><select id="i_type">' + OWI.TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></div>' +
      fld('s_desc', 'Type of system', 'value="' + E(sys.sys_desc || (D.customer.sys_type ? 'Type ' + D.customer.sys_type : '')) + '"') + fld('s_flow', 'Design flow (gpd)', dec + ' value="' + E(sys.design_flow == null ? '' : sys.design_flow) + '"') +
      fld('s_sgal', 'Septic tank (gal)', dec + ' value="' + E(sys.septic_gal == null ? '' : sys.septic_gal) + '"') + fld('s_ld', 'Liquid depth (in)', dec + ' value="' + E(sys.liquid_depth == null ? '' : sys.liquid_depth) + '"') +
      fld('s_pgal', 'Pump tank (gal)', dec + ' value="' + E(sys.pump_gal == null ? '' : sys.pump_gal) + '"') + '<div><label for="s_shape">Pump tank shape</label><select id="s_shape"><option value="rect"' + (sys.tank_shape === 'rect' || !sys.tank_shape ? ' selected' : '') + '>Rectangular</option><option value="round"' + (sys.tank_shape === 'round' ? ' selected' : '') + '>Round</option></select></div>' +
      fld('s_a', 'Inside length or diameter (in)', dec + ' value="' + E(sys.tank_a == null ? '' : sys.tank_a) + '"') + '<div id="s_bw">' + fld('s_b', 'Inside width (in)', dec + ' value="' + E(sys.tank_b == null ? '' : sys.tank_b) + '"') + '</div>' +
      '<div><label for="s_gpi">Pump tank gallons per inch</label><input id="s_gpi" ' + dec + ' value="' + E(sys.gpi == null ? '' : sys.gpi) + '">' + fm('s_gpi') + '</div>' + fld('s_dpdr', 'Design PDR, pump delivery rate (gpm)', dec + ' value="' + E(sys.design_pdr == null ? '' : sys.design_pdr) + '"') + fld('s_dhead', 'Design head at that rate (ft)', dec + ' value="' + E(sys.design_head == null ? '' : sys.design_head) + '"') + '</div>' +
      '<p class="mute sm">Owner, permit and system details come from the customer. Tank sizes, design numbers and laterals are saved here after your first report, so you type them once.</p>' +
      '<div class="two">' + auto('a_days', 'Days since last inspection') + auto('a_last', 'Last inspection') + '</div>' +
      '<h4>Malfunction</h4><label class="ck"><input type="checkbox" id="mf_on"> Malfunction found at this visit</label><div id="mf_box" hidden>' + fld('mf_note', 'County notified (date and how)', 'maxlength="200" placeholder="e.g. called the health department on the visit day"') + '<p class="mute sm" id="mf_due"></p></div>', true, 'c1');
    h += det('Facility', checklist(OWI.SECTIONS[4]), false, 'cfac');
    h += det(E(sys.septic_name || 'Septic tank'), checklist(OWI.SECTIONS[0]) + '<div class="three">' + fld('i_sc', 'Scum (in)', dec) + fld('i_sl', 'Sludge (in)', dec) + auto('i_slp', 'Sludge, % of liquid depth') + '</div><p id="slw" class="mute sm"></p><div class="two">' + fld('i_spd', 'Date of last pumpout', 'type="date"') + '<div><label for="i_spn">Pumping needed?</label><select id="i_spn"><option>No</option><option>Yes</option></select></div></div>', false, 'c2');
    h += det(E(sys.pump_name || 'Pump tank'), checklist(OWI.SECTIONS[1]) + '<div class="two">' + fld('i_psc', 'Scum (in)', dec) + fld('i_psl', 'Sludge (in)', dec) + fld('i_ppd', 'Date of last pumpout', 'type="date"') + '<div><label for="i_ppn">Pumping needed?</label><select id="i_ppn"><option>No</option><option>Yes</option></select></div></div>', false, 'c3');
    h += det('Pump, piping and controls', checklist(OWI.SECTIONS[2]) + '<h4>Float settings (inches above tank bottom, lowest to highest)</h4><div class="two">' + fld('i_foff', 'Pump off', dec + ' value="' + E((sys.floats || {}).off == null ? '' : sys.floats.off) + '"') + fld('i_ft', 'Timed float (if there is one)', dec + ' value="' + E((sys.floats || {}).timed == null ? '' : sys.floats.timed) + '"') + fld('i_fon', 'Pump on', dec + ' value="' + E((sys.floats || {}).on == null ? '' : sys.floats.on) + '"') + fld('i_fa', 'Alarm', dec + ' value="' + E((sys.floats || {}).alarm == null ? '' : sys.floats.alarm) + '"') + '</div>', false, 'c4');
    var lats = (sys.laterals && sys.laterals.length ? sys.laterals : [{}, {}, {}, {}]).map(function (l, i) { var t = prev && prev.turnups && prev.turnups[i]; return latRow(i, { length: l.length, design: l.design, last: t == null ? '' : t }); }).join('');
    h += det('Lateral field', checklist(OWI.SECTIONS[3]) + '<h4>Lateral head readings</h4><div class="tw"><table class="lat"><thead><tr><th>Lateral</th><th>Length</th><th>Design head</th><th>Turnup height</th><th>Head last time</th><th>Baseline head</th><th>Valves left at</th><th>Adjusted to</th><th>Off design</th></tr></thead><tbody id="latb">' + lats + '</tbody></table></div><button type="button" class="b alt" id="addLat" style="margin-top:6px">Add lateral</button>', false, 'c5');
    if (drip) h += det('Zone dosing and flushing', dripZoneBody(sys, prev), true, 'czf'); else if (sys.zone_word === 'Zone') h += det('Zone flush test', zoneFlushBody(sys, prev), false, 'czf');
    (sys.tanks || []).forEach(function (t) { h += det(E(t.name || (t.kind === 'pump' ? 'Pump tank' : 'Septic tank')), tankBody(t), false, 'cx_' + t.id); });
    (sys.cards || []).forEach(function (cd) { h += det(E(cd.title), cardBody(cd), false, 'ck_' + cd.id); });
    h += det('Flow test and meters', '<div class="two">' + fld('f_amps', 'Pump running amps (A)' + (sys.pump_unit ? ', ' + E(sys.pump_unit) : ''), dec) + '</div><div class="two">' + auto('f_draw', 'Drawdown (in)') + auto('f_dose', 'Dose volume (gal)') + '</div><h4>Pump rate test</h4><div class="calc">' +
      calcRow('f_off', 'Water level, pump off (start)', 'in', false) + calcRow('f_on', 'Water level, pump on (after run)', 'in', false) + calcRow('f_dp', 'Depth pumped', 'in', true) + calcRow('f_gpi', 'Times gallons per inch', 'gal/in', true) + calcRow('f_vol', 'Volume pumped', 'gal', true) + calcRow('f_min', 'Divided by minutes', 'min', false) + calcRow('f_pdr', 'Measured PDR (pump delivery rate)', 'gpm', true) + calcRow('f_dpdr', 'Design PDR', 'gpm', true) + calcRow('f_eff', 'PDR efficiency', '%', true) + '</div>' +
      '<p class="note" id="pdrwarn" hidden></p><p class="mute sm">A warning shows when PDR efficiency is more than 10% above or below design.</p><h4>Meter readings</h4><div class="tw"><table><thead><tr><th></th><th>Today</th><th>Last time</th><th>Used</th><th>Per day</th><th>Design per day</th></tr></thead><tbody>' +
      '<tr><td>ET (elapsed time) hours</td><td><input id="m_et" ' + dec + ' aria-label="ET hours today"></td><td><input id="m_etl" class="auto" readonly tabindex="-1"></td><td><input id="m_etu" class="auto" readonly tabindex="-1"></td><td><input id="m_etd" class="auto" readonly tabindex="-1"></td><td><input id="m_etg" class="auto" readonly tabindex="-1"></td></tr>' +
      '<tr><td>Events</td><td><input id="m_ev" ' + dec + ' aria-label="Events today"></td><td><input id="m_evl" class="auto" readonly tabindex="-1"></td><td><input id="m_evu" class="auto" readonly tabindex="-1"></td><td><input id="m_evd" class="auto" readonly tabindex="-1"></td><td><input id="m_evg" class="auto" readonly tabindex="-1"></td></tr>' +
      '<tr><td>Flow meter (gallons)</td><td><input id="m_fl" ' + dec + ' aria-label="Flow meter reading today"></td><td><input id="m_fll" class="auto" readonly tabindex="-1"></td><td><input id="m_flu" class="auto" readonly tabindex="-1"></td><td><input id="m_fld" class="auto" readonly tabindex="-1"></td><td><input id="m_flg" class="auto" readonly tabindex="-1"></td></tr></tbody></table></div>' +
      '<div class="two">' + fld('m_f7', 'Flow over the last 7 days (gal)', dec) + fld('m_f30', 'Flow over the last 30 days (gal)', dec) + '</div><p class="mute sm">Read the meter 7 and 30 days before the visit, or use the panel\'s 7-day and 30-day totals. Per-day averages are shown on the report.</p><div class="fm" id="FM_meters"></div>', true, 'c6');
    h += det('Homeowner wording', '<p class="mute sm">Pick the closest canned response for each part. The sentence appears on the homeowner report. You can edit it, or choose Custom to write your own.</p>' + OWI.WORDS.map(function (w) {
      return '<div class="wd"><div class="row" style="justify-content:space-between"><label for="w_s_' + w.k + '">' + E(w.t) + '</label><span class="pill" id="w_p_' + w.k + '"></span></div><select id="w_s_' + w.k + '" data-w="' + w.k + '">' + w.o.map(function (o, i) { return '<option value="' + i + '">' + E(o[0]) + '</option>'; }).join('') + '</select><textarea id="w_t_' + w.k + '" maxlength="600" aria-label="Wording for ' + E(w.t) + '"></textarea></div>';
    }).join('') +
      '<h4>What the owner should do</h4><div class="item"><label class="ck"><input type="checkbox" id="job_on"> Hire a licensed contractor to</label><select id="job_s" style="flex:1 1 240px;min-width:0">' + OWI.JOBS.map(function (j) { return '<option>' + E(j) + '</option>'; }).join('') + '</select></div><div id="job_more"></div><button type="button" class="b alt" id="addJob" style="margin:4px 0 8px">Add another contractor job</button>' +
      OWI.TICKS.map(function (t, i) { return '<label class="ck"><input type="checkbox" class="tick" data-i="' + i + '"> ' + E(t) + '</label>'; }).join('') + '<label for="t_extra">Anything else for the owner (optional)</label><textarea id="t_extra" maxlength="400"></textarea>', false, 'c7');
    h += det('Finish', (A.installerBox ? A.installerBox(A.S.d && A.S.d.installer) : '') + '<label for="i_recs">Recommendations for owner</label><textarea id="i_recs" maxlength="1500"></textarea><label for="i_com">Comments (private to you, never shown to the owner or county)</label><textarea id="i_com" maxlength="1500"></textarea>' +
      '<div class="two"><div><label for="i_status">Status of system</label><select id="i_status">' + OWI.STATUS.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></div>' + fld('i_next', 'Next inspection due', 'type="date" value="' + OWI.nextDue((sys.permit || {}).freq, today(), ctx && ctx.first) + '"') + '</div><p class="mute sm" id="stw"></p>' +
      '<label for="i_photos">Photos (optional, up to 8)</label><input id="i_photos" type="file" accept="image/*" multiple><div id="pthumbs" class="row" style="margin-top:6px"></div>' +
      '<label for="i_sign">Certified operator signature</label><input id="i_sign" class="auto" readonly tabindex="-1" value="' + E(A.cfg.operator.name + ', ' + A.cfg.operator.cert) + '">' +
      '<label for="i_amt">Invoice amount ($). Use 0 to waive it</label><input id="i_amt" ' + dec + ' value="' + E((A.visitFee && A.visitFee()) || A.LS.get('ow_visit') || (A.cfg && A.cfg.defaults.visit) || '0') + '"><p class="mute sm">Saving does not send anything. The report waits for your OK on the customer\'s page. When you approve it, the invoice goes out (or, at $0, the owner and county get the report right away).</p>' +
      '<div class="row" style="margin-top:10px"><button class="b" type="submit">Save for review</button><button class="b alt" type="button" id="clearDraft">Clear form</button></div><div class="msg" id="im" role="status"></div>', true, 'c8');
    return h + layout(drip) + '</form>';
  }
  // Drip systems: flushing flow and pressure at each zone's inlet and outlet, every visit. Design gpm comes from System setup.
  function zoneFlushBody(sys, prev) {
    var zs = (sys.laterals && sys.laterals.length ? sys.laterals : [{}, {}]), pz = (prev && prev.zflush) || [];
    var lastDone = prev && pz.length ? OW.date(prev.date) : 'never recorded';
    var cell = function (id, lbl) { return '<input id="' + id + '" ' + dec + ' aria-label="' + lbl + '" style="min-width:58px">'; };
    return '<p class="mute sm" style="margin-top:0">Flushing flow and pressure head at the inlet and outlet of each zone. Last done: <b>' + E(lastDone) + '</b>. Clean the filters and make sure the zone valves close before you test.</p>' +
      '<label class="ck"><input type="checkbox" id="zf_filt"> Filters cleaned before the test</label><label class="ck"><input type="checkbox" id="zf_valv"> Zone valves close fully (no flow with all zones off)</label>' +
      '<div class="tw" style="margin-top:8px"><table class="lat"><thead><tr><th>Zone</th><th>Dose gpm<br><span class="mute sm">design / measured</span></th><th>Flush gpm<br><span class="mute sm">design / measured</span></th><th>Inlet psi</th><th>Outlet psi</th><th>Last time<br><span class="mute sm">in / out psi, flush gpm</span></th><th>Result</th></tr></thead><tbody id="zfb">' +
      zs.map(function (L, i) { var p = pz.filter(function (x) { return x.n === i + 1; })[0], dash = function (x) { return x == null ? '-' : x; };
        return '<tr data-zf="' + i + '"><td><b>' + (i + 1) + '</b></td><td>' + E(dash(L.dose_gpm)) + ' / ' + cell('zf_dose_' + i, 'Zone ' + (i + 1) + ' dose gpm') + '</td><td>' + E(dash(L.flush_gpm)) + ' / ' + cell('zf_fl_' + i, 'Zone ' + (i + 1) + ' flush gpm') + '</td><td>' + cell('zf_in_' + i, 'Zone ' + (i + 1) + ' inlet psi') + '</td><td>' + cell('zf_out_' + i, 'Zone ' + (i + 1) + ' outlet psi') + '</td><td class="mute">' + (p ? E(dash(p.in_psi) + ' / ' + dash(p.out_psi) + ', ' + dash(p.flush)) : 'none') + '</td><td id="zf_r_' + i + '" class="sm"></td></tr>'; }).join('') +
      '</tbody></table></div>' + (zs.some(function (L) { return L.flush_gpm == null; }) ? '<p class="note">Add each zone\'s design dose and flush gpm in System setup so the test can be checked against design.</p>' : '') +
      '<label for="zf_note">Notes on the test</label><textarea id="zf_note" maxlength="600"></textarea>' +
      '<p class="mute sm">Check shows when flush flow is more than ' + OWI.ZF_FLUSH_PCT + '% under design, or inlet psi is more than ' + OWI.ZF_PSI_PCT + '% off the zone\'s baseline (its first recorded reading). Rising psi with falling flow points to clogging; falling psi with more flow points to a leak.</p>';
  }
  function zoneFlushData() {
    if (!$('zfb')) return null; var zs = (ctx.sys.laterals || []), pz = (ctx.prev && ctx.prev.zflush) || [];
    // on the drip form, "filters cleaned" and "valves close" come from its own questions
    return { filters: $('zf_filt') ? $('zf_filt').checked : triVal('drip', 'manual') === 'yes', valves: $('zf_valv') ? $('zf_valv').checked : triVal('drip', 'nv_flow') === 'no', notes: $('zf_note') ? $('zf_note').value : '', zones: [].slice.call(document.querySelectorAll('#zfb tr')).map(function (tr) { var i = Number(tr.getAttribute('data-zf')), L = zs[i] || {}, p = pz.filter(function (x) { return x.n === i + 1; })[0] || {};
      return { n: i + 1, dose: num('zf_dose_' + i), flush: num('zf_fl_' + i), in_psi: num('zf_in_' + i), out_psi: num('zf_out_' + i), etm: num('zf_etm_' + i), cycles: num('zf_cyc_' + i), design_dose: L.dose_gpm, design_flush: L.flush_gpm, base_in: L.base_in, last_in: p.in_psi, last_out: p.out_psi, last_flush: p.flush }; }) };
  }
  // ---- drip systems: the Supplemental Report Form for Wastewater Drip Systems
  var dtri = function (k) { var it = OWI.DRIP_YN.filter(function (x) { return x[0] === k; })[0]; return '<div class="item"><span>' + E(it[1]) + '</span>' + tri('drip', k) + '</div>'; };
  var nowHM = function () { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
  // Drip systems: only the Supplemental Report Form for Wastewater Drip Systems, in its order, then Finish.
  // The standard sections are still built (hidden) so the numbers and drafts work the same way.
  // O&M 103 typical site visit tasks, shown where each result is recorded (pressure readings left out)
  var HOW = {
    meter: ['Step 1, first thing on site', 'Record the meter total, date and time, and any ETM and cycle counts. If effluent samples are needed, take them now, before any testing. If there is water on site, run a hose to the pump tank for the tests; otherwise run water in through the sewer.'],
    nv: ['Step 2', 'Turn the pump on with no zone valves open and watch the meter. There should be no steady flow; flow means a zone valve is not sealing or has a torn diaphragm. <span class="hw">Do not run the pump this way more than 2 minutes.</span>'],
    sol: ['Steps 3 and 4', '<b>Step 3.</b> With the pump running, switch each zone valve on by itself and watch the meter respond, so you know it opens and closes on demand. With the zone pressurized, cycle its flush valve and look at the flush water for sludge (it can mean low flushing velocity or no flow). Check the control wiring.<br><b>Step 4, by ear.</b> Pump off: flip each H-O-A switch near the panel and listen for a "th-chick" from the solenoid (on homes, this covers backwash, zone and flush valves). No click, or a blown fuse: replace that coil and test again.'],
    zone: ['Step 5', 'With water in the pump tank and the pump running, dose one zone until flow through the meter is steady. Time it over 60 seconds (or use the meter timer) and record the irrigation rate. Without stopping the pump, open that zone\'s flush valve, wait up to a minute, then time and record the flush rate. Repeat for every zone.'],
    alarm: ['Step 6', 'Test the high-water alarm: raise the float and confirm the alarm sounds and lights.'],
    filt: ['Step 7', 'Follow the maker\'s guidance on when to clean (low field flow and the like). Have spare o-rings and filter elements on hand. Cut power to the PLC or lock out the pumps, relieve pressure (open a zone valve or loosen a union), then open the filter covers and clean the screens or disc spines with soap, water, acid or bleach as the maker says.'],
    close: ['Step 8, before you leave', 'Put every access point back: risers covered and locked. A wire tie on a lid shows whether anyone has opened it.']
  };
  var howHid = function () { try { return JSON.parse(localStorage.getItem('ow_how_hide') || '{}'); } catch (e) { return {}; } };
  var how = function (k) { var x = HOW[k]; return '<details class="how" data-how="' + k + '"' + (howHid()[k] ? '' : ' open') + ' id="how_' + k + '"><summary>' + x[0] + ': how to</summary>' + x[1] + '</details>'; };
  var STEPS = [['how_meter', 'Read the flow meter', ', ETM and cycles. Take samples now if needed. Add water to the pump tank if you can.'], ['how_nv', 'Pump on, no zones open', ': no flow through the meter (2 minutes max).'], ['how_sol', 'Cycle each zone valve and flush valve', '; check the flush water for sludge.'], ['how_sol', 'Check solenoids by ear', ' with the H-O-A switches, pump off.'], ['how_zone', 'Dose each zone', ', then flush it, and time both rates.'], ['how_alarm', 'Test the high-water alarm', '.'], ['how_filt', 'Check and clean the filters', '.'], ['how_close', 'Close up', ': risers covered and locked.']];
  var pickPump = function (id, label) { return '<div><label for="' + id + '">' + label + '</label><select id="' + id + '"><option value="No">O.K. for now</option><option value="Yes">Needs pumping</option></select></div>'; };
  function layout(drip) {
    var by = {}; SEC.forEach(function (x) { by[x.id] = x; });
    if (!drip) return SEC.map(secHtml).join('');
    var sys = ctx.sys || {};
    // 1. visit: what the form header asks for. Date and last inspection move in from the hidden first section.
    var visit = { t: 'Visit', id: 'cdvis', o: true, b: '<div class="two" id="dv_grid">' + auto('d_loc', 'Facility location') + auto('d_cty', 'County') + '<div id="dv_date"></div>' + fld('d_arr', 'Arrival time', 'type="time" value="' + nowHM() + '"') + auto('d_by', 'Performed by') + auto('d_gpd', 'Permitted gallons per day') + '<div id="dv_last"></div><div id="dv_days"></div></div>' };
    var meters = { t: 'Flow meter', id: 'cdmet', o: true, b: how('meter') + '<div class="two"><div><label for="m_fl">Today\'s flow meter reading</label><div id="dv_fl"></div></div>' + auto('d_last', 'Last visit flow meter reading') + auto('d_used', 'Gallons pumped since last visit') + auto('d_avg', 'Calculated average gallons per day') + '</div><p class="sm" id="d_pct"></p>' };
    var pre = { t: 'Pretreatment (if present)', id: 'cdpre', b: fld('d_ptt', 'Pretreatment type (leave blank if none)', 'maxlength="80"') + '<div id="d_ptb" hidden>' + dtri('pt_dose') + dtri('pt_alarm') + '</div>' };
    var hidden = function (x) { return '<div hidden>' + x + '</div>'; };
    var septic = { t: E(sys.septic_name || 'Septic tank'), id: 'c2', o: true, b: '<div class="three">' + fld('i_sl', 'Sludge (in)', dec) + fld('i_sc', 'Scum (in)', dec) + fld('d_sdep', 'Total depth (in)', dec) + '</div>' + pickPump('i_spn', 'Needs pumping, or O.K. for now') + dtri('st_infil') + dtri('sf_checked') + dtri('sf_cleaned') +
      hidden(checklist(OWI.SECTIONS[0]) + auto('i_slp', 'Sludge, % of liquid depth') + '<p id="slw"></p>' + fld('i_spd', 'Date of last pumpout', 'type="date"')) };
    var extraSeptic = (sys.tanks || []).filter(function (t) { return t.kind === 'septic'; }).map(function (t) { return { t: E(t.name || 'Septic tank'), id: 'cx_' + t.id, o: true, b: tankBody(t, true) }; });
    var pump = { t: E(sys.pump_name || 'Pump tank'), id: 'c3', o: true, b: '<div class="two">' + fld('i_psl', 'Sludge (in)', dec) + fld('d_pdep', 'Total depth (in)', dec) + '</div>' + pickPump('i_ppn', 'Needs pumping, or O.K. for now') + dtri('pt_infil') +
      hidden(checklist(OWI.SECTIONS[1]) + fld('i_psc', 'Scum (in)', dec) + fld('i_ppd', 'Date of last pumpout', 'type="date"')) };
    var disp = { t: 'Drip dispersal', id: 'cddisp', o: true, b: '<div class="two">' + auto('d_zn', 'Number of field zones') + auto('d_telq', 'Telemetry required?') + '</div>' + dtri('nv_flow') + how('nv') + dtri('sol') + how('sol') +
      '<div class="two">' + fld('d_nr', 'Solenoid valves not responding', 'maxlength="60" placeholder="Zone numbers"') + fld('d_coil', 'Malfunctioning coils replaced', 'maxlength="60" placeholder="Zone numbers"') + '</div>' + dtri('hw_alarm') + how('alarm') + dtri('telem') + dtri('autoclean') +
      dtri('manual') + how('filt') };
    var dis = { t: 'Disinfection (if present)', id: 'cddis', b: '<label for="d_dis">Disinfection system</label><select id="d_dis"><option value="none">None</option><option value="uv">U.V.</option><option value="chlorine">Chlorine</option></select><div id="d_uv" hidden>' + dtri('uv_ok') + fld('d_rep', 'Any items replaced?', 'maxlength="120"') + '</div><div id="d_cl" hidden>' + dtri('tabs') + '</div>' };
    var area = { t: 'Effluent application area', id: 'cdarea', o: true, b: dtri('veg') + dtri('wet') };
    var notes = { t: 'Notes and PLC data', id: 'cdnote', o: true, b: '<label for="d_notes">Notes, observations, or comments upon the system (data from the PLC if available)</label><textarea id="d_notes" maxlength="1500"></textarea>' };
    if (by.czf) by.czf.b = how('zone') + by.czf.b; if (by.c8) by.c8.b = how('close') + by.c8.b;
    var steps = '<div class="vsteps" id="vsteps"><b>Site visit order</b> (tap a step to jump to it)<ol>' + STEPS.map(function (x) { return '<li><a data-jump="' + x[0] + '">' + x[1] + '</a>' + x[2] + '</li>'; }).join('') + '</ol></div>';
    var shown = [visit, meters, pre, septic].concat(extraSeptic).concat([pump, disp, dis, by.czf, area, notes, by.c8]).filter(Boolean);
    // everything else stays on the page, hidden, so its fields keep working (and hold the system's saved numbers)
    var rest = SEC.filter(function (x) { return ['c2', 'c3', 'czf', 'c8'].indexOf(x.id) < 0 && !(x.id.indexOf('cx_') === 0 && extraSeptic.some(function (e) { return e.id === x.id; })); });
    return steps + shown.map(secHtml).join('') + '<div hidden id="dhide">' + rest.map(function (x) { return '<div><span id="' + x.id + '"></span>' + x.b + '</div>'; }).join('') + '</div>';
  }
  // on the drip form, a few fields built in the hidden standard sections move into place
  function dripPlace() {
    var vs = $('vsteps'); if (vs) vs.addEventListener('click', function (e) { var a = e.target.closest('[data-jump]'); if (!a) return; var t = $(a.getAttribute('data-jump')); if (!t) return; var sec = t.closest('details.fcard'); if (sec) sec.open = true; t.open = true; t.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    document.querySelectorAll('#inf details.how').forEach(function (d) { d.addEventListener('toggle', function () { var h = howHid(); if (d.open) delete h[d.getAttribute('data-how')]; else h[d.getAttribute('data-how')] = 1; try { localStorage.setItem('ow_how_hide', JSON.stringify(h)); } catch (e) {} }); }); [['i_date', 'dv_date'], ['a_last', 'dv_last'], ['a_days', 'dv_days']].forEach(function (q) { var e = $(q[0]), to = $(q[1]); if (e && to) to.replaceWith(e.parentNode); }); var fl = $('m_fl'), sl = $('dv_fl'); if (fl && sl) { sl.replaceWith(fl); fl.removeAttribute('aria-label'); } }
  function dripZoneBody(sys, prev) {
    var zs = (sys.laterals && sys.laterals.length ? sys.laterals : [{}, {}, {}]), pz = (prev && prev.zflush) || [];
    var cell = function (id, lbl, ph) { return '<td><input id="' + id + '" ' + dec + ' aria-label="' + lbl + '"' + (ph != null ? ' placeholder="' + E(ph) + '"' : '') + ' style="min-width:54px"></td>'; };
    var row = function (key, label, L) { return '<tr data-zf="' + key + '"><td><b>' + label + '</b></td>' + cell('zf_dose_' + key, label + ' dose gpm', L.dose_gpm) + cell('zf_fl_' + key, label + ' flush gpm', L.flush_gpm) + cell('zf_etm_' + key, label + ' ETM') + cell('zf_cyc_' + key, label + ' cycles') + '</tr>'; };
    var last = pz.length ? 'Last visit: ' + pz.map(function (p) { return 'zone ' + p.n + ' ' + (p.flush == null ? '-' : p.flush) + ' gpm flush'; }).join('; ') + '.' : '';
    return '<p class="mute sm" style="margin-top:0">Measured dose (irrigation) and flush rates for each zone. The grey numbers are the design rates from System setup. Use the meter timer below, or type the gpm.' + (last ? ' ' + E(last) : '') + '</p>' +
      '<div class="tw"><table class="lat"><thead><tr><th>Zone</th><th>Dose gpm</th><th>Flush gpm</th><th>ETM</th><th>Cycles</th></tr></thead><tbody id="zfb">' +
      zs.map(function (L, i) { return row(i, String(i + 1), L); }).join('') + '</tbody><tbody id="sandb" hidden>' + row('s', 'Sand filter', {}).replace('data-zf="s"', 'data-sand="1"') + '</tbody></table></div>' +
      '<label class="ck"><input type="checkbox" id="d_sand"> Sand filter zone present</label>' +
      '<div class="item" style="display:block;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-top:8px"><b>Meter timer</b>' +
      '<div class="two"><div><label for="mh_z">Zone</label><select id="mh_z">' + zs.map(function (L, i) { return '<option value="' + i + '">Zone ' + (i + 1) + '</option>'; }).join('') + '</select></div><div><label for="mh_k">Run</label><select id="mh_k"><option value="dose">Dose</option><option value="fl">Flush</option></select></div></div>' +
      '<div class="three">' + fld('mh_a', 'Meter at start', dec) + fld('mh_b', 'Meter at end', dec) + fld('mh_t', 'Run time (m:ss)', 'inputmode="numeric" autocomplete="off" placeholder="1:05"') + '</div>' +
      '<div class="row" style="margin-top:6px;align-items:center"><button type="button" class="b alt" id="mh_go">Start</button><button type="button" class="b alt" id="mh_st">Stop</button><button type="button" class="b" id="mh_use" disabled>Use this rate</button></div><p class="sm" id="mh_o"></p></div>' +
      '<p class="sm" id="zf_sum"></p><p class="mute sm">A zone shows as low when its dose or flush rate is more than ' + OWI.ZF_FLUSH_PCT + '% under design.</p>';
  }
  // minutes from "1:05", "65s" style typing: m:ss, or a plain number of minutes
  function runMin(t) { t = String(t || '').trim(); var m = /^(\d+):(\d{1,2})$/.exec(t); if (m) return Number(m[1]) + Number(m[2]) / 60; var x = OWI.n(t); return x !== null && x > 0 ? x : null; }
  function meterRate() { var a = num('mh_a'), b = num('mh_b'), mi = runMin(val('mh_t')); if (a === null || b === null || !mi || b < a) return null; return { gal: Math.round((b - a) * 10) / 10, min: mi, gpm: Math.round((b - a) / mi * 10) / 10 }; }
  var mhStart = null;
  function triVal(sct, k) { var b = document.querySelector('.tri[data-s="' + sct + '"][data-i="' + k + '"] button[aria-pressed="true"]'); return b ? b.getAttribute('data-v') : ''; }
  function dripData() {
    if (!$('d_arr')) return null; var yn = {}; OWI.DRIP_YN.forEach(function (it) { var a = triVal('drip', it[0]); if (a) yn[it[0]] = a; });
    var sand = $('d_sand').checked ? { dose: num('zf_dose_s'), flush: num('zf_fl_s'), psi: num('zf_in_s'), etm: num('zf_etm_s'), cycles: num('zf_cyc_s') } : null;
    return { simple: true, yn: yn, arrival: val('d_arr'), pt_type: val('d_ptt'), septic_depth: num('d_sdep'), pump_depth: num('d_pdep'), not_resp: val('d_nr'), coils: val('d_coil'), pre_psi: num('d_pre'), post_psi: num('d_post'), disinf: val('d_dis'), replaced: val('d_rep'), notes: $('d_notes').value, sand: sand, zones: document.querySelectorAll('#zfb tr').length };
  }
  function dripCalc(d, c, sys) {
    if (!$('d_arr')) return; var cu = D.customer, pm = sys.permit || {};
    setv('d_by', A.cfg.operator.name + ', ' + A.cfg.operator.cert); setv('d_loc', (sys.addresses && sys.addresses[0]) || cu.address || ''); setv('d_cty', cu.county || pm.county || ''); setv('d_gpd', sys.design_flow == null ? 'Not set in System setup' : sys.design_flow);
    setv('d_zn', document.querySelectorAll('#zfb tr').length); setv('d_telq', sys.design_flow == null ? 'Set design flow in System setup' : sys.design_flow > OWI.TELEMETRY_GPD ? 'Yes, over ' + OWI.TELEMETRY_GPD + ' gpd' : 'No, ' + OWI.TELEMETRY_GPD + ' gpd or less');
    
    $('d_pct').textContent = c.flow_pct != null ? c.flow_day + ' gpd is ' + c.flow_pct + '% of the ' + sys.design_flow + ' gpd permit.' : 'Average gallons per day shows here once there is a meter reading from an earlier visit.';
    var pv = ctx.prev || {}; setv('d_last', pv.flow == null ? 'No earlier reading' : Number(pv.flow).toLocaleString('en-US')); setv('d_used', c.flow_used == null ? '' : c.flow_used.toLocaleString('en-US')); setv('d_avg', c.flow_day == null ? '' : c.flow_day.toLocaleString('en-US'));
    $('d_ptb').hidden = !val('d_ptt'); $('d_uv').hidden = val('d_dis') !== 'uv'; $('d_cl').hidden = val('d_dis') !== 'chlorine'; $('sandb').hidden = !$('d_sand').checked;
    var r = meterRate(), o = $('mh_o'), zi = Number(val('mh_z')), L = (ctx.sys.laterals || [])[zi] || {}, de = val('mh_k') === 'dose' ? L.dose_gpm : L.flush_gpm;
    $('mh_use').disabled = !r; o.style.color = ''; o.style.fontWeight = '';
    if (r) { var pc = de ? Math.round(r.gpm / de * 100) : null; o.textContent = r.gal + ' gal in ' + Math.floor(r.min) + ':' + ('0' + Math.round((r.min % 1) * 60)).slice(-2) + ' = ' + r.gpm + ' gpm' + (pc !== null ? ', ' + pc + '% of the ' + de + ' gpm design.' : '.'); if (pc !== null && pc < 100 - OWI.ZF_FLUSH_PCT) { o.style.color = 'var(--bad)'; o.style.fontWeight = '600'; } }
    else o.textContent = mhStart ? 'Timing... tap Stop when the run ends.' : '';
    var dc = ['hw_alarm', 'telem', 'nv_flow', 'sol', 'autoclean'].filter(function (k) { var it = OWI.DRIP_YN.filter(function (x) { return x[0] === k; })[0]; return d.drip.yn[k] === it[2]; }).length + (val('d_nr') ? 1 : 0); $('cddisp').textContent = dc ? dc + ' need attention' : '';
    var ar = ['veg', 'wet'].filter(function (k) { return d.drip.yn[k]; }).length; $('cdarea').textContent = ar + ' of 2 answered';
  }
  function calcRow(id, label, unit, isAuto) { return '<div class="cl"><label for="' + id + '">' + label + '</label><input id="' + id + '" ' + (isAuto ? 'class="auto" readonly tabindex="-1"' : dec) + '><span class="u">' + unit + '</span></div>' + (isAuto ? fm(id) : ''); }

  // ---- reading the form
  function collect() {
    var d = { inspect_type: val('i_type'), septic_gal: num('s_sgal'), liquid_depth: num('s_ld'), pump_gal: num('s_pgal'), gpi: num('s_gpi'), tank_shape: val('s_shape'), tank_a: num('s_a'), tank_b: num('s_b'), checks: {}, words: {}, laterals: [] };
    OWI.SECTIONS.forEach(function (sec) { d.checks[sec.k] = {}; sec.items.forEach(function (it) { var b = document.querySelector('.tri[data-s="' + sec.k + '"][data-i="' + it[0] + '"] button[aria-pressed="true"]'); if (b) d.checks[sec.k][it[0]] = b.getAttribute('data-v'); }); });
    d.septic = { scum: num('i_sc'), sludge: num('i_sl'), pumped: val('i_spd'), pump_needed: val('i_spn') }; d.pump = { scum: num('i_psc'), sludge: num('i_psl'), pumped: val('i_ppd'), pump_needed: val('i_ppn') };
    d.floats = { alarm: num('i_fa'), on: num('i_fon'), off: num('i_foff'), timed: num('i_ft') }; d.amps = num('f_amps');
    document.querySelectorAll('#latb tr').forEach(function (tr) { var i = tr.getAttribute('data-lat'), g = function (k) { return num('lat_' + k + '_' + i); }; d.laterals.push({ length: g('len'), design: g('des'), turnup: g('tu'), last: g('last'), baseline: g('base'), left: g('left'), adjusted: g('adj') }); });
    d.flow = { dose: num('f_dose'), drawdown: num('f_draw'), off: num('f_off'), on: num('f_on'), gpi: num('f_gpi'), min: num('f_min'), design_pdr: num('s_dpdr'), design_head: num('s_dhead') };
    d.meters = { et: num('m_et'), events: num('m_ev'), flow: num('m_fl'), flow7: num('m_f7'), flow30: num('m_f30') };
    OWI.WORDS.forEach(function (w) { d.words[w.k] = { i: Number(val('w_s_' + w.k)), t: $('w_t_' + w.k).value }; });
    var jobs = []; if ($('job_on').checked) jobs.push(val('job_s')); document.querySelectorAll('#job_more select').forEach(function (s, i) { if (document.querySelectorAll('#job_more input')[i].checked) jobs.push(s.value); });
    d.todo = { jobs: jobs, ticks: [].slice.call(document.querySelectorAll('.tick')).filter(function (c) { return c.checked; }).map(function (c) { return Number(c.getAttribute('data-i')); }), extra: $('t_extra').value };
    d.recs = $('i_recs').value; d.comments = $('i_com').value; d.status = val('i_status'); d.next_due = val('i_next');
    d.tanks = {}; (ctx.sys.tanks || []).forEach(function (t) { d.tanks[t.id] = tankData(t); });
    d.cards = {}; (ctx.sys.cards || []).forEach(function (cd) { d.cards[cd.id] = { title: cd.title, rows: cardRows(cd.id) }; });
    d.malfunction = { found: $('mf_on').checked, notified: val('mf_note') };
    d.zflush = zoneFlushData(); d.drip = dripData();
    return d;
  }
  function tankData(t) {
    var id = t.id, g = function (k) { return num('x_' + id + '_' + k); }, o = { kind: t.kind, name: t.name, checks: {} };
    OWI.TANK_ITEMS[t.kind].forEach(function (it) { var b = document.querySelector('.tri[data-s="t_' + id + '"][data-i="' + it[0] + '"] button[aria-pressed="true"]'); if (b) o.checks[it[0]] = b.getAttribute('data-v'); });
    o.gal = g('gal'); o.shape = val('x_' + id + '_shape'); o.a = g('a'); o.b = g('b'); o.gpi = g('gpi');
    if (t.kind === 'septic') { o.liquid_depth = g('ld'); o.scum = g('sc'); o.sludge = g('sl'); o.pumped = val('x_' + id + '_pd'); o.pump_needed = val('x_' + id + '_pn'); o.total_depth = g('td'); }
    else { o.design_pdr = g('dpdr'); o.floats = { alarm: g('fa'), on: g('fon'), off: g('foff'), timed: g('ft') }; o.amps = g('amps'); o.flow = { off: g('off'), on: g('on'), min: g('min') }; }
    return o;
  }
  function cardRows(id) {
    return [].slice.call(document.querySelectorAll('.kcard[data-card="' + id + '"] .item[data-row]')).map(function (r) { var b = r.querySelector('.tri button[aria-pressed="true"]'); return { l: r.querySelector('.rl').textContent, a: b ? b.getAttribute('data-v') : '' }; });
  }
  function addCardRow(id, label, quiet) {
    var box = document.querySelector('.kcard[data-card="' + id + '"]'); label = String(label || '').trim().slice(0, 120); if (!box || !label) return false;
    var n = box.querySelectorAll('.item').length; if (n >= 30) return false; cardRow.cid = id; box.insertAdjacentHTML('beforeend', cardRow(label, n, true)); return true;
  }
  function system() {
    var lat = []; document.querySelectorAll('#latb tr').forEach(function (tr) { var i = tr.getAttribute('data-lat'); lat.push({ length: num('lat_len_' + i), design: num('lat_des_' + i) }); });
    var b = JSON.parse(JSON.stringify(ctx.sys || {}));
    Object.assign(b, { sys_desc: val('s_desc'), design_flow: num('s_flow'), septic_gal: num('s_sgal'), liquid_depth: num('s_ld'), pump_gal: num('s_pgal'), gpi: num('s_gpi'), tank_shape: val('s_shape'), tank_a: num('s_a'), tank_b: num('s_b'), floats: { alarm: num('i_fa'), on: num('i_fon'), off: num('i_foff'), timed: num('i_ft') }, dose: num('f_dose'), design_pdr: num('s_dpdr'), design_head: num('s_dhead'), laterals: lat });
    b.tanks = (ctx.sys.tanks || []).map(function (t) { var x = tankData(t); return { id: t.id, kind: t.kind, name: t.name, model: t.model, unit: t.unit, gal: x.gal, shape: x.shape, a: x.a, b: x.b, gpi: x.gpi, liquid_depth: x.liquid_depth, design_pdr: x.design_pdr, floats: x.floats }; });
    b.cards = (ctx.sys.cards || []).map(function (cd) { return { id: cd.id, title: cd.title, items: cardRows(cd.id).map(function (r) { return r.l; }) }; });
    return b;
  }
  function setv(id, v) { var e = $(id); if (e) e.value = v == null ? '' : v; }
  function fmt(x) { return x === null || x === undefined ? '' : x; }

  // ---- live numbers
  function recalc() {
    // gallons per inch comes from the tank size when it is entered
    var g = OWI.gpi(val('s_shape'), val('s_a'), val('s_b')), sg = $('s_gpi'); $('s_bw').hidden = val('s_shape') === 'round';
    if (g !== null) { sg.value = g; sg.readOnly = true; sg.classList.add('auto'); } else { sg.readOnly = false; sg.classList.remove('auto'); }
    setv('f_gpi', val('s_gpi'));
    var d = collect(), date = val('i_date') || today(), sys = system();
    var cx = { design_flow: sys.design_flow, design_pdr: sys.design_pdr, dose: null, prev: ctx.prev ? { date: ctx.prev.date, et: ctx.prev.et, events: ctx.prev.events, flow: ctx.prev.flow } : null, date: date };
    var c = OWI.calc(d, cx); setv('f_draw', fmt(c.drawdown)); setv('f_dose', fmt(c.dose)); d.flow.drawdown = c.drawdown; d.flow.dose = c.dose;
    var F = OWI.formulas(d, c, cx); F.gpi = g === null ? '' : OWI.gpiFormula(val('s_shape'), val('s_a'), val('s_b'));
    [['a_days', F.days], ['f_draw', F.drawdown], ['f_dose', F.dose], ['f_dp', F.depth], ['f_vol', F.vol], ['f_pdr', F.pdr], ['f_eff', F.eff], ['i_slp', F.sludge], ['s_gpi', F.gpi], ['f_gpi', F.gpi], ['meters', [F.et, F.events, F.flow, F.flow7, F.flow30, F.events_design && 'Design events: ' + F.events_design, F.et_design && 'Design ET: ' + F.et_design].filter(Boolean).join(' | ')]].forEach(function (z) { var e = $('FM_' + z[0]); if (e) e.textContent = z[1] || ''; });
    document.querySelectorAll('#latb tr').forEach(function (tr) { var i = tr.getAttribute('data-lat'), pc = OWI.latPct({ design: num('lat_des_' + i), turnup: num('lat_tu_' + i) }); $('lat_pc_' + i).textContent = pc === null ? '' : (pc > 0 ? '+' : '') + pc + '% vs design'; });
    var sp = $('i_spn'); if (!sp.dataset.touched && c.sludge_pct !== null) sp.value = c.pump_now ? 'Yes' : 'No';
    setv('a_days', c.days == null ? '' : c.days); setv('a_last', ctx.prev ? OW.date(ctx.prev.date) : 'No earlier inspection');
    setv('f_dp', fmt(c.depth)); setv('f_vol', fmt(c.vol)); setv('f_pdr', fmt(c.pdr)); setv('f_dpdr', fmt(sys.design_pdr)); setv('f_eff', fmt(c.eff));
    var w = $('pdrwarn'); w.hidden = c.eff_ok !== false; if (c.eff_ok === false) w.textContent = 'PDR efficiency is ' + c.eff + '%. Design is 90% to 110%. Check the pump, filter and discharge line, and add a note in Recommendations.';
    $('f_eff').style.color = c.eff_ok === false ? 'var(--bad)' : '';
    setv('i_slp', c.sludge_pct == null ? '' : Math.round(c.sludge_pct) + '%'); $('i_slp').style.color = c.pump_now ? 'var(--bad)' : '';
    var sw = $('slw'); sw.textContent = c.sludge_pct == null ? '' : c.pump_now ? Math.round(c.sludge_pct) + '% of the tank. At or over one third: time to pump.' : Math.round(c.sludge_pct) + '% of the tank. Pumping is due at 33% (one third).'; sw.style.color = c.pump_now ? 'var(--bad)' : ''; sw.style.fontWeight = c.pump_now ? '600' : '';
    var p = ctx.prev || {};
    setv('m_etl', fmt(p.et)); setv('m_evl', fmt(p.events)); setv('m_etu', fmt(c.et_used)); setv('m_evu', fmt(c.ev_used)); setv('m_etd', fmt(c.et_day)); setv('m_evd', fmt(c.events_day)); setv('m_etg', fmt(c.et_design)); setv('m_evg', fmt(c.events_design)); setv('m_fll', fmt(p.flow)); setv('m_flu', fmt(c.flow_used)); setv('m_fld', fmt(c.flow_day)); setv('m_flg', fmt(sys.design_flow));
    // suggest wording from the numbers until you pick one yourself
    suggest('solids', c.sludge_pct == null ? null : c.pump_now ? 2 : 0); suggest('flow', c.eff == null ? null : c.eff_ok ? 0 : (c.eff > 100 ? 1 : 2));
    var xbad = false;
    (ctx.sys.tanks || []).forEach(function (t) { if (extraCalc(t)) xbad = true; });
    (ctx.sys.cards || []).forEach(function (cd) { var rows = cardRows(cd.id), a = rows.filter(function (r) { return r.a; }).length; $('ck_' + cd.id).textContent = a + ' of ' + rows.length + ' answered'; });
    var mf = $('mf_on').checked; $('mf_box').hidden = !mf; $('mf_due').textContent = mf ? 'Notify the county within 48 hours of the visit, by ' + OW.date(addDays(date, 2)) + '.' : '';
    if ($('zfb')) { var zd = d.zflush, done = 0, low = [];
      zd.zones.forEach(function (z, i) { var r = OWI.zoneResult(z), cel = $('zf_r_' + i); if (r) done++; if (r && r.bad) low.push('Zone ' + z.n + ': ' + r.text.replace(/^Check: /, ''));
        if (cel) { cel.textContent = r ? r.text : ''; cel.style.color = r ? (r.bad ? 'var(--bad)' : 'var(--good)') : ''; cel.style.fontWeight = r ? '600' : ''; }
        else ['dose', 'fl'].forEach(function (k) { var e = $('zf_' + k + '_' + i); e.style.color = r && r.bad && new RegExp(k === 'dose' ? 'dose' : 'flush').test(r.text) ? 'var(--bad)' : ''; }); });
      if ($('zf_sum')) { $('zf_sum').textContent = low.length ? low.join('. ') + '.' : ''; $('zf_sum').style.color = low.length ? 'var(--bad)' : ''; }
      $('czf').textContent = low.length ? low.length + ' low' : done ? done + ' of ' + zd.zones.length + ' zones tested' : 'Every visit'; }
    dripCalc(d, c, sys);
    var bad = OWI.problems(d).length; $('needs').textContent = bad + (bad === 1 ? ' item needs' : ' items need') + ' attention'; $('needs').className = 'pill ' + (bad ? 'bad' : 'warn');
    var counts = {}; OWI.SECTIONS.forEach(function (sec, i) { counts[sec.k] = [Object.keys(d.checks[sec.k]).length, sec.items.length]; });
    ['septic:c2', 'pump:c3', 'controls:c4', 'field:c5'].forEach(function (z) { var a = z.split(':'); $(a[1]).textContent = counts[a[0]][0] + ' of ' + counts[a[0]][1] + ' answered'; });
    if (d.drip) return dripStatus(d, c, bad);
    var answered = 0; OWI.SECTIONS.forEach(function (sec) { answered += counts[sec.k][0]; }); Object.keys(d.tanks).forEach(function (id) { answered += Object.keys(d.tanks[id].checks).length; }); Object.keys(d.cards).forEach(function (id) { d.cards[id].rows.forEach(function (r) { if (r.a) answered++; }); }); if (mf) answered++; var ck = d.checks.controls || {};
    var sug = !answered ? 'Incomplete inspection' : (mf || ck.alarm === 'no' || ck.floats === 'no') ? 'Malfunctioning' : (bad || xbad || c.eff_ok === false || c.pump_now) ? 'Needs maintenance' : 'Compliant', st = $('i_status');
    if (!st.dataset.touched && answered) st.value = sug; $('stw').textContent = answered ? 'Suggested from your answers: ' + sug + '. You can change it.' : '';
    return d;
  }
  // drip form: answered counts per section, and the suggested status, from the drip questions only
  function dripStatus(d, c, bad) {
    var Y = d.drip.yn, n = function (ks) { return ks.filter(function (k) { return Y[k]; }).length; };
    $('c2').textContent = n(['st_infil', 'sf_checked', 'sf_cleaned']) + ' of 3 answered'; $('c3').textContent = n(['pt_infil']) + ' of 1 answered'; (ctx.sys.tanks || []).forEach(function (t) { var e = $('cx_' + t.id); if (e && t.kind === 'septic') e.textContent = ''; });
    var low = d.zflush ? d.zflush.zones.some(function (z) { var r = OWI.zoneResult(z); return r && r.bad; }) : false;
    var pumpNow = d.septic.pump_needed === 'Yes' || d.pump.pump_needed === 'Yes' || Object.keys(d.tanks).some(function (id) { return d.tanks[id].pump_needed === 'Yes'; });
    var answered = Object.keys(Y).length, sug = !answered ? 'Incomplete inspection' : (Y.hw_alarm === 'no' || Y.wet === 'yes') ? 'Malfunctioning' : (bad || low || pumpNow) ? 'Needs maintenance' : 'Compliant', st = $('i_status');
    if (!st.dataset.touched && answered) st.value = sug; $('stw').textContent = answered ? 'Suggested from your answers: ' + sug + '. You can change it.' : '';
    return d;
  }
  // numbers for one extra tank; returns true when something about it needs attention
  function extraCalc(t) {
    var id = t.id, x = tankData(t), P = 'x_' + id + '_', q = function (k, v) { setv(P + k, fmt(v)); }, F = function (k, v) { var e = $('FM_' + P + k); if (e) e.textContent = v || ''; };
    $(P + 'bw').hidden = x.shape === 'round';
    var g = OWI.gpi(x.shape, x.a, x.b);
    var k = OWI.calcTank(x, t.kind), items = OWI.TANK_ITEMS[t.kind], done = items.filter(function (it) { return x.checks[it[0]]; }).length;
    $('cx_' + id).textContent = done + ' of ' + items.length + ' answered';
    var bad = items.some(function (it) { return x.checks[it[0]] === 'no' && it[2] !== 'i'; });
    if (t.kind === 'septic') {
      q('slp', k.sludge_pct == null ? '' : Math.round(k.sludge_pct) + '%'); $(P + 'slp').style.color = k.pump_now ? 'var(--bad)' : ''; F('slp', k.formulas.sludge);
      var sp = $(P + 'pn'); if (!sp.dataset.touched && k.sludge_pct !== null) sp.value = k.pump_now ? 'Yes' : 'No';
      return bad || !!k.pump_now;
    }
    var gi = $(P + 'gpi'); if (g !== null) { gi.value = g; gi.readOnly = true; gi.classList.add('auto'); } else { gi.readOnly = false; gi.classList.remove('auto'); }
    q('draw', k.drawdown); q('dose', k.dose); q('dp', k.depth); q('vol', k.vol); q('pdr', k.pdr); q('eff', k.eff);
    F('gpi', k.formulas.gpi); F('draw', k.formulas.drawdown); F('dose', k.formulas.dose); F('dp', k.formulas.depth); F('vol', k.formulas.vol); F('pdr', k.formulas.pdr); F('eff', k.formulas.eff);
    var w = $(P + 'warn'); w.hidden = k.eff_ok !== false; if (k.eff_ok === false) w.textContent = 'PDR efficiency is ' + k.eff + '%. Design is 90% to 110%.';
    $(P + 'eff').style.color = k.eff_ok === false ? 'var(--bad)' : '';
    return bad || k.eff_ok === false;
  }
  function suggest(k, idx) { var s = $('w_s_' + k); if (idx === null || s.dataset.touched) return; if (Number(s.value) !== idx) { s.value = idx; setWord(k); } }
  function setWord(k, keepText) {
    var def = OWI.WORDS.filter(function (q) { return q.k === k; })[0], o = def.o[Number($('w_s_' + k).value)], p = $('w_p_' + k);
    if (!keepText) $('w_t_' + k).value = o[2]; p.textContent = o[1] === 'c' ? 'Custom' : OWI.TONE[o[1]]; p.style.color = { g: 'var(--good)', w: 'var(--warn)', b: 'var(--bad)', c: 'var(--mute)' }[o[1]];
  }

  // ---- draft saved on this device
  function save() { clearTimeout(timer); timer = setTimeout(function () { if (!$('inf')) return; var d = collect(); try { localStorage.setItem(draftKey, JSON.stringify({ at: Date.now(), form: snapshot() })); $('saved').textContent = 'Saved on this device ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); $('saved').className = 'pill good'; } catch (e) { $('saved').textContent = 'Could not save on this device'; $('saved').className = 'pill warn'; } }, 400); }
  // raw values of every field, so a draft restores exactly
  function snapshot() { var o = { v: {}, tri: {}, ck: {}, own: {}, touched: {} }; document.querySelectorAll('#inf input:not([type=file]):not([type=checkbox]), #inf textarea, #inf select').forEach(function (e) { if (e.id) o.v[e.id] = e.value; if (e.dataset && e.dataset.own) o.own[e.id] = 1; if (e.dataset && e.dataset.touched) o.touched[e.id] = 1; }); document.querySelectorAll('.tri').forEach(function (t) { var b = t.querySelector('[aria-pressed="true"]'); if (b) o.tri[t.getAttribute('data-s') + '|' + t.getAttribute('data-i')] = b.getAttribute('data-v'); }); document.querySelectorAll('#inf input[type=checkbox]').forEach(function (c, i) { if (c.checked) o.ck[i] = 1; }); o.rows = {}; document.querySelectorAll('.kcard').forEach(function (k) { var id = k.getAttribute('data-card'), l = [].slice.call(k.querySelectorAll('.item[data-new]')).map(function (r) { return r.querySelector('.rl').textContent; }); if (l.length) o.rows[id] = l; }); o.lats = document.querySelectorAll('#latb tr').length; o.jobs = [].slice.call(document.querySelectorAll('#job_more select')).map(function (s) { return s.value; }); return o; }
  function restore(o) {
    while (document.querySelectorAll('#latb tr').length < (o.lats || 0)) addLat();
    Object.keys(o.rows || {}).forEach(function (id) { o.rows[id].forEach(function (l) { addCardRow(id, l); }); });
    (o.jobs || []).forEach(function (j) { addJob(j); });
    Object.keys(o.v).forEach(function (id) { var e = $(id); if (e && !e.readOnly) e.value = o.v[id]; });
    Object.keys(o.own || {}).forEach(function (id) { if ($(id)) $(id).dataset.own = 1; }); Object.keys(o.touched || {}).forEach(function (id) { if ($(id)) $(id).dataset.touched = 1; });
    Object.keys(o.tri).forEach(function (k) { var a = k.split('|'), t = document.querySelector('.tri[data-s="' + a[0] + '"][data-i="' + a[1] + '"]'); if (t) pressTri(t, o.tri[k]); });
    document.querySelectorAll('#inf input[type=checkbox]').forEach(function (c, i) { c.checked = !!(o.ck && o.ck[i]); });
    OWI.WORDS.forEach(function (w) { setWord(w.k, true); });
  }
  function pressTri(t, v) { t.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === v)); }); }
  function addLat() { var n = document.querySelectorAll('#latb tr').length; if (n >= 12) return; $('latb').insertAdjacentHTML('beforeend', latRow(n, {})); }
  function addJob(sel) { var n = document.querySelectorAll('#job_more select').length; if (n >= 5) return; $('job_more').insertAdjacentHTML('beforeend', '<div class="item"><label class="ck"><input type="checkbox" checked> Hire a licensed contractor to</label><select style="flex:1 1 240px;min-width:0" aria-label="Another contractor job">' + OWI.JOBS.map(function (j) { return '<option' + (j === sel ? ' selected' : '') + '>' + E(j) + '</option>'; }).join('') + '</select></div>'); }

  // ---- photos: shrink on the phone before sending
  function shrink(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () { var s = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(function (b) { b ? res(b) : rej(); }, 'image/jpeg', 0.82); };
      img.onerror = function () { URL.revokeObjectURL(u); rej(); }; img.src = u;
    });
  }
  function thumbs() { $('pthumbs').innerHTML = photos.map(function (b, i) { return '<span class="pill">Photo ' + (i + 1) + ' (' + Math.round(b.size / 1024) + ' KB) <button type="button" class="x" data-px="' + i + '" aria-label="Remove photo ' + (i + 1) + '">x</button></span>'; }).join(''); }

  // rep: a saved report waiting for your OK, to edit it in place; nothing given: a new inspection
  A.inspect = function (rep) {
    D = A.S.d; EDIT = rep && rep.insp ? rep : null; draftKey = EDIT ? 'ow_insp_edit_' + EDIT.id : 'ow_insp_' + D.customer.id; photos = [];
    $('panel').classList.add('wide'); $('panel').innerHTML = '<h2>' + (EDIT ? 'Edit inspection' : 'New inspection') + '</h2><p class="mute">Loading the system details...</p>'; $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    OW.api('/admin/api/system?customer_id=' + D.customer.id + '&date=' + (EDIT ? EDIT.visit_date : today())).then(function (j) {
      if (!j.ok) return A.fail(j);
      ctx = { prev: j.prev, sys: j.system || {}, first: j.first || '' };
      $('panel').innerHTML = build(j.system, j.prev); dripPlace();
      OWI.WORDS.forEach(function (w) { $('w_s_' + w.k).value = w.d; setWord(w.k); });
      if (EDIT) editMode();
      var raw = ''; try { raw = localStorage.getItem(draftKey) || ''; } catch (e) {}
      if (raw) { try { var dr = JSON.parse(raw); restore(dr.form); OW.toast(EDIT ? 'Restored your unsaved changes to this report.' : 'Restored your unsaved draft.'); } catch (e) {} }
      recalc(); wire();
    });
  };
  // editing: say which report this is, fill in what was saved, and save back to the same report
  function editMode() {
    var c = D.customer, n = EDIT.insp.photos || 0;
    $('panel').querySelector('h2').textContent = 'Edit inspection';
    $('panel').querySelector('h2').insertAdjacentHTML('afterend', '<div class="vsteps" style="margin:0 0 8px"><b>Editing the ' + E(OW.date(EDIT.visit_date)) + ' report</b> for ' + E(c.name) + ', ' + E(c.address) + '. Everything you saved is filled in. Nothing is sent until you approve it.</div>');
    fill(EDIT.insp.data, EDIT.visit_date);
    var sb = $('inf').querySelector('button[type=submit]'); sb.textContent = 'Save changes'; var cl = $('clearDraft'); cl.textContent = 'Cancel'; cl.id = 'cancelEdit';
    if (n) $('pthumbs').insertAdjacentHTML('beforebegin', '<p class="mute sm" id="psaved">' + n + ' photo' + (n === 1 ? '' : 's') + ' already saved with this report. Add up to ' + (8 - n) + ' more.</p>');
  }
  function fill(d, date) {
    var sv = function (id, v) { var e = $(id); if (e && v !== null && v !== undefined) e.value = v; }, tch = function (id) { var e = $(id); if (e) e.dataset.touched = 1; };
    var tri = function (sct, k, v) { var t = document.querySelector('.tri[data-s="' + sct + '"][data-i="' + k + '"]'); if (t && v) pressTri(t, v); };
    sv('i_date', date); sv('i_type', d.inspect_type);
    Object.keys(d.checks || {}).forEach(function (k) { Object.keys(d.checks[k]).forEach(function (i) { tri(k, i, d.checks[k][i]); }); });
    var se = d.septic || {}, pu = d.pump || {};
    sv('i_sc', se.scum); sv('i_sl', se.sludge); sv('i_spd', se.pumped); sv('i_spn', se.pump_needed); tch('i_spn');
    sv('i_psc', pu.scum); sv('i_psl', pu.sludge); sv('i_ppd', pu.pumped); sv('i_ppn', pu.pump_needed); tch('i_ppn');
    var fl = d.floats || {}; sv('i_fa', fl.alarm); sv('i_fon', fl.on); sv('i_foff', fl.off); sv('i_ft', fl.timed); sv('f_amps', d.amps);
    (d.laterals || []).forEach(function (l, i) { while (document.querySelectorAll('#latb tr').length <= i) addLat(); sv('lat_len_' + i, l.length); sv('lat_des_' + i, l.design); sv('lat_tu_' + i, l.turnup); sv('lat_last_' + i, l.last); sv('lat_base_' + i, l.baseline); sv('lat_left_' + i, l.left); sv('lat_adj_' + i, l.adjusted); });
    var f = d.flow || {}; sv('f_off', f.off); sv('f_on', f.on); sv('f_min', f.min);
    var m = d.meters || {}; sv('m_et', m.et); sv('m_ev', m.events); sv('m_fl', m.flow); sv('m_f7', m.flow7); sv('m_f30', m.flow30);
    OWI.WORDS.forEach(function (w) { var x = (d.words || {})[w.k]; if (!x) return; sv('w_s_' + w.k, x.i); setWord(w.k); $('w_s_' + w.k).dataset.touched = 1; if (x.t) $('w_t_' + w.k).value = x.t; });
    var td = d.todo || {}, jobs = td.jobs || []; if (jobs.length) { $('job_on').checked = true; sv('job_s', jobs[0]); jobs.slice(1).forEach(function (j) { addJob(j); }); }
    (td.ticks || []).forEach(function (i) { var c = document.querySelector('.tick[data-i="' + i + '"]'); if (c) c.checked = true; }); sv('t_extra', td.extra);
    sv('i_recs', d.recs); sv('i_com', d.comments); sv('i_status', d.status); tch('i_status'); sv('i_next', d.next_due); if (d.fee != null) sv('i_amt', d.fee);
    Object.keys(d.tanks || {}).forEach(function (id) { var t = d.tanks[id], P = 'x_' + id + '_', fz = t.floats || {}, fw = t.flow || {};
      Object.keys(t.checks || {}).forEach(function (k) { tri('t_' + id, k, t.checks[k]); });
      sv(P + 'sc', t.scum); sv(P + 'sl', t.sludge); sv(P + 'td', t.total_depth); sv(P + 'pd', t.pumped); sv(P + 'pn', t.pump_needed); tch(P + 'pn'); sv(P + 'amps', t.amps);
      sv(P + 'fa', fz.alarm); sv(P + 'fon', fz.on); sv(P + 'foff', fz.off); sv(P + 'ft', fz.timed); sv(P + 'off', fw.off); sv(P + 'on', fw.on); sv(P + 'min', fw.min); });
    Object.keys(d.cards || {}).forEach(function (id) { var box = document.querySelector('.kcard[data-card="' + id + '"]'); if (!box) return;
      (d.cards[id].rows || []).forEach(function (r, i) { if (i >= box.querySelectorAll('.item').length) addCardRow(id, r.l); var it = box.querySelectorAll('.item')[i], t = it && it.querySelector('.tri'); if (t && r.a) pressTri(t, r.a); }); });
    var mf = d.malfunction || {}; if ($('mf_on')) { $('mf_on').checked = !!mf.found; sv('mf_note', mf.notified); }
    var zf = d.zflush; if (zf) { if ($('zf_filt')) $('zf_filt').checked = !!zf.filters; if ($('zf_valv')) $('zf_valv').checked = !!zf.valves; sv('zf_note', zf.notes);
      (zf.zones || []).forEach(function (z) { var i = z.n - 1; sv('zf_dose_' + i, z.dose); sv('zf_fl_' + i, z.flush); sv('zf_in_' + i, z.in_psi); sv('zf_out_' + i, z.out_psi); sv('zf_etm_' + i, z.etm); sv('zf_cyc_' + i, z.cycles); }); }
    var dr = d.drip; if (dr && $('d_arr')) {
      sv('d_arr', dr.arrival); sv('d_ptt', dr.pt_type); sv('d_sdep', dr.septic_depth); sv('d_pdep', dr.pump_depth); sv('d_nr', dr.not_resp); sv('d_coil', dr.coils); sv('d_dis', dr.disinf); sv('d_rep', dr.replaced); sv('d_notes', dr.notes);
      Object.keys(dr.yn || {}).forEach(function (k) { tri('drip', k, dr.yn[k]); });
      if (dr.sand) { $('d_sand').checked = true; sv('zf_dose_s', dr.sand.dose); sv('zf_fl_s', dr.sand.flush); sv('zf_etm_s', dr.sand.etm); sv('zf_cyc_s', dr.sand.cycles); } }
  }
  function wire() {
    var f = $('inf');
    f.addEventListener('input', function (e) { recalc(); save(); });
    f.addEventListener('change', function (e) { var t = e.target; if (t.id === 'i_spn' || t.id === 'i_status' || /^x_.*_pn$/.test(t.id)) t.dataset.touched = 1; if (t.dataset && t.dataset.w) { t.dataset.touched = 1; setWord(t.dataset.w); } recalc(); save(); });
    f.addEventListener('click', function (e) {
      var b = e.target.closest('.tri button'); if (b) { var t = b.parentNode, v = b.getAttribute('data-v'); pressTri(t, b.getAttribute('aria-pressed') === 'true' ? '' : v); recalc(); save(); return; }
      var ar = e.target.closest('[data-addrow]'); if (ar) { var cid = ar.getAttribute('data-addrow'), inp = $('kn_' + cid); if (addCardRow(cid, inp.value)) { inp.value = ''; recalc(); save(); } return; }
      if (e.target.id === 'mh_go') { mhStart = Date.now(); e.target.textContent = 'Running'; recalc(); return; }
      if (e.target.id === 'mh_st' && mhStart) { var sec = Math.round((Date.now() - mhStart) / 1000); mhStart = null; $('mh_go').textContent = 'Start'; $('mh_t').value = Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2); recalc(); save(); return; }
      if (e.target.id === 'mh_use') { var mr = meterRate(); if (mr) { var tgt = $('zf_' + val('mh_k') + '_' + val('mh_z')); if (tgt) { tgt.value = mr.gpm; $('mh_a').value = val('mh_b'); $('mh_b').value = ''; $('mh_t').value = ''; recalc(); save(); OW.toast('Zone ' + (Number(val('mh_z')) + 1) + ' ' + (val('mh_k') === 'dose' ? 'dose' : 'flush') + ' rate set to ' + mr.gpm + ' gpm.'); } } return; }
      if (e.target.id === 'addLat') { addLat(); save(); } if (e.target.id === 'addJob') { addJob(); save(); }
      var px = e.target.closest('[data-px]'); if (px) { photos.splice(Number(px.getAttribute('data-px')), 1); thumbs(); }
      if (e.target.id === 'clearDraft' && confirm('Clear everything you entered on this form?')) { try { localStorage.removeItem(draftKey); } catch (x) {} A.inspect(); }
      if (e.target.id === 'cancelEdit' && confirm('Leave without saving your changes? The report stays as it was.')) { try { localStorage.removeItem(draftKey); } catch (x) {} EDIT = null; A.refresh(); }
    });
    $('i_photos').addEventListener('change', function (e) {
      var files = [].slice.call(e.target.files), left = 8 - (EDIT ? EDIT.insp.photos || 0 : 0) - photos.length; e.target.value = '';
      files.slice(0, Math.max(0, left)).reduce(function (p, file) { return p.then(function () { return shrink(file).then(function (b) { if (b.size > 2.5 * 1024 * 1024) OW.toast('One photo was too large to use.'); else photos.push(b); }).catch(function () { OW.toast('One photo could not be read.'); }); }); }, Promise.resolve()).then(thumbs);
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var m = $('im'); m.className = 'msg'; m.textContent = 'Saving...';
      var d = collect(), amt = val('i_amt'); d.fee = amt;
      if (!val('i_date')) { m.className = 'msg err'; m.textContent = 'Please choose the date of inspection.'; return; }
      // written to this phone first (the outbox), then sent. With no signal it waits there and sends later.
      var btn = f.querySelector('button[type=submit]'); btn.disabled = true; clearTimeout(timer); save();
      var job = { customer_id: D.customer.id, visit_date: val('i_date'), data: d, system: system(), photos: photos.slice() }, ed = EDIT;
      if (ed) { job.report_id = ed.id; job.rid = ''; job.base = ed.insp.photos || 0; }
      OWQ.add('inspection', job, (ed ? 'Changes to the inspection, ' : 'Inspection, ') + D.customer.name + ', ' + OW.date(val('i_date'))).then(function (o) {
        btn.disabled = false; A.LS.set('ow_visit', amt);
        if (o.result === 'sent') { m.textContent = ''; if (ed) { try { localStorage.removeItem(draftKey); } catch (x) {} EDIT = null; } OW.toast(ed ? 'Changes saved. Nothing was sent. The report still waits for your OK.' : 'Saved for review. Nothing was sent. Press Review and send on the report when it is ready.'); A.refresh(); return; }
        if (o.result === 'error') { m.className = 'msg err'; m.textContent = o.item.error + ' Fix it here and save again.'; return OWQ.discard(o.item.id); }
        if (o.result === 'nostore') { m.className = 'msg err'; m.textContent = 'This phone would not store the report (private browsing or storage turned off), and it could not be sent. Your form is still here.'; return; }
        m.className = 'msg'; m.textContent = 'Saved on this phone. ' + (OWQ.WHY[o.result] || 'It will send when it can.') + ' Tap the status at the top to see it.';
        OW.toast('Saved on this phone. It sends by itself when it can.');
      });
    });
  }

  // ---- System setup: permit, addresses, names, tanks and check cards (tank sizes and readings are entered during visits)
  var SU = null, TANKS = null, UNITS = { pump: [], filter: [] };
  var rid = function () { return Math.random().toString(36).slice(2, 8); };
  // the state's approved-tank list, loaded the first time a model number is typed
  function tankList() { if (TANKS) return Promise.resolve(TANKS); return fetch('/admin/tank-list.json', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (l) { TANKS = l; return l; }); }
  // one tank's fields: name, model number from the permit or the tank, size, and inside dimensions
  function isPumpTank(P, t) { return P === 'su_p_' || (P !== 'su_s_' && t.kind === 'pump'); }
  function tankBlock(P, t, label, rm) {
    var f = function (k, l, v, x) { return fld(P + k, l, 'value="' + E(v == null ? '' : v) + '" ' + (x || '')); };
    return '<div class="item" style="display:block" data-tb="' + P + '"><div class="row" style="justify-content:space-between"><b>' + E(label) + '</b>' + (rm === undefined ? '' : '<button type="button" class="b danger" data-rmtank="' + rm + '">Remove</button>') + '</div>' +
      '<div class="two">' + f('name', 'Name', t.name, 'maxlength="60"') + f('model', 'Tank model number (e.g. STB-760 or PT-308)', t.model, 'maxlength="60" autocomplete="off"') + (P === 'su_p_' || (P !== 'su_s_' && t.kind === 'pump') ? f('unit', 'Pump (make and model)', t.unit, 'maxlength="60" list="dl_pump" autocomplete="off"') : f('unit', 'Effluent filter (make and model)', t.unit, 'maxlength="60" list="dl_filter" autocomplete="off"')) + '</div><div class="msg" id="' + P + 'pick" hidden></div><p class="mute sm" id="' + P + 'note"></p>' +
      '<div class="three">' + f('gal', 'Size (gal)', t.gal, dec) + '<div><label for="' + P + 'shape">Shape</label><select id="' + P + 'shape"><option value="rect"' + (t.shape === 'round' ? '' : ' selected') + '>Rectangular</option><option value="round"' + (t.shape === 'round' ? ' selected' : '') + '>Round</option></select></div><div></div>' + f('a', 'Inside length or diameter (in)', t.a, dec) + f('b', 'Inside width (in)', t.b, dec) + f('h', 'Tank height, inside (in)', t.h, dec) + '<div><label for="' + P + 'gpi">Gallons per inch</label><input id="' + P + 'gpi" class="auto" readonly tabindex="-1" value="' + E(gpiOf(t)) + '"></div>' + (isPumpTank(P, t) ? '' : f('ld', 'Liquid depth (in). Calculated; type over it if you measured', t.ld, dec)) + '</div></div>';
  }
  // gallons per inch from the inside size, so it shows as soon as the page opens
  function gpiOf(t) { var q = OWI.gpi(t.shape, t.a, t.b); return q !== null ? q : (t.gpi == null ? (t.gpi_list || '') : t.gpi); }
  function readTank(P, t) {
    var g = function (k) { return num(P + k); }; t.name = val(P + 'name'); t.model = val(P + 'model'); t.unit = val(P + 'unit'); t.gal = g('gal'); t.shape = val(P + 'shape'); t.a = g('a'); t.b = g('b'); t.h = g('h'); if ($(P + 'ld')) t.ld = g('ld');
    var q = OWI.gpi(t.shape, t.a, t.b); t.gpi = q !== null ? q : (t.gpi_list || t.gpi || null); $(P + 'gpi').value = t.gpi == null ? '' : t.gpi;
  }
  // the field lines: how many, how long, and the designed head. The visit form starts from these.
  function zonesHtml() {
    var w = SU.zone_word === 'Zone' ? 'Zone' : 'Lateral', n = 0, tot = 0; SU.zones.forEach(function (z) { if (z.length != null) tot += z.length; });
    return '<div class="fcard" style="padding:12px 14px"><h3>' + w + 's (field lines)</h3><p class="mute sm">How many there are, how long each is, and the designed head from the plans.' + (w === 'Zone' ? ' For drip zones, add the design dose and flush flow from the permit; the zone flush test on every visit compares against them.' : '') + ' These fill in on every visit form.</p>' +
      SU.zones.map(function (z, i) { return '<div class="item" style="display:block"><div class="row" style="justify-content:space-between"><b>' + w + ' ' + (i + 1) + '</b><button type="button" class="b danger" data-rmzone="' + i + '">Remove</button></div><div class="two">' + fld('su_zl' + i, 'Length (ft)', dec + ' value="' + E(z.length == null ? '' : z.length) + '"') + fld('su_zd' + i, 'Design head (optional)', dec + ' value="' + E(z.design == null ? '' : z.design) + '"') + (w === 'Zone' ? fld('su_zq' + i, 'Design dose (gpm)', dec + ' value="' + E(z.dose_gpm == null ? '' : z.dose_gpm) + '"') + fld('su_zf' + i, 'Design flush (gpm)', dec + ' value="' + E(z.flush_gpm == null ? '' : z.flush_gpm) + '"') : '') + '</div></div>'; }).join('') +
      '<div class="row" style="margin-top:8px;align-items:center"><button type="button" class="b alt" id="suZone">Add a ' + w.toLowerCase() + '</button><span class="mute sm" id="su_ztot">' + (SU.zones.length ? SU.zones.length + ' ' + w.toLowerCase() + (SU.zones.length === 1 ? '' : 's') + ', ' + tot + ' ft in all' : '') + '</span></div></div>';
  }
  function setupHtml() {
    var p = SU.permit, pi = OWI.permitInfo(p, today()), f = function (id, label, v, extra) { return fld(id, label, 'value="' + E(v == null ? '' : v) + '" ' + (extra || '')); };
    var h = '<h2>System setup</h2><p class="mute">' + E(D.customer.name) + '. Fill this in once. Every visit form is built from it. Type a tank model number and the size and inside dimensions fill in from the state approved-tank list.</p><div class="msg" id="sm" role="status"></div>';
    h += '<div class="fcard" style="padding:12px 14px"><h3>Start from a template</h3><p class="mute sm">A template only sets which check cards start on the list. You can add or remove anything afterward.</p><div class="row">' + OWI.TEMPLATES.map(function (t) { return '<button type="button" class="b alt" data-tpl="' + t.k + '">' + E(t.t) + '</button>'; }).join('') + '</div></div>';
    var iv = SU.installer || {}, ilist = (A.contacts && A.contacts() || []).filter(function (c) { return c.kind === 'Installer'; }), ilabel = function (c) { return c.name + (c.company && c.company !== c.name ? ' (' + c.company + ')' : ''); }, icur = ilist.filter(function (c) { return c.id === iv.id; })[0];
    h += '<div class="fcard" style="padding:12px 14px"><h3>Who installed it</h3><div class="two"><div><label for="su_inst">Installer (pick from Contacts, or type a name)</label><input id="su_inst" list="dl_inst" maxlength="120" autocomplete="off" value="' + E(icur ? ilabel(icur) : (iv.name || '')) + '"><datalist id="dl_inst">' + ilist.map(function (c) { return '<option value="' + E(ilabel(c)) + '">'; }).join('') + '</datalist></div>' + f('su_idate', 'Install date, if known', iv.date, 'type="date"') + '</div><p class="mute sm">A name that isn\'t in your contacts is added as an Installer when you save.</p></div>';
    h += '<div class="fcard" style="padding:12px 14px"><h3>Permit and county details</h3><div class="two">' + f('su_county', 'County', p.county) + f('su_parcel', 'Parcel number', p.parcel) + f('su_lot', 'Subdivision and lot', p.lot) + f('su_mail', 'Owner mailing address, if different', p.mail) + f('su_type', 'System type', p.type) + f('su_desc', 'Description of system', SU.sys_desc) +
      f('su_issued', 'Operation permit issued', p.issued, 'type="date"') + f('su_months', 'Valid for (months)', p.months, dec) + '<div><label for="su_exp">Expires</label><input id="su_exp" class="auto" readonly tabindex="-1" value="' + E(pi.expires ? OW.date(pi.expires) : '') + '"></div>' +
      f('su_ca', 'Construction authorization no.', p.ca_no) + f('su_ip', 'Improvement permit no.', p.ip_no) + f('su_other', 'Other permit or approval no.', p.other_no) + f('su_flow', 'Design flow (gallons per day)', SU.design_flow, dec) + f('su_bed', 'Bedrooms', p.bedrooms, dec) + f('su_occ', 'Max occupants', p.occupants, dec) +
      '<div><label for="su_freq">Inspection frequency</label><select id="su_freq">' + OWI.FREQ.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === p.freq ? ' selected' : '') + '>' + E(q[1]) + '</option>'; }).join('') + '</select></div></div><p class="note" id="su_warn"' + (pi.expired ? '' : ' hidden') + '>The permit date entered is past its expiry. The visit form will show a warning until a new permit date is saved.</p></div>';
    h += '<div class="fcard" style="padding:12px 14px"><h3>Owners and addresses</h3>' + f('su_owners', 'Owner(s)', p.owners) + (SU.addresses.length ? SU.addresses : ['']).map(function (a, i) { return f('su_addr' + i, 'System address ' + (i + 1), a); }).join('') + '<button type="button" class="b alt" id="suAddr" style="margin-top:6px">Add another address</button></div>';
    h += '<div class="fcard" style="padding:12px 14px"><h3>Tanks</h3><p class="mute sm">Add a card for each extra tank. Each gets its own checks, numbers and calculations. Float settings are entered during a visit. The liquid depth starts from what is here.</p>' +
      tankBlock('su_s_', SU.sep, 'First septic tank') + tankBlock('su_p_', SU.pmp, 'First pump tank') + SU.tanks.map(function (t, i) { return tankBlock('su_t' + i + '_', t, (t.kind === 'pump' ? 'Pump tank' : 'Septic tank') + ' ' + (i + 2), i); }).join('') +
      '<div class="row" style="margin-top:8px"><button type="button" class="b alt" data-addtank="septic">Add septic tank</button><button type="button" class="b alt" data-addtank="pump">Add pump tank</button></div>' +
      '<div style="margin-top:10px"><label for="su_zone">Field lines are called</label><select id="su_zone"><option' + (SU.zone_word === 'Zone' ? '' : ' selected') + '>Lateral</option><option' + (SU.zone_word === 'Zone' ? ' selected' : '') + '>Zone</option></select></div></div>';
    h += zonesHtml();
    h += '<div class="fcard" style="padding:12px 14px"><h3>Check cards</h3><p class="mute sm">Each card is a list of yes/no checks on every visit: drip headworks, a treatment unit, permit conditions. One check per line.</p>' +
      SU.cards.map(function (c, i) { return '<div class="item" style="display:block"><div class="row"><input id="su_ct' + i + '" value="' + E(c.title) + '" maxlength="60" aria-label="Card title" style="flex:1 1 220px"><button type="button" class="b danger" data-rmcard="' + i + '">Remove</button></div><textarea id="su_ci' + i + '" aria-label="Checks for ' + E(c.title) + '" style="min-height:90px">' + E(c.items.join('\n')) + '</textarea></div>'; }).join('') +
      '<div class="row" style="margin-top:8px"><button type="button" class="b alt" id="suCard">Add a check card</button><button type="button" class="b alt" id="suCond">Add permit conditions card</button><button type="button" class="b alt" id="suChat">Add Chatham County checks</button></div></div>';
    return h + '<datalist id="dl_pump">' + (UNITS.pump || []).map(function (u) { return '<option value="' + E(u) + '">'; }).join('') + '</datalist><datalist id="dl_filter">' + (UNITS.filter || []).map(function (u) { return '<option value="' + E(u) + '">'; }).join('') + '</datalist><div class="row" style="margin-top:12px"><button type="button" class="b" id="suSave">Save setup</button><button type="button" class="b alt" id="suCancel">Close</button></div>';
  }
  function tankFor(P) { if (P === 'su_s_') return SU.sep; if (P === 'su_p_') return SU.pmp; var m = /^su_t(\d+)_$/.exec(P); return m ? SU.tanks[Number(m[1])] : null; }
  function readSetup() {
    if (!$('su_county')) return;
    var p = SU.permit; p.county = val('su_county'); p.parcel = val('su_parcel'); p.lot = val('su_lot'); p.mail = val('su_mail'); p.type = val('su_type'); p.issued = val('su_issued'); p.months = num('su_months'); p.ca_no = val('su_ca'); p.ip_no = val('su_ip'); p.other_no = val('su_other'); p.bedrooms = num('su_bed'); p.occupants = num('su_occ'); p.freq = val('su_freq'); p.owners = val('su_owners');
    SU.sys_desc = val('su_desc'); SU.design_flow = num('su_flow'); SU.zone_word = val('su_zone');
    if ($('su_inst')) { var it = val('su_inst'), hit = (A.contacts && A.contacts() || []).filter(function (c) { return c.kind === 'Installer' && (c.name + (c.company && c.company !== c.name ? ' (' + c.company + ')' : '') === it || c.name === it); })[0]; SU.installer = { id: hit ? hit.id : '', name: hit ? hit.name : it, date: val('su_idate') }; }
    SU.addresses = []; for (var i = 0; $('su_addr' + i); i++) if (val('su_addr' + i)) SU.addresses.push(val('su_addr' + i));
    SU.zones = []; for (var zi = 0; $('su_zl' + zi); zi++) SU.zones.push({ length: num('su_zl' + zi), design: num('su_zd' + zi), dose_gpm: $('su_zq' + zi) ? num('su_zq' + zi) : undefined, flush_gpm: $('su_zf' + zi) ? num('su_zf' + zi) : undefined });
    readTank('su_s_', SU.sep); readTank('su_p_', SU.pmp); SU.tanks.forEach(function (t, i) { readTank('su_t' + i + '_', t); });
    SU.cards.forEach(function (c, i) { c.title = val('su_ct' + i); c.items = $('su_ci' + i).value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); });
  }
  function showSetup(keepMsg) { var m = keepMsg && $('sm') ? $('sm').textContent : ''; $('panel').innerHTML = setupHtml(); if (m) $('sm').textContent = m; }
  // a model number was typed: look it up and fill the size and inside dimensions
  function lookupModel(P) {
    var t = tankFor(P); if (!t) return; var q = val(P + 'model'), note = $(P + 'note'), pick = $(P + 'pick'); pick.hidden = true; pick.innerHTML = ''; note.textContent = '';
    if (q.replace(/\s/g, '').length < 3) return;
    tankList().then(function (list) {
      if (val(P + 'model') !== q) return; var hits = OWI.findTanks(list, q);
      if (!hits.length) { note.textContent = list.length ? 'Not found in the state approved-tank list. Enter the size and inside dimensions yourself.' : 'The tank list could not be loaded. Enter the size and inside dimensions yourself.'; return; }
      var apply = function (r) { var o = OWI.tankFill(r); $(P + 'gal').value = o.gal; $(P + 'shape').value = o.shape; $(P + 'a').value = o.a == null ? '' : o.a; $(P + 'b').value = o.b == null ? '' : o.b; $(P + 'h').value = o.h == null ? '' : o.h; t.gpi_list = o.gpi; if ($(P + 'ld')) { delete $(P + 'ld').dataset.hand; } $(P + 'gpi').value = o.gpi == null ? '' : o.gpi; note.textContent = o.note; recalcGpi(P); };
      if (hits.length === 1) return apply(hits[0]);
      pick.hidden = false; pick.innerHTML = '<label for="' + P + 'sel">More than one manufacturer uses ' + E(q.toUpperCase()) + '. Which one?</label><select id="' + P + 'sel"><option value="">Choose...</option>' + hits.map(function (r, i) { return '<option value="' + i + '">' + E(r[2] + ' (' + r[3] + '), ' + r[4] + ' gal') + '</option>'; }).join('') + '</select>';
      $(P + 'sel').onchange = function () { if (this.value !== '') apply(hits[Number(this.value)]); };
    });
  }
  function recalcGpi(P) {
    var t = tankFor(P); if (!t) return; var g = OWI.gpi(val(P + 'shape'), val(P + 'a'), val(P + 'b')); $(P + 'gpi').value = g !== null ? g : (t.gpi_list || '');
    var gi = num(P + 'gpi'), gal = num(P + 'gal'), ld = $(P + 'ld');
    if (ld && !ld.dataset.hand && gi && gal) { var calc = Math.round(gal / gi * 10) / 10; ld.value = calc; ld.classList.add('auto'); }
  }
  A.setup = function () {
    D = A.S.d; $('panel').classList.add('wide'); $('panel').innerHTML = '<h2>System setup</h2><p class="mute">Loading...</p>'; $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    OW.api('/admin/api/system?customer_id=' + D.customer.id + '&date=' + today()).then(function (j) {
      if (!j.ok) return A.fail(j); var s = j.system || {}, pm = s.permit || {};
      SU = { installer: s.installer || { id: '', name: '', date: '' }, zones: (s.laterals || []).map(function (l) { return { length: l.length == null ? null : l.length, design: l.design == null ? null : l.design, dose_gpm: l.dose_gpm == null ? null : l.dose_gpm, flush_gpm: l.flush_gpm == null ? null : l.flush_gpm }; }), sys_desc: s.sys_desc || '', design_flow: s.design_flow == null ? null : s.design_flow, zone_word: s.zone_word || 'Lateral', addresses: (s.addresses || []).slice(),
        sep: { name: s.septic_name || '', model: s.septic_model || '', unit: s.septic_unit || '', gal: s.septic_gal, shape: s.septic_shape || 'rect', a: s.septic_a, b: s.septic_b, h: s.septic_h, ld: s.liquid_depth, gpi: null },
        pmp: { name: s.pump_name || '', model: s.pump_model || '', unit: s.pump_unit || '', gal: s.pump_gal, shape: s.tank_shape || 'rect', a: s.tank_a, b: s.tank_b, h: s.pump_h, gpi: s.gpi },
        tanks: (s.tanks || []).map(function (t) { return { id: t.id, kind: t.kind, name: t.name, model: t.model || '', unit: t.unit || '', gal: t.gal, shape: t.shape || 'rect', a: t.a, b: t.b, h: t.h, ld: t.liquid_depth, gpi: t.gpi }; }),
        cards: (s.cards || []).map(function (c) { return { id: c.id, title: c.title, items: (c.items || []).slice() }; }),
        permit: { county: pm.county || D.customer.county || '', parcel: pm.parcel || '', lot: pm.lot || '', mail: pm.mail || '', type: pm.type || (D.customer.sys_type ? 'Type ' + D.customer.sys_type : ''), issued: pm.issued || '', months: pm.months == null ? null : pm.months, ca_no: pm.ca_no || '', ip_no: pm.ip_no || '', other_no: pm.other_no || '', bedrooms: pm.bedrooms == null ? null : pm.bedrooms, occupants: pm.occupants == null ? null : pm.occupants, freq: pm.freq || '', owners: pm.owners || D.customer.name || '' } };
      if (!SU.addresses.length && D.customer.address) SU.addresses = [D.customer.address];
      return OW.api('/admin/api/units').catch(function () { return {}; }).then(function (u) { if (u && u.ok) UNITS = { pump: u.pump || [], filter: u.filter || [] }; showSetup(); wireSetup(); });
    });
  };
  function wireSetup() {
    var P = $('panel');
    P.oninput = function (e) { var id = e.target.id; if (id === 'su_issued' || id === 'su_months') { var pi = OWI.permitInfo({ issued: val('su_issued'), months: num('su_months') }, today()); $('su_exp').value = pi.expires ? OW.date(pi.expires) : ''; $('su_warn').hidden = !pi.expired; } var m = /^(su_(?:s|p|t\d+)_)(shape|a|b|gal)$/.exec(id); if (m) recalcGpi(m[1]); var ml = /^(su_(?:s|t\d+)_)ld$/.exec(id); if (ml) { e.target.dataset.hand = '1'; e.target.classList.remove('auto'); } if (/^su_zl\d+$/.test(id)) { var tt = 0, nn = 0; for (var q = 0; $('su_zl' + q); q++) { nn++; tt += num('su_zl' + q) || 0; } var zw = (val('su_zone') === 'Zone' ? 'zone' : 'lateral'); $('su_ztot').textContent = nn + ' ' + zw + (nn === 1 ? '' : 's') + ', ' + tt + ' ft in all'; } };
    P.onchange = function (e) { if (e.target.id === 'su_zone') { readSetup(); showSetup(); return; } var m = /^(su_(?:s|p|t\d+)_)model$/.exec(e.target.id); if (m) lookupModel(m[1]); };
    P.onclick = function (e) {
      var t = e.target, g = function (a) { var b = t.closest('[' + a + ']'); return b ? b.getAttribute(a) : null; };
      if (!$('suSave')) return;
      if (t.id === 'suCancel') { A.refresh(); return; }
      if (g('data-tpl')) { readSetup(); var tp = OWI.TEMPLATES.filter(function (x) { return x.k === g('data-tpl'); })[0]; SU.zone_word = tp.zone; tp.cards.forEach(function (c) { if (!SU.cards.some(function (x) { return x.title === c.title; })) SU.cards.push({ id: rid(), title: c.title, items: c.items.slice() }); }); showSetup(); return; }
      if (t.id === 'suZone') { readSetup(); if (SU.zones.length < 12) SU.zones.push({ length: null, design: null }); showSetup(); return; }
      if (g('data-rmzone') !== null) { readSetup(); SU.zones.splice(Number(g('data-rmzone')), 1); showSetup(); return; }
      if (t.id === 'suAddr') { readSetup(); if (SU.addresses.length < 4) SU.addresses.push(''); showSetup(); return; }
      if (g('data-addtank')) { readSetup(); if (SU.tanks.length < 8) { var k = g('data-addtank'), n = SU.tanks.filter(function (x) { return x.kind === k; }).length + 2; SU.tanks.push({ id: rid(), kind: k, name: (k === 'pump' ? 'Pump tank ' : 'Septic tank ') + n, model: '', unit: '', gal: null, shape: 'rect', a: null, b: null, gpi: null }); } showSetup(); return; }
      if (g('data-rmtank') !== null) { readSetup(); SU.tanks.splice(Number(g('data-rmtank')), 1); showSetup(); return; }
      if (t.id === 'suCard') { readSetup(); if (SU.cards.length < 8) SU.cards.push({ id: rid(), title: 'Other checks', items: [] }); showSetup(); return; }
      if (t.id === 'suChat') { readSetup(); if (SU.cards.length < 8) SU.cards.push({ id: rid(), title: 'Chatham County checks', items: OWI.CHATHAM.slice() }); showSetup(); return; }
      if (t.id === 'suCond') { readSetup(); if (SU.cards.length < 8) SU.cards.push({ id: rid(), title: 'Permit conditions', items: OWI.CONDITIONS.slice() }); showSetup(); return; }
      if (g('data-rmcard') !== null) { readSetup(); SU.cards.splice(Number(g('data-rmcard')), 1); showSetup(); return; }
      if (t.id === 'suSave') {
        readSetup(); var m = $('sm'); m.className = 'msg'; m.textContent = 'Saving...';
        var S = SU, body = { laterals: S.zones.filter(function (z) { return z.length != null || z.design != null || z.dose_gpm != null || z.flush_gpm != null; }).slice(0, 12), permit: S.permit, addresses: S.addresses, installer: S.installer || { id: '', name: '', date: '' }, sys_desc: S.sys_desc, design_flow: S.design_flow, zone_word: S.zone_word, cards: S.cards, tanks: S.tanks.map(function (x) { return { id: x.id, kind: x.kind, name: x.name, model: x.model, unit: x.unit, gal: x.gal, shape: x.shape, a: x.a, b: x.b, h: x.h, liquid_depth: x.kind === 'pump' ? undefined : x.ld, gpi: x.gpi }; }),
          septic_name: S.sep.name, septic_unit: S.sep.unit, pump_unit: S.pmp.unit, septic_model: S.sep.model, septic_gal: S.sep.gal, septic_shape: S.sep.shape, septic_a: S.sep.a, septic_b: S.sep.b, septic_h: S.sep.h, pump_h: S.pmp.h, liquid_depth: S.sep.ld, pump_name: S.pmp.name, pump_model: S.pmp.model, pump_gal: S.pmp.gal, tank_shape: S.pmp.shape, tank_a: S.pmp.a, tank_b: S.pmp.b, gpi: S.pmp.gpi };
        OW.api('/admin/api/system', { customer_id: D.customer.id, system: body }).then(function (j) { if (!j.ok) { m.className = 'msg err'; m.textContent = j.error || 'Could not save.'; return; } OW.toast('System setup saved.'); m.className = 'msg'; m.textContent = 'Saved.'; if (A.reloadContacts) A.reloadContacts(); OW.api('/admin/api/customer/' + D.customer.id).then(function (x) { if (x && x.ok && A.S.d && A.S.d.customer.id === D.customer.id) A.S.d.installer = x.installer; }); });
      }
    };
  }

  // ---- previews and PDFs for saved inspections
  function repCtx(rep) { return { cust: A.S.d.customer, op: (rep.insp.data.operator || A.cfg.operator) }; }
  A.view = function (rep, which) {
    var x = repCtx(rep), photo = function (n) { return '/admin/api/reports/' + rep.id + '/photo/' + n; };
    $('panel').innerHTML = '<div class="row" style="justify-content:space-between"><h2>' + (which === 'county' ? 'County copy' : 'Homeowner copy') + '</h2><span class="row"><button class="b alt" id="vSwap">Show ' + (which === 'county' ? 'homeowner' : 'county') + ' copy</button></span></div><style>' + OWI.CSS + '</style>' + (which === 'county' ? OWI.countyHtml(rep, x.cust, x.op) : OWI.homeHtml(rep, x.cust, x.op, photo));
    $('vSwap').onclick = function () { A.view(rep, which === 'county' ? 'home' : 'county'); };
  };
  A.pdf = function (rep, which) {
    var x = repCtx(rep);
    if (which === 'county') return OW.api('/admin/api/system?customer_id=' + x.cust.id + '&date=9999-12-30').then(function (j) { return OW.inspCountyPdf(rep, x.cust, x.op, j.system); }).then(function (b) { OW.download(b, 'county-report-' + rep.visit_date + '.pdf'); });
    var getp = []; for (var i = 1; i <= (rep.insp.photos || 0); i++) getp.push(fetch('/admin/api/reports/' + rep.id + '/photo/' + i, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).catch(function () { return null; }));
    return Promise.all(getp).then(function (ph) { return OW.inspHomePdf(rep, x.cust, x.op, ph.filter(Boolean)); }).then(function (b) { OW.download(b, 'septic-check-up-' + rep.visit_date + '.pdf'); });
  };
})();
