window.sx = {period: '', area: '', pkind: '', parea: '', vcat: '', vshow: '', q: ''};
const MOTION = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
const PLAYED = new Set();
const FX = '#e0177d', INK = '#1d1a17', MUTED = '#6f675c', LINE = '#cfc4b0', PAPER = '#f4eee2';
const LEVELS = {1: 'Recognize', 2: 'Repeat', 3: 'Build', 4: 'Natural'};
const DASHES = ['', '7 5', '2 5', '12 4 2 4', '1 4', '16 5'];
const JSTATUS = [['pending', 'Pending'], ['reviewed', 'Reviewed'], ['got_it', 'Got it']];
const CTX_ICON = {
  'Driving': 'car', 'Cooking': 'pot', 'Washing dishes': 'bowl', 'Folding laundry': 'shirt', 'Making breakfast': 'cup',
  'In bed': 'bed', 'Late night': 'moon', 'Reading aloud': 'book', 'Before class': 'pencil', 'After class': 'pencil',
  'During class': 'pencil', 'Studying class material': 'pencil', 'At the hair salon': 'scissors', 'Watching a movie': 'tv',
  'At home': 'house', 'At home, evening': 'house', 'At home, weekend': 'house', 'Not mentioned': 'dots'
};
const fmtDay = d3.utcFormat('%b %-d');
const parseDay = d3.utcParse('%Y-%m-%d');
const parts = (s) => String(s || '').split('|').map((x) => x.trim()).filter(Boolean);
const byOrder = (rows) => rows.slice().sort((a, b) => Number(a.order) - Number(b.order));
const isPrivate = (s) => s.private === true || s.private === 'true';
const NS = 'http://www.w3.org/2000/svg';
const FIRST = (name) => { if (!MOTION || PLAYED.has(name)) return false; PLAYED.add(name); return true; };

function mk(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function ico(name, rough) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 64 64');
  if (rough !== false) s.style.filter = 'url(#sx-rough)';
  const u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#ic-' + name);
  s.append(u);
  return s;
}
function ready(el, ids, what) {
  const st = ids.map((id) => dash.data(id).status);
  const loading = st.includes('loading');
  el.classList.toggle('dash-skeleton', loading);
  if (st.every((s) => s === 'ok')) return true;
  el.replaceChildren();
  if (st.includes('error')) el.append(mk('p', 'sx-err', what + ' didn’t load.'));
  return false;
}
async function saveDoc(path, row) {
  let ok = true;
  try { const db = await claude.use('db'); await db.doc(path).set(row); } catch (e) { ok = false; }
  document.querySelectorAll('.sx-unsaved').forEach((p) => { p.hidden = ok; });
}
function periodOf(date) {
  const pd = dash.data('periods');
  if (pd.status !== 'ok') return '';
  const p = byOrder(pd.data).find((x) => date <= x.wrapup);
  return p ? p.id : '';
}
function tipper(el) {
  const tip = mk('div', 'sx-tip');
  tip.hidden = true;
  el.append(tip);
  return {
    show(ev, title, lines) {
      tip.replaceChildren(mk('b', null, title), ...lines.map((l) => mk('div', null, l)));
      tip.hidden = false;
      const box = el.getBoundingClientRect();
      let left = ev.clientX - box.left + 14, top = ev.clientY - box.top + 14;
      if (left + tip.offsetWidth > box.width) left = Math.max(0, ev.clientX - box.left - tip.offsetWidth - 14);
      if (top + tip.offsetHeight > box.height) top = Math.max(0, ev.clientY - box.top - tip.offsetHeight - 14);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    },
    hide() { tip.hidden = true; }
  };
}
function drawIn(path, ms) {
  const n = path.node();
  const len = n.getTotalLength ? n.getTotalLength() : 0;
  if (!len) return;
  path.attr('stroke-dasharray', len + ' ' + len).attr('stroke-dashoffset', len)
    .transition().duration(ms).ease(d3.easeCubicInOut).attr('stroke-dashoffset', 0)
    .on('end', function () { d3.select(this).attr('stroke-dasharray', null).attr('stroke-dashoffset', null); });
}
function axisStyle(g) {
  g.attr('class', 'sx-axis');
  g.select('.domain').style('stroke', INK).style('stroke-width', 1.5);
  g.selectAll('line').style('stroke', INK);
}

