(async function () {
  // ---- Load shared navbar/footer/cursorSettings from /global before anything else ----
  await Promise.all([].slice.call(document.querySelectorAll('[data-include]')).map(async function (el) {
    try {
      var r = await fetch(el.dataset.include);
      if (!r.ok) throw new Error(r.status);
      el.outerHTML = await r.text();
    } catch (err) { console.warn('Could not load ' + el.dataset.include, err); }
  }));

  // ---- Page behaviour: contact dialog, scroll-to-top ----
  var $ = function (s) { return document.querySelector(s); };
  var dlg = $('#contact-dialog'), cb = $('#contact-me-button'), cl = $('#close-contact-dialog'), up = $('#scroll-to-top');
  if (dlg && dlg.showModal) {
    if (cb) cb.addEventListener('click', function (e) { e.preventDefault(); dlg.showModal(); });
    if (cl) cl.addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  }
  if (up) {
    var sync = function () { up.hidden = scrollY < 600; };
    addEventListener('scroll', sync, { passive: true });
    up.addEventListener('click', function () { scrollTo({ top: 0, behavior: 'smooth' }); });
    sync();
  }

  // ---- Cursor settings (edit these to change speeds and cursor count) ----
  var CONFIG = {
    cursors: 10,   // how many cursors build the page at once (1-8)
    typing: 1.5,    // typing speed multiplier
    moving: 1.5,    // cursor travel speed multiplier
    dragging: 1.5   // drag-select speed multiplier
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // ---- Cursor engine ----
  var root = document.documentElement;
  root.classList.add('js');
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var raf = requestAnimationFrame;
  var ease = function (p) { return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
  var colors = ['#facc15', '#f472b6', '#22d3ee', '#4ade80', '#a78bfa', '#fb923c', '#f87171', '#38bdf8'];

  // Cursors and boxes live in page coordinates and are re-fitted to their
  // element every frame, so scrolling or layout shifts never knock them out of line.
  var pool = colors.map(function (col, i) {
    var d = document.createElement('div');
    d.className = 'cur';
    d.style.color = col;
    d.innerHTML = '<svg width="17" height="17" viewBox="0 0 18 18"><path d="M2 1l13 7-6 1.6L6.5 16z" fill="currentColor" stroke="#000" stroke-opacity=".5" stroke-linejoin="round"/></svg>';
    var s = document.createElement('div');
    s.className = 'sel';
    s.style.color = col;
    document.body.append(d, s);
    return { i: i, d: d, s: s, x: -40, y: 100, t: 0, boxEl: null, dragging: false };
  });
  var free = pool.slice();

  function pageRect(el) {
    var x = 0, y = 0, n = el;
    while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x: x, y: y, w: el.offsetWidth, h: el.offsetHeight };
  }
  function setPos(c, x, y) {
    x = Math.max(4, Math.min(root.clientWidth - 24, x));
    c.x = x; c.y = y;
    c.d.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    c.d.style.opacity = 1;
  }
  function box(c, x, y, w, h) {
    var s = c.s.style;
    s.left = x + 'px'; s.top = y + 'px'; s.width = w + 'px'; s.height = h + 'px'; s.opacity = 1;
  }
  function hideBox(c) { c.boxEl = null; c.s.style.opacity = 0; }
  (function tick() {
    pool.forEach(function (c) {
      if (c.boxEl && !c.dragging) { var r = pageRect(c.boxEl); box(c, r.x - 3, r.y - 3, r.w + 6, r.h + 6); }
    });
    raf(tick);
  })();

  function glideTo(c, fn, ms) {
    return new Promise(function (res) {
      var sx = c.x, sy = c.y, t0 = performance.now();
      function f(now) {
        var p = Math.max(0, Math.min(1, (now - t0) / ms)), e = ease(p), t = fn();
        setPos(c, sx + (t.x - sx) * e, sy + (t.y - sy) * e);
        if (p < 1) raf(f); else res();
      }
      raf(f);
    });
  }
  async function get() {
    var c;
    while (!(c = free.find(function (x) { return x.i < CONFIG.cursors; }))) await sleep(100);
    free.splice(free.indexOf(c), 1);
    clearTimeout(c.t);
    if (c.d.style.opacity !== '1') setPos(c, Math.random() < .5 ? -30 : root.clientWidth - 20, scrollY + innerHeight * (.2 + Math.random() * .5));
    return c;
  }
  function release(c) {
    hideBox(c);
    c.t = setTimeout(function () { c.d.style.opacity = 0; }, 1600);
    free.push(c);
  }

  // Travel to one corner, then drag a box out to the opposite corner.
  async function drag(c, el) {
    var fx = Math.random() < .5 ? 0 : 1, fy = Math.random() < .5 ? 0 : 1;
    function corner(sx, sy) {
      var r = pageRect(el);
      return { x: sx ? r.x + r.w + 3 : r.x - 3, y: sy ? r.y + r.h + 3 : r.y - 3 };
    }
    await glideTo(c, function () { return corner(fx, fy); }, 700 / CONFIG.moving);
    var r0 = pageRect(el), ms = Math.min(800, 300 + (r0.w + r0.h) / 3.3) / CONFIG.dragging;
    c.dragging = true;
    await new Promise(function (res) {
      var t0 = performance.now();
      function f(now) {
        var p = Math.max(0, Math.min(1, (now - t0) / ms)), e = ease(p);
        var a = corner(fx, fy), b = corner(1 - fx, 1 - fy);
        var cx = a.x + (b.x - a.x) * e, cy = a.y + (b.y - a.y) * e;
        box(c, Math.min(a.x, cx), Math.min(a.y, cy), Math.abs(cx - a.x), Math.abs(cy - a.y));
        setPos(c, cx, cy);
        if (p < 1) raf(f); else res();
      }
      raf(f);
    });
    c.dragging = false;
    c.boxEl = el;
  }

  var typed = [].slice.call(document.querySelectorAll('[data-a=type]'));
  function measure() {
    var list = typed.filter(function (e) { return !e._started; });
    list.forEach(function (e) { e.style.minHeight = e.style.minWidth = ''; e.textContent = e.dataset.txt; });
    var m = list.map(function (e) { return [e.offsetHeight, Math.min(e.offsetWidth, e.parentElement.clientWidth)]; });
    list.forEach(function (e, i) { e.style.minHeight = m[i][0] + 'px'; e.style.minWidth = m[i][1] + 'px'; e.textContent = ''; });
  }
  function typeLoop(c, caret, node, txt) {
    var cps = (txt.length > 60 ? 120 : 28) * CONFIG.typing;
    return new Promise(function (res) {
      var t0 = performance.now(), n = 0;
      function f(now) {
        var want = Math.min(txt.length, Math.floor((now - t0) / 1000 * (cps * (.85 + Math.random() * .3))));
        want = Math.max(want, n);
        if (want !== n) { n = want; node.nodeValue = txt.slice(0, n); }
        var cr = caret.getBoundingClientRect();
        setPos(c, cr.right + scrollX, cr.bottom + scrollY - 4);
        if (n >= txt.length) res(); else raf(f);
      }
      raf(f);
    });
  }
  async function typeInto(el, c) {
    var host = el.closest('[data-a=place]');
    if (host && host._p) await host._p;
    el._started = true;
    await drag(c, el);
    var txt = el.dataset.txt;
    var node = document.createTextNode(''), caret = document.createElement('span');
    caret.className = 'caret';
    caret.style.background = c.d.style.color;
    el.append(node, caret);
    await glideTo(c, function () {
      var cr = caret.getBoundingClientRect();
      return { x: cr.right + scrollX, y: cr.bottom + scrollY - 4 };
    }, 250 / CONFIG.moving);
    await typeLoop(c, caret, node, txt);
    caret.remove();
    el.style.minHeight = ''; el.style.minWidth = '';
    hideBox(c);
  }
  async function place(el, c) {
    await drag(c, el);
    hideBox(c);
    el.classList.add('in');
    el._r();
    await sleep(380);
  }
  async function run(sec) {
    var q = [].slice.call(sec.querySelectorAll('[data-a]')).filter(function (el) {
      if (el._claimed) return false;
      el._claimed = true;
      return true;
    });
    async function w() {
      var c = await get();
      while (q.length) {
        var el = q.shift();
        if (el.dataset.a === 'type') await typeInto(el, c); else await place(el, c);
      }
      release(c);
    }
    var jobs = [];
    for (var i = 0; i < CONFIG.cursors; i++) jobs.push(sleep(i * 250).then(w));
    await Promise.all(jobs);
  }

  function init() {
    document.querySelectorAll('[data-a=place]').forEach(function (el) {
      el._p = new Promise(function (r) { el._r = r; });
    });
    typed.forEach(function (el) { el.dataset.txt = el.textContent.replace(/\s+/g, ' ').trim(); });
    measure();
    root.classList.add('ready');
    var rt;
    addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measure, 200); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); run(e.target); } });
    }, { threshold: .12 });
    // main page sections, then project-page header and sections
    ['#portfolio-header', '#about-section', '#education-and-awards-seciton', '#my-work-section', '#my-hobbies-section',
      '#footer', '#project-header', '.project-details-content > .project-section']
      .forEach(function (s) { document.querySelectorAll(s).forEach(function (el) { io.observe(el); }); });
  }
  // Measure after web fonts load so reserved sizes are exact.
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), sleep(1500)]).then(init);

  // Cursor control panel
  var panel = $('.cfg');
  if (panel) {
    panel.querySelectorAll('input[data-k]').forEach(function (inp) {
      var out = inp.parentNode.querySelector('output');
      inp.value = CONFIG[inp.dataset.k];
      var show = function () { out.textContent = inp.dataset.k === 'cursors' ? inp.value : (+inp.value).toFixed(2).replace(/0$/, '') + '×'; };
      show();
      inp.addEventListener('input', function () { CONFIG[inp.dataset.k] = +inp.value; show(); });
    });
  }

  // Source - https://stackoverflow.com/a/45576888
  // Posted by Peter, modified by community. See post 'Timeline' for change history
  // Retrieved 2026-11-30, License - CC BY-SA 3.0

  function onCode(cb) {
    var input = '';
    // var key = '38384040373937396665';
    var key = '66'; //just for testing
    document.addEventListener('keydown', function (e) {
      input += ("" + e.keyCode);
      if (input === key) {
        input = '';
        return cb();
      }
      if (!key.startsWith(input)) {
        input = ("" + e.keyCode);
      }
    });
  }

  // onCode(function () {
  //   var x = document.getElementById("cursorSettings");
  //   if (x.style.visibility == "hidden") {
  //     // x.style.visibility = "visible";
  //     x.style.animation = "fadeInUp 1s";
  //   } else {
  //     // x.style.visibility = "hidden";
  //     x.style.animation = "fadeOutDown 1s";
  //   }
  // })

  onCode(function () {
    var x = document.getElementById("cursorSettings");
   x.classList.toggle("visible");
  })

})();
