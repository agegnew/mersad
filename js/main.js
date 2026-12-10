// Builds the whole page from window.SHOP (js/config.js), runs the WhatsApp order, and the scroll story.
import { createCup, createBeanMorph } from './scenes.js';

const S = window.SHOP;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduced) document.documentElement.classList.add('reduced');
// a reload should replay the cup story from the top, not land halfway through a pinned scene
if (!reduced && !location.hash && 'scrollRestoration' in history) { history.scrollRestoration = 'manual'; window.scrollTo(0, 0); }

const IMG = (name, small = false) => `assets/img/${name}${small ? '-s' : ''}.webp`;
// prices: whole numbers as-is, otherwise 2 decimals (26.40, not 26.4 or 105.60000000000001)
const num = (n) => { const r = Math.round(n * 100) / 100; return Number.isInteger(r) ? String(r) : r.toFixed(2); };
const money = (n) => `${S.currency} ${num(n)}`;

// tiny DOM helper: h('p', {class: 'x'}, 'text', childNode)
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid);
  return el;
}

/* ---------- theme + basic text ---------- */
const cssVars = { ground: '--ground', groundDeep: '--ground-deep', sand: '--sand', accent: '--accent', ink: '--ink' };
for (const [k, v] of Object.entries(cssVars)) if (S.colors[k]) document.documentElement.style.setProperty(v, S.colors[k]);
document.title = `${S.name}, ${S.area}`;
$('meta[name="description"]').setAttribute('content', `${S.tagline}. See the menu and order on WhatsApp.`);
$('meta[name="theme-color"]').setAttribute('content', S.colors.ground);

$$('[data-shop]').forEach((el) => { el.textContent = S[el.dataset.shop] ?? ''; });
const waLink = (text) => `https://wa.me/${S.whatsapp}?text=${encodeURIComponent(text)}`;
$$('[data-wa]').forEach((a) => { a.href = waLink(`Hi ${S.name}! `); });
$$('[data-call]').forEach((a) => { a.href = `tel:${S.phone.replace(/\s+/g, '')}`; });
$$('[data-maps]').forEach((a) => { a.href = S.mapsUrl; });
$$('[data-instagram]').forEach((a) => { if (S.instagram) a.href = `https://instagram.com/${S.instagram}`; else a.remove(); });
$$('[data-year]').forEach((el) => { el.textContent = `© ${new Date().getFullYear()}`; });
$$('[data-credit]').forEach((a) => { a.textContent = S.credit.label; a.href = S.credit.url; });

/* ---------- hero wordmark ---------- */
const heroName = $('[data-hero-name]');
const wordmark = h('span', { 'aria-hidden': 'true' }, [...S.name].map((ch) => h('span', { class: 'ch', text: ch === ' ' ? ' ' : ch })));
heroName.append(wordmark);
const chars = $$('.ch', wordmark);

function fitName() {
  const landscape = innerWidth / innerHeight >= 5 / 6;
  heroName.style.fontSize = '100px';
  const w = wordmark.getBoundingClientRect().width || 1;
  const size = (100 * innerWidth * (landscape ? 0.9 : 0.9)) / w;
  heroName.style.fontSize = `${Math.min(size, innerHeight * (landscape ? 0.42 : 0.16))}px`;
}
fitName();
document.fonts?.ready.then(fitName);
addEventListener('resize', fitName);