dash.calc('kpis', {
  title: 'Headline numbers',
  inputs: ['sessions', 'vocab', 'levels', 'word_status'],
  fn: (sessions, vocab, levels, wordStatus) => {
    const mine = new Set((wordStatus || []).filter((s) => s.learned === true).map((s) => s.id));
    const byArea = d3.groups(levels, (l) => l.area).map(([, rows]) => rows.slice().sort((a, b) => (a.date < b.date ? -1 : 1)));
    const avg = (pick) => Math.round(d3.mean(byArea, pick) * 10) / 10;
    return [{
      practice: sessions.filter((s) => s.type === 'Practice').length,
      other: sessions.filter((s) => s.type !== 'Practice').length,
      days: new Set(sessions.map((s) => s.date)).size,
      words: vocab.length,
      owned: vocab.filter((v) => mine.has(v.id)).length,
      grammar_now: avg((r) => Number(r[r.length - 1].level)),
      grammar_start: avg((r) => Number(r[0].level))
    }];
  }
});

dash.calc('weekly', {
  title: 'Practice sessions per week',
  inputs: ['sessions'],
  fn: (sessions) => {
    const days = sessions.map((s) => d3.utcParse('%Y-%m-%d')(s.date));
    const weeks = d3.utcMonday.range(d3.utcMonday.floor(d3.min(days)), d3.utcDay.offset(d3.max(days), 1));
    return weeks.map((w) => {
      const key = d3.utcFormat('%Y-%m-%d')(w);
      const inWeek = sessions.filter((s) => d3.utcMonday.floor(d3.utcParse('%Y-%m-%d')(s.date)).getTime() === w.getTime());
      return {week: key, practice: inWeek.filter((s) => s.type === 'Practice').length, all: inWeek.length};
    });
  }
});

dash.calc('areas_now', {
  title: 'Grammar areas now',
  inputs: ['levels'],
  fn: (levels) => d3.groups(levels, (l) => l.area).map(([area, rows]) => {
    const s = rows.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = s[s.length - 1];
    return {area, order: Number(s[0].area_order), first: Number(s[0].level), latest: Number(last.level), date: last.date, evidence: last.evidence};
  }).sort((a, b) => a.order - b.order)
});

function kpiDraw(name, field, big) {
  dash.draw(name, (el) => {
    const k = dash.data('kpis');
    if (k.status !== 'ok' || !k.data || !k.data[0]) { el.textContent = '—'; if (k.status !== 'loading') el.classList.remove('dash-skeleton'); return; }
    el.classList.remove('dash-skeleton');
    const v = Number(k.data[0][field]);
    const fmt = field.startsWith('grammar') ? d3.format('.1f') : d3.format(',');
    d3.select(el).interrupt();
    if (big && FIRST(name)) {
      d3.select(el).transition().duration(1400).ease(d3.easeCubicOut).tween('text', () => {
        const i = d3.interpolateNumber(0, v);
        return (t) => { el.textContent = fmt(t === 1 ? v : i(t)); };
      });
    } else el.textContent = fmt(v);
  });
}
[['k-practice', 'practice', true], ['k-other', 'other'], ['k-days', 'days', true], ['k-words', 'words', true], ['k-owned', 'owned'], ['k-grammar', 'grammar_now', true], ['k-grammar0', 'grammar_start'], ['badge', 'practice', true]].forEach(([n, f, b]) => kpiDraw(n, f, b));

dash.draw('lead', (el) => {
  const a = dash.data('areas_now'), k = dash.data('kpis');
  if (a.status !== 'ok' || k.status !== 'ok' || !k.data[0]) { el.textContent = '—'; return; }
  const up = a.data.filter((r) => r.latest > r.first).map((r) => r.area.toLowerCase());
  const low = a.data.filter((r) => r.latest === 1).map((r) => r.area.toLowerCase());
  el.replaceChildren('Since September 10: ');
  const n = mk('b', null, String(k.data[0].practice));
  const d = mk('b', null, String(k.data[0].days));
  el.append(n, ' practice sessions on ', d, ' days. ');
  if (up.length) el.append('Going up: ' + up.join(', ') + '. ');
  if (low.length) el.append('Still at the start: ' + low.join(', ') + '.');
});

