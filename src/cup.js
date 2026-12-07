// 3D hero cup. Bundled to js/cup.js with `npm run build`.
// Loads the shared Blender cup, paints the shop's sleeve, and drives the scroll story:
// progress 0 = cup on the counter, lid on -> lid lifts away -> camera rises and settles looking down at the latte.
// The latte surface is live liquid (src/liquid.js): it sloshes as the lid comes off and the page moves, drips from
// the lid make ripples, a tap or click drops a ripple where you touch, and the art refracts through the waves.
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight, SRGBColorSpace,
  NeutralToneMapping, CanvasTexture, MeshStandardMaterial, Mesh, PlaneGeometry, MeshBasicMaterial,
  Sprite, SpriteMaterial, Group, Vector3, Color, MathUtils, MeshPhysicalMaterial, Vector2, Raycaster,
} from 'three';
import { createLiquid } from './liquid.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = MathUtils.lerp;

const CUP_H = 1.24;          // cup + lid height in model units
const CUP_W = 0.97;          // lid diameter
const LATTE_R = 0.433;       // latte surface radius
const LATTE_Y = 1.0;         // latte surface height
const FOV = 30;

function loadImage(src) {
  return new Promise((res) => {
    if (!src) return res(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

function sleeveTexture(shop, logoImg, aniso) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 384;
  const g = c.getContext('2d');
  g.fillStyle = shop.colors.sleeve;
  g.fillRect(0, 0, c.width, c.height);

  // card-stock grain
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 12;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);

  const ink = shop.colors.sleeveInk;
  g.fillStyle = ink;
  g.globalAlpha = 0.5;
  g.fillRect(0, 30, c.width, 3);
  g.fillRect(0, c.height - 33, c.width, 3);
  g.globalAlpha = 1;

  const cx = c.width / 2, cy = c.height / 2;   // u = 0.5 is the front of the cup
  if (logoImg) {
    const h = c.height * 0.56;
    const w = Math.min(640, (h * logoImg.width) / logoImg.height);
    const hh = (w * logoImg.height) / logoImg.width;
    g.drawImage(logoImg, cx - w / 2, cy - hh / 2, w, hh);
  } else {
    // fit the name inside the front third of the sleeve
    let size = 150;
    g.font = `400 ${size}px Alexandria, system-ui, sans-serif`;
    if ('letterSpacing' in g) g.letterSpacing = '-3px';
    const w = g.measureText(shop.name).width;
    if (w > 620) size = Math.floor((size * 620) / w);
    g.font = `400 ${size}px Alexandria, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(shop.name, cx, cy + size * 0.04);
  }
  // small mark on each side
  g.globalAlpha = 0.7;
  for (const x of [c.width * 0.22, c.width * 0.78]) {
    g.beginPath(); g.arc(x, cy, 9, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;               // glTF UV convention
  tex.anisotropy = aniso;
  return tex;
}

function radialTexture(inner, outer, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export async function createCup(canvas, shop, { modelUrl = 'assets/3d/cafe-cup.glb' } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;

  const key = new DirectionalLight(0xfff0dc, 2.2);
  key.position.set(-2.2, 3.2, 2.6);
  scene.add(key);
  const rim = new DirectionalLight(new Color(shop.colors.accent), 1.4);
  rim.position.set(2.4, 2.0, -2.4);
  scene.add(rim);

  const camera = new PerspectiveCamera(FOV, 1, 0.01, 60);

  const [gltf, logoImg] = await Promise.all([
    new GLTFLoader().loadAsync(modelUrl),
    loadImage(shop.sleeveLogo),
    document.fonts ? document.fonts.load('400 150px Alexandria') : Promise.resolve(),
  ]);

  const cup = new Group();
  cup.add(gltf.scene);
  scene.add(cup);

  const parts = {};
  gltf.scene.traverse((o) => { if (o.isMesh) parts[o.name] = o; });
  const { CupBody: body, CupSleeve: sleeve, CupLid: lid, CupLatte: latte } = parts;

  const aniso = renderer.capabilities.getMaxAnisotropy();
  body.material.color = new Color(shop.colors.paper || '#EFEAE2');
  body.material.roughness = 0.55;
  sleeve.material = new MeshStandardMaterial({ map: sleeveTexture(shop, logoImg, aniso), roughness: 0.82 });
  lid.material = lid.material.clone();
  lid.material.color = new Color(shop.colors.lid || '#151515');
  lid.material.roughness = 0.3;
  lid.material.transparent = true;
  latte.material.roughness = 0.32;
  if (latte.material.map) latte.material.map.anisotropy = aniso;

  // live liquid: wave sim normals bend the art (refraction) and move the highlights on a glossy wet layer
  let liquid = null;
  const latteU = { uTime: { value: 0 }, uRefract: { value: 0.03 } };
  try { liquid = createLiquid(renderer); } catch (err) { console.warn('Liquid sim unavailable:', err); }
  if (liquid && latte.material.map) {
    const lm = new MeshPhysicalMaterial({
      map: latte.material.map, roughness: 0.5, envMapIntensity: 0.75,
      normalMap: liquid.normalMap, normalScale: new Vector2(0.5, 0.5),
      clearcoat: 0.45, clearcoatRoughness: 0.08,
      clearcoatNormalMap: liquid.normalMap, clearcoatNormalScale: new Vector2(1.2, 1.2),
    });
    lm.customProgramCacheKey = () => 'latte-liquid';
    lm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, latteU);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uRefract;')
        .replace('#include <map_fragment>', `
          vec2 lUv = vMapUv;
          float lr = length(lUv - 0.5) * 2.0;
          vec2 wave = texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0;
          lUv += wave * uRefract;
          lUv += vec2(sin(uTime * 0.35 + lUv.y * 7.0), cos(uTime * 0.3 + lUv.x * 6.0)) * 0.0016 * (1.0 - lr * lr);
          diffuseColor *= texture2D(map, lUv);
          diffuseColor.rgb *= mix(1.0, 0.8, smoothstep(0.86, 0.995, lr));   // crema gathers at the wall`);
    };
    latte.material = lm;
  }

  // pivot the lid around its own centre so it can tip as it lifts
  lid.geometry.computeBoundingBox();
  const lidCentre = new Vector3();
  lid.geometry.boundingBox.getCenter(lidCentre);
  lid.geometry.translate(-lidCentre.x, -lidCentre.y, -lidCentre.z);
  lid.position.add(lidCentre);
  const lidRest = lid.position.clone();

  // soft contact shadow
  const shadow = new Mesh(
    new PlaneGeometry(1.9, 1.9),
    new MeshBasicMaterial({ map: radialTexture('rgba(0,0,0,0.55)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  cup.add(shadow);

  // steam wisps
  const steamTex = radialTexture('rgba(255,255,255,0.55)', 'rgba(255,255,255,0)', 128);
  const steam = Array.from({ length: 9 }, (_, i) => {
    const s = new Sprite(new SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData = { seed: Math.random() * 10, speed: 0.12 + Math.random() * 0.1, off: i / 9 };
    cup.add(s);
    return s;
  });

  const state = { target: 0, p: 0, intro: 0, px: 0, py: 0, tpx: 0, tpy: 0 };
  let frame = { d0: 4, d1: 2.4, t0y: 0.62, t1z: 0 };

  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const t = Math.tan(MathUtils.degToRad(FOV / 2));
    const portrait = aspect < 0.85;
    const dH = CUP_H / ((portrait ? 0.4 : 0.58) * 2 * t);
    const dW = CUP_W / ((portrait ? 0.72 : 0.5) * 2 * t * aspect);
    // end view: straight down onto the whole cup, rim filling ~80% of a phone's width / ~56% of a desktop's height
    const d1 = portrait ? CUP_W / (0.8 * 2 * t * aspect) : CUP_W / (0.56 * 2 * t);
    frame = {
      d0: Math.max(dH, dW),
      d1,
      t0y: portrait ? 0.6 : 0.58,
      // look slightly "below" the cup so it sits above centre, leaving room for the line of text under it
      t1z: (portrait ? 0.13 : 0.08) * 2 * d1 * t,
    };
  }
  fit();
  new ResizeObserver(fit).observe(canvas);

  const pointer = { x: 0, y: 0, moved: false, tapped: false, lastUv: null };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    state.tpx = (e.clientX / window.innerWidth) * 2 - 1;
    state.tpy = (e.clientY / window.innerHeight) * 2 - 1;
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved = true;
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.tapped = true;
  }, { passive: true });
  const ray = new Raycaster(), ndc = new Vector2();
  function latteUvAt(x, y) {
    const r = canvas.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(latte, false)[0];
    return hit && hit.uv ? hit.uv.clone() : null;
  }
  const liq = { drip1: false, drip2: false, lastP: 0, lastV: 0, lastIntro: 0, lastIntroV: 0, push: 0, pushT: 0, swellT: 0.5 };

  const T0 = new Vector3(), T1 = new Vector3(0, LATTE_Y, 0), target = new Vector3();
  const UP0 = new Vector3(0, 1, 0), UP1 = new Vector3(0, 0, -1);
  const steamOriginClosed = new Vector3(0, 1.2, 0.41);   // sip hole
  const steamOriginOpen = new Vector3(0, LATTE_Y + 0.02, 0);
  const origin = new Vector3();

  let running = false, last = performance.now(), time = 0;

  function render(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; time += dt;

    state.p += (state.target - state.p) * Math.min(1, dt * 9);
    state.px += (state.tpx - state.px) * Math.min(1, dt * 3);
    state.py += (state.tpy - state.py) * Math.min(1, dt * 3);
    const p = state.p;

    const a = ease(seg(p, 0.02, 0.4));     // lid off
    const b = ease(seg(p, 0.25, 0.85));    // camera rises over the cup and settles looking down
    const idle = 1 - b;

    // cup (once seen from above, it turns very slowly so the latte art feels alive)
    const intro = ease(state.intro);
    cup.rotation.y = lerp(-0.28 + Math.sin(time * 0.45) * 0.22 * idle + state.px * 0.18 * idle, time * 0.12, b) - (1 - intro) * 1.1;
    cup.position.y = Math.sin(time * 1.1) * 0.012 * idle - (1 - intro) * 0.35;

    // lid
    lid.position.set(lidRest.x + a * 0.55, lidRest.y + a * 0.8, lidRest.z + a * 0.12);
    lid.rotation.set(a * 0.45, 0, -a * 0.75);
    lid.material.opacity = 1 - seg(p, 0.3, 0.46);
    lid.visible = lid.material.opacity > 0.01;

    // steam: thin wisp from the sip hole while closed, fuller once the lid is off
    const open = seg(p, 0.12, 0.36);
    const steamAmt = (0.35 + open * 0.65) * (1 - 0.55 * b) * intro;
    origin.lerpVectors(steamOriginClosed, steamOriginOpen, open);
    for (const s of steam) {
      const u = s.userData;
      const life = (time * u.speed + u.off) % 1;
      const spread = 0.04 + open * 0.16;
      s.position.set(
        origin.x + Math.sin(time * 0.7 + u.seed) * spread,
        origin.y + life * 0.55,
        origin.z + Math.cos(time * 0.5 + u.seed) * spread * 0.6,
      );
      const sc = 0.12 + life * (0.25 + open * 0.3);
      s.scale.set(sc, sc, sc);
      s.material.opacity = Math.sin(life * Math.PI) * 0.22 * steamAmt;
    }

    // liquid: the lid's drips, the cup being moved, taps and the mouse
    if (liquid) {
      latteU.uTime.value = time;
      if (a > 0.2 && !liq.drip1) { liq.drip1 = true; liquid.drop(0.8, 0.58, 0.06, 0.09); liquid.slosh(-0.0045, 0.0012); }
      if (a > 0.45 && !liq.drip2) { liq.drip2 = true; liquid.drop(0.72, 0.34, 0.055, 0.07); }
      if (a < 0.05) liq.drip1 = liq.drip2 = false;
      // scroll and the intro move the cup: speeding up / slowing down pushes a wave in from the cup wall,
      // which runs across, bounces off the far wall and sloshes back
      const v = (p - liq.lastP) / Math.max(dt, 1e-3), iv = (state.intro - liq.lastIntro) / Math.max(dt, 1e-3);
      liq.push += (v - liq.lastV) + (iv - liq.lastIntroV) * 0.6;
      liq.lastP = p; liq.lastV = v; liq.lastIntro = state.intro; liq.lastIntroV = iv;
      liq.pushT += dt;
      if (liq.pushT > 0.12) {
        const k = MathUtils.clamp(liq.push * 0.2, -0.08, 0.08);
        if (Math.abs(k) > 0.004) {
          liquid.drop(0.5 + 0.4 * 0.3, 0.5 + 0.4 * 0.95, 0.1, k);
          liquid.drop(0.5 - 0.4 * 0.3, 0.5 - 0.4 * 0.95, 0.1, -k);
        }
        liq.push = 0; liq.pushT = 0;
      }
      // never perfectly still: a slow, soft swell somewhere every second or so
      liq.swellT -= dt;
      if (liq.swellT < 0) {
        liq.swellT = 0.9 + Math.random() * 0.8;
        const r = Math.sqrt(Math.random()) * 0.3, th = Math.random() * Math.PI * 2;
        liquid.drop(0.5 + r * Math.cos(th), 0.5 + r * Math.sin(th), 0.18, (Math.random() < 0.5 ? -1 : 1) * 0.006);
      }
      if (a > 0.6) {
        if (pointer.tapped) {
          const uv = latteUvAt(pointer.x, pointer.y);
          if (uv) liquid.drop(uv.x, uv.y, 0.05, 0.12);
        } else if (pointer.moved) {
          const uv = latteUvAt(pointer.x, pointer.y);
          if (uv && (!pointer.lastUv || uv.distanceTo(pointer.lastUv) > 0.03)) { liquid.drop(uv.x, uv.y, 0.03, 0.015); pointer.lastUv = uv; }
          if (!uv) pointer.lastUv = null;
        }
      }
      pointer.tapped = pointer.moved = false;
      liquid.step();
    }

    // camera
    T0.set(0, frame.t0y, 0);
    T1.set(0, LATTE_Y, frame.t1z);
    target.lerpVectors(T0, T1, b);
    const el = MathUtils.degToRad(lerp(9 + state.py * -3 * idle, 89.6, b));
    const dist = lerp(frame.d0, frame.d1, b);
    camera.position.set(
      target.x + state.px * 0.12 * idle,
      target.y + Math.sin(el) * dist,
      target.z + Math.cos(el) * dist,
    );
    camera.up.lerpVectors(UP0, UP1, b).normalize();
    camera.lookAt(target);

    renderer.render(scene, camera);
    requestAnimationFrame(render);
  }

  const api = {
    state,
    setProgress(v) { state.target = clamp01(v); },
    jumpTo(v) { state.target = state.p = clamp01(v); },
    start() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(render); } },
    stop() { running = false; },
  };

  new IntersectionObserver(([e]) => (e.isIntersecting ? api.start() : api.stop())).observe(canvas);
  api.start();
  return api;
}