/* ---------- palm-frond shadows over the hero ---------- */
function drawFronds(canvas) {
  const w = (canvas.width = Math.round(canvas.clientWidth / 2));
  const hgt = (canvas.height = Math.round(canvas.clientHeight / 2));
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, hgt);
  g.fillStyle = 'rgba(0,0,0,0.42)';
  const frond = (x0, y0, x1, y1, cx, cy, len) => {
    const steps = 34;
    for (let i = 2; i < steps; i++) {
      const t = i / steps, it = 1 - t;
      const x = it * it * x0 + 2 * it * t * cx + t * t * x1;
      const y = it * it * y0 + 2 * it * t * cy + t * t * y1;
      const dx = 2 * it * (cx - x0) + 2 * t * (x1 - cx);
      const dy = 2 * it * (cy - y0) + 2 * t * (y1 - cy);
      const ang = Math.atan2(dy, dx);
      const L = len * Math.sin(Math.PI * (0.15 + t * 0.85)) * (1 - t * 0.35);
      for (const side of [-1, 1]) {
        g.save();
        g.translate(x, y);
        g.rotate(ang + side * 0.95);
        g.beginPath();
        g.ellipse(L / 2, 0, L / 2, Math.max(1.2, L * 0.05), 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
    g.lineWidth = Math.max(2, len * 0.05);
    g.strokeStyle = 'rgba(0,0,0,0.42)';
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
  };
  const s = Math.max(w, hgt);
  frond(-0.05 * w, -0.05 * hgt, 0.62 * w, 0.2 * hgt, 0.25 * w, 0.22 * hgt, s * 0.16);
  frond(1.05 * w, 0.02 * hgt, 0.45 * w, 0.36 * hgt, 0.85 * w, 0.32 * hgt, s * 0.14);
  frond(-0.08 * w, 0.75 * hgt, 0.4 * w, 0.95 * hgt, 0.12 * w, 0.98 * hgt, s * 0.12);
}
const frondCanvas = $('[data-fronds]');
const redrawFronds = () => drawFronds(frondCanvas);
redrawFronds();
addEventListener('resize', redrawFronds);

/* ---------- story ---------- */
const photosEl = $('[data-story-photos]');
const cutoutsEl = $('[data-story-cutouts]');
const stepsEl = $('[data-story-steps]');
S.story.forEach((st, i) => {
  photosEl.append(st.photo ? h('img', { src: IMG(st.photo), alt: '', loading: 'lazy', decoding: 'async' }) : h('img', { alt: '', hidden: true }));
  cutoutsEl.append(st.cutout
    ? h('img', { src: IMG(st.cutout), alt: '', loading: 'lazy', decoding: 'async', class: st.place === 'corner' ? 'is-corner' : null })
    : h('img', { alt: '', hidden: true }));
  stepsEl.append(h('li', { class: 'story__step' },
    h('span', { class: 'story__num', text: String(i + 1) }),
    h('h3', { text: st.title }),
    h('p', { text: st.text })));
});
// the photo the 3D seed turns into (sits exactly where the story cutouts sit)
const morphCfg = !reduced && S.storyMorph && S.story[S.storyMorph.afterStep + 1] ? S.storyMorph : null;
const morphImg = morphCfg
  ? h('img', { class: 'story__morph', src: IMG(morphCfg.image), alt: '', width: morphCfg.width, height: morphCfg.height, decoding: 'async' })
  : null;
if (morphImg) cutoutsEl.append(morphImg);
// captions that run alongside the 3D moment, in the same spot as the step text
const morphCaps = (morphCfg?.captions || []).map((c) => {
  const el = h('li', { class: 'story__step story__step--beat', 'aria-hidden': 'true' },
    h('h3', { text: c.title }),
    h('p', { text: c.text }));
  stepsEl.append(el);
  return { ...c, el };
});

/* ---------- menu data ---------- */
const items = new Map();
S.menu.forEach((cat) => cat.items.forEach((it) => items.set(it.id, it)));

/* ---------- house favourites ---------- */
const sigTrack = $('[data-sig-track]');
S.signatures.map((id) => items.get(id)).filter(Boolean).forEach((it) => {
  sigTrack.append(h('article', { class: 'sig__slide' },
    h('div', { class: 'sig__plate', 'aria-hidden': 'true' }),
    h('img', { class: 'sig__img', src: IMG(it.img), alt: it.name, loading: 'lazy', decoding: 'async' }),
    h('div', { class: 'sig__text' },
      h('h3', { class: 'sig__name', text: it.name }),
      h('p', { class: 'sig__desc', text: it.desc }),
      h('div', { class: 'sig__row' },
        h('span', { class: 'sig__price', text: money(it.price) }),
        h('button', { class: 'btn btn--ghost btn--small', type: 'button', 'data-add': it.id, text: 'Add to order' })))));
});

/* ---------- menu ---------- */
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const tabsEl = $('[data-menu-tabs]');
const panelsEl = $('[data-menu-panels]');
S.menu.forEach((cat, ci) => {
  const id = `cat-${slug(cat.category)}`;
  tabsEl.append(h('button', { class: 'menu__tab', type: 'button', 'data-jump': id, 'aria-current': ci === 0 ? 'true' : 'false', text: cat.category }));
  panelsEl.append(h('section', { class: 'menu__cat', id, 'aria-label': cat.category },
    h('h3', { text: cat.category }),
    h('ul', { class: 'menu__list' }, cat.items.map((it) => h('li', { class: 'item' },
      h('span', { class: 'item__plate' }, h('img', { class: 'item__img', src: IMG(it.img, true), alt: '', loading: 'lazy', decoding: 'async', width: 58, height: 58 })),
      h('div', { class: 'item__line' },
        h('span', { class: 'item__name', text: it.name }),
        h('span', { class: 'item__leader', 'aria-hidden': 'true' }),
        h('span', { class: 'item__price', text: num(it.price), 'aria-label': money(it.price) })),
      h('p', { class: 'item__desc', text: it.desc }),
      h('div', { class: 'item__qty', 'data-qty-for': it.id })))),
  ));
});

/* ---------- order (cart -> WhatsApp) ---------- */
const cart = new Map();
const orderEl = $('[data-order]');
const toastEl = $('[data-toast]');
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 1600);
}
function renderQty(id) {
  const it = items.get(id);
  const q = cart.get(id) || 0;
  $$(`[data-qty-for="${id}"]`).forEach((el) => {
    el.replaceChildren(q === 0
      ? h('button', { class: 'qbtn', type: 'button', 'data-inc': '', 'aria-label': `Add ${it.name}`, text: '+' })
      : h('span', { class: 'qty' },
        h('button', { class: 'qbtn', type: 'button', 'data-dec': '', 'aria-label': `Remove one ${it.name}`, text: '−' }),
        h('span', { class: 'qnum', text: String(q), 'aria-label': `${q} in your order` }),
        h('button', { class: 'qbtn', type: 'button', 'data-inc': '', 'aria-label': `Add another ${it.name}`, text: '+' })));
  });
}
function renderOrder() {
  let count = 0, total = 0;
  const lines = [];
  for (const [id, q] of cart) {
    const it = items.get(id);
    count += q; total += q * it.price;
    lines.push(`${q} × ${it.name} (${money(q * it.price)})`);
  }
  orderEl.classList.toggle('is-empty', count === 0);
  $('[data-order-total]').textContent = money(total);
  $('[data-order-count]').textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
  $('[data-order-send]').href = waLink(`Hi ${S.name}! I'd like to order:\n${lines.join('\n')}\nTotal: ${money(total)}`);
}
function setQty(id, q) {
  if (q <= 0) cart.delete(id); else cart.set(id, q);
  renderQty(id);
  renderOrder();
}
items.forEach((_, id) => renderQty(id));
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-inc],[data-dec],[data-add],[data-order-clear],[data-jump]');
  if (!t) return;
  if (t.matches('[data-jump]')) { scrollToEl($(`#${t.dataset.jump}`)); return; }
  if (t.matches('[data-order-clear]')) { const ids = [...cart.keys()]; cart.clear(); ids.forEach(renderQty); renderOrder(); return; }
  const id = t.dataset.add || t.closest('[data-qty-for]').dataset.qtyFor;
  const q = cart.get(id) || 0;
  if (t.matches('[data-dec]')) { setQty(id, q - 1); return; }
  setQty(id, q + 1);
  toast(`Added ${items.get(id).name}`);
});

