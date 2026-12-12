// Visitor counter: the page pings this every 15 s while it is open.
// Vercel adds the visitor's city and country as request headers; we pass them on to Supabase.
const SB_URL = "https://wvguryffzamcksuiyjsb.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind2Z3VyeWZmemFtY2tzdWl5anNiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQzMjEwNzksImV4cCI6MjA3OTg5NzA3OX0.O6Pf1STfvwkvgTmifILCt9_9a1dll3kPpn_Adk0NZ8w";

const cut = (v, n) => (v == null ? null : String(v).slice(0, n));
const num = (v, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(n, max)) : 0;
};
const dec = (v) => {
  if (!v) return null;
  try { return decodeURIComponent(v); } catch (e) { return v; }
};

module.exports = async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.statusCode = 204; return res.end(); }
  try {
    let b = req.body;
    if (typeof b === "string") b = JSON.parse(b || "{}");
    if (!b || !b.sid) { res.statusCode = 204; return res.end(); }
    const h = req.headers;
    const ip = (h["x-real-ip"] || String(h["x-forwarded-for"] || "").split(",")[0] || "").trim();
    const row = {
      sid: cut(b.sid, 64),
      vid: cut(b.vid, 64),
      path: cut(b.path, 200),
      ref: cut(b.ref, 300),
      device: cut(b.device, 20),
      screen: cut(b.screen, 20),
      lang: cut(b.lang, 20),
      sec: num(b.sec, 86400),
      scroll: num(b.scroll, 100),
      wa: num(b.wa, 1000),
      country: cut(h["x-vercel-ip-country"], 8),
      region: cut(dec(h["x-vercel-ip-country-region"]), 64),
      city: cut(dec(h["x-vercel-ip-city"]), 100),
      ip: cut(ip, 64),
      ua: cut(h["user-agent"], 400),
    };
    await fetch(SB_URL + "/rest/v1/rpc/mersad_hit", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SB_KEY, Authorization: "Bearer " + SB_KEY },
      body: JSON.stringify({ p: row }),
    });
  } catch (e) { /* never break the page */ }
  res.statusCode = 204;
  res.end();
};