dash.draw('calendar', (el) => {
  if (!ready(el, ['sessions'], 'The calendar')) return;
  el.replaceChildren();
  const anim = FIRST('calendar');
  const rows = dash.data('sessions').data;
  const byDay = d3.group(rows, (s) => s.date);
  const start = d3.utcMonday.floor(parseDay('2026-09-10'));
  const end = parseDay(d3.max(rows, (s) => s.date));
  const days = d3.utcDay.range(start, d3.utcDay.offset(end, 1));
  const nW = d3.utcMonday.count(start, end) + 1;
  const W = Math.max(280, el.clientWidth);
  const left = 36, top = 26;
  const cell = Math.max(14, Math.min(40, Math.floor((W - left - 10) / nW)));
  const H = top + cell * 7 + 34;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Calendar of days with Summer since September 10; bigger dots mean more conversations that day');
  ['Mon', 'Wed', 'Fri', 'Sun'].forEach((t, i) => svg.append('text').attr('class', 'sx-lab').attr('x', 0).attr('y', top + cell * [0, 2, 4, 6][i] + cell / 2).attr('dy', '0.35em').text(t));
  svg.append('text').attr('class', 'sx-hand').attr('x', left).attr('y', 16).style('fill', INK).text('Sep');
  d3.utcMonths(d3.utcMonth.ceil(start), end).forEach((m) => {
    svg.append('text').attr('class', 'sx-hand').attr('x', left + d3.utcMonday.count(start, m) * cell).attr('y', 16).style('fill', INK).text(d3.utcFormat('%b')(m));
  });
  const r = d3.scaleSqrt().domain([1, 6]).range([cell * 0.2, cell * 0.47]).clamp(true);
  const g = svg.append('g').style('filter', 'url(#sx-rough)');
  const tip = tipper(el);
  let best = null;
  days.forEach((day, i) => {
    const key = d3.utcFormat('%Y-%m-%d')(day);
    const list = byDay.get(key) || [];
    const cx = left + d3.utcMonday.count(start, day) * cell + cell / 2;
    const cy = top + ((day.getUTCDay() + 6) % 7) * cell + cell / 2;
    if (!list.length) { g.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 1.4).style('fill', LINE); return; }
    if (!best || list.length > best.n) best = {n: list.length, cx, cy, day};
    const kind = list.some((s) => s.type === 'Practice') ? 0 : list.some((s) => s.type === 'Quick lookup') ? 1 : 2;
    const c = g.append('circle').attr('cx', cx).attr('cy', cy).attr('r', r(list.length))
      .style('fill', kind === 0 ? INK : kind === 1 ? FX : PAPER).style('stroke', kind === 1 ? FX : INK).style('stroke-width', 1.6).style('cursor', 'pointer')
      .on('pointerenter pointerdown', (ev) => {
        d3.select(ev.currentTarget).style('fill', FX).style('stroke', FX);
        tip.show(ev, fmtDay(day) + ': ' + list.length + (list.length === 1 ? ' conversation' : ' conversations'),
          list.map((s) => isPrivate(s) ? s.type + ', private session' : s.type + ', ' + s.context.toLowerCase() + ': ' + s.topic));
      })
      .on('pointerleave', (ev) => { d3.select(ev.currentTarget).style('fill', kind === 0 ? INK : kind === 1 ? FX : PAPER).style('stroke', kind === 1 ? FX : INK); tip.hide(); });
    if (anim) c.attr('class', 'sx-pop').style('--dl', (i * 0.012) + 's');
  });
  if (best) {
    const tx = Math.min(W - 110, Math.max(left, best.cx - 20));
    const ty = top + cell * 7 + 26;
    svg.append('path').attr('d', `M${tx + 30},${ty - 14} Q${best.cx - 6},${ty - 18} ${best.cx},${best.cy + r(best.n) + 4}`).style('fill', 'none').style('stroke', FX).style('stroke-width', 1.6).style('filter', 'url(#sx-rough)');
    svg.append('text').attr('class', 'sx-hand').attr('x', tx).attr('y', ty).text('busiest day: ' + best.n + ' chats');
  }
});

