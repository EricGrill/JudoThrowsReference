const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

async function catalog() {
  const source = read('public/src/throws.js');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

test('Gokyo chart lists the 40 catalog throws in five sets of eight, in order', async () => {
  const { THROWS, SETS } = await catalog();
  const html = read('public/gokyo.html');
  const sets = html.split('<section class="set"').slice(1);
  assert.equal(sets.length, 5);
  let number = 0;
  sets.forEach((section, i) => {
    const expected = THROWS.filter((t) => t.set === SETS[i]);
    assert.equal(expected.length, 8, SETS[i]);
    assert.ok(section.includes(SETS[i].split(' (')[0]), `set ${i + 1} heading`);
    const ids = [...section.matchAll(/data-throw="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, expected.map((t) => t.id), `${SETS[i]} order`);
    for (const t of expected) {
      number += 1;
      const cell = section.split(`data-throw="${t.id}"`)[1].split('</li>')[0];
      assert.ok(cell.includes(`href="/#${t.id}"`), `${t.id} links to the reference`);
      assert.ok(cell.includes(`<span class="num">${number}</span>`), `${t.id} number`);
      for (const text of [t.kanji, t.name, t.en, t.type]) assert.ok(cell.includes(text), `${t.id} shows ${text}`);
    }
  });
  assert.equal(number, 40);
});

test('Gokyo chart shares the site design and navigation', () => {
  const html = read('public/gokyo.html');
  for (const token of ['--background:#0A0A0B', '--card:#141416', '--primary:#D4A853', '--foreground:#F9F6F1']) {
    assert.ok(html.includes(token), `missing shared design token ${token}`);
  }
  for (const nav of ['site-nav', 'mobile-nav']) {
    const block = html.split(`<nav class="${nav}"`)[1].split('</nav>')[0];
    for (const route of ['/', '/belt-calculator', '/competition-weight', '/training-timer', '/gi-size-calculator', '/blog']) {
      assert.ok(block.includes(`href="${route}"`), `${nav} must link to ${route}`);
    }
  }
  assert.match(html, /<link rel="canonical" href="https:\/\/jiujitsutools.com\/gokyo">/);
  assert.match(html, /<script type="module" src="\.\/src\/site\.js"><\/script>/);
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /style="(?!position:absolute")/, 'use design-system classes instead of inline styles');
});

test('the Gokyo chart is linked, routed, and listed in the sitemap', () => {
  const index = read('public/index.html');
  assert.ok(index.includes('href="/gokyo"'), 'homepage links to the chart');
  assert.ok(read('public/sitemap.xml').includes('<loc>https://jiujitsutools.com/gokyo</loc>'));
  const vercel = JSON.parse(read('vercel.json'));
  assert.deepEqual(vercel.rewrites, [{ source: '/gokyo', destination: '/gokyo.html' }]);
  assert.match(read('public/src/main.js'), /location\.hash/);
});

test('public/gokyo.html is up to date with its generator', () => {
  const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/gokyo-chart.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});
