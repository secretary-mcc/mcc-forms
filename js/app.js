/* MCC Forms — kiosk app. Nothing typed here is stored on the iPad:
   answers live in memory only and are wiped on submit, cancel or idle. */
(() => {
  'use strict';
  const CFG = window.MCC_CONFIG;
  const FORMS = window.MCC_FORMS;
  const root = document.getElementById('app');
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const SUBMIT_URL = (isLocal && new URLSearchParams(location.search).get('endpoint')) || CFG.submitUrl;

  // Walkthrough mode (add ?preview to the address): nothing is required, so staff can
  // click through every screen. Only works locally or while the app is in demo mode.
  const PREVIEW = (new URLSearchParams(location.search).has('preview') || location.hash === '#walkthrough') && (isLocal || !SUBMIT_URL);

  let S = null;            // current session: { form, data, sigs, idx, phase, … }
  let timers = [];
  let sheetOpen = null;
  let lastActivity = Date.now();
  let viewer = null;       // open PDF viewer, if any

  /* ───────── helpers ───────── */
  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(3)) {
      if (kid == null || kid === false) continue;
      n.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return n;
  };
  const svg = (d, extra = '') =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
  const ICON = {
    back: svg('<path d="M15 5l-7 7 7 7"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="2.4"'),
    clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/>'),
    rings: svg('<circle cx="9" cy="14" r="5.5"/><circle cx="15" cy="14" r="5.5"/><path d="M10.5 4.5l1.5-2 1.5 2"/>'),
    crescent: svg('<path d="M18.5 15.5A8 8 0 019 4.2a8 8 0 109.5 11.3z"/><path d="M17 5.5l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z"/>'),
    hall: svg('<path d="M4 20V10l8-6 8 6v10"/><path d="M9.5 20v-5a2.5 2.5 0 015 0v5M3 20h18"/>'),
    pen: svg('<path d="M4 20l3.5-.8L19 7.7a1.8 1.8 0 000-2.5l-.2-.2a1.8 1.8 0 00-2.5 0L4.8 16.5z"/>')
  };
  const icon = (name, cls = '') => el('span', { class: `ic ${cls}`, html: ICON[name] });

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(() => clearTimeout(t)); return t; };
  const every = (fn, ms) => { const t = setInterval(fn, ms); timers.push(() => clearInterval(t)); return t; };
  const clearTimers = () => { timers.forEach((f) => f()); timers = []; };

  const todayISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const fmtDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : iso;
  };
  const fmtTime = (t) => {
    const m = /^(\d{2}):(\d{2})/.exec(t || '');
    if (!m) return t;
    const h = +m[1];
    return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const fmtStamp = (d) => d.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const optValue = (o) => (typeof o === 'string' ? o : o.value);
  const optLabel = (o) => (typeof o === 'string' ? o : o.label);
  const cleanLabel = (s) => s.replace(/\s*\(optional\)/i, '').replace(/\?$/, '');
  const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
  const display = (f, v) => {
    if (f.type === 'date') return fmtDate(v);
    if (f.type === 'time') return fmtTime(v);
    if (f.type === 'multi') return v.join(', ');
    if (f.money) return `$${Number(v).toLocaleString('en-US')}`;
    return String(v);
  };
  const fmtPhone = (v) => {
    let d = v.replace(/\D/g, '');
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    d = d.slice(0, 10);
    if (d.length < 4) return d;
    if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  };

  const visibleSteps = () => S.form.steps.filter((s) => !s.when || s.when(S.data));
  const signers = () => S.form.signatures.filter((s) => s.required || s.name(S.data));

  function summarize(form, data) {
    const out = [];
    for (const st of form.steps) {
      if (st.when && !st.when(data)) continue;
      let sec = out[out.length - 1];
      if (!sec || sec.section !== st.section) { sec = { section: st.section, rows: [] }; out.push(sec); }
      if (st.type === 'agree') {
        if (st.quote) sec.rows.push({ label: 'Declaration', value: `${st.quote.text}\n${st.quote.meaning}`, wide: true });
        for (const c of st.checks) sec.rows.push({ label: c.label, check: true, on: !!data[c.id] });
      } else {
        for (const f of st.fields) {
          if (isEmpty(data[f.id])) continue;
          sec.rows.push({ label: cleanLabel(f.label), value: display(f, data[f.id]), wide: f.type === 'textarea' || f.type === 'multi' });
        }
      }
    }
    return out.filter((s) => s.rows.length);
  }

  function show(node, dir = 'fwd') {
    clearTimers();
    node.classList.add('screen');
    (node.querySelector('.anim') || node).classList.add(`enter-${dir}`);
    root.replaceChildren(node);
    window.scrollTo(0, 0);
  }

  /* ───────── sheets (in-page dialogs) ───────── */
  function openSheet({ title, text, actions }) {
    closeSheet();
    const textNode = el('p', { class: 'sheet-text' }, text);
    const overlay = el('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'sheet' },
        el('h2', {}, title), textNode,
        el('div', { class: 'sheet-actions' }, actions.map((a) =>
          el('button', { class: `btn ${a.kind || 'ghost'}`, type: 'button', onclick: () => { closeSheet(); a.fn && a.fn(); } }, a.label)))));
    document.body.append(overlay);
    sheetOpen = { overlay, textNode, stop: null };
    return sheetOpen;
  }
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen.stop && sheetOpen.stop();
    sheetOpen.overlay.remove();
    sheetOpen = null;
  }
  function toast(msg) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = el('div', { class: 'toast', role: 'alert' }, msg);
    document.body.append(t);
    setTimeout(() => t.remove(), 3200);
  }

  /* ───────── home ───────── */
  /* Hijri date from the month starts announced by the Central Hilal Committee
     (config.js → hijriMonthStarts). Shown only while an announced month covers today:
     a missing date is better than a wrong one. */
  function hijriToday() {
    const t = todayISO();
    const cur = (CFG.hijriMonthStarts || []).filter((m) => m.start <= t).sort((a, b) => (a.start < b.start ? 1 : -1))[0];
    if (!cur) return '';
    const day = Math.round((Date.parse(t) - Date.parse(cur.start)) / 864e5) + 1;
    return day > 30 ? '' : `${cur.month} ${day}, ${cur.year} AH`;
  }
  /* Today's date straight from the committee's public feed; remembered for the day. */
  let hijriLive = null;
  async function hijriFromCommittee() {
    const t = todayISO();
    if (hijriLive && hijriLive.day === t) return hijriLive.text;
    if (!CFG.hijriLiveUrl) return '';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const j = await (await fetch(CFG.hijriLiveUrl, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' })).json();
      const ok = j && j.gregorianIso === t && !j.hijriPending && j.hijriMonthName && j.hijriDay > 0 && j.hijriDay <= 30 && j.hijriYear > 1400;
      if (!ok) return '';
      hijriLive = { day: t, text: `${String(j.hijriMonthName).slice(0, 30)} ${Number(j.hijriDay)}, ${Number(j.hijriYear)} AH` };
      return hijriLive.text;
    } catch (e) { return ''; } finally { clearTimeout(timer); }
  }

  function reset() {
    if (S && S.pdfUrl) URL.revokeObjectURL(S.pdfUrl);
    S = null;
    closeViewer();
    closeSheet();
    home('back');
  }

  function home(dir = 'fwd') {
    const now = new Date();
    const greg = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const hijriEl = el('span', { class: 'hijri' }, (hijriLive && hijriLive.day === todayISO() && hijriLive.text) || hijriToday());
    hijriFromCommittee().then((txt) => { if (txt) hijriEl.textContent = txt; });
    const cards = FORMS.map((f, i) =>
      el('button', { class: `card card-${f.id}`, type: 'button', style: `--i:${i}`, onclick: () => start(f) },
        icon(f.icon, 'card-ic'),
        el('span', { class: 'card-title' }, f.title),
        el('span', { class: 'card-tag' }, f.tagline),
        el('span', { class: 'card-foot' }, el('span', { class: 'mins' }, icon('clock'), `${f.minutes} min`), el('span', { class: 'go', html: ICON.arrow }))));
    show(el('main', { class: 'home' },
      el('section', { class: 'hero' },
        el('header', { class: 'hero-top' },
          el('div', { class: 'brand' }, el('img', { class: 'brand-logo', src: 'img/mcc-logo.png', alt: CFG.orgShort }), el('span', { class: 'brand-name' }, CFG.orgName)),
          el('div', { class: 'today' }, el('b', {}, greg), hijriEl)),
        el('p', { class: 'eyebrow' }, 'Assalamu alaikum'),
        el('h1', {}, 'How can we help you ', el('em', {}, 'today?')),
        el('p', { class: 'lead' }, 'Choose a service to get started. It only takes a few minutes.')),
      el('section', { class: 'cards' }, cards),
      el('footer', { class: 'home-foot' },
        el('span', {}, icon('lock'), 'Your information is private and sent only to the MCC office.'),
        !SUBMIT_URL && el('span', { class: 'demo-pill' }, PREVIEW ? 'Walkthrough mode — nothing is required or emailed' : 'Demo mode — nothing is emailed'))), dir);
  }

  function start(form) {
    S = { form, data: {}, sigs: {}, idx: 0, sigIdx: 0, phase: 'intro', returnToReview: false, bar: 0 };
    intro();
  }

  function intro() {
    const f = S.form;
    S.phase = 'intro';
    show(el('main', { class: 'flow intro-screen' },
      el('div', { class: 'topbar' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: reset }, icon('back'))),
      el('div', { class: 'body intro anim' },
        el('div', { class: 'intro-hero' },
          icon(f.icon, 'intro-ic'),
          el('p', { class: 'eyebrow' }, f.tagline),
          el('h1', {}, f.title),
          el('p', { class: 'lead' }, f.intro.lead)),
        el('div', { class: 'need' },
          el('p', { class: 'need-title' }, 'What you’ll need'),
          el('ul', {}, f.intro.need.map((n) => el('li', {}, el('span', { class: 'tick on', html: ICON.check }), el('span', {}, n))))),
        el('p', { class: 'time' }, icon('clock'), `About ${f.minutes} minutes`, el('i', {}), icon('lock'), 'Private')),
      el('div', { class: 'cta' }, el('button', { class: 'btn primary', type: 'button', onclick: () => { S.phase = 'steps'; renderStep('fwd'); } }, 'Get started', icon('arrow')))));
  }

  /* ───────── flow chrome ───────── */
  function progress() {
    const total = visibleSteps().length + 1 + signers().length;
    let at = S.idx;
    if (S.phase === 'review') at = visibleSteps().length;
    if (S.phase === 'sign') at = visibleSteps().length + 1 + S.sigIdx;
    return Math.max(0.04, Math.min(1, at / total));
  }
  function confirmExit() {
    openSheet({
      title: 'Leave this form?',
      text: 'Your answers will be erased and nothing will be sent.',
      actions: [{ label: 'Keep going', kind: 'primary' }, { label: 'Erase and exit', kind: 'danger', fn: reset }]
    });
  }
  function rail() {
    const steps = visibleSteps();
    const names = [...new Set(steps.map((st) => st.section))].concat(['Review', 'Signatures']);
    const cur = S.phase === 'review' ? 'Review' : S.phase === 'sign' ? 'Signatures' : steps[S.idx].section;
    const at = names.indexOf(cur);
    return el('aside', { class: 'rail' },
      el('div', { class: 'brand' }, el('img', { class: 'brand-logo', src: 'img/mcc-logo.png', alt: CFG.orgShort }), el('span', { class: 'brand-name' }, CFG.orgName)),
      el('div', { class: 'rail-head' }, el('h2', {}, S.form.title), el('p', {}, S.form.tagline)),
      el('ol', { class: `rail-steps${names.length > 11 ? ' dense' : ''}` }, names.map((n, i) =>
        el('li', { class: i < at ? 'done' : i === at ? 'now' : '' }, el('span', { class: 'dot', html: i < at ? ICON.check : '' }), el('span', {}, n)))),
      el('p', { class: 'rail-foot' }, icon('lock'), 'Private. Sent only to the MCC office.'));
  }
  function frame({ body, onBack, cta, extra }) {
    const p = progress();
    const bar = el('i', { style: `width:${S.bar * 100}%` });
    setTimeout(() => { bar.style.width = `${p * 100}%`; }, 40);
    S.bar = p;
    body.classList.add('anim');
    return el('main', { class: 'flow rail-layout' },
      rail(),
      el('div', { class: 'pane' },
        el('div', { class: 'topbar' },
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: onBack }, icon('back')),
          el('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': Math.round(p * 100) }, bar),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: confirmExit }, icon('close'))),
        body,
        el('div', { class: 'cta' }, extra, cta)));
  }

  /* ───────── validation ───────── */
  function fieldError(f, v) {
    if (isEmpty(v)) return f.required ? (/(choice|select|multi)/.test(f.type) ? 'Please choose one.' : 'Please fill this in.') : null;
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'That email doesn’t look right.';
    if (f.type === 'tel' && v.replace(/\D/g, '').length !== 10) return 'Enter a 10-digit phone number.';
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n) || (f.min != null && n < f.min)) return 'Enter a valid number.';
      if (f.max != null && n > f.max) return `The most we can host is ${f.max}.`;
    }
    if (f.type === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Enter a valid date.';
      if (f.past && v > todayISO()) return 'This date can’t be in the future.';
      if (!f.past && !f.today && v < todayISO()) return 'Please choose a date from today onward.';
    }
    return null;
  }
  function stepErrors(st) {
    const errs = {};
    if (PREVIEW) return errs;
    if (st.type === 'agree') { for (const c of st.checks) if (c.required && !S.data[c.id]) errs[c.id] = 'Please check this box to continue.'; }
    else for (const f of st.fields) { const e = fieldError(f, S.data[f.id]); if (e) errs[f.id] = e; }
    return errs;
  }

  /* ───────── fields ───────── */
  function buildField(f, onChange, autoNext) {
    const d = S.data;
    if (d[f.id] === undefined) {
      if (f.value) d[f.id] = f.value;
      if (f.today) d[f.id] = todayISO();
    }
    const wrap = el('div', { class: `field w-${f.w || 'full'}`, 'data-id': f.id });
    const id = `f_${f.id}`;
    const set = (v) => { d[f.id] = v; wrap.classList.remove('error'); wrap.querySelector('.err')?.remove(); onChange(); };

    if (f.type === 'choice' || f.type === 'multi') {
      const multi = f.type === 'multi';
      const group = el('div', { class: `choices${f.inline ? ' inline' : ''}${f.columns === 2 ? ' two' : ''}`, role: multi ? 'group' : 'radiogroup', 'aria-label': f.label });
      const paint = () => group.querySelectorAll('.choice').forEach((b) => {
        const on = multi ? (d[f.id] || []).includes(b.dataset.v) : d[f.id] === b.dataset.v;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on);
      });
      for (const o of f.options) {
        const v = optValue(o);
        group.append(el('button', {
          class: 'choice', type: 'button', role: multi ? 'checkbox' : 'radio', 'data-v': v,
          onclick: () => {
            if (multi) { const cur = new Set(d[f.id] || []); cur.has(v) ? cur.delete(v) : cur.add(v); set([...cur]); }
            else set(v);
            paint();
            if (!multi) autoNext();
          }
        }, el('span', { class: 'choice-text' }, el('b', {}, optLabel(o)), o.desc && el('small', {}, o.desc)), el('span', { class: 'tick', html: ICON.check })));
      }
      paint();
      if (f.inline) wrap.append(el('span', { class: 'label' }, f.label));
      wrap.append(group);
      return wrap;
    }

    let input;
    const common = { id, name: id, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: f.placeholder || ' ' };
    if (f.type === 'textarea') {
      input = el('textarea', { ...common, rows: 5, autocapitalize: 'sentences' });
    } else if (f.type === 'select') {
      input = el('select', { id, name: id },
        el('option', { value: '' }, 'Select…'),
        f.options.map((o) => el('option', { value: optValue(o) }, optLabel(o))));
    } else {
      input = el('input', {
        ...common,
        type: f.type === 'number' ? 'text' : f.type,
        inputmode: f.type === 'tel' ? 'tel' : f.type === 'email' ? 'email' : (f.type === 'number' || f.numeric || f.money) ? 'numeric' : null,
        autocapitalize: f.cap || (f.type === 'text' ? 'sentences' : 'none'),
        min: f.type === 'date' && !f.past && !f.today ? todayISO() : null,
        max: f.type === 'date' && f.past ? todayISO() : null,
        enterkeyhint: 'next'
      });
    }
    if (d[f.id] != null) input.value = d[f.id];
    const read = () => {
      if (f.type === 'tel') input.value = fmtPhone(input.value);
      if (f.type === 'number' || f.money) input.value = input.value.replace(/\D/g, '');
      set(f.type === 'textarea' ? input.value : input.value.trim());
    };
    input.addEventListener('input', read);
    input.addEventListener('change', read);
    wrap.append(el('label', { class: 'label', for: id }, f.label), input);
    return wrap;
  }

  /* ───────── a step ───────── */
  function renderStep(dir) {
    const steps = visibleSteps();
    S.idx = Math.max(0, Math.min(S.idx, steps.length - 1));
    const st = steps[S.idx];
    const soloChoice = st.type !== 'agree' && st.fields.length === 1 && st.fields[0].type === 'choice';
    const label = () => (S.returnToReview ? 'Save changes' : st.optional && st.fields.every((f) => isEmpty(S.data[f.id])) ? 'Skip' : 'Continue');
    const btn = el('button', { class: 'btn primary', type: 'button', onclick: next }, label());
    const onChange = () => { btn.textContent = label(); };

    let content;
    if (st.type === 'agree') {
      content = el('div', { class: 'agree' },
        st.quote && el('blockquote', {}, el('p', {}, st.quote.text), el('small', {}, st.quote.meaning)),
        st.points.length ? el('ul', { class: 'points' }, st.points.map((p) => el('li', {}, p))) : null,
        st.checks.map((c) => {
          const row = el('button', { class: `checkrow field${S.data[c.id] ? ' on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': !!S.data[c.id], 'data-id': c.id },
            el('span', { class: 'box', html: ICON.check }), el('span', {}, c.label));
          row.addEventListener('click', () => {
            S.data[c.id] = !S.data[c.id];
            row.classList.toggle('on', S.data[c.id]);
            row.setAttribute('aria-checked', S.data[c.id]);
            row.classList.remove('error');
            row.nextElementSibling?.classList.contains('err') && row.nextElementSibling.remove();
          });
          return row;
        }));
    } else {
      content = el('div', { class: 'fields' }, st.fields.map((f) =>
        buildField(f, onChange, () => { if (soloChoice && !S.returnToReview) later(next, 240); })));
      content.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        const inputs = [...content.querySelectorAll('input,select,textarea')];
        const nxt = inputs[inputs.indexOf(e.target) + 1];
        nxt ? nxt.focus() : next();
      });
    }

    function next() {
      const errs = stepErrors(st);
      const ids = Object.keys(errs);
      if (ids.length) {
        content.querySelectorAll('.err').forEach((n) => n.remove());
        content.querySelectorAll('.field').forEach((n) => n.classList.remove('error'));
        ids.forEach((fid) => {
          const w = content.querySelector(`[data-id="${fid}"]`);
          if (!w) return;
          w.classList.add('error');
          const msg = el('p', { class: 'err', role: 'alert' }, errs[fid]);
          w.classList.contains('checkrow') ? w.after(msg) : w.append(msg);
        });
        const first = content.querySelector('.error');
        first.scrollIntoView({ block: 'center', behavior: 'smooth' });
        first.querySelector('input,select,textarea')?.focus({ preventScroll: true });
        content.classList.remove('shake'); void content.offsetWidth; content.classList.add('shake');
        return;
      }
      const now = visibleSteps();
      if (S.returnToReview) {
        const bad = now.findIndex((s) => Object.keys(stepErrors(s)).length);
        if (bad >= 0) { S.idx = bad; return renderStep('fwd'); }
        return review('fwd');
      }
      const pos = now.indexOf(st);
      if (pos + 1 >= now.length) return review('fwd');
      S.idx = pos + 1;
      renderStep('fwd');
    }

    const back = () => {
      if (S.returnToReview) return review('back');
      if (S.idx === 0) return intro();
      S.idx -= 1;
      renderStep('back');
    };

    S.phase = 'steps';
    show(frame({
      onBack: back,
      cta: btn,
      body: el('div', { class: 'body' },
        el('p', { class: 'eyebrow' }, st.section),
        el('h1', {}, st.title),
        st.hint && el('p', { class: 'hint' }, st.hint),
        content)
    }), dir);
    if (!soloChoice && st.type !== 'agree') {
      const first = content.querySelector('input:not([type=date]):not([type=time]),textarea');
      if (first && !first.value) first.focus({ preventScroll: true });
    }
  }

  /* ───────── review ───────── */
  function review(dir) {
    S.phase = 'review';
    S.returnToReview = false;
    const steps = visibleSteps();
    const sections = summarize(S.form, S.data).map((sec) =>
      el('section', { class: 'rev' },
        el('header', {}, el('h2', {}, sec.section),
          el('button', { class: 'link', type: 'button', onclick: () => { S.idx = steps.findIndex((s) => s.section === sec.section); S.returnToReview = true; renderStep('back'); } }, 'Edit')),
        el('dl', {}, sec.rows.map((r) => r.check
          ? el('div', { class: 'rev-check' }, el('span', { class: `box${r.on ? ' on' : ''}`, html: ICON.check }), el('span', {}, r.label))
          : el('div', { class: r.wide ? 'wide' : '' }, el('dt', {}, r.label), el('dd', {}, r.value))))));
    show(frame({
      onBack: () => { S.idx = steps.length - 1; renderStep('back'); },
      cta: el('button', { class: 'btn primary', type: 'button', onclick: () => { S.sigIdx = 0; sign('fwd'); } }, 'Looks good — continue to sign'),
      body: el('div', { class: 'body' },
        el('p', { class: 'eyebrow' }, 'Review'),
        el('h1', {}, 'Does everything look right?'),
        el('p', { class: 'hint' }, 'Tap Edit to change anything before you sign.'),
        el('div', { class: 'revs' }, sections))
    }), dir);
  }

  /* ───────── signature pad ───────── */
  function makePad(saved) {
    const strokes = saved ? saved.strokes.map((s) => s.slice()) : [];
    const canvas = el('canvas', { class: 'pad-canvas', 'aria-label': 'Signature area' });
    const ctx = canvas.getContext('2d');
    let cur = null, w = 1, h = 1, onChange = () => {};
    const draw = (c, list, cw, ch, lw) => {
      c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#0b1f1a'; c.fillStyle = '#0b1f1a'; c.lineWidth = lw;
      for (const s of list) {
        if (s.length === 1) { c.beginPath(); c.arc(s[0][0] * cw, s[0][1] * ch, lw / 2, 0, 7); c.fill(); continue; }
        c.beginPath(); c.moveTo(s[0][0] * cw, s[0][1] * ch);
        for (let i = 1; i < s.length - 1; i++) {
          const mx = (s[i][0] + s[i + 1][0]) / 2 * cw, my = (s[i][1] + s[i + 1][1]) / 2 * ch;
          c.quadraticCurveTo(s[i][0] * cw, s[i][1] * ch, mx, my);
        }
        const l = s[s.length - 1]; c.lineTo(l[0] * cw, l[1] * ch); c.stroke();
      }
    };
    const redraw = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); const r = devicePixelRatio || 1; ctx.scale(r, r); draw(ctx, strokes, w, h, 2.6); };
    const resize = () => {
      const b = canvas.getBoundingClientRect();
      if (!b.width) return;
      w = b.width; h = b.height;
      const r = devicePixelRatio || 1;
      canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
      redraw();
    };
    const pt = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); if (w <= 1) resize(); canvas.setPointerCapture(e.pointerId); cur = [pt(e)]; strokes.push(cur); redraw(); onChange(); });
    canvas.addEventListener('pointermove', (e) => { if (!cur) return; e.preventDefault(); cur.push(pt(e)); redraw(); });
    const end = () => { cur = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    new ResizeObserver(resize).observe(canvas);
    return {
      canvas,
      empty: () => !strokes.some((s) => s.length > 2),
      clear: () => { strokes.length = 0; redraw(); onChange(); },
      onChange: (fn) => { onChange = fn; },
      resize,
      value: () => {
        const b = canvas.getBoundingClientRect();
        if (b.width) { w = b.width; h = b.height; }
        const ew = 900, eh = Math.round(900 * h / w);
        const off = el('canvas'); off.width = ew; off.height = eh;
        draw(off.getContext('2d'), strokes, ew, eh, 2.6 * ew / w);
        return { strokes, png: off.toDataURL('image/png'), aspect: ew / eh, at: new Date() };
      }
    };
  }

  function sign(dir) {
    S.phase = 'sign';
    const list = signers();
    if (S.sigIdx >= list.length) return submit();
    const who = list[S.sigIdx];
    const last = S.sigIdx === list.length - 1;
    const name = who.name(S.data);
    const pad = makePad(S.sigs[who.id]);
    const btn = el('button', { class: 'btn primary', type: 'button' }, last ? 'Sign and submit' : 'Continue');
    const hintEl = el('span', { class: 'pad-hint' }, icon('pen'), 'Sign here with your finger');
    const clear = el('button', { class: 'link', type: 'button', onclick: () => pad.clear() }, 'Clear');
    const sync = () => { const e = pad.empty(); btn.disabled = e && !PREVIEW; hintEl.hidden = !e; clear.hidden = e; };
    pad.onChange(sync);
    canvasEndSync(pad.canvas, sync);
    const advance = () => {
      S.sigIdx += 1;
      if (!PREVIEW && S.sigIdx >= list.length && Object.keys(S.sigs).length < (S.form.minSignatures || 0)) {
        S.sigIdx = 0;
        toast('At least one signature is needed to submit.');
        return sign('back');
      }
      sign('fwd');
    };
    btn.addEventListener('click', () => { if (pad.empty()) delete S.sigs[who.id]; else S.sigs[who.id] = pad.value(); advance(); });
    const skip = !who.required && el('button', { class: 'btn ghost', type: 'button', onclick: () => { delete S.sigs[who.id]; advance(); } }, 'Not here today — skip');
    show(frame({
      onBack: () => { if (S.sigIdx === 0) return review('back'); S.sigIdx -= 1; sign('back'); },
      cta: btn,
      extra: skip,
      body: el('div', { class: 'body' },
        el('p', { class: 'eyebrow' }, `Signature ${S.sigIdx + 1} of ${list.length}`),
        el('h1', {}, who.prompt ? who.prompt(S.data) : `${who.role}, please sign.`),
        el('p', { class: 'hint' }, name ? `${name} — by signing, I confirm the information on this form is true and correct.` : 'By signing, I confirm the information on this form is true and correct.'),
        el('div', { class: 'pad' }, pad.canvas, el('i', { class: 'pad-line' }), hintEl, clear))
    }), dir);
    pad.resize();
    sync();
  }
  function canvasEndSync(canvas, sync) { canvas.addEventListener('pointerup', sync); canvas.addEventListener('pointermove', sync); }

  /* ───────── submit ───────── */
  const toBase64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };

  async function submit() {
    S.phase = 'sending';
    show(el('main', { class: 'flow center' }, el('div', { class: 'spinner' }), el('h1', {}, 'Sending your form…'), el('p', { class: 'hint' }, 'Please keep this screen open.')));
    try {
      if (!S.pdfBytes) {
        const d = new Date();
        S.when = d;
        S.ref = `${CFG.orgShort}-${S.form.code}-${todayISO().replace(/-/g, '')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
        S.summary = summarize(S.form, S.data);
        S.pdfBytes = await window.MCC_PDF.build({
          cfg: CFG, form: S.form, summary: S.summary, ref: S.ref, when: fmtStamp(d),
          applicant: S.form.applicant(S.data),
          signatures: signers().map((s) => ({ role: s.role, name: s.name(S.data) || '', sig: S.sigs[s.id] ? { png: S.sigs[s.id].png, aspect: S.sigs[s.id].aspect, at: fmtStamp(S.sigs[s.id].at) } : null }))
        });
        S.pdfUrl = URL.createObjectURL(new Blob([S.pdfBytes], { type: 'application/pdf' }));
      }
      if (SUBMIT_URL) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 45000);
        const res = await fetch(SUBMIT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // keeps Apps Script happy (no CORS preflight)
          signal: ctrl.signal,
          body: JSON.stringify({
            key: CFG.kioskKey, formId: S.form.id, formTitle: S.form.pdfTitle, ref: S.ref,
            applicant: S.form.applicant(S.data), submittedAt: fmtStamp(S.when), summary: S.summary,
            filename: `${S.ref} ${S.form.applicant(S.data)}.pdf`.replace(/[\\/:*?"<>|]/g, ''),
            pdfBase64: toBase64(S.pdfBytes)
          })
        });
        clearTimeout(t);
        const out = await res.json();
        if (!out.ok) throw new Error(out.error || 'The server did not accept the form.');
      } else {
        await new Promise((r) => setTimeout(r, 900));
      }
      done();
    } catch (err) {
      console.error(err);
      failed(err);
    }
  }

  /* In-page PDF viewer: draws the pages with PDF.js so it works on a kiosk
     iPad and in hosted previews, where opening a new tab isn't possible. */
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const loadScript = (src) => new Promise((ok, no) => {
    const sc = document.createElement('script');
    sc.src = src; sc.onload = ok; sc.onerror = () => no(new Error('Could not load the PDF viewer'));
    document.head.appendChild(sc);
  });
  let pdfjsReady = null;
  const pdfjs = () => (pdfjsReady = pdfjsReady || Promise.all([loadScript(`${PDFJS}pdf.min.js`), loadScript(`${PDFJS}pdf.worker.min.js`)])
    .then(() => window.pdfjsLib)
    .catch((e) => { pdfjsReady = null; throw e; }));
  function closeViewer() { if (viewer) { viewer.remove(); viewer = null; } }
  async function viewPdf() {
    if (!S || !S.pdfBytes || viewer) return;
    const pages = el('div', { class: 'viewer-pages' }, el('p', { class: 'viewer-note' }, 'Opening the PDF…'));
    const mine = viewer = el('div', { class: 'viewer' },
      el('div', { class: 'viewer-bar' }, el('b', {}, `${S.form.title} — ${S.ref}`), el('button', { class: 'btn ghost small', type: 'button', onclick: closeViewer }, 'Close')),
      pages);
    document.body.appendChild(mine);
    try {
      const lib = await pdfjs();
      const doc = await lib.getDocument({ data: S.pdfBytes.slice(0) }).promise;
      if (viewer !== mine) return;
      pages.textContent = '';
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: 2 });
        const canvas = el('canvas', { width: vp.width, height: vp.height });
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        if (viewer !== mine) return;
        pages.appendChild(canvas);
      }
    } catch (e) {
      console.error(e);
      pages.textContent = '';
      pages.appendChild(el('p', { class: 'viewer-note' }, 'The PDF was created, but it can’t be shown on this device right now. ',
        el('a', { href: S.pdfUrl, target: '_blank', rel: 'noopener' }, 'Try opening it in a new tab.')));
    }
  }
  const pdfLink = (label, cls) => el('button', { class: `btn ${cls}`, type: 'button', onclick: viewPdf }, label);

  function done() {
    S.phase = 'done';
    let left = CFG.doneSeconds;
    const count = el('p', { class: 'count' });
    const paint = () => { count.textContent = `Returning to the start in ${left}s`; };
    paint();
    const first = (S.form.firstName(S.data) || '').trim();
    show(el('main', { class: 'flow center done' },
      el('div', { class: 'burst' }, el('i', {}), el('i', {}),
        el('div', { class: 'success', html: '<svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="44"/><path d="M29 49.5l13 13L68 36"/></svg>' })),
      el('h1', {}, first ? `You’re all set, ${first}.` : 'You’re all set.'),
      el('p', { class: 'lead' }, SUBMIT_URL ? `Your ${S.form.title} form has been sent to the ${CFG.orgShort} office.` : `Your ${S.form.title} form is complete.`),
      el('p', { class: 'ref' }, 'Reference ', el('b', {}, S.ref)),
      el('p', { class: 'hint' }, 'Please hand the iPad back to our staff. JazakAllahu khayran.'),
      !SUBMIT_URL && el('div', { class: 'demo-box' }, el('b', {}, 'Demo mode'), ' — nothing was emailed. ', pdfLink('View the PDF', 'ghost small')),
      el('button', { class: 'btn primary', type: 'button', onclick: reset }, 'Done'),
      count));
    every(() => { if (viewer) return; left -= 1; if (left <= 0) reset(); else paint(); }, 1000);
  }

  function failed(err) {
    S.phase = 'error';
    show(el('main', { class: 'flow center' },
      el('div', { class: 'warn' }, '!'),
      el('h1', {}, 'We couldn’t send your form.'),
      el('p', { class: 'lead' }, 'Your answers are still here. Check the Wi-Fi and try again, or ask a staff member for help.'),
      el('p', { class: 'hint mono' }, String(err && err.message || err).slice(0, 140)),
      el('button', { class: 'btn primary', type: 'button', onclick: submit }, 'Try again'),
      S.pdfUrl && pdfLink('Staff: open the PDF', 'ghost'),
      el('button', { class: 'btn ghost', type: 'button', onclick: confirmExit }, 'Exit')));
  }

  /* ───────── idle reset (shared-device privacy) ───────── */
  ['pointerdown', 'keydown', 'input'].forEach((ev) => addEventListener(ev, () => { lastActivity = Date.now(); }, true));
  setInterval(() => {
    if (!S || sheetOpen || S.phase === 'sending' || S.phase === 'done') return;
    if (Date.now() - lastActivity < CFG.idleSeconds * 1000) return;
    let left = 30;
    const sh = openSheet({
      title: 'Still there?',
      text: `For your privacy this form will be erased in ${left} seconds.`,
      actions: [{ label: 'I’m still here', kind: 'primary', fn: () => { lastActivity = Date.now(); } }, { label: 'Erase and exit', kind: 'danger', fn: reset }]
    });
    const t = setInterval(() => { left -= 1; if (left <= 0) reset(); else sh.textNode.textContent = `For your privacy this form will be erased in ${left} seconds.`; }, 1000);
    sh.stop = () => clearInterval(t);
  }, 5000);

  window.MCC_APP = { reset, session: () => S };
  const hot = window.claude && window.claude.hot;
  const boot = (d) => {
    const form = d && d.form && FORMS.find((f) => f.id === d.form);
    if (!form) return home();
    S = { form, data: d.data || {}, sigs: {}, idx: 0, sigIdx: 0, phase: 'steps', returnToReview: false, bar: 0 };
    S.idx = Math.max(0, Math.min(d.idx | 0, visibleSteps().length - 1));
    if (d.phase === 'review') review('fwd'); else renderStep('fwd');
  };
  if (hot && hot.ready) {
    hot.snapshot(() => (S && /^(steps|review|sign)$/.test(S.phase) ? { form: S.form.id, data: S.data, idx: S.idx, phase: S.phase === 'sign' ? 'review' : S.phase } : {}));
    hot.ready(boot);
  } else home();
})();