dash.draw('weekly', (el) => {
  if (!ready(el, ['weekly'], 'The weekly chart')) return;
  el.replaceChildren();
  const anim = FIRST('weekly');
  const rows = dash.data('weekly').data.map((r) => ({...r, d: parseDay(r.week)}));
  const W = Math.max(280, el.clientWidth), H = 220, m = {t: 30, r: 16, b: 28, l: 30};
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Line of practice sessions per week, going up and down');
  const x = d3.scaleUtc().domain(d3.extent(rows, (r) => r.d)).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, Math.max(4, d3.max(rows, (r) => r.practice))]).nice().range([H - m.b, m.t]);
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 95))).tickFormat(d3.utcFormat('%b %-d')).tickSizeOuter(0)).call(axisStyle).style('filter', 'url(#sx-rough)');
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(0)).call(axisStyle).call((g) => g.select('.domain').remove());
  const p = svg.append('path').datum(rows).attr('d', d3.line().curve(d3.curveCatmullRom.alpha(0.5)).x((r) => x(r.d)).y((r) => y(r.practice)))
    .style('fill', 'none').style('stroke', INK).style('stroke-width', 2.4).style('stroke-linecap', 'round').style('filter', 'url(#sx-rough)');
  if (anim) drawIn(p, 1800);
  const tip = tipper(el);
  svg.selectAll('circle.sx-w').data(rows).join('circle').attr('class', 'sx-w').attr('cx', (r) => x(r.d)).attr('cy', (r) => y(r.practice)).attr('r', 5)
    .style('fill', (r) => (r.practice ? FX : PAPER)).style('stroke', FX).style('stroke-width', 1.6).style('cursor', 'pointer')
    .on('pointerenter pointerdown', (ev, r) => { d3.select(ev.currentTarget).attr('r', 8); tip.show(ev, 'Week of ' + fmtDay(r.d), [r.practice + ' practice sessions', r.all + ' conversations in total']); })
    .on('pointerleave', (ev) => { d3.select(ev.currentTarget).attr('r', 5); tip.hide(); });
  if (W > 420) svg.selectAll('text.sx-v').data(rows.filter((r) => r.practice > 0)).join('text').attr('class', 'sx-v sx-lab').attr('x', (r) => x(r.d)).attr('y', (r) => y(r.practice) - 10).attr('text-anchor', 'middle').text((r) => r.practice);
  const top = rows.reduce((a, b) => (b.practice > a.practice ? b : a), rows[0]);
  if (top) {
    const tx = Math.min(W - 120, x(top.d) + 14);
    svg.append('text').attr('class', 'sx-hand').attr('x', tx).attr('y', m.t - 8).text('best week!');
  }
});

dash.draw('contexts', (el) => {
  if (!ready(el, ['sessions'], 'The places')) return;
  el.replaceChildren();
  const rows = dash.data('sessions').data.filter((s) => s.type === 'Practice' && !isPrivate(s));
  d3.rollups(rows, (v) => v.length, (s) => s.context).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => {
    const d = mk('div', 'sx-place');
    const i = mk('span', 'sx-ico');
    i.append(ico(CTX_ICON[k] || 'dots'));
    d.append(i, mk('b', null, String(n)), mk('span', null, k));
    el.append(d);
  });
});
dash.draw('topics', (el) => {
  if (!ready(el, ['sessions'], 'The topics')) return;
  el.replaceChildren();
  const rows = dash.data('sessions').data.filter((s) => s.type === 'Practice' && !isPrivate(s));
  d3.rollups(rows, (v) => v.length, (s) => s.topic).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => {
    const c = mk('span', 'sx-chip', k);
    if (n > 1) c.append(mk('b', null, String(n)));
    el.append(c);
  });
});
dash.draw('rules', (el) => {
  if (!ready(el, ['rules'], 'The rules')) return;
  el.replaceChildren();
  dash.data('rules').data.forEach((r) => {
    const li = mk('li');
    const d = parseDay(r.date);
    li.append(mk('span', 'sx-d', d ? fmtDay(d) : r.date), r.rule);
    el.append(li);
  });
});

