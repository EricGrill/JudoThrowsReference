const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBlog, loadPosts, parseFrontmatter, renderMarkdown } = require('../lib/blog');

const ROOT = path.resolve(__dirname, '..');

function fixtureSite(posts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-'));
  fs.mkdirSync(path.join(dir, 'content', 'blog'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public', 'blog', 'images'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public', 'index.html'), path.join(dir, 'public', 'index.html'));
  for (const [name, text] of Object.entries(posts)) fs.writeFileSync(path.join(dir, 'content', 'blog', name), text);
  return dir;
}

const post = (extra = '') => `---
title: "Seoi-Nage for BJJ: A Grip-First Guide"
description: "How to set up seoi-nage from a BJJ grip fight without giving up your back, with drills you can run in a single open mat session."
date: "2026-12-05"
author: "Eric Grill"
tags:
  - "judo"
  - "takedowns"
image: "/blog/images/seoi.png"
imageAlt: "Two grapplers gripping before a shoulder throw"
${extra}---

Open with the point.

## Grips first

- Sleeve grip
- Collar grip

1. Step in
2. Turn

Read the [throw reference](/) and [IBJJF rules](https://ibjjf.com/) **today**.
`;

test('frontmatter parser reads scalars, booleans, and lists', () => {
  const { data, body } = parseFrontmatter(post('draft: false\n'));
  assert.equal(data.title, 'Seoi-Nage for BJJ: A Grip-First Guide');
  assert.deepEqual(data.tags, ['judo', 'takedowns']);
  assert.equal(data.draft, false);
  assert.match(body, /^\nOpen with the point/);
  assert.throws(() => parseFrontmatter('no fences'), /frontmatter/);
  assert.throws(() => parseFrontmatter('---\na: x\na: y\n---\n'), /duplicate/);
});

test('markdown renders headings, lists, links, and escapes HTML', () => {
  const { html, headings } = renderMarkdown('# Top\n\n## Grips first\n\n- a\n- b\n\n1. one\n2. two\n\nSee [x](https://example.com) **bold** <script>alert(1)</script> and [bad](javascript:alert(1)).');
  assert.match(html, /<h2 id="top">Top<\/h2>/);
  assert.match(html, /<h2 id="grips-first">Grips first<\/h2>/);
  assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.match(html, /<ol><li>one<\/li><li>two<\/li><\/ol>/);
  assert.match(html, /<a href="https:\/\/example.com" rel="noopener">x<\/a>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /<a href="#">bad<\/a>/);
  assert.equal(headings.length, 2);
});

test('pipe tables render semantic headers, inline links, and a keyboard-scrollable region', () => {
  const { html } = renderMarkdown('Compare sizes.\n| Size | [Brand](https://example.com/chart) |\n| :--- | ---: |\n| **M1** | 130–140 cm |\n| M2 | 140–150 cm |\n\n## Fit check\n\nTry it on.');
  assert.match(html, /<p>Compare sizes\.<\/p>\n<div class="table-scroll" role="region" aria-label="Scrollable comparison table" tabindex="0">/);
  assert.match(html, /<thead><tr><th scope="col">Size<\/th><th scope="col"><a href="https:\/\/example.com\/chart" rel="noopener">Brand<\/a><\/th><\/tr><\/thead>/);
  assert.match(html, /<tbody><tr><td><strong>M1<\/strong><\/td><td>130–140 cm<\/td><\/tr><tr><td>M2<\/td><td>140–150 cm<\/td><\/tr><\/tbody>/);
  assert.match(html, /<\/table><\/div>\n<h2 id="fit-check">Fit check<\/h2>/);
});

