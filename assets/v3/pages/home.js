// The orb and handset share a scroll update. Both stop when Reduce Motion is on.
(() => {
  const root = document.documentElement;
  const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const api = (window.EmberV3 = window.EmberV3 || {});
  // Scroll orb (CSS §22). A small ember travels a winding path as the page
  // scrolls: its page y is scrollY + 55% of the viewport, its x follows the
  // path, so it moves sideways only through the curves. The path starts at
  // [data-orb-start], runs down a side margin, crosses the page only inside
  // the empty gaps above [data-orb-gap] elements (alternating sides), and ends
  // at [data-orb-end], where the orb merges into it.
  //   data-orb-path="left|right"   first side (default left); on any element
  //   data-orb-at="0.55"           orb height as a fraction of the viewport
  //   data-orb-lane="px"           lane distance from the window edge
  //                                (default: middle of the margin outside .wrap)
  //   data-orb-min-lane="px"       hide the orb while the margin lane is narrower
  //                                than this (default 40; the homepage sets 7)
  //   data-orb-debug               draw the whole path and the gap bands
  //   data-orb-start="fx,fy"       point inside the start element (default 0.5,1)
  //   data-orb-end="fx,fy"         point inside the end element (default 0.5,0.5)
  //   data-orb-gap="px"            the crossing keeps this far from content (default 24)
  // A gap band runs from the bottom of the previous sibling's content to the
  // top of this element's content (content = union of the element's children).
  (() => {
    let host = document.querySelector('[data-orb-path]');
    const wideMQ = matchMedia('(min-width: 300px)');
    const SVG = 'http://www.w3.org/2000/svg';
    let layer = null,
      trail = null,
      dot = null,
      geo = null,
      ticking = false,
      ro = null;

    // Resting boxes: an object still waiting to rise ([data-reveal], a group
    // child, a .rise, the hero orb's [data-scroll-rise]) sits low for a while. Measure where
    // it will rest, so the path and check() don't depend on scroll history.
    const REST = '[data-reveal], [data-reveal-group] > *, .rise, [data-scroll-rise], .single .ed-layout';
    const restOffset = (el) => {
      let dx = 0,
        dy = 0;
      for (let n = el.closest(REST); n; n = n.parentElement && n.parentElement.closest(REST)) {
        const t = getComputedStyle(n).translate;
        if (t && t !== 'none') {
          const [x = '0', y = '0'] = t.split(' ');
          dx += parseFloat(x) || 0;
          dy += parseFloat(y) || 0;
        }
      }
      return { dx, dy };
    };
    const docRect = (el) => {
      const r = el.getBoundingClientRect(),
        { dx, dy } = restOffset(el);
      return {
        l: r.left - dx,
        r: r.right - dx,
        t: r.top + scrollY - dy,
        b: r.bottom + scrollY - dy,
        w: r.width,
        h: r.height
      };
    };
    const point = (el, spec, def) => {
      const [fx, fy] = (spec || def).split(',').map(Number);
      const r = docRect(el);
      return { x: r.l + r.w * (isNaN(fx) ? 0.5 : fx), y: r.t + r.h * (isNaN(fy) ? 0.5 : fy) };
    };
    const rendered = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 || r.height > 0;
    };
    const content = (el) => {
      const kids = [...el.children].filter(
        (c) => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName) && rendered(c)
      );
      const rs = (kids.length ? kids : [el]).map(docRect);
      return { t: Math.min(...rs.map((r) => r.t)), b: Math.max(...rs.map((r) => r.b)) };
    };
    const prevRendered = (el) => {
      let p = el.previousElementSibling;
      while (p && (!rendered(p) || /^(SCRIPT|STYLE|TEMPLATE)$/.test(p.tagName))) p = p.previousElementSibling;
      return p;
    };

    // the lane: the middle of the margin outside .wrap's padded column. The orb
    // shows only where that lane is at least data-orb-min-lane px.
    const marginLane = () => {
      const wrap = document.querySelector('main .wrap') || document.querySelector('.wrap');
      const left = wrap
        ? wrap.getBoundingClientRect().left + parseFloat(getComputedStyle(wrap).paddingLeft)
        : 40;
      return left / 2;
    };
    const minLane = () => {
      const v = parseFloat(host.dataset.orbMinLane);
      return isNaN(v) ? 40 : v;
    };

    const build = () => {
      const start = document.querySelector('[data-orb-start]'),
        end = document.querySelector('[data-orb-end]');
      const gaps = [...document.querySelectorAll('[data-orb-gap]')].filter(rendered);
      if (!start || !end || gaps.length < 2) {
        console.warn('[orb] needs [data-orb-start], [data-orb-end] and at least 2 [data-orb-gap]');
        return null;
      }
      const vw = document.documentElement.clientWidth;
      const sun = point(start, start.dataset.orbStart, '0.5,1'),
        E = point(end, end.dataset.orbEnd, '0.5,0.5');
      const seed = start.parentElement.querySelector('.nov-sky > svg > circle[cx="398"]');
      const S = seed ? point(seed, '', '0.5,0.5') : sun;
      let lane = parseFloat(host.dataset.orbLane);
      if (isNaN(lane)) lane = Math.max(8, marginLane());
      const sides = host.dataset.orbPath === 'right' ? [vw - lane, lane] : [lane, vw - lane];
      const bands = gaps.map((g) => {
        const base = parseFloat(g.dataset.orbGap) || 24,
          prev = prevRendered(g);
        const pad = vw >= 768 && vw < 1260 ? Math.max(base, 27) : base;
        return { t: (prev ? content(prev).b : docRect(g).t) + pad, b: content(g).t - pad, el: g };
      });
      bands[0].t = S.y;
      const intro = gaps[0].querySelector('.ed-intro');
      if (intro) bands[0].b = Math.max(S.y + 32, docRect(intro).t - 28); // first crossing leaves the start point
      bands[bands.length - 1].b = E.y; // last crossing lands on the end point
      for (let i = 0; i < bands.length; i++) {
        const prevB = i ? bands[i - 1].b : -Infinity;
        if (bands[i].b - bands[i].t < 24 || bands[i].t < prevB)
          console.warn('[orb] gap band too small or out of order', i, gaps[i], bands[i]);
      }
      // Take more scroll distance to travel across an existing gap. The reader
      // never has to scroll through extra content just to move the little ember.
      const viewH = Math.min(window.innerHeight, document.documentElement.clientHeight || window.innerHeight);
      for (let i = 0; i < bands.length; i++) {
        const b = bands[i],
          back = bands[i - 1],
          next = bands[i + 1];
        const last = !next;
        const span = last ? Math.abs(E.x - sides[(i - 1) % 2]) : Math.abs(vw - lane * 2);
        const room = Math.min(span * 0.235, viewH * 0.24);
        b.before = back ? Math.min(room, (b.t - back.b) * 0.32) : 0;
        b.after = next ? Math.min(room, (next.t - b.b) * 0.32) : 0;
      }

      const pts = [];
      const cross = (xa, ya, xb, yb, band) => {
        // Round the turn inside the empty margin. The arc flattens out across
        // the gap and straightens before it reaches the next phone or heading.
        const dx = xb - xa,
          h = yb - ya;
        const radius = Math.min(Math.abs(dx) * 0.059, 0.54 * h + 5, 76);
        const turn = vw < 768 ? Math.min(11, radius) : vw < 1260 ? Math.min(21, radius) : radius;
        const enter = band === bands[0] ? 0 : turn;
        const leave = band === bands[bands.length - 1] ? 0 : turn;
        const n = Math.max(24, Math.ceil((h + enter + leave) / 3), Math.ceil(Math.abs(dx) / 6));
        for (let k = 0; k <= n; k++) {
          const u = k / n,
            e = u * u * (3 - 2 * u);
          const y = ya + h * u - enter * (1 - u) ** 8 + leave * u ** 8;
          pts.push({ x: xa + dx * e, y, t: y - band.before + (band.before + band.after) * e });
        }
      };

      let x = S.x;
      bands.forEach((band, i) => {
        const xb = i === bands.length - 1 ? E.x : sides[i % 2];
        cross(x, band.t, xb, Math.max(band.b, band.t + 1), band);
        x = xb;
      });
      // cumulative length (the trail is this polyline, so lengths match exactly)
      let len = 0;
      pts[0].l = 0;
      for (let i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        pts[i].l = len;
      }
      return { pts, len, S, sun, E, bands, vw, end, lane, k: parseFloat(host.dataset.orbAt) || 0.55 };
    };

    const render = () => {
      if (!layer) {
        layer = document.createElementNS(SVG, 'svg');
        layer.setAttribute('class', 'orb-layer');
        layer.setAttribute('aria-hidden', 'true');
        layer.setAttribute('focusable', 'false');
        trail = document.createElementNS(SVG, 'path');
        trail.setAttribute('class', 'orb-trail');
        layer.append(trail);
        dot = document.createElement('div');
        dot.className = 'orb-dot';
        dot.setAttribute('aria-hidden', 'true');
        document.body.append(layer, dot);
        root.classList.add('orb-on');
      }
      layer.querySelectorAll('.orb-debug-path, .orb-debug-band').forEach((n) => n.remove());
      layer.setAttribute('width', geo.vw);
      layer.setAttribute('height', Math.ceil(geo.E.y + 8));
      layer.setAttribute('viewBox', `0 0 ${geo.vw} ${Math.ceil(geo.E.y + 8)}`);
      const d = 'M' + geo.pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');
      trail.setAttribute('d', d);
      trail.style.strokeDasharray = `${geo.len} ${geo.len + 2}`;
      // Section rings and a month of days, drawn on the path. update() lights
      // each once the orb has passed it: a color change, never movement.
      layer.querySelectorAll('.orb-mark, .orb-day').forEach((n) => n.remove());
      geo.lights = [];
      const light = (cls, p, r) => {
        const c = document.createElementNS(SVG, 'circle');
        c.setAttribute('class', cls);
        c.setAttribute('cx', p.x.toFixed(1));
        c.setAttribute('cy', p.y.toFixed(1));
        c.setAttribute('r', r);
        layer.append(c);
        geo.lights.push({ c, l: p.l });
      };
      document.querySelectorAll('[data-orb-mark]').forEach((el) => {
        if (!rendered(el)) return;
        const k = el.querySelector('.kicker'),
          r = docRect(k || el),
          y = k ? r.t + r.h / 2 : r.t;
        if (y > geo.S.y && y < geo.E.y) light(`orb-mark ${el.dataset.orbMark}`, at(y), 4.5);
      });
      const kinds = { m: 'mig', h: 'head', s: 'sym', c: 'clear' };
      geo.bands.forEach((b) => {
        const days = [...(b.el.dataset.orbDays || '')].filter((c) => kinds[c]);
        if (!days.length) return;
        const inset = 28,
          l0 = at(b.t + inset).l,
          l1 = at(b.b - inset).l;
        days.forEach((c, i) =>
          light(
            `orb-day orb-day--${kinds[c]}`,
            atL(l0 + ((l1 - l0) * (i + 0.5)) / days.length),
            c === 'c' ? 2.5 : 3.5
          )
        );
      });
      if ('orbDebug' in host.dataset) {
        geo.bands.forEach((b) => {
          const r = document.createElementNS(SVG, 'rect');
          r.setAttribute('class', 'orb-debug-band');
          r.setAttribute('x', 0);
          r.setAttribute('y', b.t);
          r.setAttribute('width', geo.vw);
          r.setAttribute('height', Math.max(1, b.b - b.t));
          layer.prepend(r);
        });
        const ahead = document.createElementNS(SVG, 'path');
        ahead.setAttribute('class', 'orb-debug-path');
        ahead.setAttribute('d', d);
        layer.append(ahead);
      }
    };

    // the orb's page y: a pure function of scroll. Near the top and bottom of
    // the page it eases so the start and end points are always reachable.
    const orbY = () => {
      const vh = window.innerHeight,
        sy = window.scrollY,
        at = geo.k * vh;
      const max = Math.max(0, document.documentElement.scrollHeight - vh);
      const ramp = vh * 0.6,
        clamp = (v) => Math.min(1, Math.max(0, v));
      const lead = Math.max(0, at - geo.S.y);
      const lag = Math.max(0, geo.E.y - (max + at));
      return sy + at - lead * (1 - clamp(sy / ramp)) + lag * clamp((sy - (max - ramp)) / ramp);
    };
    const at = (y) => {
      const p = geo.pts;
      let lo = 0,
        hi = p.length - 1;
      if (y <= p[0].y) return p[0];
      if (y >= p[hi].y) return p[hi];
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (p[mid].y <= y) lo = mid;
        else hi = mid;
      }
      const a = p[lo],
        b = p[hi],
        u = b.y > a.y ? (y - a.y) / (b.y - a.y) : 1;
      return { x: a.x + (b.x - a.x) * u, y, l: a.l + (b.l - a.l) * u };
    };
    // the path point at arc length l (the days are spaced evenly along the path)
    const atL = (l) => {
      const p = geo.pts;
      let lo = 0,
        hi = p.length - 1;
      if (l <= 0) return p[0];
      if (l >= p[hi].l) return p[hi];
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (p[mid].l <= l) lo = mid;
        else hi = mid;
      }
      const a = p[lo],
        b = p[hi],
        u = (l - a.l) / (b.l - a.l || 1);
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, l };
    };
    // Side runs join the timed bends. Both coordinates are always driven by the
    // current scroll position. Scroll back and the spark retraces the same curve.
    const timedAt = (t) => {
      const p = geo.pts;
      let lo = 0,
        hi = p.length - 1;
      if (t <= p[lo].t) return p[lo];
      if (t >= p[hi].t) return p[hi];
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (p[mid].t <= t) lo = mid;
        else hi = mid;
      }
      const a = p[lo],
        b = p[hi];
      let u = (t - a.t) / (b.t - a.t || 1);
      // Match the one-to-one vertical pace on either side of a long straight run.
      if (a.x === b.x && b.y - a.y > 8) {
        const m = (b.t - a.t) / (b.y - a.y);
        u += (m - 1) * u * (1 - u) * (1 - 2 * u);
      }
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, l: a.l + (b.l - a.l) * u };
    };

    const update = () => {
      ticking = false;
      if (!geo) return;
      const p = timedAt(orbY()),
        y = p.y;
      const fadeIn = Math.min(1, Math.max(0, (y - geo.S.y) / 48));
      const merge = Math.min(1, Math.max(0, (geo.E.y - y) / 64));
      dot.style.opacity = (fadeIn * merge).toFixed(3);
      dot.style.transform = `translate3d(${p.x.toFixed(1)}px, ${(p.y - window.scrollY).toFixed(1)}px, 0) scale(${(0.55 + 0.45 * merge).toFixed(3)})`;
      trail.style.strokeDashoffset = (geo.len - (y <= geo.S.y ? 0 : p.l)).toFixed(1);
      if (geo.lights) geo.lights.forEach((o) => o.c.classList.toggle('is-lit', y > geo.S.y && p.l >= o.l));
      geo.end.classList.toggle('is-orb-arrived', merge < 0.15);
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };

    // unmount(): remove the drawing and stop following scroll, but keep the
    // resize listeners so a wider window brings the orb back
    const unmount = () => {
      geo = null;
      if (layer) {
        layer.remove();
        dot.remove();
        layer = trail = dot = null;
      }
      root.classList.remove('orb-on');
      document.querySelectorAll('.is-orb-arrived').forEach((el) => el.classList.remove('is-orb-arrived'));
      window.removeEventListener('scroll', onScroll);
    };
    let pending = false;
    const refresh = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        if (!active()) return;
        if (marginLane() < minLane()) {
          unmount();
          return;
        }
        geo = build();
        if (!geo) {
          teardown();
          return;
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        render();
        update();
      });
    };
    const active = () => !!host && wideMQ.matches && !reduceMQ.matches;
    const teardown = () => {
      unmount();
      window.removeEventListener('resize', refresh);
      if (ro) {
        ro.disconnect();
        ro = null;
      }
    };
    const setup = () => {
      teardown();
      host = document.querySelector('[data-orb-path]');
      if (!active()) return;
      window.addEventListener('resize', refresh, { passive: true });
      if ('ResizeObserver' in window) {
        ro = new ResizeObserver(refresh);
        ro.observe(document.body);
      }
      refresh();
    };
    const listen = (mq, fn) =>
      mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener && mq.addListener(fn);
    listen(wideMQ, setup);
    listen(reduceMQ, setup);
    window.addEventListener('load', refresh);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
    if (host) setup();

    // check(): elements the path (with the orb's 20px halo) touches. For QA:
    // run EmberV3.orb.check() in the console at phone, tablet and desktop sizes.
    const check = (
      selector = 'main h1, main h2, main h3, main p, main li, main a, main button, main img, main svg, main figure, main table, main [class*="card"], main .phone, main .badges, main .annot'
    ) => {
      if (!geo) return [];
      const halo = geo.vw < 768 ? 6 : geo.vw < 1260 ? 11 : 20,
        hits = new Map();
      const skip = (el) => el.closest('[data-orb-start], [data-orb-end], .nov-sky > svg');
      const rects = [...document.querySelectorAll(selector)]
        .filter((el) => !skip(el) && rendered(el))
        .map((el) => [el, docRect(el)]);
      for (let i = 0; i < geo.pts.length; i += 2) {
        const p = geo.pts[i];
        rects.forEach(([el, r]) => {
          if (p.x > r.l - halo && p.x < r.r + halo && p.y > r.t - halo && p.y < r.b + halo && !hits.has(el))
            hits.set(el, Math.round(p.y));
        });
      }
      return [...hits].map(([el, y]) => ({
        el,
        y,
        what:
          el.tagName.toLowerCase() +
          (el.className && typeof el.className === 'string'
            ? '.' + el.className.trim().split(/\s+/).join('.')
            : '')
      }));
    };
    // refresh(): re-read the page (host, anchors, gaps) and redraw. Call it
    // after changing layout in a way that doesn't resize <body>.
    api.orb = {
      refresh: setup,
      check,
      get geometry() {
        return geo;
      }
    };
  })();

  // Hero orb rise ([data-scroll-rise]; CSS in pages/home.css "Hero"). The orb
  // behind the phone starts dark and low and rises into place over the first
  // stretch of scroll: it lands when the stage's top reaches a quarter of the
  // way down the screen, so the bright orb is seen whole. A pure function of
  // scroll, so it sinks again on the way back up. Where the scroll orb runs,
  // the rise finishes 40px before the ember leaves the orb's rim. Reduce
  // Motion: nothing moves and the orb rests in place.
  (() => {
    const els = [...document.querySelectorAll('[data-scroll-rise]')];
    if (!els.length) return;
    const stage = els[0].parentElement;
    let range = 1,
      ticking = false,
      on = false;
    const measure = () => {
      range = Math.max(200, stage.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.25);
    };
    const update = () => {
      ticking = false;
      let r = range;
      const g = api.orb && api.orb.geometry;
      if (g && g.lane >= 40) r = Math.max(120, Math.min(r, (g.sun || g.S).y - g.k * window.innerHeight - 40));
      const p = Math.min(1, Math.max(0, window.scrollY / r));
      const fade = p * p * (3 - 2 * p),
        climb = 1 - (1 - p) * (1 - p);
      els.forEach((el) => {
        el.style.setProperty('--rise', fade.toFixed(4));
        el.style.setProperty('--rise-e', climb.toFixed(4));
      });
      api.updateHandset?.();
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    const onResize = () => {
      measure();
      onScroll();
    };
    const set = () => {
      const want = !reduceMQ.matches;
      if (want === on) return;
      on = want;
      root.classList.toggle('js-rise', on);
      if (on) {
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onResize, { passive: true });
        window.addEventListener('load', onResize);
        measure();
        update();
      } else {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onResize);
        els.forEach((el) => {
          el.style.removeProperty('--rise');
          el.style.removeProperty('--rise-e');
        });
      }
    };
    set();
    if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', set);
  })();
})();

