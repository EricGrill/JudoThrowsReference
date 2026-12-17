// Zero-dependency blog: Markdown posts in content/blog, rendered on request.
//
// Posts follow the fleet blog contract (EricGrill/blog-seo-kit): one `.md`
// file per post directly in content/blog, YAML frontmatter with title,
// description, date, author, tags, image and imageAlt, optional updated,
// canonical and draft. The slug is the file name. PostForge reads the same
// directory, so keep posts flat (no subfolders) and keep `draft: true` posts
// out of every public page.
//
// The page chrome (design tokens, header, footer, icons) is taken from
// public/index.html at startup and public/src/site.js runs the mobile menu,
// so the blog always matches the throw reference.
const fs = require("fs");
const path = require("path");

const SITE = "https://jiujitsutools.com";
const BLOG_TITLE = "Jiu Jitsu Tools Blog";
const BLOG_DESCRIPTION = "Practical articles on judo throws, jiu-jitsu training, and getting started on the mat, with a named author on every post.";
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REQUIRED = ["title", "description", "date", "author", "tags", "image", "imageAlt"];

// ---------- frontmatter ----------

// Deliberately strict: anything outside this subset throws instead of being
// read differently from a real YAML parser (blog-seo-kit uses `yaml`), and
// tests/blog.test.cjs checks every committed post reads the same in both.
const DQ = String.raw`"(?:[^"\\]|\\.)*"`;
const SQ = String.raw`'(?:[^']|'')*'`;
const QUOTED_RE = new RegExp(`^(${DQ}|${SQ})(?:\\s+#.*)?$`);
const FLOW_ITEM_RE = new RegExp(`^\\s*(${DQ}|${SQ}|[^,"'\\[\\]{}#]+?)\\s*(?:,|$)`);

function unsupported(file, line, why) {
  return new Error(`${file}: unsupported frontmatter ${why} in "${line.trim()}"; use a quoted string or a "- item" list`);
}

/** One scalar: a quoted string, or a plain value with an optional ` # comment`. */
function scalar(value, file, line) {
  const v = value.trim();
  if (v[0] === '"' || v[0] === "'") {
    const m = QUOTED_RE.exec(v);
    if (!m) throw unsupported(file, line, "quoted value");
    const q = m[1];
    return q[0] === '"' ? JSON.parse(q) : q.slice(1, -1).replace(/''/g, "'");
  }
  // A plain scalar ends at " #" (a YAML comment).
  const plain = v.replace(/\s+#.*$/, "");
  // The YAML 1.2 core schema (the `yaml` default) also reads these spellings.
  if (/^(?:true|True|TRUE)$/.test(plain)) return true;
  if (/^(?:false|False|FALSE)$/.test(plain)) return false;
  if (/^(?:|~|null|Null|NULL)$/.test(plain)) return null;
  // .inf / .nan are numbers in YAML; a post has no use for them.
  if (/^[-+]?\.(?:inf|nan)$/i.test(plain)) throw unsupported(file, line, "value");
  if (plain[0] === "[") {
    if (!plain.endsWith("]")) throw unsupported(file, line, "flow list");
    const items = [];
    let rest = plain.slice(1, -1).trim();
    while (rest) {
      const m = FLOW_ITEM_RE.exec(rest);
      if (!m) throw unsupported(file, line, "flow list");
      items.push(scalar(m[1], file, line));
      rest = rest.slice(m[0].length).trim();
    }
    return items;
  }
  // Block scalars (| >), anchors, aliases, tags, flow maps, reserved indicators,
  // and plain values YAML would read as a map or number are not supported.
  // Plain YYYY-MM-DD stays a string in YAML 1.2 (the `yaml` default), so allow it.
  if (/^\d{4}-\d{2}-\d{2}$/.test(plain)) return plain;
  if (/^[|>&*!{}\]%@`,?:-]/.test(plain) || /:(\s|$)/.test(plain) || /^[-+.]?\d/.test(plain)) {
    throw unsupported(file, line, "value");
  }
  return plain;
}

/** Parses the YAML subset used by post frontmatter: scalars and string lists. */
function parseFrontmatter(raw, file = "post") {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (!match) throw new Error(`${file}: missing frontmatter fences`);
  const data = {};
  const blockKeys = [];
  let listKey = null;
  for (const line of match[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = /^\s*-(?:\s+(.*))?$/.exec(line);
    if (item) {
      if (!listKey) throw new Error(`${file}: list item without a key`);
      const value = scalar(item[1] || "", file, line);
      if (value === null || typeof value !== "string") throw unsupported(file, line, "list item");
      data[listKey].push(value);
      continue;
    }
    const pair = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (!pair) throw unsupported(file, line, "line");
    const [, key, value = ""] = pair;
    if (Object.prototype.hasOwnProperty.call(data, key)) throw new Error(`${file}: duplicate key "${key}"`);
    const parsed = value.trim() === "" || value.trim().startsWith("#") ? null : scalar(value, file, line);
    if (parsed === null) {
      data[key] = [];
      listKey = key;
      blockKeys.push(key);
    } else {
      data[key] = parsed;
      listKey = null;
    }
  }
  // `key:` with no items is null in YAML, not an empty list.
  for (const key of blockKeys) if (data[key].length === 0) data[key] = null;
  return { data, body: text.slice(match[0].length) };
}

// ---------- markdown ----------

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function safeUrl(url) {
  const u = url.trim();
  return /^(https?:\/\/|\/|#|mailto:)/i.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : "#";
}

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(code) - 1}\u0000`);
  s = escapeHtml(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src) =>
    `<img src="${escapeHtml(safeUrl(src))}" alt="${alt}" loading="lazy">`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, label, href) => {
    const url = safeUrl(href.replace(/&amp;/g, "&"));
    const external = /^https?:\/\//i.test(url) && !url.startsWith(SITE);
    return `<a href="${escapeHtml(url)}"${external ? ' rel="noopener"' : ""}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, "$1<em>$2</em>").replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[Number(i)])}</code>`);
}

