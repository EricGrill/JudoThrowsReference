# Jiu Jitsu Tools blog style

How articles on https://jiujitsutools.com/blog are written. PostForge and
writing agents read this file before drafting a post.

## Audience and purpose

Readers are hobbyist grapplers: white to purple belts in Brazilian Jiu-Jitsu,
judoka who also roll, and adults thinking about their first class. They come
to the site for the throw reference and the calculators, timer, and gi sizing
tools. Each article should help them train better or decide something
specific, and point to the tool that helps when one fits.

Good topics: judo throws and how they adapt to BJJ, takedowns for guard
players, gi sizing and gi checks, weight classes and weigh-ins, round pacing
and conditioning, belt progression, and getting started at a gym.

## Voice

- Plain, direct, and practical. Write the way a helpful training partner
  explains something after class.
- Short sentences. One idea per paragraph.
- Use the Japanese throw name with its English meaning the first time, for
  example *seoi-nage* (shoulder throw). Match the names in the throw
  reference on the homepage.
- Say what to do. Avoid hype, filler intros, and "in today's world" openers.
- Do not invent personal experiences, students, quotes, or results. The
  author is Eric Grill unless the post says otherwise.
- Safety first: flag throws that are banned or risky in training (for example
  *kani-basami*) and say how to practise safely.

## Facts and sources

- Rules change. Check IBJJF, ADCC, IJF, and Kodokan rules against the current
  official source and link it. Say when you checked a schedule, price, or rule.
- Link to the source for any number or rule you quote.
- Disclose relationships. Posts that mention Elizabethtown Jiu-Jitsu say that
  the author leads open mat there.

## Links

- Link to the tool the reader can use next: `/` (throw reference),
  `/belt-calculator`, `/competition-weight`, `/training-timer`,
  `/gi-size-calculator`.
- Link to related posts as `/blog/<slug>`.

## Format

- One Markdown file per post in `content/blog/<slug>.md`. The slug is the file
  name: lowercase words joined by hyphens. Never rename a published post.
- Frontmatter follows the shared blog-seo-kit contract (see `.pages.yml`):
  `title` (30–60 characters), `description` (110–160), `date` (YYYY-MM-DD),
  `author`, 1–5 `tags`, `image`, `imageAlt`; optional `updated`, `canonical`,
  and `draft`.
- Keep `draft: true` until Eric approves the post. Drafts are never shown on
  the site, in the feed, or in the sitemap.
- Cover images live in `public/blog/images/` (1200×630 PNG or JPG) and are
  referenced as `/blog/images/<file>`. Alt text describes what the image shows.
- Start the body with the answer or the main point, not the title. Use `##`
  section headings (the title is the page's only `#` heading), lists for steps
  and checklists, and **bold** sparingly.
- Supported Markdown: headings, paragraphs, bulleted and numbered lists,
  links, images, block quotes, inline code, code blocks, bold, italics, and
  horizontal rules, and pipe tables. Tables require leading and trailing `|`
  on every row, a `| --- | --- |` delimiter row, and the same number of cells
  in each row. Escape literal pipes inside cells as `\|`. Tables scroll
  horizontally on small screens; alignment markers are accepted but all
  cells render left-aligned. Raw HTML is not rendered.

## Before you open a PR

```sh
npm ci
npm run check:posts   # blog-seo-kit frontmatter and .pages.yml checks
npm test
npm start             # then open http://localhost:7100/blog
```