/* The sample diary contains only the dates used to draw this calendar.
   A finished example replaces November 30 until the visitor starts over. */
(() => {
  const month = document.getElementById('month');
  if (!month) return;
  const $ = (selector) => month.querySelector(selector);
  const days = [...month.querySelectorAll('[data-day]')];
  const dayTypes = { migraine: 'Migraine', headache: 'Headache', symptom: 'Symptoms', clear: 'Clear' };
  const impacts = { normal: 'None', mild: 'Mild', moderate: 'Moderate', severe: 'Severe' };
  const prettyType = {
    migraine: 'Migraine day',
    headache: 'Headache day',
    symptom: 'Symptom day',
    clear: 'Clear day'
  };
  const labels = [...month.querySelectorAll('[data-count]')];
  const last = days[days.length - 1];
  const original = { type: last.dataset.type, level: last.dataset.level };
  const tabs = [...month.querySelectorAll('[data-view]')];
  let selected = last,
    showingSample = false;
  const dayHasRing = (el) => ['migraine', 'headache'].includes(el.dataset.type);
  const title = (el) => {
    const { day, type, level } = el.dataset;
    const impact = level === 'normal' ? 'No impact' : impacts[level] + ' impact';
    const date = 'November ' + day;
    return [date, prettyType[type], type === 'clear' ? '' : impact].filter(Boolean);
  };
  function choose(button, move = false) {
    selected.tabIndex = -1;
    selected.setAttribute('aria-pressed', 'false');
    selected = button;
    button.tabIndex = 0;
    button.setAttribute('aria-pressed', 'true');
    const [date, type, level] = title(button);
    $('[data-picked]').textContent = date;
    $('[data-detail]').textContent = [type, level].filter(Boolean).join(' · ');
    if (move) button.focus();
  }
  const balancedText = (el, first, second, isFirst) => {
    if (!el.parentNode.classList.contains('wh-measure')) {
      const parent = document.createElement('div');
      parent.className = 'wh-measure';
      el.replaceWith(parent);
      parent.appendChild(el);
      const alt = el.cloneNode(false);
      alt.removeAttribute('id');
      alt.setAttribute('aria-hidden', 'true');
      parent.appendChild(alt);
    }
    el.textContent = isFirst ? first : second;
    el.nextElementSibling.textContent = isFirst ? second : first;
  };
  function render(view) {
    month.dataset.mode = view;
    tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.view === view)));
    const byDay = view === 'type';
    const names = byDay ? dayTypes : impacts;
    const total = days.filter(dayHasRing).length;
    let spoken = [];
    Object.entries(names).forEach(([key, name], i) => {
      const count = days.filter((d) =>
        byDay ? d.dataset.type === key : dayHasRing(d) && d.dataset.level === key
      ).length;
      const item = labels[i];
      item.dataset.count = key;
      item.querySelector('b').textContent = count;
      item.querySelector('span').textContent = name;
      spoken.push(name + ' ' + count);
    });
    const limited = days.filter(
      (d) => dayHasRing(d) && ['moderate', 'severe'].includes(d.dataset.level)
    ).length;
    const first = 'Switch to Impact to see how headaches affected daily activities.';
    const second = 'Activities were limited on ' + limited + ' of these ' + total + ' days.';
    balancedText($('[data-stat-label]'), 'Days in November', 'Migraine and headache days', byDay);
    balancedText($('[data-month-note]'), first, second, byDay);
    $('[data-stat-speech]').textContent =
      (byDay ? 'Day type. ' : 'Impact on migraine and headache days. ') +
      spoken.join(', ') +
      '. ' +
      (byDay ? first : second);
  }
  function label(button) {
    button.setAttribute(
      'aria-label',
      title(button).join('. ') +
        '.' +
        (button.hasAttribute('data-period') ? ' Period logged.' : '') +
        (button === last && showingSample ? ' Your sample entry.' : '')
    );
  }
  for (const button of days) {
    button.disabled = false;
    label(button);
    button.addEventListener('click', () => choose(button));
    button.addEventListener('keydown', (e) => {
      const pos = days.indexOf(button);
      const choices = {
        ArrowLeft: pos - 1,
        ArrowRight: pos + 1,
        ArrowUp: pos - 7,
        ArrowDown: pos + 7,
        Home: 0,
        End: days.length - 1
      };
      if (!(e.key in choices) || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      choose(days[Math.max(0, Math.min(days.length - 1, choices[e.key]))], true);
    });
  }
  tabs.forEach((tab) => tab.addEventListener('click', () => render(tab.dataset.view)));
  $('[data-toggle]').hidden = false;
  $('[data-month-note]').hidden = false;
  $('[data-selection]').hidden = false;
  choose(selected);
  render('type');
  const sample = document.querySelector('[data-sample-day]');
  if (!sample) return;
  function showExample(event) {
    const complete = sample.dataset.current === 'result';
    if (!complete && !showingSample) return;
    showingSample = complete;
    const kind = sample.querySelector('[data-step="result"]').dataset.kind;
    const impact = sample.dataset.impactLevel || 'none';
    const period = complete && sample.dataset.periodDay === 'true';
    for (const attr of ['data-period', 'data-begin', 'data-end']) last.toggleAttribute(attr, period);
    last.dataset.type = complete ? kind : original.type;
    last.dataset.level = complete
      ? { none: 'normal', mild: 'mild', limited: 'moderate', severe: 'severe' }[impact] || 'normal'
      : original.level;
    label(last);
    choose(last);
    render('type');
  }
  sample.addEventListener('click', showExample);
})();

