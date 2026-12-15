/* Ember website V3: shared behavior. Every block is guarded, so a page loads
   this file whether or not it uses a given component. Pages work without it:
   links keep their authored href, and nothing is hidden until a script runs.

   [data-get]           store link for the visitor's platform (iOS → App Store,
                        Android → Google Play, otherwise the authored href, e.g. #get)
   [data-store-label]   "Free on the App Store" / "Free on Google Play" / "Free on iPhone and Android"
   .badges              Google Play badge moves first on Android
   .nav                 .is-scrolled once the page scrolls 8px
   .getbar              phone download bar between [data-hero] and #get
   [data-toc]           legal contents rail: marks the current section
   [data-reveal], [data-reveal-group], [data-draw]
                        rise / draw once on first view (round 3; CSS §20)
   window.EmberV3       { reveal: { scan(), play(el) } }
   pages/home.js handles the scroll orb and calendar.
   pages/sample-day.js powers the demo here and on the migraine day guide.

   Forms are not handled here. Contact and clinic forms load the live
   /assets/web-form.js?v=2 unchanged (inventory §2.1). */
(() => {
  const APP_STORE = 'https://apps.apple.com/us/app/ember-migraine-tracker/id6762041852';
  const PLAY = 'https://play.google.com/store/apps/details?id=com.cascadeheadache.ember';
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const root = document.documentElement;
  root.classList.add(isIOS ? 'is-ios' : isAndroid ? 'is-android' : 'is-desktop');

  // Store links and labels
  document.querySelectorAll('[data-get]').forEach(a => {
    if (isIOS) a.href = APP_STORE;
    else if (isAndroid) a.href = PLAY;
  });
  document.querySelectorAll('[data-store-label]').forEach(el => {
    el.textContent = isAndroid ? 'Free on Google Play' : isIOS ? 'Free on the App Store' : 'Free on iPhone and Android';
  });

  // Visitor's store first in every badge group
  if (isAndroid) {
    document.querySelectorAll('.badges').forEach(group => {
      const play = group.querySelector('.badge-play');
      if (play && group.firstElementChild !== play) group.prepend(play);
    });
  }

  // Nav hairline
  const nav = document.querySelector('.nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // Phone download bar: visible after the hero leaves and before the closing enters
  const bar = document.querySelector('.getbar');
  const hero = document.querySelector('[data-hero]');
  const closing = document.querySelector('#get');
  if (bar) {
    const setShown = on => {
      bar.classList.toggle('is-shown', on);
      bar.setAttribute('aria-hidden', String(!on));
      if (on) bar.removeAttribute('inert'); else bar.setAttribute('inert', '');
    };
    setShown(false);
    if (hero && closing) {
      // Scroll position, not IntersectionObserver: a jump straight past the
      // closing (Page Down, End, anchor) never crosses an IO threshold.
      let ticking = false;
      const sync = () => {
        ticking = false;
        const pastHero = hero.getBoundingClientRect().bottom < 0;
        const atClose = closing.getBoundingClientRect().top < window.innerHeight;
        setShown(pastHero && !atClose);
      };
      window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(sync); } }, { passive: true });
      window.addEventListener('resize', sync, { passive: true });
      sync();
    }
  }

  // Legal contents rail: highlight the section in view (sections stay visible regardless)
  const toc = document.querySelector('[data-toc]');
  if (toc && 'IntersectionObserver' in window) {
    const links = new Map();
    toc.querySelectorAll('a[href^="#"]').forEach(a => {
      const t = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
      if (t) links.set(t, a);
    });
    const visible = new Set();
    const mark = () => {
      let current = null;
      links.forEach((a, t) => { if (visible.has(t) && !current) current = a; });
      if (!current) return;
      links.forEach(a => { a.classList.toggle('is-current', a === current); if (a === current) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    };
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target); });
      mark();
    }, { rootMargin: '-96px 0px -60% 0px' });
    links.forEach((a, t) => io.observe(t));
  }

  const reduceMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
  const api = window.EmberV3 = window.EmberV3 || {};

  // Reveal and draw once (CSS §20). Objects already on screen (or above it)
  // at start stay put; only objects below the fold rise or draw as they enter.
  // .js-motion gates every hidden start state, so no JS means no hiding.
  (() => {
    const SEL = '[data-reveal], [data-reveal-group], [data-draw]';
    if (reduceMQ.matches || !('IntersectionObserver' in window)) { api.reveal = { scan() {}, play() {} }; return; }
    const pending = new Set();
    const show = (el, animate) => {
      pending.delete(el);
      io.unobserve(el);
      el.classList.add('is-in');
      if (!animate) return;
      el.classList.add('is-anim');
      // drop the animation class once played, so a later display toggle can't replay it
      setTimeout(() => el.classList.remove('is-anim'), 1200);
    };
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) show(e.target, true); }), { rootMargin: '0px 0px -8% 0px' });
    // A jump past an object (End key, anchor link) never intersects it: show
    // anything already above the screen as is.
    let sweeping = false;
    window.addEventListener('scroll', () => {
      if (sweeping || !pending.size) return;
      sweeping = true;
      requestAnimationFrame(() => { sweeping = false; pending.forEach(el => { if (el.getBoundingClientRect().bottom < 0) show(el, false); }); });
    }, { passive: true });
    const scan = (scope = document) => {
      const fold = window.innerHeight;
      scope.querySelectorAll(SEL).forEach(el => {
        if (el.dataset.revealSeen) return;
        el.dataset.revealSeen = '';
        const r = el.getBoundingClientRect();
        // on screen, above it, or not rendered (hidden panel): show as is
        if (r.top < fold || (r.width === 0 && r.height === 0)) el.classList.add('is-in');
        else { pending.add(el); io.observe(el); }
      });
    };
    // play(el): run an object's entrance now, e.g. a Brief line in a tab panel
    // the visitor just opened (panels hidden at load start out drawn).
    const play = el => {
      if (!el) return;
      pending.delete(el); io.unobserve(el);
      el.classList.remove('is-in', 'is-anim');
      void el.offsetWidth;
      show(el, true);
    };
    scan();
    root.classList.add('js-motion');
    api.reveal = { scan, play };
  })();
})();