test('table cells escape HTML and unsafe URLs while preserving escaped pipes', () => {
  const { html } = renderMarkdown('| <script> | Link |\n| --- | --- |\n| <img src=x onerror=alert(1)> | [bad](javascript:evil) |\n| a \\| b | `x < y` |');
  assert.doesNotMatch(html, /<script>|<img|href="javascript:/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<a href="#">bad<\/a>/);
  assert.match(html, /<td>a \| b<\/td><td><code>x &lt; y<\/code><\/td>/);
});

test('malformed tables remain prose and tables stop at a mismatched row or other block', () => {
  for (const md of ['| Size | Brand |\n| --- |', '| Size | Brand |\n| text | --- |', '| Ordinary | prose |']) {
    assert.doesNotMatch(renderMarkdown(md).html, /<table>/);
  }
  const { html } = renderMarkdown('| Size | Brand |\n| --- | --- |\n| M1 | Small |\n| M2 | Extra | Cell |\n\n- After table');
  assert.match(html, /<\/table><\/div>\n<p>\| M2 \| Extra \| Cell \|<\/p>\n<ul>/);
  const fenced = renderMarkdown('```md\n| A | B |\n| --- | --- |\n```').html;
  assert.doesNotMatch(fenced, /<table>/);
  assert.match(fenced, /<pre><code/);
});

test('kids sizing article renders all seven comparison rows and stays hidden while a draft', () => {
  const name = 'kids-bjj-gi-size-chart.md';
  const raw = fs.readFileSync(path.join(ROOT, 'content', 'blog', name), 'utf8');
  if (parseFrontmatter(raw).data.draft === true) {
    const live = createBlog(ROOT);
    assert.equal(live('/blog/kids-bjj-gi-size-chart').status, 404);
    for (const route of ['/blog', '/blog/feed.xml', '/sitemap.xml']) {
      assert.doesNotMatch(live(route).body, /kids-bjj-gi-size-chart/);
    }
  }
  const dir = fixtureSite({ [name]: raw.replace('draft: true', 'draft: false') });
  try {
    const page = createBlog(dir)('/blog/kids-bjj-gi-size-chart');
    assert.equal(page.status, 200);
    const table = /<table>([\s\S]*?)<\/table>/.exec(page.body)[1];
    assert.equal((table.match(/<th scope="col">/g) || []).length, 5);
    assert.equal((table.match(/<tr>/g) || []).length, 8);
    for (const size of ['M000', 'M00', 'M0', 'M1', 'M2', 'M3', 'M4']) {
      assert.ok(table.includes(`<tr><td>${size}</td>`), size);
    }
    assert.equal((table.match(/<a href="https:/g) || []).length, 4);
    assert.match(page.body, /href="\/gi-size-calculator"/);
    assert.match(page.body, /currently covers adult sizes only/);
    assert.match(page.body, /href="https:\/\/bjjchat.com\/schools"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('drafts, handoff notes, and non-markdown files stay unpublished', () => {
  const dir = fixtureSite({
    'seoi-nage-for-bjj.md': post(),
    'hidden-draft.md': post('draft: true\n'),
    'seoi-nage-for-bjj.handoff.md': 'notes',
    'README.txt': 'not a post',
  });
  const posts = loadPosts(path.join(dir, 'content', 'blog'));
  assert.deepEqual(posts.map((p) => p.slug), ['seoi-nage-for-bjj']);
  const blog = createBlog(dir);
  assert.equal(blog('/blog/hidden-draft').status, 404);
  assert.doesNotMatch(blog('/blog').body, /hidden-draft/);
  assert.doesNotMatch(blog('/blog/feed.xml').body, /hidden-draft/);
  assert.doesNotMatch(blog('/sitemap.xml').body, /hidden-draft/);
});

test('YAML boolean and null spellings read the way the post checker reads them', () => {
  const YAML = require('yaml');
  for (const v of ['true', 'True', 'TRUE', 'false', 'False', 'FALSE', 'null', 'Null', 'NULL', '~']) {
    const fm = `draft: ${v}\ncanonical: ${v}`;
    assert.deepEqual(parseFrontmatter(`---\n${fm}\n---\n`).data, YAML.parse(fm), v);
  }
  for (const v of ['.inf', '-.inf', '+.Inf', '.INF', '.nan', '.NaN', '.NAN']) {
    assert.throws(() => parseFrontmatter(`---\ntitle: ${v}\n---\n`), /unsupported/, v);
  }
});

test('a draft: True post is skipped, and a non-boolean draft is rejected', () => {
  const dir = fixtureSite({
    'seoi-nage-for-bjj.md': post(),
    'capital-draft.md': post('draft: True\n'),
    'upper-draft.md': post('draft: TRUE\n'),
    'string-draft.md': post('draft: yes\n'),
  });
  const errors = [];
  const original = console.error;
  console.error = (msg) => errors.push(msg);
  try {
    const posts = loadPosts(path.join(dir, 'content', 'blog'));
    assert.deepEqual(posts.map((p) => p.slug), ['seoi-nage-for-bjj']);
    const blog = createBlog(dir);
    for (const slug of ['capital-draft', 'upper-draft', 'string-draft']) {
      assert.equal(blog(`/blog/${slug}`).status, 404, slug);
      for (const route of ['/blog', '/blog/feed.xml', '/sitemap.xml']) assert.doesNotMatch(blog(route).body, new RegExp(slug), route);
    }
  } finally {
    console.error = original;
  }
  assert.ok(errors.some((m) => /skipping string-draft\.md: .*draft must be true or false/.test(m)));
  assert.throws(() => loadPosts(path.join(dir, 'content', 'blog'), { strict: true }), /draft must be true or false/);
});

test('a post missing a required field fails loudly', () => {
  const dir = fixtureSite({ 'broken.md': post().replace(/imageAlt: .*\n/, '') });
  assert.throws(() => loadPosts(path.join(dir, 'content', 'blog'), { strict: true }), /imageAlt/);
});

test('frontmatter comments are stripped, not kept in the value', () => {
  const { data } = parseFrontmatter(`---
author: Eric Grill # site owner
image: "/blog/images/seoi.png" # cover
imageAlt: 'It''s a cover' # alt
date: 2026-12-05
draft: false # still writing
tags: # topics
  - judo # first
  - "takedowns"
keywords: ["a, b", c]
---
`);
  assert.equal(data.author, 'Eric Grill');
  assert.equal(data.image, '/blog/images/seoi.png');
  assert.equal(data.imageAlt, "It's a cover");
  assert.equal(data.date, '2026-12-05');
  assert.equal(data.draft, false);
  assert.deepEqual(data.tags, ['judo', 'takedowns']);
  assert.deepEqual(data.keywords, ['a, b', 'c']);
});

test('frontmatter the reader does not understand is rejected, not misread', () => {
  const bad = [
    'description: >-\n  folded\n  text',
    'description: |\n  literal',
    'description: plain\n  continued',
    'title: "unterminated',
    'title: "closed" trailing',
    'title: a: b',
    'title: &anchor x',
    'title: *alias',
    'title: !tag x',
    'title: {a: 1}',
    'title: 12',
    'nested:\n  key: value',
    'tags:\n  - [a]',
  ];
  for (const fm of bad) {
    assert.throws(() => parseFrontmatter(`---\n${fm}\n---\n`), /unsupported|list item/, fm);
  }
});

test('a bad post is skipped at runtime so the blog and sitemap stay up', () => {
  const dir = fixtureSite({
    'seoi-nage-for-bjj.md': post(),
    'folded.md': post().replace(/^description: .*$/m, 'description: >-\n  folded\n  text'),
  });
  const errors = [];
  const original = console.error;
  console.error = (msg) => errors.push(msg);
  try {
    const blog = createBlog(dir);
    for (const route of ['/blog', '/blog/feed.xml', '/sitemap.xml', '/blog/seoi-nage-for-bjj']) {
      assert.equal(blog(route).status, 200, route);
    }
    assert.equal(blog('/blog/folded').status, 404);
    assert.doesNotMatch(blog('/sitemap.xml').body, /folded/);
  } finally {
    console.error = original;
  }
  assert.ok(errors.some((m) => /skipping folded\.md/.test(m)));
  assert.throws(() => loadPosts(path.join(dir, 'content', 'blog'), { strict: true }), /unsupported/);
});

test('blog pages share the site chrome and carry SEO metadata', () => {
  const dir = fixtureSite({ 'seoi-nage-for-bjj.md': post() });
  const blog = createBlog(dir);
  const index = blog('/blog');
  assert.equal(index.status, 200);
  assert.match(index.body, /<header class="site-header">/);
  assert.match(index.body, /<footer class="site-footer">/);
  assert.match(index.body, /<a href="\/blog" aria-current="page">/);
  assert.match(index.body, /<link rel="canonical" href="https:\/\/jiujitsutools.com\/blog">/);
  assert.match(index.body, /href="\/blog\/seoi-nage-for-bjj"/);
  const page = blog('/blog/seoi-nage-for-bjj');
  assert.equal(page.status, 200);
  assert.match(page.body, /<h1 class="display">Seoi-Nage for BJJ: A Grip-First Guide<\/h1>/);
  assert.match(page.body, /<link rel="canonical" href="https:\/\/jiujitsutools.com\/blog\/seoi-nage-for-bjj">/);
  assert.match(page.body, /property="og:image" content="https:\/\/jiujitsutools.com\/blog\/images\/seoi.png"/);
  assert.match(page.body, /"@type":"BlogPosting"/);
  assert.equal((page.body.match(/<h1/g) || []).length, 1);
  assert.equal(blog('/blog/').status, 308);
  assert.equal(blog('/blog/seoi-nage-for-bjj/').headers.Location, '/blog/seoi-nage-for-bjj');
  assert.equal(blog('/blog/../server').status, 404);
  assert.equal(blog('/blog/images/missing.png').status, 404);
  assert.equal(blog('/belt-calculator'), null);
  const feed = blog('/blog/feed.xml');
  assert.match(feed.headers['Content-Type'], /rss/);
  assert.match(feed.body, /<link>https:\/\/jiujitsutools.com\/blog\/seoi-nage-for-bjj<\/link>/);
  const sitemap = blog('/sitemap.xml').body;
  assert.match(sitemap, /<loc>https:\/\/jiujitsutools.com\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/jiujitsutools.com\/blog\/seoi-nage-for-bjj<\/loc><lastmod>2026-12-05<\/lastmod>/);
});

test('every committed post reads the same here as in the YAML parser the post checker uses', () => {
  const YAML = require('yaml');
  const dir = path.join(ROOT, 'content', 'blog');
  const files = fs.readdirSync(dir).filter((n) => n.endsWith('.md') && !n.endsWith('.handoff.md') && n.toLowerCase() !== 'readme.md');
  assert.ok(files.length >= 1);
  for (const name of files) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    const ours = parseFrontmatter(text, name).data;
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^\uFEFF/, ''))[1];
    assert.deepEqual(ours, YAML.parse(fm), name);
  }
});

test('every committed post loads and its cover image exists', () => {
  const posts = loadPosts(path.join(ROOT, 'content', 'blog'), { strict: true });
  assert.ok(posts.length >= 1);
  for (const p of posts) {
    if (p.image.startsWith('/blog/images/')) {
      assert.ok(fs.existsSync(path.join(ROOT, 'public', p.image)), `${p.slug}: missing ${p.image}`);
    }
  }
});

test('posts stay flat in content/blog so PostForge can index them', () => {
  const entries = fs.readdirSync(path.join(ROOT, 'content', 'blog'), { withFileTypes: true });
  assert.deepEqual(entries.filter((e) => e.isDirectory()).map((e) => e.name), []);
});

test('production proxy sends /blog to this app', () => {
  const conf = fs.readFileSync(path.join(ROOT, 'deploy', '00-jiujitsutools-reference.conf'), 'utf8');
  const legacy = /location ~ \^\/\(([^)]*)\)/.exec(conf)[1].split('|');
  assert.ok(!legacy.includes('blog'), 'the legacy tools service must not own /blog');
  assert.ok(legacy.includes('belt-calculator'));
});
