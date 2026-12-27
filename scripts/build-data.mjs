// Generates everything in web/data, web/img/flags.webp and web/fonts from the npm data packages.
// The output is committed, so you only need this when changing projections or country facts.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as d3 from 'd3-geo';
import * as topo from 'topojson-client';
import sharp from 'sharp';
const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const all = require('world-countries');
const atlas = require('world-atlas/countries-50m.json');

// 193 UN members plus the two UN observers, Kosovo and Taiwan.
const EXTRA = ['VAT', 'PSE', 'UNK', 'TWN'];
const NAME = { STP: 'São Tomé and Príncipe' };
const CAPITAL = { ZAF: 'Pretoria', SWZ: 'Mbabane', LKA: 'Sri Jayawardenepura Kotte', MNG: 'Ulaanbaatar',
  GNQ: 'Ciudad de la Paz', ATG: "St. John's", SMR: 'San Marino', USA: 'Washington, D.C.', ISL: 'Reykjavík' };
const pop = Object.fromEntries(fs.readFileSync(root + 'scripts/population.csv', 'utf8').trim().split('\n').slice(1).map(l => l.split(',')));
// Corrections where Wikidata's preferred figure is an old census or missing.
Object.assign(pop, { IND: 1450935791, UNK: 1585566 });
const regionOf = c => c.region !== 'Americas' ? c.region : c.subregion === 'South America' ? 'South America' : 'North America';

const chosen = all.filter(c => c.unMember || EXTRA.includes(c.cca3));
const codes = new Set(chosen.map(c => c.cca3));

// Greedy colouring so that neighbours never share a map colour.
const colour = {};
for (const c of [...chosen].sort((a, b) => b.borders.length - a.borders.length)) {
  const used = new Set(c.borders.map(b => colour[b]));
  const free = [0, 1, 2, 3, 4].filter(i => !used.has(i));
  if (!free.length) throw new Error('no colour for ' + c.cca3);
  colour[c.cca3] = free[(c.cca3.charCodeAt(0) + c.cca3.charCodeAt(2)) % free.length];
}

const countries = chosen.map(c => ({
  id: c.cca3, name: NAME[c.cca3] || c.name.common, capital: CAPITAL[c.cca3] || c.capital[0],
  region: regionOf(c), sub: c.subregion, area: c.area, pop: +pop[c.cca3],
  borders: c.borders.filter(b => codes.has(b) && !(c.cca3 === 'LKA')), landlocked: c.landlocked, colour: colour[c.cca3],
})).sort((a, b) => a.name.localeCompare(b.name, 'en'));

// ---- Country outlines ----
const geoms = atlas.objects.countries.geometries;
const byNum = new Map(all.map(c => [c.ccn3, c.cca3]));
const parts = {};   // iso3 (or "_name" for land that isn't a playable country) -> topojson geometries
const contains = (g, pt) => d3.geoContains(topo.feature(atlas, g), pt);
for (const g of geoms) {
  const n = g.properties.name;
  if (n === 'Antarctica') continue;
  let id = byNum.get(g.id);
  if (n === 'Kosovo') id = 'UNK';
  if (n === 'N. Cyprus') id = 'CYP';
  if (n === 'Somaliland') id = 'SOM';
  const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  for (const arcs of polys) {
    const p = { type: 'Polygon', arcs };
    let to = codes.has(id) ? id : '_' + n;
    if (id === 'RUS' && contains(p, [34.1, 45.2])) { to = 'UKR'; console.log('Crimea drawn with Ukraine'); }
    (parts[to] ??= []).push(p);
  }
}
const shape = id => topo.merge(atlas, parts[id]);