dash.draw('area-legend', (el) => {
  if (!ready(el, ['levels'], 'The legend')) return;
  el.replaceChildren();
  const areas = d3.groups(dash.data('levels').data, (l) => l.area).map(([a, r]) => ({a, o: Number(r[0].area_order)})).sort((x, y) => x.o - y.o);
  const all = mk('button', sx.area ? null : 'sx-on', 'All areas');
  all.type = 'button';
  all.onclick = () => { sx.area = ''; dash.draw('levels'); dash.draw('area-legend'); };
  el.append(all);
  areas.forEach(({a, o}) => {
    const b = mk('button', sx.area === a ? 'sx-on' : null);
    b.type = 'button';
    const sw = document.createElementNS(NS, 'svg');
    sw.setAttribute('width', '22'); sw.setAttribute('height', '8');
    const ln = document.createElementNS(NS, 'line');
    ln.setAttribute('x1', '1'); ln.setAttribute('x2', '21'); ln.setAttribute('y1', '4'); ln.setAttribute('y2', '4');
    ln.setAttribute('stroke', 'currentColor'); ln.setAttribute('stroke-width', '2.2'); ln.setAttribute('stroke-dasharray', DASHES[(o - 1) % DASHES.length]);
    sw.append(ln);
    b.append(sw, a);
    b.onclick = () => { sx.area = sx.area === a ? '' : a; dash.draw('levels'); dash.draw('area-legend'); };
    el.append(b);
  });
});

dash.draw('levels', (el) => {
  if (!ready(el, ['levels'], 'The grammar chart')) return;
  el.replaceChildren();
  const anim = FIRST('levels');
  const rows = dash.data('levels').data.map((l) => ({...l, d: parseDay(l.date), level: Number(l.level), o: Number(l.area_order)}));
  const W = Math.max(280, el.clientWidth);
  const wide = W >= 640;
  const H = 300, m = {t: 18, r: wide ? 170 : 14, b: 28, l: 86};
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Lines of grammar level per area over time, from 1 recognize to 4 natural');
  const x = d3.scaleUtc().domain([parseDay('2026-09-08'), d3.max(rows, (r) => r.d)]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0.6, 4.4]).range([H - m.b, m.t]);
  [1, 2, 3, 4].forEach((lv) => {
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(lv)).attr('y2', y(lv)).style('stroke', LINE).style('stroke-dasharray', '2 6').style('stroke-linecap', 'round');
    svg.append('text').attr('class', 'sx-hand').style('fill', INK).attr('x', m.l - 10).attr('y', y(lv)).attr('dy', '0.35em').attr('text-anchor', 'end').text(lv + ' ' + LEVELS[lv]);
  });
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor((W - m.l - m.r) / 95))).tickFormat(d3.utcFormat('%b %-d')).tickSizeOuter(0)).call(axisStyle);
  const tip = tipper(el);
  const groups = d3.groups(rows, (r) => r.area).map(([area, pts]) => ({area, o: pts[0].o, s: pts.slice().sort((a, b) => a.d - b.d)})).sort((a, b) => a.o - b.o);
  const ends = [];
  groups.forEach(({area, o, s}, gi) => {
    const off = (o - 3.5) * 0.065;
    const on = sx.area === area;
    const dim = sx.area && !on;
    const col = on ? FX : INK;
    const g = svg.append('g').attr('class', 'sx-line').style('opacity', dim ? 0.13 : on ? 1 : 0.75).style('cursor', 'pointer');
    const p = g.append('path').datum(s).attr('d', d3.line().x((q) => x(q.d)).y((q) => y(q.level + off)))
      .style('fill', 'none').style('stroke', col).style('stroke-width', on ? 3.4 : 2).style('stroke-linecap', 'round').style('stroke-linejoin', 'round')
      .style('stroke-dasharray', on ? null : DASHES[(o - 1) % DASHES.length] || null).style('filter', 'url(#sx-rough)');
    if (anim && !DASHES[(o - 1) % DASHES.length]) drawIn(p, 1600 + gi * 150);
    g.selectAll('circle').data(s).join('circle').attr('cx', (q) => x(q.d)).attr('cy', (q) => y(q.level + off)).attr('r', on ? 5.5 : 4)
      .style('fill', on ? FX : PAPER).style('stroke', col).style('stroke-width', 1.8)
      .on('pointerenter pointerdown', (ev, q) => { if (!sx.area) g.style('opacity', 1).selectAll('path').style('stroke', FX); tip.show(ev, area, [fmtDay(q.d) + ': level ' + q.level + ', ' + LEVELS[q.level].toLowerCase(), q.evidence]); })
      .on('pointerleave', () => { if (!sx.area) g.style('opacity', 0.75).selectAll('path').style('stroke', INK); tip.hide(); });
    g.on('click', () => { sx.area = sx.area === area ? '' : area; dash.draw('levels'); dash.draw('area-legend'); });
    const last = s[s.length - 1];
    ends.push({area, on, dim, y: y(last.level + off), x: x(last.d)});
  });
  if (wide) {
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
    ends.forEach((e) => {
      svg.append('text').attr('x', W - m.r + 12).attr('y', e.y).attr('dy', '0.35em').style('font-size', '12px')
        .style('fill', e.on ? FX : INK).style('opacity', e.dim ? 0.3 : 1).style('font-weight', e.on ? 700 : 400).text(e.area);
    });
  }
});