/* ---------- place ---------- */
$('[data-gallery]').append(...S.gallery.map((g) => h('figure', {}, h('img', { src: IMG(g), alt: '', loading: 'lazy', decoding: 'async' }))));
// rating and reviews are optional: a shop without Google reviews just shows the gallery
if (S.rating) {
  const full = Math.round(S.rating.score);
  $('[data-rating]').append(
    h('p', { class: 'rating__score', text: S.rating.score.toFixed(1) }),
    h('p', { class: 'rating__stars', 'aria-label': `${S.rating.score} out of 5 stars`, text: '★'.repeat(full) + '☆'.repeat(5 - full) }),
    h('p', { class: 'rating__count' }, `From ${S.rating.count} Google reviews. `, h('a', { href: S.rating.url, target: '_blank', rel: 'noopener', text: 'Read them on Google' })),
  );
} else $('[data-rating]').remove();
if (S.reviews?.length) $('[data-reviews]').append(...S.reviews.map((r) => h('blockquote', { class: 'review' }, h('p', { text: `“${r.text}”` }), h('footer', { text: r.name }))));
else $('[data-reviews]').remove();

/* ---------- visit: hours, open status, map, QR ---------- */
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const toMin = (t) => { const [hh, mm] = t.split(':').map(Number); return hh * 60 + mm; };
function fmtTime(t) {
  const m = toMin(t) % 1440;
  if (m === 0) return 'midnight';
  const hh = Math.floor(m / 60), mm = m % 60;
  const h12 = ((hh + 11) % 12) + 1;
  return `${h12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${hh < 12 ? 'am' : 'pm'}`;
}
function nowInShop() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: S.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type).value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { day, min: Number(get('hour')) * 60 + Number(get('minute')) };
}
function openStatus() {
  const { day, min } = nowInShop();
  const span = (d) => { const hrs = S.hours[d]; if (!hrs) return null; let [o, c] = hrs.map(toMin); if (c <= o) c += 1440; return [o, c]; };
  const today = span(day), yest = span((day + 6) % 7);
  if (yest && min + 1440 < yest[1]) return { open: true, until: S.hours[(day + 6) % 7][1] };
  if (today && min >= today[0] && min < today[1]) return { open: true, until: S.hours[day][1] };
  for (let k = 0; k < 7; k++) {
    const d = (day + k) % 7, s = span(d);
    if (s && (k > 0 || min < s[0])) return { open: false, opens: S.hours[d][0], day: k === 0 ? '' : k === 1 ? ' tomorrow' : ` on ${DAY_NAMES[d]}` };
  }
  return { open: false };
}
const st = openStatus();
const statusEl = $('[data-open-status]');
statusEl.textContent = st.open ? `Open now, until ${fmtTime(st.until)}` : st.opens ? `Closed, opens${st.day} at ${fmtTime(st.opens)}` : 'Closed';
statusEl.classList.toggle('is-closed', !st.open);

