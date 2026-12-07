// Latte surface physics: a height-field wave simulation on the GPU (ping-pong half-float render targets).
// The cup wall is a circular reflecting boundary, so ripples bounce back and a tilt "sloshes".
// Output: a tangent-space normal map in the latte disc's UV space (u = 0.5 + x/2R, v = 0.5 + z/2R).
import {
  WebGLRenderTarget, HalfFloatType, RGBAFormat, NearestFilter, LinearFilter, ShaderMaterial, Mesh, PlaneGeometry,
  Scene, OrthographicCamera, Vector2, Vector4, UnsignedByteType,
} from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const SIM = /* glsl */`
precision highp float;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform vec4 uDrops[4];      // xy = uv, z = radius (uv), w = strength
uniform vec2 uSlosh;         // tilt impulse added to the surface velocity
uniform float uDamp;
varying vec2 vUv;
float inside(vec2 q) { return step(length(q * 2.0 - 1.0), 0.995); }
void main() {
  vec4 s = texture2D(uState, vUv);
  vec2 p = vUv * 2.0 - 1.0;
  if (length(p) > 1.0) { gl_FragColor = vec4(0.0); return; }
  float h = s.r, vel = s.g;
  vec2 q0 = vUv + vec2(uTexel.x, 0.0), q1 = vUv - vec2(uTexel.x, 0.0);
  vec2 q2 = vUv + vec2(0.0, uTexel.y), q3 = vUv - vec2(0.0, uTexel.y);
  // a neighbour beyond the wall mirrors this cell: the wall reflects the wave
  vec2 n0 = mix(s.rg, texture2D(uState, q0).rg, inside(q0)), n1 = mix(s.rg, texture2D(uState, q1).rg, inside(q1));
  vec2 n2 = mix(s.rg, texture2D(uState, q2).rg, inside(q2)), n3 = mix(s.rg, texture2D(uState, q3).rg, inside(q3));
  vec2 avg = (n0 + n1 + n2 + n3) * 0.25;
  vel += (avg.x - h) * 2.0;
  vel += (avg.y - vel) * 0.12;                                       // milk is thick: tiny ripples die out fast (stable)
  vel *= uDamp;
  vel += dot(p, uSlosh);
  for (int i = 0; i < 4; i++) {
    vec4 d = uDrops[i];
    if (d.w != 0.0) {
      float r = length(vUv - d.xy) / d.z;
      if (r < 1.0) h -= d.w * (0.5 + 0.5 * cos(r * 3.14159265));   // a drop pushes the surface down
    }
  }
  h += vel;
  h *= 0.9985;                                                       // slowly settle back to flat
  gl_FragColor = vec4(clamp(h, -4.0, 4.0), clamp(vel, -4.0, 4.0), 0.0, 1.0);
}`;

const NORMAL = /* glsl */`
precision highp float;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform float uStrength;
varying vec2 vUv;
void main() {
  // wide, smoothed slope: no single-texel sparkle
  vec2 ex = vec2(uTexel.x * 2.0, 0.0), ey = vec2(0.0, uTexel.y * 2.0);
  float hL = texture2D(uState, vUv - ex).r + 0.5 * (texture2D(uState, vUv - ex - ey).r + texture2D(uState, vUv - ex + ey).r);
  float hR = texture2D(uState, vUv + ex).r + 0.5 * (texture2D(uState, vUv + ex - ey).r + texture2D(uState, vUv + ex + ey).r);
  float hD = texture2D(uState, vUv - ey).r + 0.5 * (texture2D(uState, vUv - ey - ex).r + texture2D(uState, vUv - ey + ex).r);
  float hU = texture2D(uState, vUv + ey).r + 0.5 * (texture2D(uState, vUv + ey - ex).r + texture2D(uState, vUv + ey + ex).r);
  vec3 n = normalize(vec3((hL - hR) * uStrength * 0.25, (hD - hU) * uStrength * 0.25, 1.0));
  // fade the slope out right at the wall, where the grid's stair-stepped edge would glitter
  float r = length(vUv * 2.0 - 1.0);
  n = normalize(mix(n, vec3(0.0, 0.0, 1.0), smoothstep(0.93, 1.0, r)));
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}`;

export function createLiquid(renderer, { size = 192, substeps = 2 } = {}) {
  const ext = renderer.extensions;
  if (!(ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'))) return null;

  const rtOpts = { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false };
  let a = new WebGLRenderTarget(size, size, rtOpts);
  let b = new WebGLRenderTarget(size, size, rtOpts);
  const normalRT = new WebGLRenderTarget(size, size, {
    type: UnsignedByteType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
  });

  const texel = new Vector2(1 / size, 1 / size);
  const drops = [new Vector4(), new Vector4(), new Vector4(), new Vector4()];
  const sim = new ShaderMaterial({
    vertexShader: VERT, fragmentShader: SIM,
    uniforms: { uState: { value: null }, uTexel: { value: texel }, uDrops: { value: drops }, uSlosh: { value: new Vector2() }, uDamp: { value: 0.993 } },
  });
  const nrm = new ShaderMaterial({
    vertexShader: VERT, fragmentShader: NORMAL,
    uniforms: { uState: { value: null }, uTexel: { value: texel }, uStrength: { value: 90 } },
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), sim);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const queue = [];               // pending drops
  const slosh = new Vector2();    // pending tilt impulse

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(scene, cam);
  }

  // start flat
  const prevTarget = renderer.getRenderTarget();
  renderer.setClearColor(0x000000, 0);
  for (const rt of [a, b]) { renderer.setRenderTarget(rt); renderer.clear(); }
  renderer.setRenderTarget(prevTarget);

  return {
    normalMap: normalRT.texture,
    /** Drop/press at uv (0..1), radius in uv units, strength ~0.01–0.05 */
    drop(u, v, radius = 0.035, strength = 0.03) { if (queue.length < 16) queue.push([u, v, radius, strength]); },
    /** Tilt impulse in uv directions (x = +u, y = +v). Small values, ~0.0005–0.003 */
    slosh(dx, dy) { slosh.x += dx; slosh.y += dy; },
    step() {
      const prev = renderer.getRenderTarget();
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      for (let s = 0; s < substeps; s++) {
        for (let i = 0; i < 4; i++) {
          const d = s === 0 ? queue.shift() : null;
          if (d) drops[i].set(d[0], d[1], d[2], d[3]); else drops[i].set(0, 0, 1, 0);
        }
        sim.uniforms.uSlosh.value.copy(slosh).multiplyScalar(s === 0 ? 1 : 0);
        sim.uniforms.uState.value = a.texture;
        pass(sim, b);
        [a, b] = [b, a];
      }
      slosh.set(0, 0);
      nrm.uniforms.uState.value = a.texture;
      pass(nrm, normalRT);
      renderer.setRenderTarget(prev);
      renderer.autoClear = auto;
    },
  };
}
