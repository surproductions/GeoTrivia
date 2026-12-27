// Pure game logic: no DOM, so it can be tested in Node.
(function (root, factory) {
  const api = factory(root.GEO_COUNTRIES, root.GEO_QUESTIONS);
  root.Core = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window === 'object' ? window : globalThis, function (COUNTRIES, WRITTEN) {
  const byId = Object.fromEntries(COUNTRIES.map(c => [c.id, c]));
  const list = s => s.split(' ');

  const REGIONS = ['World', 'Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
  // Countries that are only a dot on the map; players can leave them out.
  const TINY = new Set(list('AND ATG BHR BRB COM CPV DMA FSM GRD KIR KNA LCA LIE MCO MDV MHL MLT MUS NRU PLW SGP SMR STP SYC TON TUV VAT VCT WSM'));

  function shuffle(a, rnd = Math.random) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const pick = a => a[Math.floor(Math.random() * a.length)];

  const pool = (region, tiny) => COUNTRIES.filter(c => (region === 'World' || c.region === region) && (tiny || !TINY.has(c.id)));

  // ---- Typed answers ----
  const ALIAS = {
    USA: 'usa|us|america|united states of america', GBR: 'uk|great britain|britain', ARE: 'uae|emirates', COD: 'drc|democratic republic of the congo|democratic republic of congo|congo kinshasa|dr of congo',
    COG: 'congo|congo brazzaville|republic of congo|congo republic', CAF: 'car', CIV: 'cote divoire', TUR: 'turkey|turkiye', CZE: 'czech republic', SWZ: 'swaziland', MMR: 'burma', MKD: 'macedonia', TLS: 'east timor',
    CPV: 'cabo verde', VAT: 'vatican|holy see', PSE: 'state of palestine|west bank', BIH: 'bosnia|bosnia herzegovina', KNA: 'st kitts|saint kitts', VCT: 'st vincent|saint vincent', ATG: 'antigua', TTO: 'trinidad',
    STP: 'sao tome', PNG: 'png', NLD: 'holland', FSM: 'federated states of micronesia', KOR: 'korea south|republic of korea', PRK: 'korea north|dprk', RUS: 'russian federation', SAU: 'ksa', NZL: 'nz', BHS: 'the bahamas', GMB: 'the gambia', LKA: 'ceylon', CHN: 'prc',
  };
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’.]/g, '')
    .replace(/[^a-z]+/g, ' ').trim().replace(/^the /, '').replace(/^st /, 'saint ').replace(/ and the /g, ' and ');
  const NAMES = new Map();
  for (const c of COUNTRIES) for (const n of [c.name, ...(ALIAS[c.id] || '').split('|')]) if (n) NAMES.set(norm(n), c.id);

  function distance(a, b) { // Levenshtein, counting a swapped pair of letters as one slip
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  // The country a typed name refers to, allowing small typos, or null. A tie between two countries is no match.
  function matchName(text) {
    const t = norm(text);
    if (!t) return null;
    if (NAMES.has(t)) return NAMES.get(t);
    const best = {};
    for (const [n, id] of NAMES) {
      const allow = n.length >= 9 ? 2 : n.length >= 5 ? 1 : 0;
      const d = distance(t, n);
      if (d <= allow && !(best[id] <= d)) best[id] = d;
    }
    const ranked = Object.entries(best).sort((a, b) => a[1] - b[1]);
    if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) return null;
    return ranked[0][0];
  }

  // ---- Distractors and difficulty ----
  const EASY = new Set(list('USA CAN MEX BRA ARG CHL COL PER CUB JAM GBR IRL FRA DEU ESP PRT ITA GRC NLD BEL CHE AUT SWE NOR DNK FIN ISL POL UKR RUS TUR EGY MAR ZAF NGA KEN ETH SAU ARE ISR IRN IRQ IND PAK CHN JPN KOR PRK THA VNM IDN PHL SGP AUS NZL MDG HUN CZE'));
  const HARD = new Set(list('ATG BRB BDI BEN BFA BTN BRN CAF COM CPV DJI DMA ERI FSM GAB GIN GMB GNB GNQ GRD KGZ KIR KNA LCA LSO MHL MRT MUS MWI NRU PLW SLB STP SUR SWZ SYC TCD TGO TJK TKM TLS TON TUV UZB VCT VUT WSM GUY SLE LBR LIE SMR AND MDA MNE BLZ SLV COG NER RWA'));
  const tier = c => EASY.has(c.id) ? 1 : HARD.has(c.id) ? 3 : 2;
  const ofLevel = (level, ok = () => true) => {
    const at = COUNTRIES.filter(c => ok(c) && tier(c) === level);
    return at.length >= 8 ? at : COUNTRIES.filter(c => ok(c) && Math.abs(tier(c) - level) <= 1);
  };
  // Harder levels draw wrong answers from closer to home.
  function distract(c, level, n, ok = () => true) {
    const near = level === 1 ? x => tier(x) < 3 : level === 2 ? x => x.region === c.region : x => x.sub === c.sub;
    const good = shuffle(COUNTRIES.filter(x => x.id !== c.id && ok(x)));
    const first = good.filter(near), second = good.filter(x => !near(x) && x.region === c.region), rest = good.filter(x => !near(x) && x.region !== c.region);
    return [...first, ...second, ...rest].slice(0, n);
  }
  const q = (key, text, answer, wrong, extra = {}) => ({ key, text, answer, options: shuffle([answer, ...wrong]), ...extra });
  const names = a => a.map(c => c.name);
  const the = c => /^(United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Seychelles|Comoros|Solomon|Marshall|Central African|Czech|Dominican|Republic|DR Congo)/.test(c.name) ? 'the ' + c.name : c.name;

  // Capitals that are disputed, recently changed, split between cities, or given away by the country's name.
  const NO_CAPITAL = new Set(list('ZAF ISR PSE GNQ NRU LKA'));
  const capitalOk = c => !NO_CAPITAL.has(c.id) && !norm(c.capital).includes(norm(c.name)) && !norm(c.name).includes(norm(c.capital));

  // Each currency word belongs to exactly one country in this table; wrong answers come only from the table.
  const MONEY = { JPN: 'yen', IND: 'Indian rupee', CHN: 'yuan (renminbi)', RUS: 'rouble', GBR: 'pound sterling', ZAF: 'rand', KOR: 'won', BRA: 'real', ISR: 'new shekel', THA: 'baht', TUR: 'lira', CHE: 'Swiss franc', DEU: 'euro', AUS: 'Australian dollar', MEX: 'Mexican peso',
    POL: 'złoty', HUN: 'forint', CZE: 'koruna', VNM: 'dong', IDN: 'rupiah', MYS: 'ringgit', UKR: 'hryvnia', NGA: 'naira', PER: 'sol', KEN: 'Kenyan shilling', SAU: 'riyal', KWT: 'dinar', SWE: 'krona', ROU: 'leu', BGD: 'taka', GHA: 'cedi',
    KAZ: 'tenge', MNG: 'tögrög', GEO: 'lari', ARM: 'dram', KHM: 'riel', LAO: 'kip', MMR: 'kyat', AGO: 'kwanza', ZMB: 'kwacha', BWA: 'pula', GTM: 'quetzal', HND: 'lempira', PRY: 'guaraní', HTI: 'gourde', BTN: 'ngultrum', PNG: 'kina', ALB: 'lek', ETH: 'birr', ERI: 'nakfa', AZE: 'manat', GMB: 'dalasi', TON: 'paʻanga', WSM: 'tala', VUT: 'vatu', TJK: 'somoni', UZB: 'soum', CRI: 'colón', NIC: 'córdoba', SWZ: 'lilangeni', LSO: 'loti', MDG: 'ariary', SLE: 'leone', MRT: 'ouguiya', VEN: 'bolívar', MDV: 'rufiyaa' };
  // Language -> [level, countries to ask about, further countries that must never be offered as a wrong answer]
  const SPEAK = {
    Portuguese: [1, 'BRA PRT', 'AGO MOZ CPV GNB STP TLS GNQ'], Spanish: [1, 'MEX ARG COL PER CHL CUB ESP', 'VEN ECU BOL PRY URY CRI PAN NIC HND SLV GTM DOM GNQ BLZ USA PHL'],
    French: [1, 'FRA', 'BEL CHE CAN LUX MCO SEN CIV MLI BFA NER TGO BEN GIN TCD CAF GAB COG COD CMR BDI RWA DJI COM MDG HTI SYC VUT MUS LBN MAR DZA TUN MRT GNQ ITA'],
    German: [1, 'DEU AUT', 'CHE LIE LUX BEL ITA NAM'], Arabic: [1, 'EGY SAU IRQ MAR', 'DZA TUN LBY SDN SYR LBN JOR PSE YEM OMN ARE QAT BHR KWT MRT SOM DJI COM TCD ISR ERI IRN'],
    Dutch: [2, 'SUR', 'NLD BEL'], Hebrew: [1, 'ISR', ''], Greek: [2, 'CYP', 'GRC'], Swahili: [2, 'KEN TZA', 'UGA RWA COD BDI COM MOZ SSD'], Hindi: [1, 'IND', 'FJI NPL'],
    Farsi: [2, 'IRN', 'AFG TJK'], Amharic: [2, 'ETH', ''], Urdu: [2, 'PAK', 'IND'], Catalan: [2, 'AND', 'ESP FRA ITA'], Filipino: [2, 'PHL', ''], Dari: [2, 'AFG', 'IRN TJK'], Khmer: [2, 'KHM', 'VNM THA'], Sinhala: [2, 'LKA', ''], Magyar: [2, 'HUN', 'SRB SVN AUT SVK ROU HRV UKR'],
    Dzongkha: [3, 'BTN', ''], Tigrinya: [3, 'ERI', 'ETH'], Tetum: [3, 'TLS', 'IDN'], Bislama: [3, 'VUT', ''], 'Tok Pisin': [3, 'PNG', ''], Dhivehi: [3, 'MDV', 'IND'], Guaraní: [3, 'PRY', 'BOL ARG BRA'], Malagasy: [3, 'MDG', 'COM'], Romansh: [3, 'CHE', 'ITA'], Chewa: [3, 'MWI', 'ZMB ZWE MOZ'], Sesotho: [3, 'LSO', 'ZAF ZWE'], Kirundi: [3, 'BDI', 'RWA TZA UGA COD'], Kinyarwanda: [3, 'RWA', 'BDI UGA COD TZA'],
  };

  const MAKE = {
    capitals(level) {
      const c = pick(ofLevel(level, capitalOk)), w = distract(c, level, 3, capitalOk);
      return Math.random() < 0.6 ? q('cap' + c.id, `What is the capital of ${the(c)}?`, c.capital, w.map(x => x.capital))
        : q('cap' + c.id, `${c.capital} is the capital of which country?`, c.name, names(w));
    },
    flags(level) {
      const twins = { TCD: 'ROU', ROU: 'TCD', IDN: 'MCO', MCO: 'IDN' }; // practically identical flags
      const c = pick(ofLevel(level)), w = distract(c, level, 3, x => x.id !== twins[c.id]);
      return Math.random() < 0.65 ? q('flag' + c.id, 'Which country has this flag?', c.name, names(w), { flag: c.id })
        : q('flag' + c.id, `Which is the flag of ${the(c)}?`, c.id, w.map(x => x.id), { flagOptions: true });
    },
    shapes(level) {
      const ok = c => !TINY.has(c.id) && c.area > 1000;
      const c = pick(ofLevel(level, ok));
      return q('shape' + c.id, 'Which country is this?', c.name, names(distract(c, level, 3, ok)), { shape: c.id });
    },
    borders(level) {
      const c = pick(ofLevel(level, x => x.borders.length >= (level === 1 ? 1 : 2))), nb = new Set(c.borders);
      if (nb.size >= 3 && Math.random() < 0.5) {
        const out = distract(c, Math.max(2, level), 1, x => !nb.has(x.id))[0];
        return q('bord' + c.id, `Which of these does not share a border with ${the(c)}?`, out.name, names(shuffle([...nb]).slice(0, 3).map(i => byId[i])));
      }
      const yes = byId[pick([...nb])];
      return q('bord' + c.id, `Which of these shares a land border with ${the(c)}?`, yes.name, names(distract(c, Math.max(2, level), 3, x => !nb.has(x.id))));
    },
    size(level) {
      const by = Math.random() < 0.5 ? 'area' : 'pop', small = level > 1 && Math.random() < 0.4;
      const ratio = level === 1 ? 2.5 : level === 2 ? 1.6 : 1.35; // figures for population are estimates, so keep a clear gap
      const cand = COUNTRIES.filter(c => level === 1 ? tier(c) === 1 : level === 2 ? tier(c) < 3 : true);
      for (;;) {
        const c = pick(cand);
        const w = shuffle(cand.filter(x => small ? x[by] > c[by] * ratio : c[by] > x[by] * ratio)).filter(x => level === 1 || (small ? x[by] < c[by] * 12 : x[by] > c[by] / 12)).slice(0, 3);
        if (w.length < 3) continue;
        const f = x => by === 'area' ? `${x.name} ${fmt(x.area)} km²` : `${x.name} ${people(x.pop)}`;
        const word = by === 'area' ? (small ? 'smallest in area' : 'largest in area') : (small ? 'home to the fewest people' : 'home to the most people');
        return q(by + c.id + w[0].id, `Which of these countries is ${word}?`, c.name, names(w), { note: [c, ...w].sort((a, b) => b[by] - a[by]).map(f).join(' · ') });
      }
    },
    culture(level) {
      if (Math.random() < 0.5) {
        const ids = Object.keys(MONEY), split = level === 1 ? ids.slice(0, 15) : level === 2 ? ids.slice(15, 34) : ids.slice(34);
        const id = pick(split), w = shuffle(split.filter(i => i !== id)).slice(0, 3);
        const euroOk = id !== 'DEU'; // many countries use the euro, so ask that one only in one direction
        return euroOk && Math.random() < 0.5 ? q('money' + id, `Which country’s currency is the ${MONEY[id]}?`, byId[id].name, w.map(i => byId[i].name))
          : q('money' + id, `What is the currency of ${the(byId[id])}?`, MONEY[id], w.map(i => MONEY[i]));
      }
      const lang = pick(Object.keys(SPEAK).filter(l => SPEAK[l][0] === level)), [, ask, avoid] = SPEAK[lang];
      const c = byId[pick(list(ask))], no = new Set([...list(ask), ...list(avoid)]);
      return q('lang' + lang + c.id, `In which of these countries is ${lang} an official language?`, c.name, names(distract(c, Math.min(level, 2), 3, x => !no.has(x.id))));
    },
  };
  for (const cat of ['nature', 'places']) MAKE[cat] = level => {
    const [, text, a, ...w] = pick(WRITTEN[cat].filter(r => r[0] === level));
    return q(text, text, a, w);
  };

  const CATEGORIES = { mixed: 'Mixed bag', capitals: 'Capitals', flags: 'Flags', shapes: 'Country shapes', borders: 'Borders', size: 'Size and people', culture: 'Languages and money', nature: 'Land and water', places: 'Cities and landmarks' };

  function makeQuiz(category, level, count) {
    const kinds = Object.keys(MAKE), seen = new Set(), out = [];
    const order = shuffle(kinds);
    for (let guard = 0; out.length < count && guard < 5000; guard++) {
      const kind = category === 'mixed' ? order[out.length % order.length] : category;
      const item = MAKE[kind](level);
      if (seen.has(item.key)) continue;
      seen.add(item.key); out.push({ ...item, kind });
    }
    return out;
  }

  // ---- Numbers ----
  const fmt = n => n >= 10 ? Math.round(n).toLocaleString('en') : String(n);
  const people = n => n >= 1e6 ? `about ${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million` : `about ${fmt(Math.round(n / 1000) * 1000 || n)}`;
  function clock(ms, tenths) {
    const t = Math.floor(ms / 100), s = Math.floor(t / 10), m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}${tenths ? '.' + t % 10 : ''}`;
  }

  return { COUNTRIES, byId, REGIONS, TINY, CATEGORIES, pool, shuffle, pick, matchName, makeQuiz, distract, clock, the, tier };
});
