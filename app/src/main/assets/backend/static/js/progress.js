// Progress screen: trend graphs across all completed (non-retry) tests.
// Data comes from GET /api/progress (core/progress.py). Plain SVG, no libraries.
// Every test gets a paper level (Easy / Medium / Hard) from its question tags, so
// trends can be compared like with like (level chips) and read in context (E/M/H dots).

const progressScreen = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MIN_SAMPLE = 3;          // fewer questions than this -> left out of a trend
  const LEVELS = ['easy', 'medium', 'hard', 'unknown'];
  const LEVEL_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard', unknown: 'Unknown' };
  const LEVEL_LETTER = { easy: 'E', medium: 'M', hard: 'H', unknown: '?' };
  const DIFFS = ['easy', 'medium', 'hard'];
  const SUBJ_CLS = ['pg-s0', 'pg-s1', 'pg-s2', 'pg-s3', 'pg-s4', 'pg-s5'];

  const isNum = v => typeof v === 'number' && isFinite(v);
  const r1 = x => Math.round(x * 10) / 10;
  const tot = a => (a && a.total) || {};

  function nameOf(a) {
    return a && typeof a.test_name === 'string' && a.test_name.trim() ? a.test_name.trim() : 'Test';
  }

  function levelOf(a) {
    const k = a && a.level && a.level.key;
    return LEVELS.includes(k) ? k : 'unknown';
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(sec / 60);
    return m ? `${m}m ${sec % 60}s` : `${sec}s`;
  }

  function svg(tag, attrs, cls, text) {
    const n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(k => n.setAttribute(k, String(attrs[k])));
    if (cls) n.setAttribute('class', cls);
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function niceMax(m) {
    if (!(m > 0)) return 1;
    const pow = Math.pow(10, Math.floor(Math.log10(m)));
    const f = m / pow;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
  }

  // items: chronological attempts. series: [{name, cls, values: [number|null per item]}]
  // opts: {yMax, unit, time, levels, onPoint, label}
  function lineChart(items, series, opts) {
    opts = opts || {};
    const W = 320, H = 180, L = 36, R = 12, T = 18, B = 26;
    const n = items.length;
    const vals = [];
    series.forEach(s => s.values.forEach(v => { if (isNum(v)) vals.push(v); }));
    const yMax = isNum(opts.yMax) ? opts.yMax : niceMax(vals.length ? Math.max.apply(null, vals) : 0);
    const x = i => (n === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (n - 1));
    const y = v => T + (1 - Math.min(Math.max(v, 0), yMax) / yMax) * (H - T - B);
    const fmtY = v => (opts.time ? fmtTime(v) : String(Math.round(v)) + (opts.unit || ''));
    const fmtV = v => (opts.time ? fmtTime(v) : r1(v) + (opts.unit || ''));

    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.label || 'Trend chart' });
    [0, 0.5, 1].forEach(f => {
      const v = yMax * f;
      root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v) }, 'pg-grid'));
      root.append(svg('text', { x: L - 4, y: y(v) + 3, 'text-anchor': 'end' }, 'pg-tick', fmtY(v)));
    });
    const step = Math.ceil(n / 8);
    items.forEach((a, i) => {
      if (i % step === 0 || i === n - 1) {
        root.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, 'pg-tick', 'T' + a._n));
      }
    });

    series.forEach(s => {
      let seg = [];
      const flush = () => {
        if (seg.length > 1) {
          const d = seg.map((p, j) => (j ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
          root.append(svg('path', { d }, 'pg-line ' + s.cls));
        }
        seg = [];
      };
      s.values.forEach((v, i) => { if (isNum(v)) seg.push([x(i), y(v)]); else flush(); });
      flush();
    });

    series.forEach(s => s.values.forEach((v, i) => {
      if (!isNum(v)) return;
      const c = svg('circle', { cx: x(i), cy: y(v), r: 3.5 }, 'pg-dot ' + s.cls);
      c.append(svg('title', {}, '', `T${items[i]._n} • ${nameOf(items[i])} • ${s.name}: ${fmtV(v)}`));
      if (opts.onPoint) c.addEventListener('click', () => opts.onPoint(items[i]));
      root.append(c);
    }));

    if (opts.levels && series[0]) {
      series[0].values.forEach((v, i) => {
        if (!isNum(v)) return;
        const lv = levelOf(items[i]);
        root.append(svg('text', { x: x(i), y: y(v) - 7, 'text-anchor': 'middle' }, 'pg-lv lv-' + lv, LEVEL_LETTER[lv]));
      });
    }
    return root;
  }

  function chartBlock(items, series, opts) {
    const wrap = el('div', 'pg-chart');
    wrap.append(lineChart(items, series, opts));
    if (series.length > 1) {
      const lg = el('div', 'pg-legend');
      series.forEach(s => {
        const k = el('span', 'pg-leg');
        k.append(el('span', 'pg-key ' + s.cls), el('span', '', s.name));
        lg.append(k);
      });
      wrap.append(lg);
    }
    return wrap;
  }

  function section(title, key, openState, build) {
    const d = document.createElement('details');
    d.className = 'an-section';
    d.open = openState[key] !== false;
    d.addEventListener('toggle', () => { openState[key] = d.open; });
    d.append(el('summary', 'an-summary', title));
    const body = el('div', 'an-section-body');
    build(body);
    d.append(body);
    return d;
  }

  function emptyCard(text) {
    const c = el('div', 'card');
    c.append(el('p', 'muted center', text));
    return c;
  }

  function levelBadge(a) {
    const lv = levelOf(a);
    return el('span', 'an-badge lv-' + lv, LEVEL_LABEL[lv]);
  }

  // change = cur - prev. upGood: is a rise a good thing?
  function delta(cur, prev, kind, upGood) {
    if (!isNum(cur) || !isNum(prev)) return { text: '', cls: 'pg-flat' };
    const d = cur - prev;
    if (Math.abs(d) < (kind === 'time' ? 1 : 0.05)) return { text: 'no change', cls: 'pg-flat' };
    const up = d > 0;
    const body = kind === 'time' ? fmtTime(Math.abs(d)) : r1(Math.abs(d)) + ' pts';
    return { text: `${up ? '+' : '−'}${body} ${up ? '↑' : '↓'}`, cls: up === upGood ? 'pg-up' : 'pg-down' };
  }

  function enough(body, items, level) {
    if (items.length >= 2) return true;
    body.append(emptyCard('Need at least 2 completed tests' + (level === 'all' ? '' : ' at this level') + ' to show a trend.'));
    return false;
  }

  function open(a) { location.hash = '#/attempt/' + a.id; }

  // ---------- aggregate & date helpers ----------
  function avgVals(arr) {
    const nums = arr.filter(isNum);
    return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
  }

  function attemptPct(st) {
    if (!st || !st.total) return null;
    const att = (st.correct || 0) + (st.wrong || 0);
    return att ? (att * 100) / st.total : null;
  }

  function diffAccuracy(st) {
    if (!st || !st.total) return null;
    const att = (st.correct || 0) + (st.wrong || 0);
    return att ? (st.correct * 100) / att : null;
  }

  function diffAvgTime(st) {
    if (!st || !st.total) return null;
    return st.time / st.total;
  }

  function diffShare(a, d) {
    const t = tot(a).total;
    const st = a.difficulty && a.difficulty[d];
    return (t && st && st.total) ? (st.total * 100) / t : null;
  }

  // Average across a list of attempts; null metric if none had data.
  function aggregate(items) {
    if (!items.length) return null;
    const pick = fn => avgVals(items.map(fn));
    const diff = {};
    DIFFS.forEach(d => {
      diff[d] = {
        accuracy: pick(a => diffAccuracy(a.difficulty && a.difficulty[d])),
        attempt: pick(a => attemptPct(a.difficulty && a.difficulty[d])),
        avgTime: pick(a => diffAvgTime(a.difficulty && a.difficulty[d])),
        share: pick(a => diffShare(a, d)),
      };
    });
    return {
      n: items.length,
      score: pick(a => tot(a).pct),
      accuracy: pick(a => tot(a).accuracy),
      attempt: pick(a => attemptPct(tot(a))),
      avgTime: pick(a => tot(a).avg_time),
      diff,
    };
  }

  function cmpTriple(label, cur, base, kind, upGood, baseLbl) {
    const fmt = v => !isNum(v) ? '—' : (kind === 'time' ? fmtTime(v) : r1(v) + '%');
    const d = delta(cur, base, kind, upGood);
    const row = el('div', 'mb-row');
    const left = el('div', 'mb-left');
    left.append(el('div', 'mb-label', label));
    const right = el('div', 'mb-val');
    const tri = el('div', 'pg-triple');
    tri.append(el('span', 'pg-cur', fmt(cur)));
    tri.append(el('span', 'muted small', (baseLbl || 'vs') + ' ' + fmt(base)));
    if (d.text) tri.append(el('span', 'small ' + d.cls, d.text));
    right.append(tri);
    row.append(left, right);
    return row;
  }

  function toDateStr(sec) {
    const d = new Date(sec * 1000);
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function inRange(a, fromStr, toStr) {
    if (!isNum(a.submitted_at)) return false;
    const ts = a.submitted_at * 1000;
    const from = fromStr ? new Date(fromStr + 'T00:00:00').getTime() : -Infinity;
    const to = toStr ? new Date(toStr + 'T23:59:59.999').getTime() : Infinity;
    return ts >= from && ts <= to;
  }

  function datePicker(label, value, onChange) {
    const wrap = el('label', 'pg-date-wrap');
    wrap.append(el('span', 'small muted', label));
    const input = document.createElement('input');
    input.type = 'date';
    input.value = value || '';
    input.addEventListener('change', () => onChange(input.value));
    wrap.append(input);
    return wrap;
  }

  // ---------- sections ----------
  function buildCompareLatest(body, items, level) {
    if (items.length < 2) {
      body.append(emptyCard('Need at least 2 completed tests' + (level === 'all' ? '' : ' at this level') + ' to compare.'));
      return;
    }
    const cur = items[items.length - 1];
    const prevItems = items.slice(0, -1).slice(-10);
    const base = aggregate(prevItems);
    const curAgg = aggregate([cur]);
    const card = el('div', 'card');
    card.append(el('h3', '', 'Latest test vs last ' + prevItems.length + ' tests'));
    const meta = el('div', 'muted small');
    const first = prevItems[0], last = prevItems[prevItems.length - 1];
    meta.textContent = 'Latest: T' + cur._n + ' · ' + nameOf(cur) + ' · ' + LEVEL_LABEL[levelOf(cur)] +
      ' — Baseline: avg of T' + first._n + '–T' + last._n;
    card.append(meta);

    card.append(el('div', 'pg-sub', 'Overall'));
    card.append(cmpTriple('Score %', curAgg.score, base.score, 'pct', true, 'avg' + prevItems.length));
    card.append(cmpTriple('Accuracy %', curAgg.accuracy, base.accuracy, 'pct', true, 'avg' + prevItems.length));
    card.append(cmpTriple('Attempt rate %', curAgg.attempt, base.attempt, 'pct', true, 'avg' + prevItems.length));
    card.append(cmpTriple('Avg time / question', curAgg.avgTime, base.avgTime, 'time', false, 'avg' + prevItems.length));

    DIFFS.forEach(d => {
      if (d === 'unknown') return;
      const cd = curAgg.diff[d], bd = base.diff[d];
      if (!isNum(cd.accuracy) && !isNum(bd.accuracy)) return;
      card.append(el('div', 'pg-sub', LEVEL_LABEL[d] + ' questions'));
      card.append(cmpTriple('Accuracy %', cd.accuracy, bd.accuracy, 'pct', true, 'avg' + prevItems.length));
      card.append(cmpTriple('Attempt rate %', cd.attempt, bd.attempt, 'pct', true, 'avg' + prevItems.length));
      card.append(cmpTriple('Avg time / question', cd.avgTime, bd.avgTime, 'time', false, 'avg' + prevItems.length));
      card.append(cmpTriple('Share of test', cd.share, bd.share, 'pct', true, 'avg' + prevItems.length));
    });

    body.append(card);
  }

  function buildDateCompare(body, items, level, view) {
    const now = Date.now();
    const dd = 86400000;
    const defaults = {
      aFrom: toDateStr((now - 6 * dd) / 1000),
      aTo: toDateStr(now / 1000),
      bFrom: toDateStr((now - 13 * dd) / 1000),
      bTo: toDateStr((now - 7 * dd) / 1000),
    };
    if (!view.dateRange) view.dateRange = Object.assign({}, defaults);
    const dr = view.dateRange;

    const render = () => {
      body.replaceChildren();
      const card = el('div', 'card');
      card.append(el('h3', '', 'Compare two date ranges'));
      card.append(el('div', 'muted small',
        'Default: last 7 days (A) vs previous 7 days (B). Change any date to compare different windows.'));
      const pickers = el('div', 'pg-pickers');
      pickers.append(datePicker('A from', dr.aFrom, v => { dr.aFrom = v; render(); }));
      pickers.append(datePicker('A to', dr.aTo, v => { dr.aTo = v; render(); }));
      pickers.append(datePicker('B from', dr.bFrom, v => { dr.bFrom = v; render(); }));
      pickers.append(datePicker('B to', dr.bTo, v => { dr.bTo = v; render(); }));
      card.append(pickers);

      const itemsA = items.filter(a => inRange(a, dr.aFrom, dr.aTo));
      const itemsB = items.filter(a => inRange(a, dr.bFrom, dr.bTo));
      if (!itemsA.length || !itemsB.length) {
        const missing = !itemsA.length && !itemsB.length ? 'either range' : (!itemsA.length ? 'range A' : 'range B');
        card.append(el('p', 'muted center', 'No tests in ' + missing + '. Try a wider date range.'));
        body.append(card);
        return;
      }

      const aggA = aggregate(itemsA);
      const aggB = aggregate(itemsB);
      const meta = el('div', 'muted small');
      meta.textContent = 'A: ' + itemsA.length + ' test' + (itemsA.length === 1 ? '' : 's') +
        ' · B: ' + itemsB.length + ' test' + (itemsB.length === 1 ? '' : 's');
      card.append(meta);

      card.append(el('div', 'pg-sub', 'Overall (A vs B)'));
      card.append(cmpTriple('Score %', aggA.score, aggB.score, 'pct', true, 'B'));
      card.append(cmpTriple('Accuracy %', aggA.accuracy, aggB.accuracy, 'pct', true, 'B'));
      card.append(cmpTriple('Attempt rate %', aggA.attempt, aggB.attempt, 'pct', true, 'B'));
      card.append(cmpTriple('Avg time / question', aggA.avgTime, aggB.avgTime, 'time', false, 'B'));

      DIFFS.forEach(d => {
        if (d === 'unknown') return;
        const ad = aggA.diff[d], bd = aggB.diff[d];
        if (!isNum(ad.accuracy) && !isNum(bd.accuracy)) return;
        card.append(el('div', 'pg-sub', LEVEL_LABEL[d] + ' questions (A vs B)'));
        card.append(cmpTriple('Accuracy %', ad.accuracy, bd.accuracy, 'pct', true, 'B'));
        card.append(cmpTriple('Attempt rate %', ad.attempt, bd.attempt, 'pct', true, 'B'));
        card.append(cmpTriple('Avg time / question', ad.avgTime, bd.avgTime, 'time', false, 'B'));
        card.append(cmpTriple('Share of test', ad.share, bd.share, 'pct', true, 'B'));
      });

      body.append(card);
    };
    render();
  }

  function buildScore(body, items, level) {
    if (!enough(body, items, level)) return;
    const card = el('div', 'card');
    card.append(chartBlock(items, [{ name: 'Score %', cls: 'pg-s0', values: items.map(a => tot(a).pct) }],
      { yMax: 100, unit: '%', levels: true, onPoint: open, label: 'Score trend' }));
    card.append(el('div', 'muted small', 'E / M / H above a point is that paper\'s level. Tap a point to open that test.'));
    body.append(card);
  }

  function buildAccuracy(body, items, level) {
    if (!enough(body, items, level)) return;
    const c1 = el('div', 'card');
    c1.append(el('h3', '', 'Accuracy'));
    c1.append(chartBlock(items, [{ name: 'Accuracy %', cls: 'pg-s1', values: items.map(a => tot(a).accuracy) }],
      { yMax: 100, unit: '%', levels: true, onPoint: open, label: 'Accuracy trend' }));
    c1.append(el('div', 'muted small', 'Accuracy = correct out of attempted questions.'));
    body.append(c1);
    const c2 = el('div', 'card');
    c2.append(el('h3', '', 'Average time per question'));
    c2.append(chartBlock(items, [{ name: 'Avg time', cls: 'pg-s2', values: items.map(a => tot(a).avg_time) }],
      { time: true, levels: true, onPoint: open, label: 'Time per question trend' }));
    body.append(c2);
  }

  function buildDifficulty(body, items, level) {
    if (!enough(body, items, level)) return;
    const series = DIFFS.map(d => ({
      name: LEVEL_LABEL[d], cls: 'pg-' + d,
      values: items.map(a => {
        const st = a.difficulty && a.difficulty[d];
        if (!st || st.total < MIN_SAMPLE) return null;
        const att = st.correct + st.wrong;
        return att ? r1((st.correct * 100) / att) : null;
      }),
    }));
    if (!series.some(s => s.values.some(isNum))) {
      body.append(emptyCard(`Not enough tagged questions per difficulty (need ${MIN_SAMPLE}+ in a test).`));
      return;
    }
    const card = el('div', 'card');
    card.append(chartBlock(items, series, { yMax: 100, unit: '%', onPoint: open, label: 'Accuracy by question difficulty' }));
    card.append(el('div', 'muted small',
      `Accuracy on Easy, Medium and Hard questions separately. This shows real progress even when the papers differ in difficulty. ` +
      `Tests with fewer than ${MIN_SAMPLE} questions of a difficulty are left out of that line.`));
    body.append(card);
  }

  function buildSubjects(body, items, level) {
    if (!enough(body, items, level)) return;
    const names = [];
    items.forEach(a => (a.subjects || []).forEach(s => { if (!names.includes(s.name)) names.push(s.name); }));
    const series = names.map((n, i) => ({
      name: n, cls: SUBJ_CLS[i % SUBJ_CLS.length],
      values: items.map(a => {
        const s = (a.subjects || []).find(x => x.name === n);
        return s && isNum(s.pct) ? s.pct : null;
      }),
    }));
    if (!series.length) { body.append(emptyCard('No subject data.')); return; }
    const card = el('div', 'card');
    card.append(chartBlock(items, series, { yMax: 100, unit: '%', onPoint: open, label: 'Subject-wise score trend' }));
    body.append(card);
  }

  // ---------- chapter / topic change ----------
  // Earlier tests vs recent tests (pooled), per chapter or per topic. Only tests in which
  // the chapter/topic actually appeared are counted. Blank counts as "not correct".
  const MIN_CHANGE_Q = 5;       // pooled questions needed on BOTH sides, else skipped
  const MIN_CHANGE_PTS = 10;    // smaller moves are "no real change"
  const MAX_CHANGE_ROWS = 8;    // per list (Improved / Needs attention)

  function changeRows(items, kind) {
    const map = new Map();
    items.forEach(a => (a[kind] || []).forEach(c => {
      if (!c || c.name === 'Unknown' || !c.total) return;
      const k = (kind === 'topics' ? [c.subject, c.chapter, c.name] : [c.subject, c.name]).join('|');
      let e = map.get(k);
      if (!e) { e = { subject: c.subject, chapter: c.chapter, name: c.name, pts: [] }; map.set(k, e); }
      e.pts.push({ correct: c.correct || 0, total: c.total });
    }));
    const pool = list => list.reduce((s, p) => ({ correct: s.correct + p.correct, total: s.total + p.total }),
      { correct: 0, total: 0 });
    const rows = [];
    let skipped = 0;
    map.forEach(e => {
      if (e.pts.length < 2) return;
      const cut = Math.floor(e.pts.length / 2);          // earlier half | recent half
      const o = pool(e.pts.slice(0, cut)), n = pool(e.pts.slice(cut));
      if (o.total < MIN_CHANGE_Q || n.total < MIN_CHANGE_Q) { skipped++; return; }
      const oa = (o.correct * 100) / o.total, na = (n.correct * 100) / n.total;
      rows.push(Object.assign({}, e, {
        old: { acc: oa, total: o.total, tests: cut },
        recent: { acc: na, total: n.total, tests: e.pts.length - cut },
        d: na - oa,
      }));
    });
    return { rows, skipped };
  }

  function changeRow(r, multi, kind) {
    const row = el('div', 'an-row');
    const top = el('div', 'an-top');
    const ch = kind === 'topics' && r.chapter && r.chapter !== 'Unknown' ? ` \u00b7 ${r.chapter}` : '';
    top.append(el('div', 'an-label', r.name + ch + (multi ? ` (${r.subject})` : '')));
    const d = delta(r.recent.acc, r.old.acc, 'pct', true);
    top.append(el('div', 'pg-chg ' + d.cls, d.text));
    row.append(top);
    const t = n => `${n} test${n === 1 ? '' : 's'}`;
    row.append(el('div', 'muted small',
      `${r1(r.old.acc)}% \u2192 ${r1(r.recent.acc)}% correct \u2022 ${r.old.total} Q \u2192 ${r.recent.total} Q ` +
      `\u2022 ${t(r.old.tests)} \u2192 ${t(r.recent.tests)}`));
    return row;
  }

  function buildChange(body, items, level, kind, noun) {
    if (!enough(body, items, level)) return;
    const { rows, skipped } = changeRows(items, kind);
    if (!rows.length) {
      body.append(emptyCard(skipped
        ? `No ${noun} has ${MIN_CHANGE_Q}+ questions in both earlier and recent tests yet.`
        : `No ${noun} appears in 2 or more tests yet.`));
      return;
    }
    const multi = new Set(rows.map(r => r.subject)).size > 1;
    const sample = r => Math.min(r.old.total, r.recent.total);
    const upAll = rows.filter(r => r.d >= MIN_CHANGE_PTS).sort((x, y) => y.d - x.d || sample(y) - sample(x));
    const downAll = rows.filter(r => r.d <= -MIN_CHANGE_PTS).sort((x, y) => x.d - y.d || sample(y) - sample(x));
    const same = rows.length - upAll.length - downAll.length;

    const mkCard = (title, all, emptyText) => {
      const c = el('div', 'card');
      c.append(el('h3', '', title));
      if (!all.length) c.append(el('p', 'muted center', emptyText));
      all.slice(0, MAX_CHANGE_ROWS).forEach(r => c.append(changeRow(r, multi, kind)));
      if (all.length > MAX_CHANGE_ROWS) c.append(el('div', 'muted small', `Showing top ${MAX_CHANGE_ROWS} of ${all.length}.`));
      return c;
    };
    body.append(el('div', 'muted small',
      `Earlier tests vs recent tests: share of correct answers per ${noun}, pooled over the tests it appeared in ` +
      `(blank counts as not correct). A move of less than ${MIN_CHANGE_PTS} points is treated as no real change.`));
    body.append(mkCard('Improved', upAll, `No ${noun} has improved clearly yet.`));
    body.append(mkCard('Needs attention', downAll, `No ${noun} has dropped clearly.`));
    if (same > 0) body.append(el('div', 'muted small', `${same} ${noun}${same === 1 ? '' : 's'} with no real change.`));
    if (skipped > 0) body.append(el('div', 'muted small',
      `${skipped} ${noun}${skipped === 1 ? '' : 's'} left out: fewer than ${MIN_CHANGE_Q} questions in earlier or recent tests.`));
  }

  function buildTests(body, items) {
    const card = el('div', 'card');
    [...items].reverse().forEach(a => {
      const row = el('div', 'pg-test');
      row.append(el('div', 'pg-test-n', 'T' + a._n));
      const main = el('div', 'pg-test-main');
      main.append(el('div', 'pg-test-name', nameOf(a)));
      const meta = [];
      if (isNum(a.submitted_at)) meta.push(new Date(a.submitted_at * 1000).toLocaleDateString());
      meta.push(`${(tot(a).total || 0)} questions`);
      main.append(el('div', 'muted small', meta.join(' • ')));
      row.append(main, levelBadge(a));
      row.append(el('div', 'pg-test-score', isNum(tot(a).pct) ? r1(tot(a).pct) + '%' : '—'));
      row.addEventListener('click', () => open(a));
      card.append(row);
    });
    body.append(card);
  }

  // ---------- screen ----------
  function render(data) {
    const all = ((data && data.attempts) || []).map((a, i) => Object.assign({ _n: i + 1 }, a));
    const root = el('div', 'stack progress-screen');
    if (!all.length) {
      root.append(emptyCard('No completed tests yet. Finish a test to see your progress here.'));
      return root;
    }

    const rule = (data && data.level_rule) || {};
    const lo = isNum(rule.easy_below) ? rule.easy_below : 1.67;
    const hi = isNum(rule.hard_above) ? rule.hard_above : 2.33;
    const mt = Math.round((isNum(rule.min_tagged) ? rule.min_tagged : 0.7) * 100);
    const ex = (data && data.excluded_retries) || 0;
    root.append(el('div', 'muted small',
      `Each paper gets a level from the Easy / Medium / Hard tags of its questions ` +
      `(Easy = 1, Medium = 2, Hard = 3; average below ${lo} is an Easy paper, above ${hi} is a Hard paper, otherwise Medium). ` +
      `Papers with fewer than ${mt}% tagged questions are Unknown. ` +
      `Retry attempts are not counted${ex ? ` (${ex} left out)` : ''}.`));

    const view = { level: 'all', open: {} };
    const chips = el('div', 'filter-bar an-chips');
    const content = el('div', 'stack an-content');

    const draw = () => {
      chips.replaceChildren();
      const present = LEVELS.filter(l => all.some(a => levelOf(a) === l));
      const mk = (label, key) => {
        const b = el('button', 'filter-btn' + (view.level === key ? ' active' : ''), label);
        b.type = 'button';
        b.addEventListener('click', () => { view.level = key; draw(); });
        return b;
      };
      chips.append(mk(`All (${all.length})`, 'all'));
      present.forEach(l => chips.append(mk(`${LEVEL_LABEL[l]} papers (${all.filter(a => levelOf(a) === l).length})`, l)));
      chips.hidden = present.length < 2;

      const items = view.level === 'all' ? all : all.filter(a => levelOf(a) === view.level);
      const lv = view.level;
      content.replaceChildren(
        section('Latest vs last 10 tests', 'cmp', view.open, b => buildCompareLatest(b, items, lv)),
        section('Compare date ranges', 'dates', view.open, b => buildDateCompare(b, items, lv, view)),
        section('Score trend', 'score', view.open, b => buildScore(b, items, lv)),
        section('Accuracy and speed', 'acc', view.open, b => buildAccuracy(b, items, lv)),
        section('Difficulty-wise accuracy', 'diff', view.open, b => buildDifficulty(b, items, lv)),
        section('Subject-wise score', 'subj', view.open, b => buildSubjects(b, items, lv)),
        section('Chapter-wise change', 'chap', view.open, b => buildChange(b, items, lv, 'chapters', 'chapter')),
        section('Topic-wise change', 'topic', view.open, b => buildChange(b, items, lv, 'topics', 'topic')),
        section('Tests compared', 'tests', view.open, b => buildTests(b, items)),
      );
    };

    draw();
    root.append(chips, content);
    return root;
  }

  return { render, changeRows };
})();