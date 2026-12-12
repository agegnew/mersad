// Live "who's on the site" for the private /visitor page. Nothing is stored anywhere:
// each open page joins a Supabase Realtime presence channel and leaves when it closes.
// Loads late and never blocks or breaks the site.
(function () {
  try {
    if (localStorage.getItem("mersad_me") === "1") return; // the owner's own devices
  } catch (e) {}
  var SB_URL = "https://wvguryffzamcksuiyjsb.supabase.co";
  var SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind2Z3VyeWZmemFtY2tzdWl5anNiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQzMjEwNzksImV4cCI6MjA3OTg5NzA3OX0.O6Pf1STfvwkvgTmifILCt9_9a1dll3kPpn_Adk0NZ8w";

  var sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var since = new Date().toISOString();
  var maxScroll = 0, wa = 0, channel = null, joined = false, dirty = false;
  var ua = navigator.userAgent;
  var device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "phone" : "desktop";
  var os = /iPhone|iPad/i.test(ua) ? "iPhone" : /Android/i.test(ua) ? "Android" : /Mac/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows" : "";
  var geo = {};

  addEventListener("scroll", function () {
    var h = document.documentElement.scrollHeight - innerHeight;
    if (h > 0) {
      var s = Math.min(100, Math.round(scrollY / h * 100));
      if (s > maxScroll) { maxScroll = s; dirty = true; }
    }
  }, { passive: true });
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href*='wa.me'], a[href*='whatsapp'], [data-wa], [data-order-send]");
    if (a) { wa++; push(); }
  }, true);

  function meta() {
    return {
      sid: sid, since: since, city: geo.city || null, region: geo.region || null, country: geo.country || null,
      device: device, os: os, ref: document.referrer || "", scroll: maxScroll, wa: wa, lang: navigator.language
    };
  }
  function push() {
    dirty = false;
    if (channel && joined && !document.hidden) channel.track(meta());
  }

  function start() {
    fetch("/api/geo").then(function (r) { return r.json(); }).catch(function () { return {}; })
      .then(function (g) {
        geo = g || {};
        return import("https://esm.sh/@supabase/supabase-js@2");
      })
      .then(function (m) {
        var sb = m.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
        channel = sb.channel("mersad-live", { config: { presence: { key: sid } } });
        channel.subscribe(function (status) {
          if (status === "SUBSCRIBED") { joined = true; push(); }
        });
        setInterval(function () { if (dirty) push(); }, 10000);
        document.addEventListener("visibilitychange", function () {
          if (!joined) return;
          if (document.hidden) channel.untrack(); else push();
        });
      })
      .catch(function () {});
  }

  // Wait until the site has loaded so this never slows the 3D cup.
  function later() { setTimeout(start, 1500); }
  if (document.readyState === "complete") later(); else addEventListener("load", later);
})();
