// A fictional entry shared by the home page and the migraine-day guide.
// Choices live in this page only. Keep the rules in sync with the app's classifyDay.
(() => {
  'use strict';
  const box = document.querySelector('#classify [data-sample-day]');
  if (!box) return;
  const section = box.closest('#classify');
  const one = (q) => box.querySelector(q),
    all = (q) => [...box.querySelectorAll(q)];
  const split = (names) =>
    Object.fromEntries(all('[data-' + names + ']').map((b) => [b.dataset[names], b.textContent.trim()]));
  const labels = split('sym'),
    meds = split('treatment'),
    triggers = split('trigger');
  // Use the same examples as the sample's symptom picker.
  const reminder = one('.sd-reminder ul');
  for (const label of Object.values(labels)) {
    const item = document.createElement('li');
    item.textContent = label;
    reminder.append(item);
  }
  const first = () => ({
    pain: null,
    clearAnswer: false,
    sym: new Set(),
    tx: new Set(),
    impact: null,
    period: false,
    tags: new Set(),
    note: false,
    reviewed: false,
    taken: false
  });
  let state = first(),
    resume = 'symptoms';
  const result = one('[data-step=result]'),
    next = one('[data-next]'),
    advance = one('[data-advance]');
  const note = section.querySelector('[data-med-note]'),
    stack = one('.sd-stack');
  const setPressed = (b, v) => b.setAttribute('aria-pressed', String(v));
  const toggle = (set, key) => (set.has(key) ? set.delete(key) : set.add(key));
  const list = (set, table) => [...set].map((k) => table[k]).join(', ');
  const hints = Object.fromEntries(
    all('[data-edit]').map((b) => [b.dataset.edit, b.querySelector('small').textContent])
  );
  const FEATURE = {
    light: 'Light sensitivity',
    sound: 'Sound sensitivity',
    nausea: 'Nausea',
    neck: 'Neck pain',
    aura: 'Aura'
  };
  const classify = () => {
    const f = [];
    state.sym.forEach((s) => {
      if (FEATURE[s]) f.push(FEATURE[s]);
    });
    if (state.pain === 'moderate') f.push('Moderate pain');
    if (state.pain === 'severe') f.push('Severe pain');
    const impact = state.impact === 'limited' || state.impact === 'severe';
    // Mild impact counts as a feature only with head pain (classification.ts).
    if (impact || (state.impact === 'mild' && state.pain !== 'none')) f.push('Activities affected');
    if (state.tx.has('maxalt')) return { type: 'migraine', title: 'Migraine day', f, byMedicine: true };
    if (state.pain !== 'none') {
      if (f.length >= 2)
        return { type: 'migraine', title: 'Migraine day', rule: `${f.length} migraine features`, f };
      return {
        type: 'headache',
        title: 'Headache day',
        rule: 'Head pain with fewer than 2 migraine features',
        f
      };
    }
    if (state.sym.size === 0)
      return { type: 'clear', title: 'Clear day', rule: 'No head pain and no symptoms', f: [] };
    if (impact)
      return {
        type: 'migraine',
        title: 'Migraine day',
        rule: 'Symptoms that limited your day, without head pain',
        f: []
      };
    return { type: 'symptom', title: 'Symptom day', rule: 'Symptoms that didn’t limit your day', f: [] };
  };
  const join = (list) => {
    if (list.length < 2) return list.join('');
    return list.slice(0, -1).join(', ') + ' and ' + list.at(-1);
  };
  const describe = () => {
    const day = classify();
    result.dataset.kind = day.type;
    const h = one('#ed-result'),
      p = one('#ed-reason'),
      features = one('#ed-features');
    h.textContent = day.title;
    features.textContent = '';
    if (day.byMedicine) {
      p.textContent = 'You logged rizatriptan for this attack.';
    } else if (state.pain === 'none') {
      if (day.type === 'clear') p.textContent = 'No head pain or symptoms.';
      else if (day.type === 'migraine')
        p.textContent = 'Your symptoms limited what you could do, even without head pain.';
      else
        p.textContent =
          state.impact === 'mild'
            ? 'You had symptoms without head pain. Some things were harder.'
            : 'You had symptoms without head pain. Your usual activities weren’t affected.';
    } else {
      const list = day.f.map((s) =>
        s === 'Activities affected'
          ? (state.impact === 'limited' ? 'moderate' : state.impact) + ' impact'
          : s.toLowerCase()
      );
      const count = list.length;
      p.textContent =
        count === 0
          ? 'Head pain with no migraine features.'
          : count === 1
            ? 'Head pain with one migraine feature.'
            : 'Head pain with ' + count + ' migraine features.';
      if (count) {
        const phrase = join(list);
        features.textContent = phrase[0].toUpperCase() + phrase.slice(1) + '.';
      }
    }
    features.hidden = !features.textContent;
  };

  function choices() {
    all('[data-pain]').forEach((b) => setPressed(b, b.dataset.pain === state.pain));
    all('[data-sym]').forEach((b) => setPressed(b, state.sym.has(b.dataset.sym)));
    all('[data-treatment]').forEach((b) => setPressed(b, state.tx.has(b.dataset.treatment)));
    all('[data-impact]').forEach((b) => setPressed(b, b.dataset.impact === state.impact));
    all('[data-trigger]').forEach((b) => setPressed(b, state.tags.has(b.dataset.trigger)));
    setPressed(one('[data-note]'), state.note);
    setPressed(one('[data-presence="no"]'), state.clearAnswer);
    setPressed(one('[data-period-toggle]'), state.period);
    next.disabled = state.pain === 'none' && !state.sym.size;
    next.textContent = state.sym.size || state.pain === 'none' || !state.pain ? 'Next' : 'No symptoms';
    advance.disabled = !state.tx.size;
    box.dataset.impactLevel = state.impact || 'none';
    box.dataset.periodDay = String(state.period);
  }
  function reveal(el) {
    el.focus({ preventScroll: true });
    const r = el.getBoundingClientRect(),
      nav = (document.querySelector('#nav')?.getBoundingClientRect().bottom || 0) + 12;
    const pane = el.closest('[data-step]') || el;
    const rect = pane.getBoundingClientRect();
    const e = rect.bottom + 12 - innerHeight;
    let by = 0;
    if (pane === result && rect.top < nav && rect.height <= innerHeight - nav - 12) by = rect.top - nav;
    else if (r.top < nav) by = r.top - nav;
    else if (e > 0) by = Math.min(e, r.top - nav);
    if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' });
  }
  function show(step, focus = true) {
    box.dataset.current = step;
    const part = ['pain', 'follow', 'reminder'].includes(step) ? 'symptoms' : step;
    const quick = step === 'follow' || (resume === 'follow' && ['triggers', 'note'].includes(step));
    const resultOpen = step === 'result';
    stack.hidden = resultOpen;
    if (resultOpen) box.setAttribute('aria-labelledby', 'ed-sample-day');
    else box.removeAttribute('aria-labelledby');
    if (note) note.hidden = !resultOpen;
    const symptoms = one('#sd-sym');
    symptoms.dataset.step = step === 'pain' ? 'pain' : 'symptoms';
    const desc = {
      symptoms: list(state.sym, labels) || (state.reviewed ? 'None' : null),
      treatments: list(state.tx, meds),
      impact: state.impact ? one('[data-impact="' + state.impact + '"] span').firstChild.nodeValue : '',
      triggers: list(state.tags, triggers),
      note: state.note ? one('[data-note]').textContent : ''
    };
    const editable = {
      symptoms: true,
      treatments: state.reviewed,
      impact: state.taken,
      triggers: true,
      note: true
    };
    for (const item of all('[data-part]')) {
      const id = item.dataset.part;
      const isOpen = part === id;
      const head = item.querySelector('[data-edit]');
      // With no pain, Today offers the optional fields below the two answers.
      item.hidden = step === 'reminder' ? !isOpen : quick && !isOpen && !['triggers', 'note'].includes(id);
      item.toggleAttribute('data-open', isOpen);
      item.inert = step === 'pain';
      head.hidden = isOpen;
      head.disabled = step === 'pain' || !editable[id];
      head.querySelector('small').textContent = desc[id] || hints[id];
      head.setAttribute(
        'aria-label',
        (desc[id] ? 'Change ' : '') +
          head.querySelector('span').textContent +
          (desc[id] ? ', ' + desc[id] : '')
      );
    }
    for (const el of all('[data-step]')) el.hidden = el.dataset.step !== step;
    choices();
    if (resultOpen) describe();
    if (focus) reveal(one('#ed-' + step));
  }
  box.addEventListener('click', (event) => {
    const btn = event.target.closest('button');
    if (!btn || !box.contains(btn) || btn.disabled || btn.closest('[hidden],[inert]')) return;
    const a = btn.dataset;
    if (a.pain) {
      state.pain = a.pain;
      state.clearAnswer = false;
      state.reviewed = false;
      state.taken = false;
      show(state.pain === 'none' ? 'follow' : 'symptoms');
    } else if ('periodToggle' in a) {
      state.period = !state.period;
      choices();
    } else if ('remind' in a) {
      show('reminder');
    } else if ('dismiss' in a) {
      show('follow', false);
      reveal(one('[data-remind]'));
    } else if (a.presence) {
      state.clearAnswer = a.presence === 'no';
      if (a.presence === 'yes') {
        show('symptoms');
        return;
      }
      state.sym.clear();
      state.tx.clear();
      state.reviewed = false;
      state.taken = false;
      state.impact = null;
      show('result');
    } else if (a.sym) {
      toggle(state.sym, a.sym);
      choices();
    } else if (btn === next) {
      state.reviewed = true;
      show('treatments');
    } else if (a.treatment) {
      if (a.treatment === 'none') {
        const cancel = state.tx.has('none');
        state.tx.clear();
        if (!cancel) state.tx.add('none');
      } else {
        state.tx.delete('none');
        toggle(state.tx, a.treatment);
      }
      choices();
    } else if (btn === advance) {
      state.taken = true;
      show('impact');
    } else if (a.impact) {
      state.impact = a.impact;
      show('result');
    } else if (a.edit) {
      const current = box.dataset.current;
      if (['triggers', 'note'].includes(a.edit) && !['triggers', 'note'].includes(current)) resume = current;
      if (a.edit === 'symptoms') {
        state.reviewed = false;
        state.taken = false;
      }
      if (a.edit === 'treatments') state.taken = false;
      show(a.edit);
    } else if (a.trigger) {
      toggle(state.tags, a.trigger);
      choices();
    } else if ('note' in a) {
      state.note = !state.note;
      choices();
    } else if ('optional' in a) {
      show(resume);
    } else if ('again' in a) {
      state = first();
      resume = 'symptoms';
      show('pain');
    } else if ('change' in a) {
      show(state.pain === 'none' && !state.sym.size ? 'follow' : 'impact');
    }
  });
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && box.dataset.current === 'reminder') {
      event.preventDefault();
      one('[data-dismiss]').click();
    }
  });
  show('pain', false);
  box.hidden = false;
  section.classList.add('ed-ready');
})();
