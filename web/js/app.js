{
  const C = window.Core, $ = id => document.getElementById(id);
  const later = (f, ms) => setTimeout(f, ms);
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('geotrivia.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('geotrivia.' + k, JSON.stringify(v)); } catch { /* private mode: play on without saving */ } },
  };
  const buzz = kind => { try { window.webkit?.messageHandlers?.haptic?.postMessage(kind); } catch { /* not in the iOS app */ } };

  const DEFAULTS = { mode: 'fill', clue: 'name', answer: 'type', region: 'World', tiny: 'yes', length: 'all', timer: 'stopwatch',
    category: 'mixed', level: '1', count: '10', limit: '0' };
  const set = { ...DEFAULTS, ...store.get('settings', {}) };
  const CHOICES = {
    mode: { fill: ['Fill in the blanks', 'Tap a country, then name it'], find: ['Find the country', 'Read the clue, then tap it'] },
    answer: { type: ['Type it'], choose: ['Pick from four'] },
    clue: { name: ['Name'], capital: ['Capital'], flag: ['Flag'] },
    region: Object.fromEntries(C.REGIONS.map(r => [r, [r]])),
    tiny: { yes: ['Include'], no: ['Leave out'] },
    length: { all: ['All'], 25: ['25'], 10: ['10'] },
    timer: { stopwatch: ['Stopwatch', 'Beat your best'], countdown: ['Countdown', 'Finish in time'], off: ['Off', 'Just explore'] },
    category: Object.fromEntries(Object.entries(C.CATEGORIES).map(([k, v]) => [k, [v]])),
    level: { 1: ['Easy'], 2: ['Medium'], 3: ['Hard'] },
    count: { 10: ['10'], 20: ['20'] },
    limit: { 0: ['No limit'], 15: ['15 seconds'], 8: ['8 seconds'] },
  };
  for (const k in CHOICES) if (!CHOICES[k][set[k]]) set[k] = DEFAULTS[k]; // ignore stale saved values

  const flagStyle = id => { const i = C.COUNTRIES.findIndex(c => c.id === id), rows = Math.ceil(C.COUNTRIES.length / 15);
    return `background-position:${(i % 15) / 14 * 100}% ${Math.floor(i / 15) / (rows - 1) * 100}%`; };
  const flag = (id, alt = '') => `<span class="flag" style="${flagStyle(id)}" ${alt ? `role="img" aria-label="${alt}"` : 'aria-hidden="true"'}></span>`;
  const radios = (key, legend, w = 96) => `<fieldset><legend>${legend}</legend><div class="opts" style="--w:${w}px">${Object.entries(CHOICES[key]).map(([v, [t, sub]]) =>
    `<label><input type="radio" name="${key}" id="${key}-${v.replace(' ', '-')}" value="${v}" ${set[key] === v ? 'checked' : ''}><span><b>${t}${sub ? `<small>${sub}</small>` : ''}</b></span></label>`).join('')}</div></fieldset>`;

  // ---- Records ----
  const mapKey = s => ['map', s.mode, s.mode === 'fill' ? s.answer : s.clue, s.region, s.tiny, s.length].join('|');
  const quizKey = s => ['quiz', s.category, s.level, s.count, s.limit].join('|');
  const better = (a, b) => (b.score ?? 0) - (a.score ?? 0) || a.ms - b.ms;
  function record(key, entry) { // returns the finishing place (0 is a new best) and the previous best
    const all = store.get('records', {}), rows = all[key] || [], before = rows[0];
    rows.push(entry); rows.sort(better);
    const place = rows.indexOf(entry);
    all[key] = rows.slice(0, 5); store.set('records', all);
    return { place, before };
  }
  const best = key => store.get('records', {})[key]?.[0];
  const describe = key => {
    const p = key.split('|');
    if (p[0] === 'quiz') return [C.CATEGORIES[p[1]], [CHOICES.level[p[2]][0], p[3] + ' questions', p[4] !== '0' && p[4] + ' s each'].filter(Boolean).join(', ')];
    return [p[3], [p[1] === 'fill' ? (p[2] === 'type' ? 'Fill in the blanks, typed' : 'Fill in the blanks, pick from four') : 'Find by ' + p[2], p[5] === 'all' ? 'all countries' : p[5] + ' countries', p[4] === 'no' && 'no tiny ones'].filter(Boolean).join(', ')];
  };

  // ---- Home ----
  const preview = new MapView($('preview'), { still: true });
  let previewing = '', tab = 'map';
  function drawPreview(region) {
    if (previewing === region) return;
    previewing = region; preview.load(region);
    for (const id of preview.items.keys()) preview.set(id, 'k' + C.byId[id].colour, C.byId[id].name);
  }
  $('flagwall').innerHTML = C.shuffle(C.COUNTRIES).slice(0, 90).map(c => flag(c.id)).join('');

  function home(next) {
    tab = next || tab;
    stopClock();
    $('home').hidden = false; $('game').hidden = $('quiz').hidden = $('cover').hidden = true;
    for (const t of ['map', 'trivia', 'records']) t === tab ? $('tab-' + t).setAttribute('aria-current', 'page') : $('tab-' + t).removeAttribute('aria-current');
    $('flagwall').hidden = tab !== 'trivia'; $('preview').hidden = tab === 'trivia';
    if (tab !== 'trivia') drawPreview(tab === 'map' ? set.region : 'World');
    panel(); $('panel').scrollTop = 0;
  }
  function panel() {
    const p = $('panel');
    if (tab === 'map') {
      const n = roundSize();
      const b = set.timer === 'stopwatch' && best(mapKey(set));
      p.innerHTML = `<h2>Map challenge</h2>${radios('mode', 'Game', 150)}
        ${set.mode === 'fill' ? radios('answer', 'How you answer', 130) : radios('clue', 'Clue')}
        ${radios('region', 'Where', 130)}${radios('length', 'How many countries')}${radios('tiny', 'Tiny countries, such as Malta and Tuvalu', 130)}${radios('timer', 'Timer', 105)}
        <div class="start"><div>${b ? `Best time<b>${C.clock(b.ms, true)}</b>` : `<b>${n}</b>${n === 1 ? 'country' : 'countries'} to place`}</div><button class="go" id="play">Start</button></div>`;
      $('play').onclick = () => startMap();
    } else if (tab === 'trivia') {
      const b = best(quizKey(set));
      p.innerHTML = `<h2>Trivia</h2>${radios('category', 'Category', 130)}${radios('level', 'Difficulty')}${radios('count', 'Questions')}${radios('limit', 'Time per question', 100)}
        <div class="start"><div>${b ? `Best score<b>${b.score} of ${set.count}</b>` : 'No score yet<br>for this quiz'}</div><button class="go" id="play">Start</button></div>`;
      $('play').onclick = startQuiz;
    } else {
      const all = store.get('records', {}), keys = Object.keys(all).filter(k => all[k].length);
      const rows = kind => { const ks = keys.filter(k => k.startsWith(kind)); return ks.length ? `<ul class="recs">${ks.sort().map(k => { const [a, b] = describe(k), r = all[k][0];
        return `<li><div>${a}<small>${b}<br>${new Date(r.at).toLocaleDateString()}${kind === 'map' ? `, ${r.misses} ${r.misses === 1 ? 'miss' : 'misses'}` : `, in ${C.clock(r.ms)}`}</small></div><b>${kind === 'map' ? C.clock(r.ms, true) : r.score + ' of ' + k.split('|')[3]}</b></li>`; }).join('')}</ul>` : ''; };
      p.innerHTML = `<h2>My bests</h2>${keys.length ? '' : '<p>Finish a map challenge with the stopwatch on, or any trivia round, and your best result for each setup is kept here on this device.</p>'}
        ${rows('map') && '<h3>Map times</h3>' + rows('map')}${rows('quiz') && '<h3>Trivia scores</h3>' + rows('quiz')}
        ${keys.length ? '<p style="margin-top:20px"><button class="second" id="wipe">Erase all results</button></p>' : ''}`;
      if ($('wipe')) $('wipe').onclick = e => { if (e.target.dataset.sure) { store.set('records', {}); panel(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to erase for good'; } };
    }
  }
  $('panel').addEventListener('change', e => {
    if (!(e.target.name in CHOICES)) return;
    set[e.target.name] = e.target.value; store.set('settings', set);
    const id = e.target.id, y = $('panel').scrollTop;
    if (tab === 'map') drawPreview(set.region);
    panel(); $('panel').scrollTop = y; $(id)?.focus({ preventScroll: true });
  });
  addEventListener('hashchange', () => { const t = location.hash.slice(1); if (['map', 'trivia', 'records'].includes(t) && $('home').hidden === false) home(t); });

  // ---- Clock: counts only while running; penalties are added to it ----
  const time = { ms: 0, from: 0, tick: 0 };
  const now = () => time.ms + (time.from ? performance.now() - time.from : 0);
  function runClock(onTick) { time.onTick = onTick || time.onTick; if (time.from) return; time.from = performance.now(); time.tick = setInterval(() => time.onTick(), 100); time.onTick(); }
  function stopClock() { time.ms = now(); time.from = 0; clearInterval(time.tick); }
  function resetClock() { stopClock(); time.ms = 0; }

  // ---- Map challenge ----
  const PENALTY = { miss: 5000, show: 15000 }, TRIES = 3;
  let board, G = null, toastTimer;
  const roundSize = () => { const n = C.pool(set.region, set.tiny === 'yes').length; return set.length === 'all' ? n : Math.min(n, +set.length); };
  function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = later(() => $('toast').classList.remove('on'), 1900); }

  function startMap(only) {
    const pool = C.pool(set.region, set.tiny === 'yes');
    const ids = only || C.shuffle(pool).slice(0, roundSize()).map(c => c.id);
    G = { ...set, practice: !!only, ids, left: ids.slice(), done: 0, misses: 0, shown: 0, firstTry: 0, tries: {}, trouble: new Set(), sel: null, over: false };
    if (only) G.timer = 'off';
    G.limit = ids.length * (G.mode === 'fill' && G.answer === 'type' ? 10000 : 6500) + 10000;
    $('home').hidden = $('cover').hidden = $('quiz').hidden = true; $('game').hidden = false;
    board ??= new MapView($('board'), { onTap: tap });
    board.load(G.region);
    const live = new Set(ids);
    // In "find" every country stays tappable; in "fill" only this round's countries are blank.
    for (const id of board.items.keys()) board.set(id, G.mode === 'find' || live.has(id) ? '' : 'off');
    resetClock(); ask(); progress(); runClock(mapTick);
  }
  function mapTick() {
    if (!G || G.over) return;
    const el = $('clock'), t = now();
    if (G.timer === 'off') { el.textContent = ''; return; }
    if (G.timer === 'countdown') {
      const left = Math.max(0, G.limit - t);
      el.textContent = C.clock(left + 900); el.classList.toggle('low', left < 10000);
      if (!left) finish(false);
    } else { el.textContent = C.clock(t, true); el.classList.remove('low'); }
  }
  function progress() {
    $('count').textContent = `${G.done} of ${G.ids.length}`;
    $('bar').firstChild.style.width = G.done / G.ids.length * 100 + '%';
  }
  function penalty(ms) { if (G.timer === 'off') return ''; time.ms += ms; G.lost = (G.lost || 0) + ms; $('clock').classList.add('hit'); later(() => $('clock').classList.remove('hit'), 500); mapTick(); return ` +${ms / 1000} s`; }

  function ask() {
    const box = $('ask');
    if (G.mode === 'find') {
      const c = C.byId[G.left[0]];
      const clue = G.clue === 'flag' ? `${flag(c.id, 'Flag').replace('class="flag" style="', 'class="flag" style="width:84px;flex:none;')}<h2><small>Find the country with this flag</small></h2>`
        : `<h2><small>${G.clue === 'capital' ? 'Find the country whose capital is' : 'Find'}</small>${G.clue === 'capital' ? c.capital : c.name}</h2>`;
      box.innerHTML = `<div class="what">${clue}</div><div class="acts"><button class="second" id="skip">Skip</button><button class="second" id="show">Show me</button></div>`;
      $('skip').disabled = G.left.length < 2;
      $('skip').onclick = () => { G.left.push(G.left.shift()); ask(); };
      $('show').onclick = () => reveal(c.id);
      return;
    }
    if (!G.sel) {
      box.innerHTML = `<div class="what"><h2><small>Fill in the blanks</small>Tap any blank country</h2></div><div class="acts"><button class="second" id="next">Pick one for me</button></div>`;
      $('next').onclick = nearest; return;
    }
    const c = C.byId[G.sel];
    if (G.answer === 'type') {
      box.innerHTML = `<form id="type" autocomplete="off"><input id="guess" aria-label="Name of the highlighted country" placeholder="Which country is this?" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="go"><button class="dark">Check</button></form>
        <div class="acts"><button class="second" id="next">Another</button><button class="second" id="show">Show me</button></div>`;
      $('type').onsubmit = e => {
        e.preventDefault(); const said = $('guess').value; if (!said.trim()) return;
        const id = C.matchName(said);
        if (id === c.id) return right(c.id);
        if (!id) { toast('Not a country name I know. Check the spelling.'); return; } // a typo costs nothing
        if (wrong(c.id, `Not ${C.the(C.byId[id])}.`)) { $('type').classList.add('no'); $('guess').select(); }
      };
      $('guess').focus({ preventScroll: true });
    } else {
      const inRound = new Set(C.pool(G.region, G.tiny === 'yes').map(x => x.id));
      const opts = G.opts?.id === c.id ? G.opts.list : C.shuffle([c, ...C.distract(c, 3, 3, x => inRound.has(x.id))]);
      G.opts = { id: c.id, list: opts };
      box.innerHTML = `<div class="what"><h2>Which country is this?</h2></div><div class="acts"><button class="second" id="next">Another</button><button class="second" id="show">Show me</button></div>
        <div class="pickrow">${opts.map(o => `<button data-id="${o.id}">${o.name}</button>`).join('')}</div>`;
      box.querySelector('.pickrow').onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.id === c.id) right(c.id); else { b.disabled = true; wrong(c.id, `Not ${C.the(C.byId[b.dataset.id])}.`); }
      };
    }
    $('next').onclick = nearest; $('next').disabled = G.left.length < 2;
    $('show').onclick = () => reveal(c.id);
  }
  function select(id) {
    if (G.sel && G.left.includes(G.sel)) board.set(G.sel, '');
    G.sel = id; if (id) board.set(id, 'pick');
    ask(); if (id) requestAnimationFrame(() => board.show(id));
  }
  function nearest() { // closest blank country to the current one, or to the middle of the view
    const o = G.sel && board.items.get(G.sel), x = o ? o.x : (board.w / 2 - board.x) / board.k, y = o ? o.y : (board.h / 2 - board.y) / board.k;
    G.seen ??= new Set(); if (G.sel) G.seen.add(G.sel);
    let can = G.left.filter(i => i !== G.sel && !G.seen.has(i));
    if (!can.length) { G.seen.clear(); can = G.left.filter(i => i !== G.sel); }
    const d = i => { const p = board.items.get(i); return Math.hypot(p.x - x, p.y - y); };
    can.sort((a, b) => d(a) - d(b)); if (can[0]) { select(can[0]); later(() => { const p = board.items.get(can[0]); if (Math.max(p.w, p.h) * board.k < 12) board.show(can[0], true); }, 60); }
  }
  function tap(id) {
    if (!G || G.over || !id) return;
    if (G.mode === 'fill') { if (G.left.includes(id)) select(id); else if (!G.ids.includes(id)) toast('Not part of this round'); return; }
    const want = G.left[0];
    if (id === want) return right(id);
    if (!G.left.includes(id) && G.ids.includes(id)) return toast(`${C.byId[id].name} is already done`);
    board.flash(id, 'bad', 700);
    wrong(want, `That’s ${C.the(C.byId[id])}.`);
  }
  function settle(id, cls) {
    G.left = G.left.filter(i => i !== id); G.done++;
    board.set(id, cls, C.byId[id].name); progress();
    if (G.sel === id) G.sel = null; G.opts = null;
    if (!G.left.length) return finish(true);
    ask();
  }
  function right(id) { if (!G.tries[id]) G.firstTry++; buzz('right'); toast(C.byId[id].name); settle(id, 'k' + C.byId[id].colour); }
  function wrong(id, text) { // true while the player may try again
    G.tries[id] = (G.tries[id] || 0) + 1; G.misses++; G.trouble.add(id); buzz('wrong');
    const cost = penalty(PENALTY.miss);
    if (G.over) return false;
    toast(text + cost);
    if (G.tries[id] >= TRIES) { reveal(id, true); return false; }
    return true;
  }
  function reveal(id, free) { // after three misses the answer is shown without a further penalty
    G.tries[id] = TRIES; G.trouble.add(id); G.shown++;
    const cost = free ? '' : penalty(PENALTY.show);
    if (G.over) return;
    board.show(id, true); toast(`${C.byId[id].name} is here.${cost}`);
    settle(id, 'shown'); if (!G.over) board.flash(id, 'hint', 2500);
  }
  function finish(complete) {
    G.over = true; stopClock(); $('ask').innerHTML = ''; $('ask').style.display = 'none'; $('zoom').hidden = true;
    const ms = Math.round(now()), timed = G.timer === 'stopwatch';
    if (timed) $('clock').textContent = C.clock(ms, true);
    if (!complete) for (const id of G.left) { G.trouble.add(id); board.set(id, 'shown', C.byId[id].name); }
    board.fit();
    const r = timed && record(mapKey(G), { ms, misses: G.misses, at: Date.now() });
    const missed = [...G.trouble].map(i => C.byId[i].name);
    const title = !complete ? 'Out of time' : G.region === 'World' ? 'Map complete' : `${G.region} complete`;
    over(`<h2>${title}</h2>
      <p class="big">${timed ? C.clock(ms, true) : `${complete ? G.firstTry : G.done} of ${G.ids.length}`}</p>
      ${timed ? (r.place === 0 ? `<p class="new">${r.before ? `New best, ${C.clock(r.before.ms - ms, true)} faster` : 'First time on the board'}</p>` : `<p>Your best is ${C.clock(r.before.ms, true)}.</p>`) : complete ? '<p>Right first time</p>' : '<p>Placed before the clock ran out</p>'}
      ${timed ? `<p>${G.firstTry} of ${G.ids.length} right first time. Penalties added ${C.clock(G.lost || 0)} to the clock.</p>` : ''}
      ${missed.length ? `<p style="margin-top:14px"><b>Worth another look</b></p><ul class="miss names">${missed.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
      <div class="acts"><button class="go" id="again">Play again</button>${missed.length ? `<button class="second" id="drill">Practise ${missed.length === 1 ? 'this one' : `these ${missed.length}`}</button>` : ''}<button class="second" id="out">Change setup</button></div>`, true);
    $('again').onclick = () => { clean(); startMap(G.practice ? G.ids : undefined); };
    if ($('drill')) $('drill').onclick = () => { clean(); startMap(C.shuffle([...G.trouble])); };
    $('out').onclick = () => { clean(); home('map'); };
  }
  function clean() { $('ask').style.display = ''; $('zoom').hidden = false; $('cover').hidden = true; }
  function over(html, see) { const c = $('cover'); c.className = see ? 'over' : ''; c.innerHTML = `<div class="box">${html}</div>`; c.hidden = false; c.querySelector('button')?.focus({ preventScroll: true }); }

  $('zin').onclick = () => board.zoom(1.7); $('zout').onclick = () => board.zoom(1 / 1.7); $('zfit').onclick = () => board.fit();

  // ---- Pause: hides the board, so it can't be used to study the map ----
  let paused = false;
  function pause() {
    const playing = (!$('game').hidden && G && !G.over) || (!$('quiz').hidden && Q && !Q.over && !Q.answered);
    if (paused || !playing) return;
    paused = true; stopClock();
    over(`<h2>Paused</h2><p>The clock has stopped.</p><div class="acts"><button class="go" id="resume">Resume</button><button class="second" id="quit">Quit this round</button></div>`);
    $('resume').onclick = () => { paused = false; $('cover').hidden = true; runClock(); };
    $('quit').onclick = () => { paused = false; home(); };
  }
  $('pause').onclick = pause;
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // ---- Trivia ----
  let Q = null;
  function startQuiz() {
    Q = { ...set, list: C.makeQuiz(set.category, +set.level, +set.count), i: 0, score: 0, wrong: [], over: false };
    $('home').hidden = $('cover').hidden = $('game').hidden = true; $('quiz').hidden = false;
    resetClock(); showQuestion();
  }
  function outline(id) {
    const region = id === 'RUS' ? 'World' : C.byId[id].region;
    return `<svg class="outline" role="img" aria-label="Outline of a country"><path d="${window.GEO_MAPS[region].items.find(i => i[0] === id)[1]}"/></svg>`;
  }
  function showQuestion() {
    const q = Q.list[Q.i]; Q.answered = false; Q.began = now();
    $('quiz').innerHTML = `<div id="hud"><button class="plain" id="qpause">Pause</button><div>Question ${Q.i + 1} of ${Q.list.length}</div><div id="clock"></div><div id="bar"><i></i></div></div>
      <div class="sheet">${q.flag ? flag(q.flag, 'Flag to identify') : ''}${q.shape ? outline(q.shape) : ''}<h2>${q.text}</h2>
      <div class="answers ${q.flagOptions ? 'flags' : ''}">${q.options.map((o, i) => `<button data-i="${i}">${q.flagOptions ? flag(o, 'Flag ' + (i + 1)) : o}</button>`).join('')}</div>
      <div class="after" role="status"></div></div>`;
    const el = $('quiz'), svg = el.querySelector('.outline');
    if (svg) { const b = svg.firstChild.getBBox(), p = Math.max(b.width, b.height) * 0.03; svg.setAttribute('viewBox', `${b.x - p} ${b.y - p} ${b.width + 2 * p} ${b.height + 2 * p}`); }
    el.querySelector('#qpause').onclick = pause;
    el.querySelector('.answers').onclick = e => { const b = e.target.closest('button'); if (b) answer(+b.dataset.i); };
    const clock = el.querySelector('#clock'), bar = el.querySelector('#bar i');
    bar.style.width = Q.i / Q.list.length * 100 + '%';
    runClock(() => {
      if (Q.limit === '0') { clock.textContent = C.clock(now()); return; }
      const left = Math.max(0, Q.limit * 1000 - (now() - Q.began));
      clock.textContent = Math.ceil(left / 1000); clock.classList.toggle('low', left < 4000);
      if (!left && !Q.answered) answer(-1);
    });
  }
  function answer(i) {
    if (Q.answered || paused) return;
    Q.answered = true; stopClock();
    const q = Q.list[Q.i], good = q.options[i] === q.answer, el = $('quiz');
    el.querySelectorAll('.answers button').forEach((b, n) => {
      b.disabled = true;
      if (q.options[n] === q.answer) { b.classList.add('right'); b.insertAdjacentHTML('beforeend', '<i>Correct</i>'); }
      else if (n === i) { b.classList.add('wrong'); b.insertAdjacentHTML('beforeend', '<i>Your answer</i>'); }
    });
    buzz(good ? 'right' : 'wrong');
    if (good) Q.score++; else Q.wrong.push(q);
    el.querySelector('#qpause').disabled = true;
    const last = Q.i === Q.list.length - 1;
    el.querySelector('.after').innerHTML = `${i < 0 ? '<p>Out of time.</p>' : ''}${q.note ? `<p>${q.note}</p>` : ''}<button class="go" id="onward">${last ? 'See results' : 'Next question'}</button>`;
    const go = el.querySelector('#onward'); go.onclick = () => { if (last) quizOver(); else { Q.i++; showQuestion(); } };
    go.focus({ preventScroll: true }); go.scrollIntoView({ block: 'nearest' });
  }
  function quizOver() {
    Q.over = true; const ms = Math.round(now()), n = Q.list.length;
    const r = record(quizKey(Q), { score: Q.score, ms, at: Date.now() });
    over(`<h2>${C.CATEGORIES[Q.category]}, ${CHOICES.level[Q.level][0].toLowerCase()}</h2><p class="big">${Q.score} of ${n}</p>
      ${r.place === 0 ? '<p class="new">New best</p>' : `<p>Your best is ${r.before.score} of ${n} in ${C.clock(r.before.ms)}.</p>`}<p>Answered in ${C.clock(ms)}.</p>
      ${Q.wrong.length ? `<p style="margin-top:14px"><b>What you missed</b></p><ul class="miss">${Q.wrong.map(q => `<li>${q.flag || q.flagOptions ? flag(q.flag || q.answer) : ''}<span>${q.shape ? 'Outline of a country' : q.text} <b>${q.flagOptions ? '' : q.answer}</b></span></li>`).join('')}</ul>` : ''}
      <div class="acts"><button class="go" id="again">New questions</button><button class="second" id="out">Change setup</button></div>`);
    $('again').onclick = startQuiz; $('out').onclick = () => home('trivia');
  }
  addEventListener('keydown', e => {
    if (e.key === 'Escape') return pause();
    if (!$('quiz').hidden && Q && !Q.answered && /^[1-4]$/.test(e.key)) answer(e.key - 1);
  });

  const t = location.hash.slice(1);
  home(['map', 'trivia', 'records'].includes(t) ? t : 'map');
}