const todayIdx = nowInShop().day;
const hoursEl = $('[data-hours]');
[1, 2, 3, 4, 5, 6, 0].forEach((d) => {
  const hrs = S.hours[d];
  hoursEl.append(h('tr', { class: d === todayIdx ? 'is-today' : null },
    h('td', { text: DAY_NAMES[d] }),
    h('td', { text: hrs ? `${fmtTime(hrs[0])} to ${fmtTime(hrs[1])}` : 'Closed' })));
});

const mapEl = $('[data-map]');
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return;
  mapEl.append(h('iframe', { src: `https://www.google.com/maps?q=${encodeURIComponent(S.mapQuery)}&output=embed`, title: `Map showing ${S.name}`, loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade' }));
  io.disconnect();
}, { rootMargin: '600px' }).observe(mapEl);

if (window.qrcode) {
  const qr = window.qrcode(0, 'M');
  qr.addData(S.siteUrl || location.href.split('#')[0]);
  qr.make();
  $('[data-qr]').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

/* ---------- smooth scroll + scroll story ---------- */
let lenis = null;
function scrollToEl(el) {
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: -8 });
  else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const el = $(a.getAttribute('href'));
  if (!el) return;
  e.preventDefault();
  scrollToEl(el);
}));

/* ---------- phones: steady touch glide ----------
   The finger drags the page 1:1. On release inside the scroll story (cup, story, favourites) the page glides on to
   the next scene at a steady pace, starting at the finger's speed: a flick can't fly through the animation, and a
   slow drag settles on the nearest scene. Below the favourites a release flings like a normal phone, but a fling
   back up stops on the last favourite. In the favourites, sideways swipes move the slides too.
   rests(): scroll positions where a scene is complete. slider(): the favourites' scroll range (see below). */
function touchGlide(lenis, { rests, slider }) {
  const FLICK = 150;     // px/s: a slower release just settles on the nearest scene
  const FLING = 0.42;    // s: how long a normal fling (below the story) keeps going, like a phone's own
  let g = null;          // the touch in progress
  // eases from slope s0 (the finger's speed, relative to the glide's average speed) to a gentle stop
  const easeFrom = (s0) => (x) => ((s0 - 2) * x + (3 - 2 * s0)) * x * x + s0 * x;
  function glide(to, v, { base = 0.45, perScreen = 0.65, max = 2.4 } = {}) {
    const from = lenis.animatedScroll, dist = Math.abs(to - from);
    if (dist < 1) return;
    const dur = Math.min(max, Math.max(0.6, base + (perScreen * dist) / innerHeight));
    const s0 = Math.min(2.2, Math.max(0, (v * Math.sign(to - from) * dur) / dist));
    lenis.scrollTo(to, { programmatic: false, duration: dur, easing: easeFrom(s0), force: true });
  }
  // next scene in the swipe's direction, or the nearest one for a slow release
  const pick = (R, pos, v) => (Math.abs(v) < FLICK
    ? R.reduce((a, b) => (Math.abs(b - pos) < Math.abs(a - pos) ? b : a))
    : v > 0 ? (R.find((r) => r > pos + 4) ?? R[R.length - 1]) : ([...R].reverse().find((r) => r < pos - 4) ?? R[0]));
  const within = (x, s) => x >= s.start - 2 && x <= s.end + 2;

  return (e) => {
    const ev = e.event, type = ev.type;
    if (!type.startsWith('touch')) return true;
    if (type === 'touchstart') {
      const pos = lenis.actualScroll, s = slider();
      g = {
        // the menu tabs and reviews scroll sideways by themselves (Lenis leaves them alone too)
        skip: !!ev.target.closest?.('[data-lenis-prevent-touch]'),
        side: pos >= s.from - 2 && pos <= s.to + 2 ? s : null,   // started on the pinned favourites
        dx: 0, dy: 0, axis: null, hist: [{ t: ev.timeStamp, d: 0 }],
      };
      return true;   // Lenis stops any glide under the finger
    }
    if (!g || g.skip) return true;

    if (type === 'touchmove') {
      g.dx += e.deltaX; g.dy += e.deltaY;
      if (!g.axis && Math.abs(g.dx) + Math.abs(g.dy) > 10) g.axis = g.side && Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
      if (g.axis === 'x') {
        // sideways on the favourites: scroll so the slides follow the finger, kept between the first and last slide
        const s = g.side, at = lenis.targetScroll;
        e.deltaY = Math.min(s.end, Math.max(s.start, at + e.deltaX * s.k)) - at;
      }
      g.hist.push({ t: ev.timeStamp, d: e.deltaY });
      if (g.hist.length > 12) g.hist.shift();
      return true;
    }

    // touchend: the release is ours (zeroed, so Lenis adds no fling of its own)
    e.deltaX = e.deltaY = 0;
    // finger speed over its last ~100 ms of movement (0 if it was held still before lifting)
    const hist = g.hist, lastMove = hist[hist.length - 1];
    let i0 = hist.length - 1;
    while (i0 > 1 && hist[i0 - 1].t >= lastMove.t - 100) i0--;
    const v = hist.length < 2 || ev.timeStamp - lastMove.t > 120 ? 0
      : (hist.slice(i0).reduce((a, h) => a + h.d, 0) / Math.max(8, lastMove.t - hist[i0 - 1].t)) * 1000;
    const pos = lenis.targetScroll, s = slider();
    const R = rests().filter((r) => r <= lenis.limit).sort((a, b) => a - b), last = R[R.length - 1];
    const slideTiming = { base: 0.35, perScreen: 0.35, max: 1.4 };
    if (g.axis === 'x') {
      glide(pick(R.filter((r) => within(r, s)), pos, v), v, slideTiming);
    } else if (pos < last - 2 || (pos <= last + 2 && v < 0)) {
      const to = pick(R, pos, v);
      glide(to, v, within(pos, s) && within(to, s) ? slideTiming : undefined);
    } else if (Math.abs(v) > 60) {
      const to = pos + v * FLING;
      if (to < last) glide(last, v);
      else lenis.scrollTo(to, { programmatic: false, lerp: 1 / (60 * FLING), force: true });
    }
    g = null;
    return true;
  };
}

