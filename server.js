// Zero-dependency static server + video search proxy.
// Forwards --port / --host CLI args (e.g. `npm run dev -- --port 7100 --host 0.0.0.0`).
const http = require("http");
const fs = require("fs");
const path = require("path");
const { createSearchHandler } = require("./lib/search");
const { createBlog } = require("./lib/blog");

function arg(name, fallback) {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.split("=")[1];
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

const PORT = Number(arg("port", process.env.PORT || 7100));
const HOST = arg("host", "0.0.0.0");
const ROOT = path.join(__dirname, "public");
const handleSearch = createSearchHandler(fetch);
const blog = createBlog(__dirname);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// Only these files are public. Repository files and server code are never served.
const PUBLIC_FILES = new Set([
  "/index.html", "/src/main.js", "/src/throws.js", "/favicon.svg",
  "/robots.txt", "/gokyo.html", "/src/site.js",
]);
// Clean URLs for HTML pages; Vercel maps the same paths in vercel.json.
const ROUTES = { "/": "/index.html", "/gokyo": "/gokyo.html" };

http.createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400);
    return res.end("Bad request");
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    return res.end("Method not allowed");
  }
  if (urlPath === "/api/search") {
    if (req.method === "HEAD") {
      res.writeHead(405, { Allow: "GET" });
      return res.end();
    }
    return handleSearch(req, res);
  }
  let page;
  try {
    page = blog(urlPath);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Server error");
  }
  if (page) {
    res.writeHead(page.status, page.headers);
    return res.end(req.method === "HEAD" ? undefined : page.body);
  }
  const filePath = ROUTES[urlPath] || urlPath;
  if (!PUBLIC_FILES.has(filePath)) {
    res.writeHead(404);
    return res.end("Not found");
  }
  fs.readFile(path.join(ROOT, filePath), (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const contentType = filePath.endsWith(".xml") ? "application/xml; charset=utf-8"
      : filePath.endsWith(".txt") ? "text/plain; charset=utf-8"
      : MIME[path.extname(filePath)];
    res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "public, max-age=300" });
    res.end(req.method === "HEAD" ? undefined : data);
  });
}).listen(PORT, HOST, () => console.log(`Jiu Jitsu Tools: http://localhost:${PORT}/`));
