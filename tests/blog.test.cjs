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
  assert.throws(() => parseFrontmatter('---\na: 1\na: 2\n---\n'), /duplicate/);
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

test('a post missing a required field fails loudly', () => {
  const dir = fixtureSite({ 'broken.md': post().replace(/imageAlt: .*\n/, '') });
  assert.throws(() => loadPosts(path.join(dir, 'content', 'blog')), /imageAlt/);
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

test('every committed post loads and its cover image exists', () => {
  const posts = loadPosts(path.join(ROOT, 'content', 'blog'));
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