(() => {
  const topics = [...document.querySelectorAll('.wh-topic')];
  if (!topics.length) return;
  const wide = matchMedia('(min-width:850px)');
  // Reserve the illustration on wide screens. On a phone each heading can fold away.
  for (const item of topics) {
    const trigger = item.querySelector('summary');
    trigger.addEventListener('click', (e) => {
      if (wide.matches && item.open) e.preventDefault();
    });
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      for (const other of topics) if (other !== item) other.open = false;
      if (wide.matches || !trigger.matches(':focus')) return;
      const edge = (document.querySelector('#nav')?.getBoundingClientRect().bottom || 0) + 10;
      const pos = trigger.getBoundingClientRect();
      if (pos.top < edge) window.scrollBy({ top: pos.top - edge, behavior: 'instant' });
    });
  }
  wide.addEventListener?.('change', () => {
    if (wide.matches && !topics.some((t) => t.open)) topics[0].open = true;
  });
})();
(() => {
  const block = document.querySelector('#import');
  if (!block) return;
  const open = () => {
    block.open = true;
  };
  if (location.hash === '#import') open();
  document.querySelector('[data-open-import]')?.addEventListener('click', () => {
    open();
    block.querySelector('summary').focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#import') open();
  });
})();

(() => {
  'use strict';
  const stage = document.querySelector('.single .hero-stage');
  const demo = stage?.querySelector('#classify.ed-ready');
  if (!demo) return;
  const layout = demo.querySelector('.ed-layout'),
    holder = demo.querySelector('.hero-phone'),
    box = holder.querySelector('[data-sample-day]');
  const cover = box.querySelector('.one-today'),
    live = box.querySelector('.one-live');
  const intro = demo.querySelector('.ed-intro'),
    detail = demo.querySelector('.ed-detail');
  cover.disabled = false;
  cover.setAttribute('aria-label', 'Try a sample day');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const wide = matchMedia('(min-width:850px)');
  const nav = document.querySelector('#nav');
  const cap = (n) => Math.max(0, Math.min(1, n));
  const curve = (n) => {
    n = cap(n);
    return n * n * (3 - 2 * n);
  };
  let g,
    raf = 0,
    started = false,
    lastKey = '';
  const glide = (u) => {
    const k = 0.145;
    return (u < k ? (u * u) / (2 * k) : u > 1 - k ? 1 - k - (1 - u) ** 2 / (2 * k) : u - k / 2) / (1 - k);
  };
  const paint = () => {
    if (!g) return;
    const p = cap((window.scrollY - g.a) / (g.b - g.a));
    // Ease the phone and its instructions past the end of the diagonal together.
    // The page keeps scrolling at its normal speed, even on the way back up.
    const settle = g.run ? glide(cap((window.scrollY - g.b) / g.run + 0.15)) : 0;
    const travel = g.wide ? curve(p) : glide(p),
      left = 1 - travel;
    const entered = started || box.dataset.current !== 'pain';
    // Only the frame follows scroll continuously. A reader who pauses on
    // the transition will always get a fully legible screen.
    const front = !entered && (p < 0.425 || (p < 0.515 && box.classList.contains('one-front')));
    const shift = (Math.abs(g.dy) + g.lift) * left;
    const room = g.wide ? Math.abs(g.dx) * left < g.space : shift < g.space;
    const caption = room ? 1 : 0;
    const captionY = g.wide ? 0 : -Math.min(shift, g.space);
    const key = [p.toFixed(5), settle.toFixed(5), entered].join('/');
    if (lastKey === key) return;
    lastKey = key;
    const css = stage.style,
      props = {
        '--settle': settle.toFixed(5),
        '--travel-x': (g.dx * left).toFixed(3) + 'px',
        '--travel-y': (g.dy * left).toFixed(3) + 'px',
        '--drift': left.toFixed(5),
        '--hand-scale': (1 - (1 - g.scale) * left).toFixed(5),
        '--caption-y': captionY.toFixed(2) + 'px',
        '--caption': caption.toFixed(4)
      };
    for (const k of Object.keys(props)) css.setProperty(k, props[k]);
    if (!front && document.activeElement === cover) {
      cover.blur();
      live.inert = false;
      box.querySelector('#ed-pain').focus({ preventScroll: true });
    }
    box.classList.toggle('one-front', front);
    cover.hidden = !front;
    box.querySelector('[data-period-toggle]').inert = front;
    cover.inert = !front;
    stage.classList.toggle('one-room', room);
    detail.inert = caption < 0.18;
  };
  const measure = () => {
    raf = 0;
    if (motion.matches || !box.offsetWidth) {
      g = null;
      stage.classList.remove('one-ready', 'one-room');
      cover.hidden = true;
      box.querySelector('[data-period-toggle]').inert = false;
      box.classList.remove('one-front');
      live.inert = false;
      detail.inert = false;
      lastKey = '';
      return;
    }
    const stageRect = stage.getBoundingClientRect();
    const base = stageRect.top + window.scrollY + parseFloat(getComputedStyle(stage).paddingTop);
    const r = holder.getBoundingClientRect();
    const tx = getComputedStyle(holder).transform;
    const off = tx === 'none' ? { m41: 0, m42: 0 } : new DOMMatrixReadOnly(tx);
    const target = demo.getBoundingClientRect().top + window.scrollY;
    // Ignore the current scroll translation when measuring again mid-gesture.
    const dest = wide.matches ? target + holder.offsetTop : r.top + window.scrollY - off.m42;
    const dx = stageRect.left + stageRect.width / 2 - (r.left - off.m41 + r.width / 2),
      dy = base - dest;
    const width = stageRect.width;
    const scale = Math.min(1, (width < 600 ? 252 : width < 1024 ? 280 : 300) / r.width);
    const head = nav?.offsetHeight || 0;
    const vh = window.innerHeight;
    const spare = vh - head - layout.offsetHeight;
    const gap = wide.matches ? Math.max(36, Math.min(116, spare / 2 - 8)) : 16;
    const b = Math.max(1, target - head - gap);
    // Taper off on short screens. The last 64px are the decorative phone footer.
    const run = wide.matches ? Math.min(160, Math.max(0, spare + 64)) : 0;
    const lift = width < 900 ? Math.min(31.5, Math.max(352, width * 1.11) * 0.0315) : 31.5;
    const space = wide.matches
      ? Math.max(22, r.left - off.m41 - intro.getBoundingClientRect().right - 23)
      : Math.max(
          24,
          Math.min(
            72,
            target -
              (stage.querySelector('[data-orb-start]').getBoundingClientRect().bottom + scrollY) +
              width * 0.032 -
              12
          )
        );
    const minScroll = wide.matches
      ? Math.max(350, (Math.abs(dy) + lift) * 1.62)
      : Math.max(240, (Math.abs(dy) + lift) * 1.215);
    const a = Math.max(0, Math.min(base - vh * (wide.matches ? 0.44 : 0.35), b - minScroll, b - 1));
    stage.style.setProperty('--settle-space', (run * 0.72).toFixed(2) + 'px');
    g = { dx, dy, a, b, scale, space, lift, run, wide: wide.matches };
    lastKey = '';
    stage.classList.add('one-ready');
    paint();
  };
  const defer = () => {
    if (!raf) raf = requestAnimationFrame(measure);
  };
  const commit = () => {
    started = true;
    live.inert = false;
    paint();
  };
  cover.addEventListener('click', (event) => {
    event.preventDefault();
    commit();
    const focus = box.querySelector('#ed-pain');
    focus.focus({ preventScroll: true });
    if (g) window.scrollTo({ top: g.b + 1, behavior: 'instant' });
    else demo.scrollIntoView({ block: 'start', behavior: 'instant' });
    paint();
  });
  live.addEventListener(
    'click',
    (event) => {
      if (!event.target.closest('button')) return;
      const direct = event.target.closest('[data-pain]') && g && window.scrollY < g.b - 40;
      commit();
      if (direct) {
        window.scrollTo({ top: g.b + 1, behavior: 'instant' });
        paint();
      }
    },
    { capture: true }
  );
  live.addEventListener('focusin', (event) => {
    if (event.target.matches('button:focus-visible')) commit();
  });
  window.EmberV3.updateHandset = paint;
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(defer);
    [stage, holder, intro, nav, stage.previousElementSibling].forEach((n) => {
      if (n) ro.observe(n);
    });
  }
  window.addEventListener('resize', defer, { passive: true });
  window.addEventListener('pageshow', defer);
  window.addEventListener('load', defer);
  motion.addEventListener?.('change', measure);
  document.fonts?.ready.then(defer);
  measure();
})();
