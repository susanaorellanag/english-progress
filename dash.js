// Small stand-in for the claude.ai dashboard runtime, so the page runs as a static site.
// Data comes from data/*.json; ticks and statuses are saved in this browser (localStorage).
(function () {
  const FILES = ['sessions', 'levels', 'periods', 'phrases', 'rules', 'vocab', 'jose'];
  const STORE = {jose_status: 'data/progress/jose', word_status: 'data/progress/words'};
  const LS_KEY = 'english-progress:';
  const sources = {};
  const calcs = {};
  const calcCache = {};
  const draws = {};
  let loaded = false;

  function readStore(path) {
    const rows = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(LS_KEY + path + '/')) {
        try { rows.push({id: k.slice((LS_KEY + path + '/').length), ...JSON.parse(localStorage.getItem(k))}); } catch (e) { /* skip */ }
      }
    }
    return rows;
  }

  function data(id) {
    if (calcs[id]) {
      if (!loaded) return {status: 'loading', data: null};
      if (!(id in calcCache)) {
        try {
          const ins = calcs[id].inputs.map((i) => data(i).data);
          calcCache[id] = calcs[id].fn(...ins);
        } catch (e) { console.error(e); return {status: 'error', data: null, message: String(e)}; }
      }
      return {status: 'ok', data: calcCache[id]};
    }
    if (STORE[id]) return loaded ? {status: 'ok', data: readStore(STORE[id])} : {status: 'loading', data: []};
    if (!loaded) return {status: 'loading', data: []};
    if (!sources[id]) return {status: 'missing', data: []};
    return {status: 'ok', data: sources[id]};
  }

  function render(name) {
    const fn = draws[name];
    if (!fn) return;
    document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
      try { fn(el); } catch (e) { console.error('draw ' + name, e); }
    });
  }
  function renderAll() { Object.keys(draws).forEach(render); }

  window.dash = {
    data,
    calc(id, def) { calcs[id] = def; },
    loader() {},
    draw(name, fn) { if (fn) { draws[name] = fn; if (loaded) render(name); else render(name); } else render(name); },
    onData(fn) { fn(); },
    colors: [],
    params() { return {}; }, setParams() {}, resetParams() {}, refresh() {}, setLink() {}
  };

  window.claude = {
    async use(name) {
      if (name !== 'db') throw new Error('not available');
      return {
        doc(path) {
          return {
            async set(row) {
              localStorage.setItem(LS_KEY + path, JSON.stringify(row));
              Object.keys(calcCache).forEach((k) => delete calcCache[k]);
              ['k-owned', 'k-words'].forEach(render);
            }
          };
        }
      };
    }
  };

  Promise.all(FILES.map((f) => fetch('data/' + f + '.json').then((r) => r.json()).then((rows) => { sources[f] = rows; })))
    .then(() => { loaded = true; renderAll(); })
    .catch((e) => { console.error(e); loaded = true; renderAll(); });

  let w = window.innerWidth, t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { if (window.innerWidth !== w) { w = window.innerWidth; renderAll(); } }, 200);
  });
})();
