const test = require('node:test'), assert = require('node:assert');
global.window = globalThis;
require('../web/data/countries.js'); require('../web/data/questions.js'); require('../web/data/maps.js');
const C = require('../web/js/core.js');

test('every country is on the world map and its own continent map', () => {
  assert.equal(C.COUNTRIES.length, 197);
  for (const c of C.COUNTRIES) for (const r of ['World', c.region]) {
    const m = window.GEO_MAPS[r], i = m.items.find(i => i[0] === c.id);
    assert.ok(i, `${c.name} missing from ${r}`);
    assert.ok(i[2] >= 0 && i[2] <= m.w && i[3] >= 0 && i[3] <= m.h, `${c.name} outside ${r}`);
  }
});
test('borders are mutual and neighbours have different colours', () => {
  for (const c of C.COUNTRIES) for (const b of c.borders) {
    assert.ok(C.byId[b].borders.includes(c.id), c.id + b);
    assert.notEqual(C.byId[b].colour, c.colour);
  }
});
test('typed names', () => {
  for (const c of C.COUNTRIES) assert.equal(C.matchName(c.name), c.id);
  for (const [t, id] of Object.entries({ 'the usa': 'USA', turkey: 'TUR', 'cote d’ivoire': 'CIV', 'st lucia': 'LCA', 'Trinidad & Tobago': 'TTO', kyrgistan: 'KGZ', phillipines: 'PHL', Austira: 'AUT', Niger: 'NER', Nigeria: 'NGA', Dominica: 'DMA', Slovakia: 'SVK', Slovenia: 'SVN', Congo: 'COG', 'Czech Republic': 'CZE' })) assert.equal(C.matchName(t), id, t);
  for (const t of ['', 'land', 'xyz', 'ir', 'Irax q']) assert.equal(C.matchName(t), null, t);
});
test('quizzes are full, unique and unambiguous in every category and level', () => {
  for (const cat of Object.keys(C.CATEGORIES)) for (const level of [1, 2, 3]) for (let n = 0; n < 40; n++) {
    const quiz = C.makeQuiz(cat, level, 20);
    assert.equal(quiz.length, 20, `${cat} ${level}`);
    for (const q of quiz) {
      assert.equal(new Set(q.options).size, 4, JSON.stringify(q));
      assert.ok(q.options.includes(q.answer) && !q.options.includes(undefined), JSON.stringify(q));
    }
  }
});
