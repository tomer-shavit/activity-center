(function () {
  if (window.parent === window) return;
  var CENTER = '__CENTER__';
  var last = '';
  function where() { var h = location.pathname + location.search; if (h !== last) { last = h; window.parent.postMessage({ center: 'where', path: h, title: document.title }, CENTER) } }
  setInterval(where, 400); addEventListener('load', where);
  var touch = function (e) { if (e.isTrusted) window.parent.postMessage({ center: 'touched', by: e.type }, CENTER) };
  addEventListener('pointerdown', touch, true); addEventListener('keydown', touch, true);
  addEventListener('keydown', function (e) {
    var t = e.composedPath()[0];
    if (!e.isTrusted || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.repeat || !/^[a-z0-9\[\]]$/i.test(e.key) || t.isContentEditable || (t.closest && t.closest('input, textarea, select, [role=grid], [role=listbox], [role=combobox], [role=textbox], [role=menu]'))) return;
    window.parent.postMessage({ center: 'key', key: e.key }, CENTER);
  });
  addEventListener('wheel', function (e) {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); window.parent.postMessage({ center: 'zoom', dy: e.deltaY, x: e.clientX, y: e.clientY }, CENTER) }
    else touch(e);
  }, { capture: true, passive: false });
  addEventListener('message', function (e) {
    var d = e.data; if (e.origin !== CENTER || !d || d.center !== 'probe') return;
    var r = d.rect, seen = {}, found = [];
    var pts = [];
    for (var i = 0; i <= 4; i++) for (var j = 0; j <= 4; j++) pts.push([i / 4, j / 4]);
    pts.sort(function (a, b) { return Math.hypot(a[0] - .5, a[1] - .5) - Math.hypot(b[0] - .5, b[1] - .5) });
    for (var k = 0; k < pts.length; k++) {
      var el = document.elementFromPoint(r.x + r.w * pts[k][0], r.y + r.h * pts[k][1]);
      while (el && el !== document.body) {
        var t = el.getAttribute && el.getAttribute('data-testid');
        if (t) { if (!seen[t]) { seen[t] = 1; found.push({ testid: t, text: (el.innerText || '').trim().slice(0, 120) }) } break }
        el = el.parentElement;
      }
    }
    var texts = [];
    for (var a = 1; a <= 3; a++) { var x = document.elementFromPoint(r.x + r.w * a / 4, r.y + r.h / 2); if (x && x.innerText) texts.push(x.innerText.trim().slice(0, 80)) }
    e.source.postMessage({ center: 'probed', nonce: d.nonce, path: location.pathname + location.search, scrollY: Math.round(scrollY), elements: found.slice(0, 8), text: texts.filter(Boolean) }, CENTER);
  });
})();
(function () {
  if (window.parent === window) return;
  var CENTER = '__CENTER__';
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms) }) };
  function waitFor(sel, ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() { var el = document.querySelector(sel); if (el) return resolve(el); if (Date.now() - t0 > ms) return resolve(null); setTimeout(tick, 100) })();
    });
  }
  function ownText(el) {
    var s = ''; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) s += n.nodeValue;
    return s.replace(/\s+/g, ' ').trim().slice(0, 80);
  }
  function snapshot() {
    var out = [], idx = new Map(), seen = {}, vw = innerWidth, vh = innerHeight;
    var all = document.body.getElementsByTagName('*');
    for (var i = 0; i < all.length && out.length < 2500; i++) {
      var el = all[i], tid = el.getAttribute('data-testid'), text = ownText(el);
      if (!tid && !text) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) continue;
      var cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      var key = tid ? 'T:' + tid.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '*') : 'X:' + text;
      var p = -1; for (var a = el.parentElement; a; a = a.parentElement) if (idx.has(a)) { p = idx.get(a); break }
      idx.set(el, out.length);
      out.push({ k: key, p: p, t: tid ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60) : text, x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return { w: vw, h: vh, els: out };
  }
  addEventListener('message', async function (e) {
    var d = e.data; if (e.origin !== CENTER || !d) return;
    if (d.center === 'steps') {
      for (var i = 0; i < (d.steps || []).length; i++) {
        var s = d.steps[i];
        if (s.click) { var el = await waitFor(s.click, 8000); if (el) { el.scrollIntoView({ block: 'center' }); el.click() } }
        await sleep(s.wait || 700);
      }
      e.source.postMessage({ center: 'stepped', nonce: d.nonce }, CENTER);
    }
    if (d.center === 'snapshot') e.source.postMessage({ center: 'snapped', nonce: d.nonce, snap: snapshot() }, CENTER);
  });
})();
