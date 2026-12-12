// Tiny visit counter for the private /visitor page. Never blocks or breaks the site.
(function () {
  try {
    if (localStorage.getItem("mersad_me") === "1") return; // the owner's own devices
    var rid = function () { return Math.random().toString(36).slice(2) + Date.now().toString(36); };
    var vid = localStorage.getItem("mersad_vid");
    if (!vid) { vid = rid(); localStorage.setItem("mersad_vid", vid); }
    var sid = rid();
    var start = Date.now();
    var visibleMs = 0, shownAt = document.hidden ? 0 : start;
    var maxScroll = 0, wa = 0;
    var device = /iPad|Tablet/i.test(navigator.userAgent) ? "tablet"
      : /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "phone" : "desktop";

    addEventListener("scroll", function () {
      var h = document.documentElement.scrollHeight - innerHeight;
      if (h > 0) maxScroll = Math.max(maxScroll, Math.round(scrollY / h * 100));
    }, { passive: true });
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[href*='wa.me'], a[href*='whatsapp'], [data-wa], [data-order-send]");
      if (a) { wa++; send(); }
    }, true);

    function seconds() {
      return Math.round((visibleMs + (shownAt ? Date.now() - shownAt : 0)) / 1000);
    }
    function send() {
      var body = JSON.stringify({
        sid: sid, vid: vid, path: location.pathname + location.search, ref: document.referrer,
        device: device, screen: screen.width + "x" + screen.height, lang: navigator.language,
        sec: seconds(), scroll: maxScroll, wa: wa
      });
      try {
        fetch("/api/hit", { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true }).catch(function () {});
      } catch (e) {}
    }

    var timer = null;
    function startBeat() { if (!timer) timer = setInterval(send, 15000); }
    function stopBeat() { clearInterval(timer); timer = null; }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (shownAt) { visibleMs += Date.now() - shownAt; shownAt = 0; }
        send(); stopBeat();
      } else {
        shownAt = Date.now(); send(); startBeat();
      }
    });
    send();
    if (!document.hidden) startBeat();
  } catch (e) {}
})();
