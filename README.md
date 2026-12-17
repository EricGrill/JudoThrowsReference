# Jiu Jitsu Tools

A searchable reference for all 68 Kodokan judo throws, published at
https://jiujitsutools.com/. Pick a throw, read its description and key points,
find videos for your training context, and save personal notes in your browser.

## Run and verify

```bash
npm start
npm run dev -- --port 8000 --host 127.0.0.1
npm test
npm run check
npm run build
```

No runtime dependencies or compilation are required. Run `npm ci` once to install
the blog-seo-kit checker used by `npm run check:posts` and `npm run build`. The existing container deployment
uses Node 24. The default port is 7100. Set `PORT` or pass `--port` to override it.

## Features

- All 68 official throws with kanji, translation, classification, descriptions,
  and key points. Competition-banned techniques are flagged.
- Filter the catalog and use previous, next, or random within the filtered list.
- Add video search context such as "for BJJ", "no gi", or a coach's name.
- Save notes immediately in local storage. If storage is blocked, notes remain
  available for the current page session and the app explains that limitation.
- A printable Gokyo-no-waza chart at `/gokyo`: the 40 throws in their five sets
  of eight, colored by throw type. Each throw links to `/#<throw-id>`, which opens
  it in the reference.
- Follow the navigation links to the existing timer and calculators. These
  routes are provided by the site's existing service behind the production proxy.

## Blog

`/blog` is served by this app from Markdown files in `content/blog/` (one file
per post, slug = file name), with `/blog/<slug>`, `/blog/feed.xml` (RSS), and
`/sitemap.xml` generated from the same files. Posts follow the fleet blog
contract from [blog-seo-kit](https://github.com/EricGrill/blog-seo-kit):
`.pages.yml` holds the Pages CMS field list PostForge reads, `STYLE.md` is the
writing guide, and `npm run check:posts` validates every post's frontmatter
and the `.pages.yml` field block. Posts with `draft: true` never appear on the
site, in the feed, or in the sitemap. Cover images live in
`public/blog/images/`. Rendering is dependency-free (`lib/blog.js`); the page
header, footer, icons, and design tokens are read from `public/index.html`, so
the blog always matches the throw reference.

## Design

The page uses the same "Midnight Dojo" design as the calculators, timer, and blog
that share this domain (served from `sites/jiujitsutools` in the BjjChat
repository): near-black surfaces, gold accent, Bebas Neue headings, DM Sans body
text, and the same header, navigation, and footer. The tokens at the top of the
`<style>` block in `public/index.html` mirror that site's `globals.css`. Change the
palette, fonts, header, or footer in both places together so the domain keeps
reading as one website.

## Video search

`GET /api/search?q=...` fetches YouTube's public results page and returns up to
12 unique video IDs, titles, and channels. Queries are limited to 200 characters;
upstream requests time out after eight seconds. Successful results are cached
for five minutes, with at most 100 cached queries and 20 concurrent upstream
searches per process.

The browser makes one same-origin request with a ten-second timeout and always
shows a direct YouTube search link immediately. Embedded search is best effort:
YouTube can block server requests or change its page format. A failed search
leaves the direct link usable without cycling through public gateways.

The Node server serves an explicit list of public assets from `public/`. It never
exposes Git metadata, package files, deployment files, or server source. Vercel
uses the same directory as its static output and `api/search.js` for video search.

## GitLab, Vercel, and Linear releases

GitLab is the canonical source:
[eric/JudoThrowsReference](https://gitlab.lab.ericgrill.com/eric/JudoThrowsReference),
GitLab project 213. Merge requests and branches run the tests and syntax checks. A
pipeline for protected `main` also deploys that commit to the Vercel project
`jiujitsutools-reference`, checks the home page, browser script, and video API
validation, then creates a completed release in
[Jiu Jitsu Tools Production](https://linear.app/chainbytes/pipeline/jiu-jitsu-tools-production/releases).
Each Linear release includes the Vercel deployment and GitLab pipeline links.

The existing GitHub to DigitalOcean deployment and the public `jiujitsutools.com`
DNS remain unchanged. The Vercel project is separate from the BjjChat tools project
and has no custom domain attached.

Jobs run on the shared instance runner (`tags: [shared]`). Before the first release,
add these project variables under **Settings > CI/CD > Variables**:

- `VERCEL_TOKEN`: a durable token scoped to `jiujitsutools-reference` in the
  `eric-grills-projects-3fe3aef7` team.
- `LINEAR_ACCESS_KEY`: the access key shown by **Jiu Jitsu Tools Production** in
  Linear's release settings.
- `VERCEL_AUTOMATION_BYPASS_SECRET`: the project's **Protection Bypass for
  Automation** secret (Vercel > `jiujitsutools-reference` > Settings > Deployment
  Protection). The project's Vercel Authentication covers its `*.vercel.app` URLs,
  so the smoke checks get HTTP 401 without it and the job stops before the release.

For these variables, use **Masked and hidden**, enable **Protect variable**, disable
variable expansion, and leave the environment scope as `*`. Keep `main` protected
and pipeline debug tracing disabled. Until `VERCEL_TOKEN` and `LINEAR_ACCESS_KEY` exist, the `production`
job fails with the missing variable name and no deployment occurs.

Later merges to `main` release automatically. If `linear_release` fails,
retry that job while its deployment artifact is available; this does not redeploy.
Re-running an older `production` job publishes that older commit as a rollback.

## Structure

```text
public/index.html      markup, design system, and public metadata
public/gokyo.html      Gokyo chart, generated by `npm run chart`; do not edit by hand
public/src/site.js     header menu, footer year, and print button for the chart page
public/src/throws.js   the 68-throw catalog
public/src/main.js     interface, notes, and video search
public/               site icon, crawler instructions, and sitemap
api/search.js          Vercel Node function for video search
scripts/gokyo-chart.mjs builds public/gokyo.html from the catalog and homepage chrome
lib/search.js          shared bounded YouTube search handler
server.js              public asset server for the existing container deployment
vercel.json            security headers for Vercel responses
tests/                 dependency-free browser logic and HTTP tests
docs/launch-plan.md    bounded implementation and verification plan
```

## Credits

The throw list and classification follow the Kodokan nage-waza as documented in
[Wikipedia's List of Kodokan judo techniques](https://en.wikipedia.org/wiki/List_of_Kodokan_judo_techniques),
licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Descriptions and key points were written for this app. Videos belong to their
respective channels. See [LICENSE](LICENSE) for the application code license.
