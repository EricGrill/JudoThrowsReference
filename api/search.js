const { createSearchHandler } = require("../lib/search");

const handleSearch = createSearchHandler();

module.exports = (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (req.method !== "GET") {
    res.writeHead(405, { Allow: "GET" });
    return res.end("Method not allowed");
  }
  return handleSearch(req, res);
};