dash.draw('areas-table', (tb) => {
  tb.replaceChildren();
  const a = dash.data('areas_now');
  if (a.status !== 'ok') return;
  const pips = (n) => { const s = mk('span', 'sx-pips'); for (let i = 1; i <= 4; i++) s.append(mk('i', i <= n ? 'on' : null)); return s; };
  a.data.forEach((r) => {
    const tr = mk('tr');
    const tdL = mk('td', 'sx-lvl');
    tdL.append(pips(r.latest), r.latest + ' ' + LEVELS[r.latest] + ' ');
    if (r.latest !== r.first) tdL.append(mk('span', r.latest > r.first ? 'sx-up' : 'sx-down', r.latest > r.first ? '▲' : '▼'));
    const tdF = mk('td', 'sx-muted');
    tdF.append(pips(r.first), r.first + ' ' + LEVELS[r.first]);
    tr.append(mk('td', 'sx-lvl', r.area), tdL, mk('td', 'sx-muted', 'Not yet'), tdF, mk('td', 'sx-muted', r.evidence));
    tb.append(tr);
  });
});

dash.draw('period', (sel) => {
  const pd = dash.data('periods');
  const ps = pd.status === 'ok' ? byOrder(pd.data).reverse() : [];
  sel.replaceChildren(new Option('All periods', ''), ...ps.map((p) => new Option(p.label, p.id)));
  sel.value = sx.period;
  sel.onchange = () => { sx.period = sel.value; ['phrases', 'phrases-count', 'wrapups', 'vocab', 'vocab-count'].forEach((n) => dash.draw(n)); };
});

dash.draw('parea', (sel) => {
  const p = dash.data('phrases');
  const areas = p.status === 'ok' ? Array.from(new Set(p.data.map((r) => r.area))).sort() : [];
  sel.replaceChildren(new Option('All areas', ''), ...areas.map((a) => new Option(a, a)));
  sel.value = sx.parea;
  sel.onchange = () => { sx.parea = sel.value; dash.draw('phrases'); dash.draw('phrases-count'); };
});