function slugify(text) {
  return text.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Tables use outer pipes and a delimiter row. Literal pipes inside cells must
// be escaped (\|); inline formatting goes through the same escaping as prose.
function tableCells(line) {
  const text = line.trim();
  if (!text.startsWith("|") || !text.endsWith("|")) return null;
  return text.slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

/** Renders the Markdown subset posts use, including pipe tables. */
function renderMarkdown(md) {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  const headings = [];
  let i = 0;
  const isBlockStart = (l) => /^(#{1,6}\s|```|>\s?|\s*[-*+]\s|\s*\d+[.)]\s|(-{3,}|\*{3,}|_{3,})\s*$)/.test(l);
  const isTableStart = (index) => {
    const header = tableCells(lines[index] || "");
    const divider = tableCells(lines[index + 1] || "");
    return header && divider && header.length === divider.length && divider.every((cell) => /^:?-{3,}:?$/.test(cell));
  };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const code = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ""}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (isTableStart(i)) {
      const header = tableCells(line);
      const rows = [];
      i += 2;
      while (i < lines.length) {
        const cells = tableCells(lines[i]);
        if (!cells || cells.length !== header.length) break;
        rows.push(`<tr>${cells.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`);
        i++;
      }
      out.push(`<div class="table-scroll" role="region" aria-label="Scrollable comparison table" tabindex="0"><table><thead><tr>${header.map((cell) => `<th scope="col">${inline(cell)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      // The post title is the page's h1, so Markdown headings start at h2.
      const level = Math.max(2, heading[1].length);
      const html = inline(heading[2]);
      const id = slugify(html);
      if (level === 2) headings.push({ id, html });
      out.push(`<h${level} id="${id}">${html}</h${level}>`);
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(line)) {
      const quote = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) quote.push(lines[i].replace(/^>\s?/, ""));
      out.push(`<blockquote>${renderMarkdown(quote.join("\n")).html}</blockquote>`);
      continue;
    }
    const listMatch = /^\s*([-*+]|\d+[.)])\s+/.exec(line);
    if (listMatch) {
      const ordered = /\d/.test(listMatch[1]);
      const itemRe = ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/;
      const items = [];
      while (i < lines.length) {
        const m = itemRe.exec(lines[i]);
        if (m) { items.push(m[1]); i++; continue; }
        // Indented continuation line of the previous item.
        if (items.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s/.test(lines[i])) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i++;
          continue;
        }
        break;
      }
      const start = ordered ? Number(/\d+/.exec(listMatch[1])[0]) : 1;
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>${items.map((it) => `<li>${inline(it)}</li>`).join("")}</${tag}>`);
      continue;
    }
    const para = [];
    for (; i < lines.length && lines[i].trim() && !(para.length && (isBlockStart(lines[i]) || isTableStart(i))); i++) para.push(lines[i].trim());
    const text = para.join(" ");
    const lone = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(text);
    out.push(lone
      ? `<figure><img src="${escapeHtml(safeUrl(lone[2]))}" alt="${escapeHtml(lone[1])}" loading="lazy"></figure>`
      : `<p>${inline(text)}</p>`);
  }
  return { html: out.join("\n"), headings };
}

// ---------- posts ----------

function wordCount(md) {
  return (md.replace(/```[\s\S]*?```/g, " ").match(/[A-Za-z0-9][\w'’-]*/g) || []).length;
}

function readPost(dir, name) {
  const file = path.join(dir, name);
  const slug = name.replace(/\.md$/, "");
  const { data, body } = parseFrontmatter(fs.readFileSync(file, "utf8"), name);
  if (data.draft != null && typeof data.draft !== "boolean") throw new Error(`${name}: draft must be true or false`);
  if (data.draft === true) return null;
  if (!SLUG_RE.test(slug)) throw new Error(`${name}: file name must be a lowercase-hyphen slug`);
  for (const field of REQUIRED) {
    const v = data[field];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) {
      throw new Error(`${name}: missing required field "${field}"`);
    }
  }
  if (!Array.isArray(data.tags)) throw new Error(`${name}: tags must be a list`);
  for (const field of ["date", "updated"]) {
    if (data[field] != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(data[field]))) throw new Error(`${name}: ${field} must be YYYY-MM-DD`);
  }
  const words = wordCount(body);
  return {
    slug,
    title: String(data.title),
    description: String(data.description),
    date: String(data.date),
    updated: data.updated ? String(data.updated) : null,
    author: String(data.author),
    tags: data.tags.map(String),
    image: String(data.image),
    imageAlt: String(data.imageAlt),
    canonical: data.canonical ? String(data.canonical) : `${SITE}/blog/${slug}`,
    body,
    minutes: Math.max(1, Math.round(words / 230)),
  };
}

/**
 * Published posts, newest first. Drafts and `*.handoff.md` notes are left out.
 * A post that fails to read is logged and skipped, so one bad file cannot take
 * down /blog, the feed or /sitemap.xml. Tests pass `{ strict: true }` to throw.
 */
function loadPosts(dir, { strict = false } = {}) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  return names
    .filter((n) => n.endsWith(".md") && !n.endsWith(".handoff.md") && !n.startsWith(".") && n.toLowerCase() !== "readme.md")
    .map((n) => {
      try {
        return readPost(dir, n);
      } catch (err) {
        if (strict) throw err;
        console.error(`blog: skipping ${n}: ${err.message}`);
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : a.date < b.date ? 1 : -1));
}

// ---------- page chrome ----------

function between(text, start, end, file) {
  const a = text.indexOf(start);
  const b = a === -1 ? -1 : text.indexOf(end, a);
  if (a === -1 || b === -1) throw new Error(`${file}: could not find "${start}" … "${end}"`);
  return text.slice(a, b + end.length);
}

/** Header, footer, icons and shared CSS from the throw reference page. */
function loadChrome(indexHtml) {
  const file = "public/index.html";
  const style = between(indexHtml, "<style>", "</style>", file).slice("<style>".length, -"</style>".length);
  const shared = style.slice(0, style.indexOf("/* ---------- throw picker"));
  const footerCss = style.slice(style.indexOf("/* ---------- site footer"));
  if (shared.length === style.length || footerCss.length === style.length) throw new Error(`${file}: style sections moved`);
  const sprite = between(indexHtml, '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"', "</symbol>\n</svg>", file);
  const blogCurrent = (html) => html.replace(/ aria-current="page"/g, "")
    .replace(/<a href="\/blog">/g, '<a href="/blog" aria-current="page">');
  const header = blogCurrent(between(indexHtml, '<header class="site-header">', "</header>", file));
  const footer = between(indexHtml, '<footer class="site-footer">', "</footer>", file);
  const head = between(indexHtml, '<link rel="preconnect" href="https://fonts.googleapis.com">', 'rel="stylesheet">', file);
  return { css: shared + footerCss, sprite, header, footer, head };
}

const BLOG_CSS = `
/* ---------- blog ---------- */
.blog-hero{padding:3rem 0 1.5rem}
.blog-hero h1{font-size:clamp(2.5rem,6vw,3.75rem);margin-bottom:.75rem}
.blog-hero p{color:var(--muted-foreground);font-size:1.125rem;max-width:42rem}
.post-grid{display:grid;gap:1.5rem;padding:1rem 0 4rem}
@media (min-width:768px){.post-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.post-card{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;color:var(--foreground);transition:border-color .15s ease,transform .15s ease}
.post-card:hover{border-color:var(--border-strong);text-decoration:none;transform:translateY(-2px)}
.post-card img{width:100%;height:auto;aspect-ratio:1200/630;object-fit:cover;display:block;background:var(--secondary)}
.post-card .body{padding:1.25rem 1.5rem 1.5rem;display:grid;gap:.5rem}
.post-card h2{font-size:1.75rem}
.post-card p{color:var(--muted-foreground)}
.meta{display:flex;flex-wrap:wrap;gap:.25rem .75rem;color:var(--muted-foreground);font-size:.875rem}
.tags{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none}
.tags li{font-size:.75rem;padding:.125rem .625rem;border:1px solid var(--border);border-radius:999px;color:var(--primary-light)}
.empty{padding:3rem;text-align:center;background:var(--card);border:1px solid var(--border);border-radius:var(--radius);margin-bottom:4rem;color:var(--muted-foreground)}
.article{max-width:46rem;margin:0 auto;padding:2.5rem 0 4rem}
.article .crumbs{font-size:.875rem;margin-bottom:1.5rem;color:var(--muted-foreground)}
.article h1{font-size:clamp(2.25rem,5vw,3.25rem);margin-bottom:1rem}
.article .lede{color:var(--muted-foreground);font-size:1.125rem;margin-bottom:1rem}
.article .cover{margin:1.5rem 0 2rem;border-radius:var(--radius);overflow:hidden;border:1px solid var(--border)}
.article .cover img{width:100%;height:auto;display:block}
.prose{font-size:1.0625rem;line-height:1.75}
.prose>*+*{margin-top:1.1em}
.prose h2{font-family:var(--font-display);font-weight:400;letter-spacing:.025em;text-transform:uppercase;font-size:2rem;line-height:1.1;margin-top:2em;color:var(--foreground)}
.prose h3,.prose h4,.prose h5,.prose h6{font-size:1.25rem;margin-top:1.6em}
.prose ul,.prose ol{padding-left:1.5rem;display:grid;gap:.4em}
.prose li::marker{color:var(--primary)}
.prose blockquote{border-left:3px solid var(--primary);padding:.25rem 0 .25rem 1rem;color:var(--muted-foreground)}
.prose code{font-size:.9em;background:var(--secondary);padding:.1em .35em;border-radius:4px}
.prose pre{background:var(--card);border:1px solid var(--border);border-radius:var(--radius-sm);padding:1rem;overflow:auto}
.prose pre code{background:none;padding:0}
.prose hr{border:0;border-top:1px solid var(--border);margin:2.5em 0}
.prose img{max-width:100%;height:auto;border-radius:var(--radius-sm)}
.prose a{text-decoration:underline;text-underline-offset:2px}
.prose .table-scroll{max-width:100%;overflow-x:auto;margin:1.5rem 0}
.prose .table-scroll:focus-visible{outline:2px solid var(--primary);outline-offset:3px}
.prose table{width:100%;border-collapse:collapse;font-size:.9rem}
.prose th,.prose td{padding:.75rem;border:1px solid var(--border);text-align:left;vertical-align:top;min-width:9rem}
.prose th{background:var(--secondary);color:var(--foreground)}
.prose th:first-child,.prose td:first-child{min-width:4rem;font-weight:600}
.post-footer{margin-top:3rem;padding-top:1.5rem;border-top:1px solid var(--border);display:grid;gap:1rem}
.more{display:grid;gap:.75rem;list-style:none}
`;

const MENU_SCRIPT = '<script type="module" src="/src/site.js"></script>';

function absolute(url) {
  return /^https?:\/\//i.test(url) ? url : `${SITE}${url.startsWith("/") ? "" : "/"}${url}`;
}

function formatDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

function jsonLd(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

function layout(chrome, { title, description, canonical, image, imageAlt, type, extraHead = "", body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate" type="application/rss+xml" title="${BLOG_TITLE}" href="/blog/feed.xml">
<meta name="theme-color" content="#0A0A0B">
<meta property="og:site_name" content="Jiu Jitsu Tools">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}">
${image ? `<meta property="og:image" content="${escapeHtml(absolute(image))}">
<meta property="og:image:alt" content="${escapeHtml(imageAlt || "")}">
<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
${extraHead}
${chrome.head}
<style>${chrome.css}${BLOG_CSS}</style>
</head>
<body>
${chrome.sprite}
${chrome.header}
<main id="main" class="shell">
${body}
</main>
${chrome.footer}
${MENU_SCRIPT}
</body>
</html>
`;
}

function renderIndex(chrome, posts) {
  const cards = posts.map((p) => `<a class="post-card" href="/blog/${p.slug}">
  <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.imageAlt)}" width="1200" height="630" loading="lazy">
  <div class="body">
    <h2 class="display">${escapeHtml(p.title)}</h2>
    <div class="meta"><time datetime="${p.date}">${formatDate(p.date)}</time><span>${p.minutes} min read</span><span>${escapeHtml(p.author)}</span></div>
    <p>${escapeHtml(p.description)}</p>
  </div>
</a>`).join("\n");
  const body = `<section class="blog-hero">
  <h1 class="display">Blog</h1>
  <p>${escapeHtml(BLOG_DESCRIPTION)}</p>
</section>
${posts.length ? `<section class="post-grid" aria-label="Articles">\n${cards}\n</section>` : '<p class="empty">No articles yet. In the meantime, explore <a href="/">all 68 Kodokan throws</a>.</p>'}`;
  return layout(chrome, {
    title: `${BLOG_TITLE} | Judo Throws and Jiu-Jitsu Training`,
    description: BLOG_DESCRIPTION,
    canonical: `${SITE}/blog`,
    type: "website",
    extraHead: jsonLd({
      "@context": "https://schema.org",
      "@type": "Blog",
      name: BLOG_TITLE,
      url: `${SITE}/blog`,
      description: BLOG_DESCRIPTION,
      blogPost: posts.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${SITE}/blog/${p.slug}`, datePublished: p.date })),
    }),
    body,
  });
}