let cup = null;
let heroScroll = null;   // the hero's scroll progress drives the cup
const bar = $('[data-bar]');
const hero = $('[data-hero]');
const heroFoot = $('[data-hero-foot]');

if (!reduced && window.gsap) {
  const { gsap, ScrollTrigger, SplitText } = window;
  gsap.registerPlugin(ScrollTrigger, SplitText);

  // Touch phones: Lenis takes over touch scrolling (syncTouch) so touchGlide() below can pace it: the finger drags
  // the page 1:1, and on release inside the scroll story the page glides on to the next scene at a steady pace.
  // Mouse/trackpad scrolling is untouched.
  const GLIDE = matchMedia('(hover: none) and (pointer: coarse)').matches;
  let onTouch = null;   // set once the story's positions are known (below)
  lenis = new window.Lenis(GLIDE
    ? { lerp: 0.1, syncTouch: true, virtualScroll: (e) => (onTouch ? onTouch(e) : true) }
    : { lerp: 0.1 });
  if (GLIDE) document.documentElement.classList.add('glide');
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);

  // load moment: wordmark rises letter by letter, then the cup, then the buttons
  // (the intro animates the letters' yPercent/opacity and the foot's CHILDREN; the scroll below animates the
  //  letters' y, the wordmark's and the foot's own opacity, so scrolling during the intro can't bring them back)
  const footParts = [...heroFoot.children];
  gsap.set(chars, { yPercent: 110, opacity: 0 });
  gsap.set(footParts, { opacity: 0, y: 24 });
  const intro = gsap.timeline({ delay: 0.15 });
  intro.to(chars, { yPercent: 0, opacity: 1, duration: 1.1, ease: 'expo.out', stagger: 0.045 }, 0)
    .to(footParts, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08 }, 0.6);

  // hero scroll: progress drives the cup; wordmark and buttons step aside
  heroScroll = ScrollTrigger.create({ trigger: hero, start: 'top top', end: 'bottom bottom', onUpdate: (self) => cup?.setProgress(self.progress) });
  // once the camera dives into the (light) latte, the bar needs its own background
  ScrollTrigger.create({ trigger: hero, start: () => `top+=${(hero.offsetHeight - innerHeight) * 0.55} top`, end: 'max', toggleClass: { targets: bar, className: 'is-solid' } });
  gsap.timeline({ scrollTrigger: { trigger: hero, start: 'top top', end: '+=55%', scrub: true } })
    .to(heroFoot, { autoAlpha: 0, y: 40, ease: 'none' }, 0)
    .to(chars, { y: () => -0.8 * chars[0].offsetHeight, stagger: 0.04, ease: 'none' }, 0)
    .to(heroName, { opacity: 0, ease: 'none' }, 0)
    .to('.hero__sun', { scale: 1.5, opacity: 0.15, ease: 'none' }, 0)
    .to(frondCanvas, { opacity: 0, ease: 'none' }, 0);
  gsap.to(frondCanvas, { x: 14, y: 8, rotation: 0.8, duration: 7, ease: 'sine.inOut', yoyo: true, repeat: -1 });

  // the order bar stays out of the cinematic part (hero + story), where it would cover the text
  ScrollTrigger.create({
    trigger: hero, start: 'top top', endTrigger: '[data-story]', end: 'bottom bottom',
    toggleClass: { targets: orderEl, className: 'is-tucked' },
  });

  // hero ends looking down into the cup; one line leads into the story
  const bridge = $('[data-hero-bridge]');
  const heroAt = (f) => () => `top+=${(hero.offsetHeight - innerHeight) * f} top`;
  gsap.fromTo(bridge, { opacity: 0, y: 28 }, {
    opacity: 1, y: 0, ease: 'none',
    scrollTrigger: { trigger: hero, start: heroAt(0.66), end: heroAt(0.88), scrub: true, invalidateOnRefresh: true },
  });

  // story: one step per screen, with the 3D cherry -> roasted bean moment between step 1 and 2
  const storyEl = $('[data-story]');
  const story3d = $('[data-story-3d]');
  const photos = $$('img', photosEl);
  const cutouts = $$('img:not(.story__morph)', cutoutsEl);
  const steps = $$('.story__step:not(.story__step--beat)', stepsEl);

  let bean = null;
  const BRANCH_ZOOM = 1.7;
  // where the roasted bean lands on the next step's pile: offsets/scale/angle for the bean photo
  const landing = () => {
    const pile = cutouts[morphCfg.afterStep + 1], L = morphCfg.landOn;
    const beanLen = morphImg.offsetHeight * (744 / 760);
    return {
      x: (L.x - 0.5) * pile.offsetWidth + (pile.offsetLeft - morphImg.offsetLeft),
      y: (L.y - 0.5) * pile.offsetHeight + (pile.offsetTop - morphImg.offsetTop),
      s: (L.len * pile.offsetWidth) / beanLen,
      r: L.angle,
    };
  };
  if (morphCfg) {
    try {
      if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL2 not available');
      // the photo is centred on its left/top point (translate -50% -50%), so offsets give its centre without transforms
      const branch = cutouts[morphCfg.afterStep], fc = morphCfg.fromCherry;
      bean = createBeanMorph(story3d, {
        getTarget: () => ({ cx: morphImg.offsetLeft, cy: morphImg.offsetTop, h: morphImg.offsetHeight }),
        // the cherry on the branch photo once the camera has pushed in on it (zoom is anchored on the cherry)
        getStart: () => fc && branch.offsetWidth ? {
          cx: branch.offsetLeft + (fc.x - 0.5) * branch.offsetWidth,
          cy: branch.offsetTop + (fc.y - 0.5) * branch.offsetHeight,
          d: fc.d * branch.offsetWidth * BRANCH_ZOOM, tilt: fc.tilt,
        } : null,
      });
    } catch (err) {
      console.warn('Story 3D unavailable:', err);
    }
  }
  if (!bean) { story3d.hidden = true; morphImg?.remove(); }
  else {
    // the branch, the pile and the bean photo set the 3D start/end poses: load them up front, refit when they arrive
    [cutouts[morphCfg.afterStep], cutouts[morphCfg.afterStep + 1], morphImg].forEach((img) => {
      img.loading = 'eager';
      if (!img.complete) img.addEventListener('load', () => bean.refit(), { once: true });
    });
  }

  // GSAP owns the centring: once it animates y it drops half of a CSS `translate: -50% -50%`
  gsap.set([...cutouts.filter((c) => !c.classList.contains('is-corner')), morphImg].filter(Boolean), { x: 0, y: 0, xPercent: -50, yPercent: -50 });

  const MORPH = 2.2;
  let t = 0, morphStart = -1;
  const story = gsap.timeline({ paused: true });
  const storyRests = [];   // timeline times where a scene is complete (phones glide from one to the next)
  steps.forEach((step, i) => {
    const title = SplitText.create(step.querySelector('h3'), { type: 'lines', mask: 'lines' });
    const afterMorph = bean && morphCfg.afterStep === i - 1;
    story.to(photos[i], { opacity: 1, scale: 1, duration: 0.6, ease: 'none' }, t);
    if (afterMorph && morphCfg.landOn) {
      // the roasted bean lobs onto the pile, settles on top of one of its beans and becomes part of it
      const L = landing, T = t + 0.12, F = 0.72;
      story.fromTo(cutouts[i], { opacity: 0, y: 60, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: 'power2.out' }, t)
        .to(morphImg, { x: () => L().x, duration: F, ease: 'power1.inOut' }, T)
        .to(morphImg, { y: () => L().y - 40, duration: F * 0.4, ease: 'power1.out' }, T)
        .to(morphImg, { y: () => L().y, duration: F * 0.6, ease: 'power2.in' }, T + F * 0.4)
        .to(morphImg, { rotation: () => L().r, duration: F, ease: 'power2.inOut' }, T)
        .to(morphImg, { scale: () => L().s * 1.06, duration: F, ease: 'power2.inOut' }, T)
        .to(morphImg, { scale: () => L().s, duration: 0.14, ease: 'power2.out' }, T + F)            // settles
        .to(morphImg, { opacity: 0, duration: 0.22, ease: 'none' }, T + F + 0.1);                    // now it's one of the pile
    } else if (afterMorph) {
      // no landing spot configured: the roasted seed drops into the pile as the next scene arrives
      story.to(morphImg, { yPercent: 55, scale: 0.32, opacity: 0, duration: 0.55, ease: 'power2.in' }, t)
        .fromTo(cutouts[i], { opacity: 0, y: 70, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'power2.out' }, t + 0.25);
    } else {
      story.fromTo(cutouts[i], { opacity: 0, y: 90, rotation: -10, scale: 0.85 }, { opacity: 1, y: 0, rotation: 0, scale: 1, duration: 0.6, ease: 'power2.out' }, t);
    }
    story.to(step, { opacity: 1, duration: 0.25 }, t + 0.1)
      .from(title.lines, { yPercent: 110, duration: 0.45, stagger: 0.08, ease: 'power3.out' }, t + 0.1)
      .from(step.querySelector('p'), { opacity: 0, y: 20, duration: 0.35 }, t + 0.3);
    // the step is in once its text has landed (after the morph: once the bean has settled on the pile);
    // every step but the last starts to leave at t + 1.0
    storyRests.push(t + (afterMorph ? (morphCfg.landOn ? 0.96 : 0.9) : 0.72));

    if (i === steps.length - 1) { story.to({}, { duration: 0.6 }, t + 0.6); return; }   // hold the last step

    if (bean && morphCfg.afterStep === i) {
      morphStart = t + 1.3;
      const fc = morphCfg.fromCherry;
      const zoomAt = morphStart - 0.42;
      // the step's text stays while the cherry comes off the branch; captions take over as it splits
      const firstCap = morphCaps.length ? morphStart + morphCaps[0].at * MORPH : zoomAt;
      story.to(step, { opacity: 0, y: -30, duration: 0.3 }, firstCap - 0.3)
        // push in on one cherry (the zoom is anchored on it, so it stays put while it grows)
        .set(cutouts[i], { transformOrigin: fc ? `${fc.x * 100}% ${fc.y * 100}%` : '50% 50%' }, zoomAt)
        .to(cutouts[i], { scale: BRANCH_ZOOM, duration: 0.4, ease: 'power2.inOut' }, zoomAt)
        // the 3D cherry takes over on top of it; the branch falls behind as the cherry comes forward
        .to(cutouts[i], { scale: BRANCH_ZOOM * 1.18, opacity: 0, duration: 0.22 * MORPH, ease: 'power1.in' }, morphStart + 0.06 * MORPH)
        .to(photos[i], { opacity: 0, duration: 0.3 }, morphStart)
        .to({}, { duration: MORPH }, morphStart)                                                             // the 3D seed plays here
        .to(morphImg, { opacity: 1, duration: 0.16, ease: 'none' }, morphStart + MORPH - 0.16);               // photo takes over
      morphCaps.forEach((c, k) => {
        const at = morphStart + c.at * MORPH;
        const until = k + 1 < morphCaps.length ? morphStart + morphCaps[k + 1].at * MORPH : morphStart + MORPH + 0.05;
        const lines = SplitText.create(c.el.querySelector('h3'), { type: 'lines', mask: 'lines' }).lines;
        story.to(c.el, { opacity: 1, duration: 0.2 }, at)
          .from(lines, { yPercent: 110, duration: 0.4, stagger: 0.08, ease: 'power3.out' }, at)
          .from(c.el.querySelector('p'), { opacity: 0, y: 20, duration: 0.3 }, at + 0.12)
          .to(c.el, { opacity: 0, y: -30, duration: 0.3 }, until - 0.3);
        storyRests.push(Math.min(at + 0.5, until - 0.35));
      });
      story
        .to(story3d, { opacity: 0, duration: 0.1, ease: 'none' }, morphStart + MORPH - 0.02);
      t = morphStart + MORPH + 0.05;
    } else {
      story.to(step, { opacity: 0, y: -30, duration: 0.3 }, t + 1.0)
        .to(cutouts[i], { opacity: 0, y: -80, rotation: 8, duration: 0.35 }, t + 1.0)
        .to(photos[i], { opacity: 0, duration: 0.4 }, t + 1.0);
      t += 1.2;
    }
  });
  if (bean) {
    story.eventCallback('onUpdate', () => bean.setProgress((story.time() - morphStart) / MORPH));
    bean.setProgress(0);
  }
  // section length follows the timeline: ~70% of a screen of scrolling per beat
  storyEl.style.height = `${Math.round(story.duration() * 70 + 70)}vh`;
  const storyScroll = ScrollTrigger.create({ trigger: storyEl, start: 'top 35%', end: 'bottom bottom', scrub: 0.6, animation: story, invalidateOnRefresh: true });
  gsap.to('[data-story-bar]', { scaleX: 1, ease: 'none', scrollTrigger: { trigger: storyEl, start: 'top top', end: 'bottom bottom', scrub: true } });

  // house favourites: vertical scroll moves the slides sideways
  const sig = $('[data-sig]');
  const slides = $$('.sig__slide', sigTrack);
  sig.style.height = `${slides.length * 85 + 160}vh`;
  const slide = gsap.to(sigTrack, {
    x: () => -(sigTrack.scrollWidth - innerWidth), ease: 'none',
    // hold the first and last slide for a moment before/after the sideways move
    // (phones: the slides stay on the finger, the glide already smooths them)
    scrollTrigger: { trigger: sig, start: () => `top+=${innerHeight * 0.3} top`, end: () => `bottom-=${innerHeight * 0.3} bottom`, scrub: GLIDE ? true : 0.5, invalidateOnRefresh: true },
  });
  slides.forEach((s) => {
    gsap.fromTo(s.querySelector('.sig__img'), { rotation: -12, scale: 0.82, transformOrigin: "50% 90%" }, {
      rotation: 0, scale: 1, ease: "none",
      scrollTrigger: { trigger: s, containerAnimation: slide, start: 'left right', end: 'center center', scrub: true },
    });
  });

  if (GLIDE) {
    const sl = slide.scrollTrigger;
    onTouch = touchGlide(lenis, {
      // top of the cup, the cup seen from above, each story scene, each favourite
      rests: () => {
        const n = slides.length, d = story.duration();
        return [
          0, heroScroll.end,
          ...storyRests.map((x) => storyScroll.start + (x / d) * (storyScroll.end - storyScroll.start)),
          ...slides.map((_, i) => sl.start + (n > 1 ? i / (n - 1) : 0) * (sl.end - sl.start)),
        ];
      },
      // favourites: pinned from..to, slides move between start..end, k = scroll per pixel of sideways slide
      slider: () => ({
        from: sl.start - innerHeight * 0.3, to: sl.end + innerHeight * 0.3, start: sl.start, end: sl.end,
        k: (sl.end - sl.start) / Math.max(1, sigTrack.scrollWidth - innerWidth),
      }),
    });
  }

  // menu: highlight the category you're in
  const tabs = $$('.menu__tab', tabsEl);
  let activeTab = 0;
  const setTab = (i) => {
    if (i === activeTab) return;
    activeTab = i;
    tabs.forEach((t, j) => t.setAttribute('aria-current', String(i === j)));
    // scroll only the tab strip sideways (scrollIntoView would move the whole page)
    const t = tabs[i];
    tabsEl.scrollTo({ left: t.offsetLeft - (tabsEl.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' });
  };
  $$('.menu__cat', panelsEl).forEach((cat, i) => {
    ScrollTrigger.create({
      trigger: cat, start: 'top 40%', end: 'bottom 40%',
      // inside a category: that tab. Leaving it upward (even by a jump): the one above, or the first.
      onToggle: (self) => setTab(self.isActive ? i : self.direction < 0 ? Math.max(0, i - 1) : i),
    });
  });

  // gallery drift
  $$('.place__collage img').forEach((img, i) => {
    gsap.fromTo(img, { yPercent: -6 - i * 2 }, { yPercent: 6 + i * 2, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  // top bar adapts to the section under it
  for (const el of [$('[data-sig]'), $('#menu')]) {
    ScrollTrigger.create({ trigger: el, start: 'top 64px', end: 'bottom 64px', toggleClass: { targets: bar, className: 'is-light' } });
  }

  addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

/* ---------- 3D cup ---------- */
(async () => {
  const canvas = $('[data-cup]');
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) throw new Error('WebGL2 not available');
    cup = await createCup(canvas, S);
    // the visitor may have scrolled while the cup was loading: start it where the page already is
    if (heroScroll) cup.jumpTo(heroScroll.progress);
    if (reduced || !window.gsap) { cup.state.intro = 1; return; }
    window.gsap.to(cup.state, { intro: 1, duration: 1.8, ease: 'power3.out', delay: 0.1 });
  } catch (err) {
    console.warn('3D cup unavailable, showing photo instead:', err);
    canvas.hidden = true;
    $('[data-cup-fallback]').hidden = false;
  }
})();