function phraseRows() {
  const p = dash.data('phrases');
  let rows = (p.status === 'ok' ? p.data : []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  const all = rows.length;
  if (sx.period) rows = rows.filter((r) => periodOf(r.date) === sx.period);
  if (sx.pkind) rows = rows.filter((r) => r.kind === sx.pkind);
  if (sx.parea) rows = rows.filter((r) => r.area === sx.parea);
  return {rows, all};
}
dash.draw('phrases-count', (el) => {
  if (!ready(el, ['phrases'], 'The phrases')) return;
  const {rows, all} = phraseRows();
  el.textContent = `showing ${rows.length} of ${all} phrases`;
});
dash.draw('phrases', (el) => {
  if (!ready(el, ['phrases'], 'The phrases')) return;
  el.replaceChildren();
  const {rows} = phraseRows();
  if (!rows.length) { el.append(mk('p', 'sx-count', 'No phrases match these filters.')); return; }
  const cards = [];
  rows.forEach((r) => {
    const c = mk('article', 'sx-box sx-ph' + (r.kind === 'win' ? '' : ' sx-ph-fix'));
    if (r.kind === 'win') {
      const w = mk('span', 'sx-win');
      w.append(ico('check', false), 'Came out right');
      c.append(w, mk('div', 'sx-nat', '“' + r.said + '”'));
      if (r.natural) c.append(mk('div', 'sx-muted', r.natural));
    } else {
      const s = mk('span', 'sx-said', '“' + r.said + '”');
      const sv = document.createElementNS(NS, 'svg');
      sv.setAttribute('viewBox', '0 0 100 12'); sv.setAttribute('preserveAspectRatio', 'none');
      const pth = document.createElementNS(NS, 'path');
      pth.setAttribute('d', 'M1 7 Q20 3 40 7 T80 6 Q92 5 99 4');
      sv.append(pth);
      s.append(sv);
      c.append(s, mk('div', 'sx-nat', '→ “' + r.natural + '”'));
      cards.push(c);
    }
    const f = mk('div', 'sx-foot-row');
    const d = parseDay(r.date);
    f.append(mk('span', 'sx-chip', r.area), mk('span', 'sx-chip', d ? fmtDay(d) : r.date));
    c.append(f);
    el.append(c);
  });
  if (MOTION) cards.forEach((c, i) => setTimeout(() => c.classList.add('sx-in'), 600 + i * 120));
  else cards.forEach((c) => c.classList.add('sx-in'));
});

function block(title, content, kind) {
  const d = mk('div', 'sx-blk' + (kind ? ' sx-blk-' + kind : ''));
  d.append(mk('h4', null, title));
  if (Array.isArray(content)) { const ul = mk('ul'); content.forEach((t) => ul.append(mk('li', null, t))); d.append(ul); }
  else d.append(mk('p', null, content));
  return d;
}
dash.draw('wrapups', (el) => {
  if (!ready(el, ['periods'], 'The wrap-ups')) return;
  el.replaceChildren();
  let ps = byOrder(dash.data('periods').data).reverse();
  if (sx.period) ps = ps.filter((p) => p.id === sx.period);
  ps.forEach((p, i) => {
    const det = mk('details', 'sx-box sx-wu');
    det.id = 'wu-' + p.id;
    if (i === 0) det.open = true;
    const sum = mk('summary');
    const n = mk('span', null, String(p.sessions));
    const meta = mk('span', 'sx-wu-meta');
    meta.append(n, Number(p.sessions) === 1 ? ' session, ' : ' sessions, ', p.length.toLowerCase());
    sum.append(mk('span', 'sx-wu-title', p.label), meta);
    det.append(sum);
    const body = mk('div', 'sx-wu-body');
    body.append(
      block('Work on next', [p.not_yet].concat(parts(p.hard)), 'bad'),
      block('What moved', parts(p.moved), 'ok'),
      block('What we did', parts(p.worked)),
      block('For José', parts(p.for_jose))
    );
    const msg = block('Message for José', p.message);
    msg.classList.add('sx-blk-msg');
    body.append(msg);
    det.append(body);
    el.append(det);
  });
});

dash.draw('vcat', (sel) => {
  const v = dash.data('vocab');
  const cats = v.status === 'ok' ? Array.from(new Set(v.data.map((r) => r.category))).sort() : [];
  sel.replaceChildren(new Option('All topics', ''), ...cats.map((c) => new Option(c, c)));
  sel.value = sx.vcat;
  sel.onchange = () => { sx.vcat = sel.value; dash.draw('vocab'); dash.draw('vocab-count'); };
});
function vocabRows() {
  const v = dash.data('vocab'), ws = dash.data('word_status');
  const mine = new Set((ws.status === 'ok' ? ws.data : []).filter((s) => s.learned === true).map((s) => s.id));
  let rows = (v.status === 'ok' ? v.data : []).map((r) => ({...r, mine: mine.has(r.id)})).sort((a, b) => (a.date < b.date ? 1 : -1));
  const all = rows.length;
  if (sx.period) rows = rows.filter((r) => r.period === sx.period);
  if (sx.vcat) rows = rows.filter((r) => r.category === sx.vcat);
  if (sx.vshow === 'mine') rows = rows.filter((r) => r.mine);
  if (sx.vshow === 'learning') rows = rows.filter((r) => !r.mine);
  const q = sx.q.trim().toLowerCase();
  if (q) rows = rows.filter((r) => (r.word + ' ' + r.meaning + ' ' + r.example).toLowerCase().includes(q));
  return {rows, all};
}
dash.draw('vocab-count', (el) => {
  if (!ready(el, ['vocab'], 'The vocabulary')) return;
  const {rows, all} = vocabRows();
  el.textContent = `showing ${rows.length} of ${all} words and phrases`;
});
dash.draw('vocab', (el) => {
  if (!ready(el, ['vocab'], 'The vocabulary')) return;
  el.replaceChildren();
  const {rows} = vocabRows();
  if (!rows.length) { el.append(mk('p', 'sx-count', 'No words match these filters.')); return; }
  rows.forEach((r) => {
    const card = mk('article', 'sx-box sx-word' + (r.mine ? ' sx-word-own' : ''));
    const topRow = mk('div', 'sx-word-top');
    topRow.append(mk('span', 'sx-word-w', r.word));
    const own = mk('label', 'sx-own');
    const cb = mk('input');
    cb.type = 'checkbox';
    cb.checked = r.mine;
    cb.setAttribute('aria-label', 'I use ' + r.word);
    const box = mk('span', 'sx-cbx');
    const sv = document.createElementNS(NS, 'svg');
    sv.setAttribute('viewBox', '0 0 30 30');
    const pth = document.createElementNS(NS, 'path');
    pth.setAttribute('d', 'M6 16 L12 23 L26 5');
    sv.append(pth);
    box.append(sv);
    cb.onchange = () => { card.classList.toggle('sx-word-own', cb.checked); saveDoc('data/progress/words/' + r.id, {learned: cb.checked, at: new Date().toISOString()}); };
    own.append(cb, box, 'I use it');
    topRow.append(own);
    const d = parseDay(r.date);
    const f = mk('div', 'sx-foot-row');
    f.append(mk('span', 'sx-chip', r.category), mk('span', 'sx-chip', d ? fmtDay(d) : r.date));
    card.append(topRow, mk('div', null, r.meaning), mk('div', 'sx-word-e', '“' + r.example + '”'), f);
    el.append(card);
  });
});

dash.draw('jose-table', (tb) => {
  tb.replaceChildren();
  const j = dash.data('jose'), st = dash.data('jose_status');
  if (j.status !== 'ok') return;
  const map = new Map((st.status === 'ok' ? st.data : []).map((s) => [s.id, s.status]));
  j.data.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).forEach((r) => {
    const tr = mk('tr');
    const d = parseDay(r.date);
    tr.append(mk('td', 'sx-muted', d ? fmtDay(d) : r.date), mk('td', 'sx-lvl', r.item), mk('td', 'sx-muted', r.note));
    const td = mk('td');
    const sel = mk('select', 'dash-select');
    sel.setAttribute('aria-label', 'Status of ' + r.item);
    JSTATUS.forEach(([v, l]) => sel.append(new Option(l, v)));
    sel.value = map.get(r.id) || 'pending';
    sel.onchange = () => { saveDoc('data/progress/jose/' + r.id, {status: sel.value, at: new Date().toISOString()}); };
    td.append(sel);
    tr.append(td);
    tb.append(tr);
  });
});

document.querySelectorAll('#sx-pkind').forEach((s) => s.addEventListener('change', () => { sx.pkind = s.value; dash.draw('phrases'); dash.draw('phrases-count'); }));
document.querySelectorAll('#sx-vshow').forEach((s) => s.addEventListener('change', () => { sx.vshow = s.value; dash.draw('vocab'); dash.draw('vocab-count'); }));
document.querySelectorAll('#sx-q').forEach((s) => s.addEventListener('input', () => { sx.q = s.value; dash.draw('vocab'); dash.draw('vocab-count'); }));

const reveal = document.querySelectorAll('.sx-reveal');
if (MOTION && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('sx-in'); io.unobserve(e.target); } }), {threshold: 0.06});
  reveal.forEach((s) => io.observe(s));
} else reveal.forEach((s) => s.classList.add('sx-in'));
window.addEventListener('beforeprint', () => {
  reveal.forEach((s) => s.classList.add('sx-in'));
  document.querySelectorAll('.sx-wu,.sx-fold').forEach((d) => { d.open = true; });
});