function renderPost(chrome, post, posts) {
  const { html } = renderMarkdown(post.body);
  const others = posts.filter((p) => p.slug !== post.slug).slice(0, 3);
  const body = `<article class="article">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/blog">Blog</a></nav>
  <h1 class="display">${escapeHtml(post.title)}</h1>
  <p class="lede">${escapeHtml(post.description)}</p>
  <div class="meta">
    <span>By ${escapeHtml(post.author)}</span>
    <time datetime="${post.date}">${formatDate(post.date)}</time>
    ${post.updated ? `<span>Updated <time datetime="${post.updated}">${formatDate(post.updated)}</time></span>` : ""}
    <span>${post.minutes} min read</span>
  </div>
  <figure class="cover"><img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt)}" width="1200" height="630"></figure>
  <div class="prose">
${html}
  </div>
  <footer class="post-footer">
    <ul class="tags" aria-label="Tags">${post.tags.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
    ${others.length ? `<h2 class="display">More from the blog</h2>\n    <ul class="more">${others.map((p) => `<li><a href="/blog/${p.slug}">${escapeHtml(p.title)}</a></li>`).join("")}</ul>` : ""}
    <p><a href="/">Explore all 68 Kodokan throws</a></p>
  </footer>
</article>`;
  return layout(chrome, {
    title: `${post.title} | Jiu Jitsu Tools`,
    description: post.description,
    canonical: post.canonical,
    image: post.image,
    imageAlt: post.imageAlt,
    type: "article",
    extraHead: [
      `<meta property="article:published_time" content="${post.date}">`,
      post.updated ? `<meta property="article:modified_time" content="${post.updated}">` : "",
      `<meta name="author" content="${escapeHtml(post.author)}">`,
      jsonLd({
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: post.title,
        description: post.description,
        image: absolute(post.image),
        datePublished: post.date,
        dateModified: post.updated || post.date,
        author: { "@type": "Person", name: post.author },
        publisher: { "@type": "Organization", name: "Jiu Jitsu Tools", url: SITE },
        mainEntityOfPage: post.canonical,
        keywords: post.tags.join(", "),
      }),
    ].filter(Boolean).join("\n"),
    body,
  });
}

