// Draws the app icon: the game's own coloured world map on a globe.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as d3 from 'd3-geo';
import * as topo from 'topojson-client';
import sharp from 'sharp';
const require = createRequire(import.meta.url), root = new URL('..', import.meta.url).pathname;
global.window = {}; require('../web/data/countries.js');
const num = Object.fromEntries(require('world-countries').map(c => [c.ccn3, c.cca3]));
const colour = Object.fromEntries(window.GEO_COUNTRIES.map(c => [c.id, c.colour]));
const atlas = require('world-atlas/countries-110m.json');
const path = d3.geoPath(d3.geoOrthographic().rotate([-15, -12]).translate([512, 512]).scale(400));
const C = ['#f3a1b6', '#f8d25c', '#8ecb8c', '#f4a86d', '#bba8de'];
const land = topo.feature(atlas, atlas.objects.countries).features.map(f => `<path d="${path(f) || ''}" fill="${C[colour[num[f.id]]] || '#fbfaf4'}"/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#145a82"/>
<circle cx="512" cy="512" r="430" fill="#fff"/><circle cx="512" cy="512" r="400" fill="#1d74a4"/><g stroke="#0f222e" stroke-width="4" stroke-linejoin="round">${land}</g></svg>`;
const dir = root + 'ios/GeoTrivia/Assets.xcassets/AppIcon.appiconset/';
fs.mkdirSync(dir, { recursive: true });
await sharp(Buffer.from(svg)).flatten({ background: '#145a82' }).removeAlpha().png().toFile(dir + 'icon.png');
