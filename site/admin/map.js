// Admin > Map: every customer pinned by address, colored by what is due, with directions and a route for the day.
(function () {
  var $ = OW.$, E = OW.esc;
  var D = null, map = null, layer = null, pins = {}, route = [], county = '', moving = null, loading = null;
  var MAX = 9;
  var COLORS = { overdue: '#b42318', soon: '#c28a2e', scheduled: '#2563eb', ok: '#2f7d4a', nocontract: '#8a8a8a' };
  var ORDER = { overdue: 0, soon: 1, scheduled: 2, ok: 3, nocontract: 4 };
  var LEGEND = [['ok', 'Up to date'], ['soon', 'Visit due within 30 days'], ['scheduled', 'Visit scheduled'], ['overdue', 'Overdue (visit or case)'], ['nocontract', 'No contract yet']];

  function leaflet() {
    if (window.L) return Promise.resolve();
    if (loading) return loading;
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/leaflet.css'; document.head.appendChild(css);
    loading = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = '/vendor/leaflet.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    return loading;
  }
  // Google Maps opens straight into driving directions on a phone. A pin you placed by hand goes by its spot, the rest by address.
  var where = function (c) { return c.placed ? c.lat + ',' + c.lng : c.address; };
  function dirUrl(list) {
    var last = list[list.length - 1], mid = list.slice(0, -1);
    return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(where(last)) + (mid.length ? '&waypoints=' + encodeURIComponent(mid.map(where).join('|')) : '');
  }
  OWA.dirUrl = function (address) { return dirUrl([{ address: address }]); };
  var nice = function (d) { return d ? OW.date(d) : ''; };
  function due(c) {
    if (c.state === 'nocontract') return 'No contract yet';
    if (c.state === 'scheduled') return 'Visit scheduled ' + nice(c.next_visit);
    return (c.state === 'overdue' && c.label === 'Case past due' ? 'Case past due · next visit ' : c.state === 'overdue' ? 'Visit overdue since ' : 'Visit due ') + nice(c.due);
  }
  var shown = function () { return D.customers.filter(function (c) { return !county || (c.county || '').toLowerCase() === county; }); };
  var icon = function (c) {
    return L.divIcon({ className: 'owpin', iconSize: [28, 38], iconAnchor: [14, 37], popupAnchor: [0, -32],
      html: '<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 1C6.8 1 1 6.6 1 13.6 1 23 14 37 14 37s13-14 13-23.4C27 6.6 21.2 1 14 1z" fill="' + COLORS[c.state] + '" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13.5" r="4.5" fill="#fff"/></svg>' });
  };
  function popup(c) {
    var inR = route.indexOf(c.id) >= 0;
    return '<div class="mpop"><b>' + E(c.name) + '</b>' + (c.sys_type ? ' <small>· Type ' + E(c.sys_type) + '</small>' : '') + '<br><small>' + E(c.address) + '</small><br>' +
      '<span class="mst" style="color:' + COLORS[c.state] + '">' + E(due(c)) + '</span>' + (c.open_cases ? '<br><small>' + c.open_cases + ' open case' + (c.open_cases > 1 ? 's' : '') + '</small>' : '') +
      '<div class="row" style="gap:4px;margin-top:8px"><a class="b sm2" href="' + E(dirUrl([c])) + '" target="_blank" rel="noopener">Directions</a><button type="button" class="b alt sm2" data-mgo="' + c.id + '">Open customer</button>' +
      '<button type="button" class="b alt sm2" data-mrt="' + c.id + '">' + (inR ? 'Remove from route' : 'Add to route') + '</button><button type="button" class="b alt sm2" data-mmv="' + c.id + '">Move pin</button>' +
      (c.placed ? '<button type="button" class="b alt sm2" data-mrs="' + c.id + '">Use the address spot</button>' : '') + '</div></div>';
  }
  function draw() {
    var b = $('mapBody'); if (!b || !D) return;
    var counties = {}; D.customers.concat(D.missing).forEach(function (c) { if (c.county) counties[c.county.toLowerCase()] = c.county; });
    $('mapN').textContent = '(' + D.customers.length + ')';
    if (!$('mapEl')) {
      b.innerHTML = '<p class="mute" style="margin:0 0 6px">Every customer is pinned from their address. Tap a pin for directions.</p>' +
        '<div class="row mleg">' + LEGEND.map(function (x) { return '<span class="mchip"><i style="background:' + COLORS[x[0]] + '"></i>' + x[1] + '</span>'; }).join('') +
        '<select id="mapCty" aria-label="County" style="width:auto;margin-left:auto"></select></div>' +
        '<div class="mgrid"><div><div id="mapEl" role="application" aria-label="Customer map"></div><p class="mute sm" id="mapMove" hidden style="margin:6px 0 0"></p></div><div><h3 style="margin:0 0 4px">Plan a route</h3><ul class="list mrl" id="mapList"></ul>' +
        '<div class="row" style="margin-top:8px"><a class="b" id="mapGo" target="_blank" rel="noopener">Drive this route</a><button type="button" class="b alt" id="mapClr">Clear</button></div>' +
        '<p class="mute sm" style="margin:6px 0 0">Opens Google Maps with the stops in the order you ticked them, starting from where you are. Up to ' + MAX + ' stops.</p><div id="mapMiss"></div></div></div>';
      map = L.map('mapEl', { scrollWheelZoom: false }).setView([35.72, -79.18], 10);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: 'Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(map);
      map.attributionControl.setPrefix(false);
      layer = L.layerGroup().addTo(map);
      map.on('click', function (e) {
        if (!moving) return;
        var id = moving; moving = null; $('mapMove').hidden = true;
        OW.api('/admin/api/map-pin', { id: id, lat: e.latlng.lat, lng: e.latlng.lng }).then(function (j) { j.ok ? OW.toast('Pin moved.') : OW.toast(j.error || 'Could not move the pin.'); load(id); });
      });
    }
    $('mapCty').innerHTML = '<option value="">All counties</option>' + Object.keys(counties).sort().map(function (k) { return '<option value="' + E(k) + '"' + (k === county ? ' selected' : '') + '>' + E(counties[k]) + '</option>'; }).join('');
    layer.clearLayers(); pins = {};
    var list = shown(), bounds = [];
    list.forEach(function (c) { var m = L.marker([c.lat, c.lng], { icon: icon(c), title: c.name, alt: c.name }).bindPopup(function () { return popup(c); }, { maxWidth: 300 }); m.addTo(layer); pins[c.id] = m; bounds.push([c.lat, c.lng]); });
    if (bounds.length && !draw.fitted) { map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 }); draw.fitted = true; }
    route = route.filter(function (id) { return D.customers.some(function (c) { return c.id === id; }); });
    var sorted = list.slice().sort(function (a, b) { return ORDER[a.state] - ORDER[b.state] || String(a.due || '9').localeCompare(String(b.due || '9')) || a.name.localeCompare(b.name); });
    $('mapList').innerHTML = sorted.map(function (c) {
      var n = route.indexOf(c.id) + 1;
      return '<li><label class="mrow"><input type="checkbox" data-mck="' + c.id + '"' + (n ? ' checked' : '') + (!n && route.length >= MAX ? ' disabled' : '') + '><i style="background:' + COLORS[c.state] + '"></i><span><b>' + E(c.name) + '</b>' + (n ? ' <span class="pill">Stop ' + n + '</span>' : '') + '<small>' + E([c.address.split(',').slice(1, 2).join('').trim(), due(c)].filter(Boolean).join(' · ')) + '</small></span></label><button type="button" class="b alt sm2" data-mfind="' + c.id + '" aria-label="Show ' + E(c.name) + ' on the map">Show</button></li>';
    }).join('') || '<li class="mute">No customers on the map' + (county ? ' in this county' : '') + ' yet.</li>';
    var go = $('mapGo'), stops = route.map(function (id) { return D.customers.filter(function (c) { return c.id === id; })[0]; });
    go.textContent = route.length ? 'Drive this route (' + route.length + ' stop' + (route.length > 1 ? 's' : '') + ')' : 'Drive this route';
    if (route.length) { go.href = dirUrl(stops); go.removeAttribute('aria-disabled'); go.classList.remove('dis'); } else { go.removeAttribute('href'); go.setAttribute('aria-disabled', 'true'); go.classList.add('dis'); }
    var miss = D.missing.filter(function (c) { return !county || (c.county || '').toLowerCase() === county; });
    $('mapMiss').innerHTML = miss.length ? '<h3 style="margin:14px 0 4px">Not on the map yet</h3><ul class="list">' + miss.map(function (c) {
      return '<li><span><b>' + E(c.name) + '</b><small>' + E(c.address) + (c.pending ? ' · looking it up, check back in a moment' : ' · this address could not be found') + '</small></span><span class="row"><a class="b alt sm2" href="' + E(dirUrl([c])) + '" target="_blank" rel="noopener">Directions</a><button type="button" class="b alt sm2" data-mmv="' + c.id + '">Place on map</button></span></li>';
    }).join('') + '</ul>' : '';
  }
  function find(id) {
    var m = pins[id]; if (!m || !map) return false;
    map.setView(m.getLatLng(), Math.max(map.getZoom(), 14)); m.openPopup(); return true;
  }
  function load(focus) {
    return leaflet().then(function () { return OW.api('/admin/api/map'); }).then(function (j) {
      if (!j.ok) { $('mapBody').innerHTML = '<p class="mute">The map could not load. Try again in a moment.</p>'; return; }
      D = j; draw(); if (focus) find(focus);
      if (j.missing.some(function (c) { return c.pending; }) && !load.again) { load.again = true; setTimeout(function () { load.again = false; if ($('mapBox').open) load(); }, 4000); }
    }, function () { $('mapBody').innerHTML = '<p class="mute">The map needs a signal to load.</p>'; });
  }
  OWA.showOnMap = function (id) {
    var box = $('mapBox'); box.open = true;
    (D ? Promise.resolve() : load()).then(function () { if (map) map.invalidateSize(); if (!find(id)) OW.toast('This customer is not on the map yet.'); box.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  };
  document.addEventListener('DOMContentLoaded', init); if (document.readyState !== 'loading') init();
  function init() {
    var box = $('mapBox'); if (!box || init.done) return; init.done = true;
    box.addEventListener('toggle', function () { if (box.open) { if (!D) load(); else if (map) map.invalidateSize(); } });
    document.addEventListener('click', function (e) {
      var t = e.target, g = function (a) { var el = t.closest && t.closest('[' + a + ']'); return el && el.getAttribute(a); }, v;
      if ((v = g('data-mapshow'))) return void OWA.showOnMap(v);
      if (!t.closest || !t.closest('#mapBox')) return;
      if ((v = g('data-mgo'))) { if (OWA.openCustomer) OWA.openCustomer(v); return; }
      if ((v = g('data-mfind'))) { e.preventDefault(); find(v); return void $('mapEl').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      if ((v = g('data-mrt'))) { var i = route.indexOf(v); if (i >= 0) route.splice(i, 1); else if (route.length < MAX) route.push(v); else OW.toast('Google Maps takes up to ' + MAX + ' stops.'); map.closePopup(); return void draw(); }
      if ((v = g('data-mmv'))) { moving = v; map.closePopup(); var nm = D.customers.concat(D.missing).filter(function (c) { return c.id === v; })[0]; $('mapMove').hidden = false; $('mapMove').innerHTML = '<b>Tap the map where ' + E(nm ? nm.name : 'this customer') + '’s system is.</b> <button type="button" class="b alt sm2" id="mapMvX">Cancel</button>'; return void $('mapEl').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      if (t.id === 'mapMvX') { moving = null; $('mapMove').hidden = true; return; }
      if ((v = g('data-mrs'))) { return void OW.api('/admin/api/map-pin', { id: v, reset: true }).then(function () { draw.fitted = true; load(v); }); }
      if (t.id === 'mapClr') { route = []; return void draw(); }
      if (t.id === 'mapGo' && !route.length) { e.preventDefault(); OW.toast('Tick the customers to visit first.'); }
    });
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (t.id === 'mapCty') { county = t.value; draw.fitted = false; return void draw(); }
      var id = t.getAttribute && t.getAttribute('data-mck'); if (!id) return;
      var i = route.indexOf(id); if (t.checked && i < 0) route.push(id); if (!t.checked && i >= 0) route.splice(i, 1); draw();
    });
  }
})();
