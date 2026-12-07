// Story transition: a ripe coffee cherry splits open, one green seed spins out and roasts,
// ending in exactly the pose/size/colours of the bean photo (b01) so the photo can take over seamlessly.
// Everything is textured with the user's own photos (see tools/make-textures.py, which aligns them
// to one outline and writes assets/3d/textures + src/outlines.json).
// Driven by scroll: setProgress(0..1). Renders only when progress changes or a texture arrives.
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight, SRGBColorSpace, NeutralToneMapping,
  BufferGeometry, BufferAttribute, Mesh, MeshPhysicalMaterial, Group, MathUtils, TextureLoader, Vector2,
  Matrix3, Matrix4, Euler, ShaderChunk, Quaternion,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import outlines from './outlines.json';

const TEX = 'assets/3d/textures/';
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const lerp = MathUtils.lerp;

// The bean inside the b01 photo box (assets/img/b01-bean-1.webp is 578x760, bean bbox 8,8 → 570,752).
export const BEAN_IN_PHOTO = { h: 744 / 760 };

// ---------------------------------------------------------------- bean mesh
// Long axis = y (half-length 1). Flat face (with the crease) toward -z, dome toward +z.
// The outline is the b01 photo's outline, mirrored because the bean ends turned 180° to face the camera.
const BEAN_W = 2 * outlines.bean.aspect;
const DOME = 0.66, FLAT = 0.23;
function beanGeometry(segs = 150) {
  const { left, right, crease } = outlines.bean;
  const N = left.length;
  const pos = [];
  const ring = (i) => {
    const y = 1 - (2 * i) / (N - 1);
    const xl = (0.5 - right[i]) * BEAN_W, xr = (0.5 - left[i]) * BEAN_W, xc = (0.5 - crease[i]) * BEAN_W;
    const mid = (xl + xr) / 2, hw = (xr - xl) / 2;
    const ends = Math.max(0, 1 - Math.pow(Math.abs(y) / 0.92, 6));
    for (let j = 0; j < segs; j++) {
      const th = (j / segs) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      const x = mid + hw * c;
      let z;
      if (s >= 0) z = hw * DOME * s;
      else {
        z = hw * FLAT * s;
        const rim = Math.min(1, -s * 3);                                   // keep the outline untouched
        const d = (x - xc) / 0.045;
        z += 0.11 * Math.exp(-d * d) * ends * rim;                          // the crease
      }
      pos.push(x, y, z);
    }
  };
  // poles + rings 1..N-2 (the first/last outline rows are almost a point)
  const top = outlines.bean, i0 = 0, iN = N - 1;
  const pole = (i) => [(0.5 - (top.left[i] + top.right[i]) / 2) * BEAN_W, 1 - (2 * i) / (N - 1), 0];
  pos.push(...pole(i0));
  for (let i = 1; i < N - 1; i++) ring(i);
  pos.push(...pole(iN));
  const rings = N - 2, idx = [];
  const v = (r, j) => 1 + r * segs + (j % segs);
  for (let j = 0; j < segs; j++) idx.push(0, v(0, j + 1), v(0, j));
  for (let r = 0; r < rings - 1; r++)
    for (let j = 0; j < segs; j++) {
      const a = v(r, j), b = v(r, j + 1), c = v(r + 1, j), d = v(r + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  const last = 1 + rings * segs;
  for (let j = 0; j < segs; j++) idx.push(v(rings - 1, j), v(rings - 1, j + 1), last);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- cherry mesh
// Surface of revolution around y from the cherry photo's outline (height 2), split at x = 0.
// Planar UVs straight from the front, so the skin photo reads correctly; the back shows it mirrored.
const CH_A = outlines.cherry.aspect;          // frame width / height
function cherryHalf(side, segs = 72) {
  const hw = outlines.cherry.half, N = hw.length;
  const pos = [], uv = [], idx = [];
  const ys = (i) => 1 - (2 * i) / (N - 1);
  const rad = (i) => hw[i] * 2 * CH_A;
  // shell: theta from +z round the outside to -z on this side
  for (let i = 0; i < N; i++) {
    for (let j = 0; j <= segs; j++) {
      const th = (j / segs) * Math.PI;                         // 0 → π
      const x = side * rad(i) * Math.sin(th), z = rad(i) * Math.cos(th);
      pos.push(x, ys(i), z);
      uv.push(0.5 + x / (2 * CH_A), 1 - i / (N - 1));
    }
  }
  const row = segs + 1;
  for (let i = 0; i < N - 1; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  // exact surface-of-revolution normals: radial direction tilted by the profile's slope
  const nrm = [];
  for (let i = 0; i < N; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1);
    const drdy = (rad(i1) - rad(i0)) / (ys(i1) - ys(i0));
    for (let j = 0; j <= segs; j++) {
      const th = (j / segs) * Math.PI;
      let nx = side * Math.sin(th), ny = -drdy, nz = Math.cos(th);
      const l = Math.hypot(nx, ny, nz); nrm.push(nx / l, ny / l, nz / l);
    }
  }
  const shell = new BufferGeometry();
  shell.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  shell.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  shell.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  shell.setIndex(idx);

  // cut face in the x = 0 plane, textured with the cut-open photo
  const cp = [], cu = [], ci = [], K = 40;
  for (let i = 0; i < N; i++)
    for (let k = 0; k <= K; k++) {
      const z = rad(i) * (-1 + (2 * k) / K);
      cp.push(0, ys(i), z);
      cu.push(0.5 + (side * -z) / (2 * CH_A), 1 - i / (N - 1));
    }
  for (let i = 0; i < N - 1; i++)
    for (let k = 0; k < K; k++) {
      const a = i * (K + 1) + k, b = a + 1, c = a + K + 1, d = c + 1;
      if (side > 0) ci.push(a, c, b, b, c, d); else ci.push(a, b, c, b, d, c);   // faces the other half
    }
  const cut = new BufferGeometry();
  cut.setAttribute('position', new BufferAttribute(new Float32Array(cp), 3));
  cut.setAttribute('uv', new BufferAttribute(new Float32Array(cu), 2));
  cut.setIndex(ci);
  cut.computeVertexNormals();
  return { shell, cut };
}

// ---------------------------------------------------------------- bean material
// MeshPhysicalMaterial, patched: four photo projections (green/roasted × front/back) blended by side and
// by a patchy roast front, matching normal maps, and a final blend to the raw photo colours (uUnlit) so the
// last frame is pixel-identical to the b01 photo.
function beanMaterial(tex, { transparent = false } = {}) {
  const u = {
    tGF: { value: tex.gf }, tGB: { value: tex.gb }, tRF: { value: tex.rf }, tRB: { value: tex.rb },
    nGF: { value: tex.ngf }, nGB: { value: tex.ngb }, nRF: { value: tex.nrf }, nRB: { value: tex.nrb },
    uRoast: { value: 0 }, uUnlit: { value: 0 }, uBump: { value: 0.55 }, uW: { value: BEAN_W },
  };
  const m = new MeshPhysicalMaterial({ roughness: 0.7, clearcoat: 0, clearcoatRoughness: 0.3, transparent });
  m.userData.u = u;
  m.customProgramCacheKey = () => 'bean-photo';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjPos; varying vec3 vAxX; varying vec3 vAxY;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObjPos = position;
        vAxX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
        vAxY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjPos; varying vec3 vAxX; varying vec3 vAxY;
        uniform sampler2D tGF, tGB, tRF, tRB, nGF, nGB, nRF, nRB;
        uniform float uRoast, uUnlit, uBump, uW;
        float bHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float bNoise(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(bHash(i), bHash(i + vec3(1,0,0)), f.x), mix(bHash(i + vec3(0,1,0)), bHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(bHash(i + vec3(0,0,1)), bHash(i + vec3(1,0,1)), f.x), mix(bHash(i + vec3(0,1,1)), bHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace('#include <map_fragment>', `
        vec2 uvF = vec2(0.5 - vObjPos.x / uW, 0.5 + vObjPos.y * 0.5);
        vec2 uvB = vec2(0.5 + vObjPos.x / uW, uvF.y);
        float wBack = smoothstep(-0.035, 0.035, vObjPos.z);
        float n = bNoise(vObjPos * 2.6) * 0.65 + bNoise(vObjPos * 7.0) * 0.35;
        float thr = 0.34 + 0.18 * (n - 0.5);
        float rMask = smoothstep(thr - 0.22, thr + 0.22, uRoast);
        vec3 green = mix(texture2D(tGF, uvF).rgb, texture2D(tGB, uvB).rgb, wBack);
        green *= mix(vec3(1.0), vec3(1.12, 1.02, 0.62), smoothstep(0.0, 0.3, uRoast));      // dries to straw-yellow
        vec3 roast = mix(texture2D(tRF, uvF).rgb, texture2D(tRB, uvB).rgb, wBack);
        roast *= mix(vec3(1.55, 1.38, 1.12), vec3(1.0), smoothstep(0.25, 0.92, uRoast));     // cinnamon → full roast
        vec3 beanAlbedo = mix(green, roast, rMask);
        diffuseColor.rgb *= beanAlbedo;`)
      .replace('#include <normal_fragment_maps>', `
        vec2 tF = mix(texture2D(nGF, uvF).xy, texture2D(nRF, uvF).xy, rMask) * 2.0 - 1.0;
        vec2 tB = mix(texture2D(nGB, uvB).xy, texture2D(nRB, uvB).xy, rMask) * 2.0 - 1.0;
        vec3 pF = -vAxX * tF.x + vAxY * tF.y;
        vec3 pB =  vAxX * tB.x + vAxY * tB.y;
        normal = normalize(normal + mix(pF, pB, wBack) * uBump);`)
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, sRGBTransferOETF(vec4(beanAlbedo, 1.0)).rgb, uUnlit);`);
  };
  return m;
}

export function createBeanMorph(canvas, { getTarget, getStart }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const key = new DirectionalLight(0xfff3e6, 1.9); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new DirectionalLight(0xffd2a0, 1.5); rim.position.set(3.5, 2, -3); scene.add(rim);

  // narrow lens: little perspective, so the finished bean's face lines up with the flat photo
  const FOV = 18;
  const VIEW_H = 5.36;                                             // world height visible at z = 0
  const DIST = VIEW_H / (2 * Math.tan(MathUtils.degToRad(FOV / 2)));
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 80);
  camera.position.set(0, 0, DIST);

  let progress = -1;
  const loader = new TextureLoader();
  const pending = [];
  const textures = [];
  const load = (name, srgb = true) => {
    let done;
    pending.push(new Promise((r) => { done = r; }));
    const t = loader.load(TEX + name + '.webp', async (tx) => {
      tx.colorSpace = srgb ? SRGBColorSpace : tx.colorSpace;
      tx.anisotropy = aniso;
      try { await tx.image.decode(); } catch (e) { /* already decoded */ }
      tx.needsUpdate = true;
      done();
    }, undefined, () => done());
    textures.push(t);
    return t;
  };
  const tex = {
    gf: load('bean-green-front'), gb: load('bean-green-back'), rf: load('bean-roast-front'), rb: load('bean-roast-back'),
    ngf: load('bean-green-front-n', false), ngb: load('bean-green-back-n', false),
    nrf: load('bean-roast-front-n', false), nrb: load('bean-roast-back-n', false),
  };
  const skinTex = load('cherry-skin'), skinN = load('cherry-skin-n', false), capTex = load('cherry-cap');
  const cutTex = load('cherry-cut'), cutN = load('cherry-cut-n', false);

  const root = new Group();
  scene.add(root);

  // cherry: two halves, each a skin shell + a cut face
  const CHERRY = 1.32;                                              // cherry half-height vs bean half-length 1
  const CHERRY_R = Math.max(...outlines.cherry.half) * 2 * CH_A * CHERRY;   // widest radius (end-on view)
  const skin = new MeshPhysicalMaterial({
    map: skinTex, normalMap: skinN, normalScale: new Vector2(0.6, 0.6),
    roughness: 0.62, clearcoat: 0.6, clearcoatRoughness: 0.13, envMapIntensity: 0.32, transparent: true,
  });
  // The end of the cherry that faces the camera at the start is the branch photo's own cherry (cherry-cap),
  // projected from that start view; it begins unlit so the swap from photo to 3D is invisible.
  const skinU = {
    tCap: { value: capTex }, uR0: { value: new Matrix3() }, uUnlit: { value: 1 },
    uCapR: { value: Math.max(...outlines.cherry.half) * 2 * CH_A },
  };
  skin.customProgramCacheKey = () => 'cherry-skin';
  skin.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, skinU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCObj; varying vec3 vCN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCObj = position; vCN = objectNormal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCObj; varying vec3 vCN;
        uniform sampler2D tCap; uniform mat3 uR0; uniform float uCapR; uniform float uUnlit;`)
      .replace('#include <map_fragment>', `
        vec3 cherryAlbedo = texture2D(map, vMapUv).rgb;
        vec3 pc = uR0 * vCObj;
        float capW = smoothstep(-0.2, 0.02, normalize(uR0 * vCN).z);   // everything the start view sees is the photo
        vec3 capCol = texture2D(tCap, vec2(0.5, 0.5) + pc.xy / (2.0 * uCapR * 1.02)).rgb;
        cherryAlbedo = mix(cherryAlbedo, capCol, capW);
        diffuseColor.rgb *= cherryAlbedo;`)
      .replace('#include <normal_fragment_maps>',
        ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - capW);'))
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, sRGBTransferOETF(vec4(cherryAlbedo, 1.0)).rgb, uUnlit);`);
  };
  const pulp = new MeshPhysicalMaterial({
    map: cutTex, normalMap: cutN, normalScale: new Vector2(0.8, 0.8),
    roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.12, transparent: true,
  });
  // Each half: pivot (world-aligned, opens like a book) > tilt (the branch photo's pose, navel toward the
  // camera) > half (cherry units). The cherry keeps the photo's pose while it comes off the branch, so the
  // photo on it never turns away from the angle it was shot at.
  const cuts = [];
  const halves = [-1, 1].map((side) => {
    const pivot = new Group(), tilt = new Group(), half = new Group();
    const { shell, cut } = cherryHalf(side);
    const cutMesh = new Mesh(cut, pulp);
    cuts.push(cutMesh);
    half.add(new Mesh(shell, skin), cutMesh);
    half.scale.setScalar(CHERRY);
    tilt.add(half); pivot.add(tilt); root.add(pivot);
    return { pivot, tilt, side };
  });

  // two seeds, flat faces together, lying along the cherry's axis until the front one rises and spins
  const beanGeo = beanGeometry();
  const beanMatA = beanMaterial(tex);
  const beanMatB = beanMaterial(tex, { transparent: true });
  const beanA = new Mesh(beanGeo, beanMatA);
  const beanB = new Mesh(beanGeo, beanMatB);
  const seeds = new Group();
  seeds.add(beanA, beanB);
  root.add(seeds);
  const qTilt = new Quaternion(), qUp = new Quaternion();

  let target = { x: 0, y: 0, s: 1 };
  let start = null;                                                  // the cherry on the branch photo

  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const t = getTarget();                       // {cx, cy, h} of the bean photo box in canvas pixels
    if (t && t.h) {
      target = {
        x: (t.cx / w - 0.5) * VIEW_H * camera.aspect,
        y: (0.5 - t.cy / h) * VIEW_H,
        s: ((t.h * BEAN_IN_PHOTO.h / h) * VIEW_H) / 2,              // bean half-length = 1 unit
      };
    }
    const st = getStart && getStart();          // {cx, cy, d, tilt:[rx, rz]} of the cherry on the branch, canvas px
    start = st && st.d ? {
      x: (st.cx / w - 0.5) * VIEW_H * camera.aspect,
      y: (0.5 - st.cy / h) * VIEW_H,
      s: ((st.d / h) * VIEW_H) / 2 / CHERRY_R,
      rx: st.tilt ? st.tilt[0] : Math.PI / 2, rz: st.tilt ? st.tilt[1] : 0,
    } : null;
    const tiltEuler = start ? new Euler(start.rx, 0, start.rz) : new Euler(0, 0, 0);
    skinU.uR0.value.setFromMatrix4(new Matrix4().makeRotationFromEuler(tiltEuler));
    qTilt.setFromEuler(tiltEuler);
    halves.forEach((hh) => hh.tilt.quaternion.copy(qTilt));
    draw(Math.max(0, progress));
  }

  function draw(m) {
    // 0 → .05   the 3D cherry fades in exactly over the cherry on the branch photo (same pose, unlit = the photo)
    // .05 → .3  it comes off the branch toward the camera and into the middle, keeping the photo's pose
    // .28 → .48 it opens like a book; the seeds rise from along its axis, the front one spins, roasts and
    //           settles exactly onto the bean photo
    const fadeIn = seg(m, 0, 0.05);
    const pluck = easeIO(seg(m, 0.05, 0.3));
    const split = easeIO(seg(m, 0.28, 0.48));
    const rise = easeIO(seg(m, 0.3, 0.56));
    const spin = easeIO(seg(m, 0.36, 0.88));
    const roast = seg(m, 0.42, 0.86);
    const grow = easeIO(seg(m, 0.36, 0.88));

    const s0 = start || { x: target.x, y: target.y - target.s * 0.6, s: target.s * 0.375 };
    const hop = Math.sin(pluck * Math.PI);                           // comes toward the camera on the way
    root.position.set(lerp(s0.x, target.x, pluck), lerp(s0.y, target.y, pluck) + hop * target.s * 0.1, hop * 1.2);
    const MID = 0.45;                                                // cherry size in the middle, vs the final bean
    root.scale.setScalar(lerp(s0.s, target.s * MID, pluck) * lerp(1, 1 / MID, grow));

    // photo shading while it keeps the photo's pose; some real light once the halves turn
    skinU.uUnlit.value = start ? 1 - 0.55 * easeIO(seg(m, 0.28, 0.44)) : 0.45;

    // the cherry opens like a book and falls away
    halves.forEach(({ pivot, side }) => {
      pivot.position.set(side * split * 1.9, -split * 0.5, split * 0.3);
      pivot.rotation.set(0, side * split * 0.9, -side * split * 0.55);
    });
    const cherryAlpha = fadeIn * (1 - seg(m, 0.42, 0.56));
    skin.opacity = pulp.opacity = cherryAlpha;
    skin.depthWrite = pulp.depthWrite = cherryAlpha > 0.98;
    halves.forEach(({ pivot }) => { pivot.visible = cherryAlpha > 0.01; });
    const open = split > 0;                                          // nothing inside shows until it opens
    cuts.forEach((c) => { c.visible = open; });

    // seeds lie along the cherry's axis, then rise upright
    seeds.quaternion.slerpQuaternions(qTilt, qUp, rise);

    // seed A: spins out to face the camera (flat side + crease forward) and roasts, swelling a little
    const swell = lerp(0.94, 1, roast);
    beanA.position.set(lerp(0.17, 0, spin), 0, lerp(0, 0.4, Math.sin(spin * Math.PI)));
    beanA.rotation.set(Math.sin(spin * Math.PI) * 0.45, lerp(Math.PI / 2, Math.PI * 3, spin), Math.sin(spin * Math.PI) * 0.25);
    beanA.scale.setScalar(swell);
    const ua = beanMatA.userData.u;
    ua.uRoast.value = roast;
    ua.uUnlit.value = easeIO(seg(m, 0.88, 0.93));                   // settle exactly onto the photo's colours
    beanMatA.roughness = lerp(0.75, 0.45, roast);
    beanMatA.clearcoat = lerp(0, 0.35, roast);

    // seed B falls away behind
    const drop = easeIO(seg(m, 0.4, 0.66));
    beanB.position.set(-0.17 - drop * 1.1, -drop * 1.4, -drop * 4.5);
    beanB.rotation.set(drop * 1.4, -Math.PI / 2 - drop * 0.8, drop * 0.6);
    beanB.scale.setScalar(0.94);
    beanMatB.opacity = 1 - seg(m, 0.48, 0.64);
    beanB.visible = beanMatB.opacity > 0.01 && open;
    beanA.visible = open;

    renderer.render(scene, camera);
  }

  // Warm up as soon as the photos arrive (the visitor is still up in the hero): compile every material,
  // upload one texture per frame, then one hidden render of everything, so nothing stalls on first sight.
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const showAll = (fn) => {
    const shown = [];
    scene.traverse((o) => { shown.push([o, o.visible]); o.visible = true; });
    fn();
    shown.forEach(([o, v]) => { o.visible = v; });
  };
  Promise.all(pending).then(async () => {
    let compiling = Promise.resolve();
    showAll(() => { compiling = renderer.compileAsync(scene, camera).catch(() => {}); });
    await compiling;
    for (const t of textures) { await nextFrame(); renderer.initTexture(t); }
    await nextFrame();
    showAll(() => renderer.render(scene, camera));
    draw(Math.max(0, progress));                                     // same task: the warm-up frame is never shown
  });

  new ResizeObserver(fit).observe(canvas);
  fit();

  return {
    setProgress(m) {
      m = clamp01(m);
      if (Math.abs(m - progress) < 1e-4) return;
      progress = m;
      draw(m);
    },
    refit: fit,
  };
}