const views = {
  World: { p: d3.geoNaturalEarth1().rotate([-11, 0]), w: 4000, box: null },
  Africa: { p: d3.geoAzimuthalEqualArea().rotate([-18, 0]), w: 2200, box: [-25, -36, 58, 38] },
  Asia: { p: d3.geoAzimuthalEqualArea().rotate([-88, -28]), w: 3000, box: [27, -10, 146, 54] },
  Europe: { p: d3.geoConicConformal().parallels([40, 62]).rotate([-14, 0]), w: 2600, box: [-23, 34.5, 45, 70.5] },
  'North America': { p: d3.geoAzimuthalEqualArea().rotate([96, -42]), w: 2600, box: [-160, 7.5, -56, 76] },
  'South America': { p: d3.geoAzimuthalEqualArea().rotate([59, 21]), w: 2000, box: [-81, -55, -35, 12] },
  Oceania: { p: d3.geoMercator().rotate([-165, 0]), w: 3000, box: [113, -46, 203, 16] },
};
const lattice = ([x0, y0, x1, y1]) => {
  const pts = [];
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) pts.push([x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * j / 12]);
  return { type: 'MultiPoint', coordinates: pts };
};
// Integer grid + relative moves: neighbours still share exact borders, at a fraction of the size.
const compact = d => {
  let out = '', x = 0, y = 0;
  for (const ring of d.split('Z')) {
    if (!ring) continue;
    const pts = ring.slice(1).split('L').map(p => p.split(',').map(Number)).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    if (pts.length < 3) continue;
    pts.forEach(([a, b], i) => { out += (i === 0 ? 'm' : i === 1 ? 'l' : ' ') + (a - x) + (b - y < 0 ? '' : ' ') + (b - y); x = a; y = b; });
    out += 'z'; [x, y] = pts[0];
  }
  return out.replace(/^m/, 'M');
};
// Point furthest from any edge, slightly preferring the middle, so dots and labels always sit on the country.
function interior(d, [cx, cy], [[x0, y0], [x1, y1]], w, h) {
  if (cx > 0 && cx < w && cy > 0 && cy < h) { x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, w); y1 = Math.min(y1, h); }
  const rings = d.split('Z').filter(Boolean).map(r => r.slice(1).split('L').map(p => p.split(',').map(Number)));
  const depth = (x, y) => {
    let inside = false, m = Infinity;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[i], [bx, by] = r[j];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
      const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
      m = Math.min(m, Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y));
    }
    return inside ? m : -m;
  };
  const size = Math.max(x1 - x0, y1 - y0), N = 28;
  let best = [cx, cy], score = depth(cx, cy);
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N, q = depth(x, y);
    const s = q > 0 ? q - 0.12 * Math.hypot(x - cx, y - cy) : q;
    if (s > score && size > 8) { score = s; best = [x, y]; }
  }
  return best;
}
const maps = {};
for (const [name, v] of Object.entries(views)) {
  const target = v.box ? lattice(v.box) : lattice([-168, -55, 189, 80]);
  v.p.fitWidth(v.w, target);
  const b = d3.geoPath(v.p).bounds(target);
  const t = v.p.translate(); v.p.translate([t[0], t[1] - b[0][1]]);
  const h = Math.ceil(b[1][1] - b[0][1]);
  const M = 0.45; // draw surrounding land past the frame so tall or wide screens aren't cut off
  if (v.box) v.p.clipExtent([[-v.w * M, -h * M], [v.w * (1 + M), h * (1 + M)]]);
  const path = d3.geoPath(v.p).digits(0);
  const items = [], land = [];
  const inView = id => name === 'World' ? id[0] !== '_' : countries.some(c => c.id === id && c.region === name);
  const context = Object.keys(parts).filter(id => !inView(id)).flatMap(id => parts[id]);
  const rest = topo.merge(atlas, context);
  for (const id of ['_rest', ...Object.keys(parts).filter(inView)]) {
    const m = id === '_rest' ? rest : shape(id);
    const polys = m.coordinates.map(c => ({ type: 'Polygon', coordinates: c }))
      .map(g => ({ g, a: path.area(g), b: path.bounds(g) })).filter(o => isFinite(o.b[0][0])).sort((x, y) => y.a - x.a);
    if (!polys.length) continue;
    // Drop specks too small to see, but always keep a country's largest island.
    const d = polys.filter((o, i) => i === 0 || o.a > 2.5).map(o => compact(path(o.g))).join('').replace(/zM/g, 'z M');
    if (id === '_rest') { land.push(d); continue; }
    const [[x0, y0], [x1, y1]] = polys[0].b, [cx, cy] = interior(path(polys[0].g), path.centroid(polys[0].g).map((q, i) => Math.min(Math.max(q, 1), (i ? h : v.w) - 1)), polys[0].b, v.w, h);
    items.push([id, d, Math.round(cx), Math.round(cy), Math.round(x1 - x0), Math.round(y1 - y0)]);
  }
  if (name === 'World' || name === 'Oceania') { // Tuvalu is too small for the source map
    const [x, y] = v.p([179.2, -8.52]); items.push(['TUV', '', Math.round(x), Math.round(y), 1, 1]);
  }
  maps[name] = { w: v.w, h, land: land.join(''), items };
  const have = new Set(items.map(i => i[0]));
  const want = countries.filter(c => name === 'World' || c.region === name);
  const off = want.filter(c => { const i = items.find(i => i[0] === c.id); return !i || i[2] < 0 || i[3] < 0 || i[2] > v.w || i[3] > h; });
  console.log(name, v.w + 'x' + h, items.length, 'missing/off-frame:', off.map(c => c.name).join(', ') || 'none');
}
const js = (n, o) => fs.writeFileSync(`${root}web/data/${n}`, o);
js('countries.js', `// Generated by scripts/build-data.mjs\nwindow.GEO_COUNTRIES = [\n${countries.map(c => JSON.stringify(c)).join(',\n')}\n];\n`);
js('maps.js', `// Generated by scripts/build-data.mjs. items: [id, path, centreX, centreY, width, height]\nwindow.GEO_MAPS = {\n${Object.entries(maps).map(([k, m]) =>
  `${JSON.stringify(k)}: {"w":${m.w},"h":${m.h},"land":${JSON.stringify(m.land)},"items":[\n${m.items.map(i => JSON.stringify(i)).join(',\n')}\n]}`).join(',\n')}\n};\n`);

// ---- Flags: one sprite, 15 per row, in the order of countries.js ----
const FW = 240, FH = 180, COLS = 15;
const cca2 = Object.fromEntries(all.map(c => [c.cca3, c.cca2.toLowerCase()]));
const tiles = await Promise.all(countries.map(async (c, i) => ({
  input: await sharp(`${root}node_modules/flag-icons/flags/4x3/${cca2[c.id]}.svg`, { density: 150 }).resize(FW, FH, { fit: 'fill' }).png().toBuffer(),
  left: (i % COLS) * FW, top: Math.floor(i / COLS) * FH })));
await sharp({ create: { width: FW * COLS, height: FH * Math.ceil(countries.length / COLS), channels: 3, background: '#fff' } })
  .composite(tiles).webp({ quality: 82 }).toFile(root + 'web/img/flags.webp');

for (const [f, ws] of [['barlow', [400, 600]], ['barlow-condensed', [700]]]) for (const w of ws) for (const s of ['latin', 'latin-ext'])
  fs.copyFileSync(`${root}node_modules/@fontsource/${f}/files/${f}-${s}-${w}-normal.woff2`, `${root}web/fonts/${f}-${s}-${w}.woff2`);
