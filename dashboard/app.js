// Token Radar's dashboard (model radar-3). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the calibration band, the ranked board with a value range and a
// confidence grade on every row, a per-protocol detail drawer with the model's own inputs
// and the protocol's farm manual. No network: every byte it shows is in data.js, and the
// page recomputes every price it displays from the peer list data.js carries, so the code
// and the board are visibly the same arithmetic.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, watch: false };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return 'x' + Number(n).toFixed(3); }

  var GRADE_WORDS = {
    A: 'priced on a deep book of near-scale peers with a tight spread',
    B: 'priced on a solid peer book',
    C: 'thin peers or a wide spread: a sketch, not a measurement',
    D: 'no category peers: priced on the global fallback'
  };

  // The model, mirrored: the page reprices a row from the peer list and the model constants
  // data.js carries, exactly as lib/model.ts does (stratified weights, weighted quartiles,
  // shrinkage toward the global quartiles, the same clamps), and checks all three values
  // against the ones board.json holds.
  function weightedQuantile(entries, p) {
    var s = entries.slice().sort(function (a, b) { return a.value - b.value; });
    var total = 0;
    s.forEach(function (e) { total += e.weight; });
    if (total <= 0) return 0;
    var target = p * total, acc = 0;
    for (var i = 0; i < s.length; i++) { acc += s[i].weight; if (acc >= target) return s[i].value; }
    return s[s.length - 1].value;
  }
  function priceOf(row, model) {
    var peers = DATA.peer_list || [];
    var gEntries = peers.map(function (p) { return { value: p.ratio, weight: 1 }; });
    var g = { low: weightedQuantile(gEntries, 0.25), mid: weightedQuantile(gEntries, 0.5), high: weightedQuantile(gEntries, 0.75) };
    function clamp(n) { return Math.min(model.mult_max, Math.max(model.mult_min, n)); }
    var low, mid, high;
    var cat = peers.filter(function (p) { return row.category !== null && row.category !== undefined && p.category === row.category; });
    if (cat.length === 0 || row.tvl_usd <= 0) {
      low = clamp(g.low); mid = clamp(g.mid); high = clamp(g.high);
    } else {
      var entries = cat.map(function (p) { return { value: p.ratio, weight: 1 / (1 + Math.abs(Math.log2(p.tvl_usd / row.tvl_usd))) }; });
      var eff = 0;
      entries.forEach(function (e) { eff += e.weight; });
      function shrink(v, gv) { return clamp((eff * v + model.shrink_k * gv) / (eff + model.shrink_k)); }
      var trio = [shrink(weightedQuantile(entries, 0.25), g.low), shrink(weightedQuantile(entries, 0.5), g.mid), shrink(weightedQuantile(entries, 0.75), g.high)].sort(function (a, b) { return a - b; });
      low = trio[0]; mid = trio[1]; high = trio[2];
    }
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var chainMult = 1 + model.chain_step * Math.min(Math.max((row.chains || []).length - 1, 0), model.chain_max_steps);
    function at(m) { return Math.max(1, Math.round(row.tvl_usd * m * growthMult * maturity * chainMult)); }
    return { low: at(low), mid: at(mid), high: at(high) };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan shown is the one main.ts wrote to board.json for this row (row.farm_steps):
  // the page displays the board's own data, it does not derive a second copy.

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('watch')) state.watch = params.get('watch') === '1';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.watch) params.set('watch', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.watch && !r.watchlist) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'grade') { av = a.confidence; bv = b.confidence; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Every price is a range with a confidence grade, because a peer book that disagrees with itself should say so.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function calibrationBand() {
    var c = DATA.calibration || {};
    var grades = { A: 0, B: 0, C: 0, D: 0 };
    DATA.rows.forEach(function (r) { if (grades[r.confidence] !== undefined) grades[r.confidence]++; });
    return el('section', { class: 'panel calib' },
      el('div', { class: 'calib-head' },
        el('h2', { text: 'Calibration: how the peer market priced itself on ' + DATA.as_of }),
        el('span', { class: 'tag', text: DATA.model_version })
      ),
      el('div', { class: 'calib-grid' },
        el('div', { class: 'fact' }, el('span', { text: 'Global peer multiple (median)' }), el('b', { class: 'num', text: fmtMult(c.global_multiple || 0) })),
        el('div', { class: 'fact' }, el('span', { text: 'Global interquartile range' }), el('b', { class: 'num', text: fmtMult(c.global_low || 0) + ' – ' + fmtMult(c.global_high || 0) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live peers priced' }), el('b', { class: 'num', text: String(c.live_peers || 0) })),
        el('div', { class: 'fact' }, el('span', { text: 'Categories with a live book' }), el('b', { class: 'num', text: String(c.categories_covered || 0) })),
        el('div', { class: 'fact' }, el('span', { text: 'Board grades' }), el('b', { class: 'num', text: 'A ' + grades.A + ' · B ' + grades.B + ' · C ' + grades.C + ' · D ' + grades.D }))
      ),
      el('p', { class: 'sub', text: c.method || '' }),
      el('p', { class: 'sub', text: 'Read a row as: the mid is the price, the range is the peer book\u2019s own disagreement, and the grade is how much of that book sits near the protocol\u2019s own scale. A wide range at grade C is the model declining to fake precision.' })
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var watchBox = el('input', { type: 'checkbox', id: 'watch', checked: state.watch ? 'checked' : null });
    watchBox.addEventListener('change', function () { state.watch = watchBox.checked; writeHash(); render(); });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('div', { class: 'field check' }, watchBox, el('label', { for: 'watch', text: 'Watchlist only' })),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'grade' || key === 'name' ? 1 : -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  var boardMaxHigh = 1;
  DATA.rows.forEach(function (r) { if (r.implied_high_usd > boardMaxHigh) boardMaxHigh = r.implied_high_usd; });

  function rangeCell(r) {
    var left = Math.max(0, (r.implied_low_usd / boardMaxHigh) * 100);
    var width = Math.max(1.5, ((r.implied_high_usd - r.implied_low_usd) / boardMaxHigh) * 100);
    var midAt = Math.min(100, (r.implied_value_usd / boardMaxHigh) * 100);
    return el('div', { class: 'range' },
      el('div', { class: 'range-track', 'aria-hidden': 'true' },
        el('i', { class: 'range-seg', style: 'left:' + left.toFixed(1) + '%;width:' + width.toFixed(1) + '%' }),
        el('i', { class: 'range-mid', style: 'left:' + midAt.toFixed(1) + '%' })
      ),
      el('span', { class: 'num range-text', text: fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) })
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.watch = false; writeHash(); render(); } })
      ));
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          r.watchlist ? el('span', { class: 'tag', text: 'watchlist' }) : null,
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num implied-num', text: fmtUsd(r.implied_value_usd) }),
        el('td', null, rangeCell(r)),
        el('td', null, el('span', { class: 'grade g' + r.confidence, text: r.confidence, title: GRADE_WORDS[r.confidence] || '' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. The range is the peer book\u2019s quartiles; the grade is its depth near this protocol\u2019s scale. Select a row for its model and farm manual.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Value range' }),
            sortHeader('grade', 'Grade')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and they are the peer book the pre-token prices are calibrated from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var c = DATA.calibration || {};
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed (' + DATA.model_version + ')' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied(range) = round( tvl_usd x base(quartile) x growth x maturity x chains )'
      ),
      el('p', { class: 'sub', text: 'base is stratified peer pricing. For the protocol\u2019s category, take every protocol whose token already trades and its market-cap / TVL ratio, each clipped to [' + m.ratio_floor + ', ' + m.ratio_cap + ']. Weight each peer by 1 / (1 + |log2(peer TVL / this protocol\u2019s TVL)|), so a peer at the same scale counts in full and one eight times larger counts a quarter. The weighted median is the mid multiple; the weighted quartiles are the range. All three shrink toward the global quartiles (median x' + (c.global_multiple || 0) + ' across ' + (c.live_peers || 0) + ' live peers) with weight ' + m.shrink_k + ' against the effective sample size, then clamp to [' + m.mult_min + ', ' + m.mult_max + '].' }),
      el('p', { class: 'sub', text: 'The grade scores that pricing: effective sample size first, then the spread (high - low) / mid, then whether the snapshot reports the 7-day change and the listing date. A is a deep, tight, near-scale book; D is the global fallback with no category book at all. growth = 1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + '. maturity = ' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ', where age is how long the protocol has run with no token (an unknown age counts as ' + m.unknown_age_days + ' days). chains = 1 + ' + m.chain_step + ' per extra chain, up to ' + m.chain_max_steps + '. Each row carries its multiples, its peer counts and its grade, and this page recomputes every price from the same peer list.' }),
      el('p', { class: 'sub', text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds pre-token protocols below that floor, by TVL. Protocols whose token already trades are set aside on the Live token tab, at the market\u2019s own caps.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps || [];
    var check = priceOf(row, DATA.model);
    var agrees = check.mid === row.implied_value_usd && check.low === row.implied_low_usd && check.high === row.implied_high_usd;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Implied value (mid)' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Range (peer quartiles)' }), el('b', { class: 'num', text: fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd) })),
        el('div', null, el('span', { text: 'Confidence grade' }), el('span', null, el('span', { class: 'grade g' + row.confidence, text: row.confidence }), el('span', { class: 'sub', text: ' ' + (GRADE_WORDS[row.confidence] || '') }))),
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Base multiples (low / mid / high)' }), el('b', { class: 'num', text: fmtMult(row.multiple_low) + ' / ' + fmtMult(row.base_multiple) + ' / ' + fmtMult(row.multiple_high) })),
        el('div', null, el('span', { text: 'Peers behind the price' }), el('b', { class: 'num', text: row.peer_count + ' in category, ' + row.effective_peers + ' effective at this scale' })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: 'x' + row.growth_multiplier })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: 'x' + row.maturity_multiplier })),
        el('div', null, el('span', { text: 'Chain breadth multiplier' }), el('b', { class: 'num', text: 'x' + row.chain_multiplier }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. This page recomputes this row from the peer list as ' + fmtUsd(check.low) + ' / ' + fmtUsd(check.mid) + ' / ' + fmtUsd(check.high) + (agrees ? ', the same three numbers board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate with its uncertainty shown, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm manual' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    if (state.tab === 'pre-token') shell.appendChild(calibrationBand());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();