function renderFeed(posts) {
  const items = posts.map((p) => `  <item>
    <title>${escapeHtml(p.title)}</title>
    <link>${SITE}/blog/${p.slug}</link>
    <guid isPermaLink="true">${SITE}/blog/${p.slug}</guid>
    <pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate>
    <description>${escapeHtml(p.description)}</description>
${p.tags.map((t) => `    <category>${escapeHtml(t)}</category>`).join("\n")}
  </item>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${BLOG_TITLE}</title>
  <link>${SITE}/blog</link>
  <description>${escapeHtml(BLOG_DESCRIPTION)}</description>
  <language>en-us</language>
  <atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>
`;
}

function renderSitemap(posts) {
  const urls = [
    `  <url><loc>${SITE}/</loc></url>`,
    `  <url><loc>${SITE}/gokyo</loc></url>`,
    `  <url><loc>${SITE}/blog</loc>${posts[0] ? `<lastmod>${posts.reduce((m, p) => ((p.updated || p.date) > m ? p.updated || p.date : m), "")}</lastmod>` : ""}</url>`,
    ...posts.filter((p) => p.canonical === `${SITE}/blog/${p.slug}`)
      .map((p) => `  <url><loc>${SITE}/blog/${p.slug}</loc><lastmod>${p.updated || p.date}</lastmod></url>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
}

const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };
const IMAGE_RE = /^\/blog\/images\/[a-z0-9][a-z0-9-]*\.(png|jpe?g|webp|svg)$/;

/**
 * Builds the blog handler for a site root. Returns
 * `{ status, headers, body }` for a blog route, or null for any other path.
 * Posts are re-read on each request so a merged post needs no code change.
 */
function createBlog(root) {
  const contentDir = path.join(root, "content", "blog");
  const imageDir = path.join(root, "public", "blog", "images");
  const chrome = loadChrome(fs.readFileSync(path.join(root, "public", "index.html"), "utf8"));
  const html = (body, status = 200) => ({ status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" }, body });

  return function route(urlPath) {
    if (urlPath === "/sitemap.xml") {
      return { status: 200, headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" }, body: renderSitemap(loadPosts(contentDir)) };
    }
    if (urlPath !== "/blog" && !urlPath.startsWith("/blog/")) return null;
    if (urlPath === "/blog/") return { status: 308, headers: { Location: "/blog" }, body: "" };
    if (urlPath === "/blog") return html(renderIndex(chrome, loadPosts(contentDir)));
    if (urlPath === "/blog/feed.xml") {
      return { status: 200, headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=300" }, body: renderFeed(loadPosts(contentDir)) };
    }
    if (IMAGE_RE.test(urlPath)) {
      try {
        const body = fs.readFileSync(path.join(imageDir, path.basename(urlPath)));
        return { status: 200, headers: { "Content-Type": IMAGE_TYPES[path.extname(urlPath)], "Cache-Control": "public, max-age=86400" }, body };
      } catch {
        return { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: "Not found" };
      }
    }
    const slug = urlPath.slice("/blog/".length).replace(/\/$/, "");
    if (urlPath.endsWith("/") && SLUG_RE.test(slug)) return { status: 308, headers: { Location: `/blog/${slug}` }, body: "" };
    const posts = SLUG_RE.test(slug) ? loadPosts(contentDir) : [];
    const post = posts.find((p) => p.slug === slug);
    if (!post) {
      return html(layout(chrome, {
        title: "Article not found | Jiu Jitsu Tools",
        description: BLOG_DESCRIPTION,
        canonical: `${SITE}/blog`,
        type: "website",
        extraHead: '<meta name="robots" content="noindex">',
        body: '<section class="blog-hero"><h1 class="display">Article not found</h1><p>That article does not exist or is not published yet. <a href="/blog">Back to the blog</a>.</p></section>',
      }), 404);
    }
    return html(renderPost(chrome, post, posts));
  };
}

module.exports = { createBlog, loadPosts, parseFrontmatter, renderMarkdown, renderFeed, renderSitemap, SITE };
