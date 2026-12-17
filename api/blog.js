// Vercel entry for the blog. Rewrites in vercel.json send /blog, /blog/*,
// and /sitemap.xml here with the original path in ?path=.
const path = require("path");
const { createBlog } = require("../lib/blog");

const blog = createBlog(path.join(__dirname, ".."));

module.exports = (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    return res.end("Method not allowed");
  }
  const raw = new URL(req.url, "http://localhost").searchParams.get("path") || "/blog";
  const page = blog(raw.startsWith("/") ? raw : `/${raw}`);
  if (!page) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }
  res.writeHead(page.status, page.headers);
  return res.end(req.method === "HEAD" ? undefined : page.body);
};
