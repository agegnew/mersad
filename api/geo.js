// Tells the page which city/country the visitor is in (from Vercel's headers). Stores nothing.
const dec = (v) => {
  if (!v) return null;
  try { return decodeURIComponent(v); } catch (e) { return v; }
};

module.exports = function (req, res) {
  const h = req.headers;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({
    country: h["x-vercel-ip-country"] || null,
    region: dec(h["x-vercel-ip-country-region"]),
    city: dec(h["x-vercel-ip-city"]),
  }));
};
