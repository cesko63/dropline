import * as THREE from 'three';

/**
 * One material for a whole suit. Every vertex carries its own surface (albedo,
 * roughness, metalness, how worn it is, and what it is made of), and the
 * fragment shader adds the detail a real suit has, procedurally, in the part's
 * own space so it moves with the bone:
 *
 * - paint over metal: orange-peel, scratches, chipped edges showing bare
 *   metal (edges found from how fast the normal turns on screen), dirt streaks
 * - fabric: a woven ripstop with its grid of heavier threads
 * - rubber: fine grain
 * - metal: brushed streaks
 * - glass: a glossy visor with a faint lit tint inside
 * - carbon: a 2x2 twill weave
 * - ceramic: smooth, slightly glossy, chipping rather than scratching
 *
 * Because it is one material, a bone still draws as one mesh, as in the game.
 */

export const KIND = { paint: 0, fabric: 1, rubber: 2, metal: 3, glass: 4, carbon: 5, ceramic: 6 } as const;

export interface Surface {
  color: string;
  rough: number;
  metal: number;
  /** 0..1: chipped edges, scratches and grime. */
  wear: number;
  kind: number;
}

export const surf = (color: string, rough: number, metal: number, wear: number, kind: number): Surface => ({ color, rough, metal, wear, kind });

const PARS = /* glsl */ `
varying vec4 vSurf;
varying vec3 vObjPos;
varying vec3 vObjN;
// Where the point is on the whole body (feet at 0), as it stands this frame.
varying vec3 vBodyPos;
uniform float uGrime;
// Pattern scale: 1 at a pilot's size; smaller on a mech so chips, streaks and dust grow with the machine.
uniform float uScale;
// How much paint is chipped off flat faces, away from the edges (1 for a pilot).
uniform float uChips;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
vec3 triW(vec3 n) {
  vec3 w = pow(abs(n), vec3(6.0));
  return w / (w.x + w.y + w.z);
}
// Woven fabric: over-under threads, and a ripstop grid of heavier ones. Height in metres.
float weave2(vec2 uv) {
  vec2 c = uv * 150.0;
  vec2 f = fract(c);
  float over = mod(floor(c.x) + floor(c.y), 2.0);
  float a = sin(f.x * 3.14159);
  float b = sin(f.y * 3.14159);
  float h = mix(a * 0.7 + b * 0.15, b * 0.7 + a * 0.15, over);
  vec2 g = abs(fract(uv * 22.0) - 0.5);
  float rip = smoothstep(0.43, 0.5, max(g.x, g.y));
  return (h * 0.00025) + rip * 0.0004;
}
float weave(vec3 p, vec3 w) {
  return weave2(p.yz) * w.x + weave2(p.xz) * w.y + weave2(p.xy) * w.z;
}
// Carbon twill: diagonal 2x2 tiles, returns -1..1 for which way the tow runs.
float twill2(vec2 uv) {
  vec2 c = floor(uv * 110.0);
  return mod(c.x + c.y, 4.0) < 2.0 ? 1.0 : -1.0;
}
vec3 perturb(vec3 surfPos, vec3 n, float h, float faceDir) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * faceDir;
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - grad);
}
`;

const DETAIL = /* glsl */ `
{
  float kind = floor(vSurf.w * 8.0 + 0.5);
  float wearAmt = vSurf.z;
  vec3 p = vObjPos * uScale;
  vec3 on = normalize(vObjN);
  vec3 tw = triW(on);
  roughnessFactor = vSurf.x;
  metalnessFactor = vSurf.y;
  // Metres per pixel here: fine patterns fade out before they would shimmer.
  float px = length(fwidth(p));
  float fine = 1.0 - smoothstep(0.0012, 0.0045, px);
  float mid = 1.0 - smoothstep(0.004, 0.012, px);
  // How fast the normal turns per metre: high on rounded edges.
  float curv = length(fwidth(normal)) / max(length(fwidth(vViewPosition)), 1e-5);
  float edge = smoothstep(18.0, 70.0, curv) * mid;
  float h = 0.0;
  vec3 col = diffuseColor.rgb;

  if (kind < 0.5 || kind > 5.5) {
    // Paint (0) or ceramic (6) over a metal or composite core.
    bool ceramic = kind > 5.5;
    float peel = vnoise(p * 260.0) * 0.00004 * fine;
    float sLine = 1.0 - abs(vnoise(vec3(p.x * 9.0 + p.z * 4.0, p.y * 90.0, p.z * 9.0)) * 2.0 - 1.0);
    float scratch = smoothstep(0.986, 0.998, sLine) * smoothstep(0.62, 0.76, vnoise(p * 5.0 + 4.0)) * wearAmt * (ceramic ? 0.3 : 0.7) * fine;
    float breakup = fbm(p * 38.0);
    float chips = edge * smoothstep(0.62, 0.42, breakup - edge * 0.25) ;
    chips = max(chips, smoothstep(0.74, 0.79, fbm(p * 16.0 + 7.3)) * mid * uChips);
    chips *= smoothstep(0.0, 0.25, wearAmt) * min(1.0, wearAmt * 1.6);
    float bare = max(chips, scratch * 0.8);
    vec3 metalCol = ceramic ? vec3(0.32, 0.33, 0.35) : vec3(0.52, 0.53, 0.55);
    // A darker rim of primer round each chip.
    col *= 1.0 - 0.25 * smoothstep(0.5, 0.62, breakup) * edge * wearAmt * (1.0 - bare);
    col = mix(col, metalCol, bare);
    metalnessFactor = mix(metalnessFactor, ceramic ? 0.3 : 0.95, bare);
    roughnessFactor = mix(roughnessFactor * (0.85 + 0.3 * vnoise(p * 30.0)), 0.32, bare);
    h = peel - bare * 0.00025 * mid;
  } else if (kind < 1.5) {
    // Fabric.
    h = weave(p, tw) * fine;
    float fibre = vnoise(p * 900.0);
    col *= 0.88 + 0.24 * mix(0.5, fibre, fine) + 0.08 * (fbm(p * 12.0) - 0.5);
    roughnessFactor = clamp(roughnessFactor + 0.05 * fibre, 0.0, 1.0);
  } else if (kind < 2.5) {
    // Rubber and polymer.
    h = vnoise(p * 700.0) * 0.00003 * fine;
    col *= 0.92 + 0.16 * vnoise(p * 20.0);
    roughnessFactor = clamp(roughnessFactor * (0.9 + 0.2 * vnoise(p * 50.0)), 0.0, 1.0);
  } else if (kind < 3.5) {
    // Bare metal: brushed along the part's length.
    float streak = vnoise(vec3(p.x * 700.0, p.y * 6.0, p.z * 700.0));
    h = streak * 0.00002 * fine;
    roughnessFactor = clamp(roughnessFactor * (0.8 + 0.4 * streak), 0.05, 1.0);
    col *= 0.92 + 0.12 * streak;
  } else if (kind < 4.5) {
    // Glass: almost a mirror, with the light inside it showing through.
    roughnessFactor = 0.04 + 0.04 * vnoise(p * 40.0);
    metalnessFactor = 0.0;
    float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    // Lit from inside only where it faces the viewer; at a glance it is smoked glass.
    totalEmissiveRadiance += col * 0.45 * pow(facing, 3.0);
    col = vec3(0.012);
  } else {
    // Carbon fibre: the tows catch the light by which way they run.
    vec2 uv = abs(on.x) > 0.6 ? p.yz : (abs(on.y) > 0.6 ? p.xz : p.xy);
    float t = twill2(uv) * fine;
    col *= 1.0 + 0.35 * t;
    roughnessFactor = clamp(roughnessFactor - 0.12 * t, 0.05, 1.0);
    h = t * 0.00002;
  }

  // Grime: dirt streaks running down, and dust settled low on the suit.
  float streaks = vnoise(vec3(p.x * 30.0, p.y * 2.5, p.z * 30.0));
  float dirt = (fbm(vObjPos * 3.0 * uScale) * 0.6 + streaks * 0.4) * uGrime * wearAmt;
  float low = 1.0 - smoothstep(0.1, 0.9, vBodyPos.y * uScale);
  dirt += low * 0.5 * uGrime * wearAmt;
  dirt = clamp(dirt, 0.0, 1.0);
  col = mix(col, col * vec3(0.55, 0.5, 0.44), dirt * 0.6);
  roughnessFactor = mix(roughnessFactor, 0.95, dirt * 0.5);

  diffuseColor.rgb = col;
  if (h != 0.0) normal = perturb(-vViewPosition, normal, h, faceDirection);
}
`;

export interface SuitMaterialOpts {
  /** 0..1: how dirty the whole suit is (multiplied by each surface's wear). */
  grime: number;
  /** A faint self-light so a black suit never sinks into shadow. */
  emissive?: string;
  emissiveIntensity?: number;
  /** Pattern scale (1 for a pilot; about 0.3 for a mech). */
  scale?: number;
  /** Chips on flat faces, 0..1 (1 by default); edges chip regardless. */
  chips?: number;
}

export function suitMaterial(opts: SuitMaterialOpts): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 1,
    emissive: opts.emissive ?? '#000000',
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
  const grime = { value: opts.grime };
  keepOwn(m, (shader) => {
    shader.uniforms.uGrime = grime;
    shader.uniforms.uScale = { value: opts.scale ?? 1 };
    shader.uniforms.uChips = { value: opts.chips ?? 1 };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 surf;
varying vec4 vSurf;
varying vec3 vObjPos;
varying vec3 vObjN;
varying vec3 vBodyPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vSurf = surf;
vObjPos = position;
vObjN = normal;`,
      )
      // After skinning, a suit drawn as one skinned mesh is in body space.
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vBodyPos = transformed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${DETAIL}`);
  }, `dropline-suit ${opts.scale ?? 1} ${opts.chips ?? 1}`);
  return m;
}

type Hook = (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void;

/**
 * Gives `m` its own shader change, and keeps it when something else sets one
 * later (a map putting the game's materials in its own light): theirs then
 * runs after this one, and both name the compiled program.
 */
function keepOwn(m: THREE.Material, own: (shader: THREE.WebGLProgramParametersWithUniforms) => void, key: string): void {
  let theirs: Hook | null = null;
  let theirKey: (() => string) | null = null;
  Object.defineProperty(m, 'onBeforeCompile', {
    configurable: true,
    get: (): Hook => (shader, renderer) => {
      own(shader);
      theirs?.(shader, renderer);
    },
    set: (f: Hook) => {
      theirs = f;
    },
  });
  Object.defineProperty(m, 'customProgramCacheKey', {
    configurable: true,
    get: () => () => (theirKey ? `${key} | ${theirKey()}` : key),
    set: (f: () => string) => {
      theirKey = f;
    },
  });
}

/** The suit's lights: unlit, and bright enough to bloom. */
export function glowMaterial(boost = 3): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  m.color.setScalar(boost);
  return m;
}

let haloTexture: THREE.CanvasTexture | null = null;

/** A soft round glow, shared by every suit light's halo. */
export function haloMap(): THREE.CanvasTexture {
  if (haloTexture) return haloTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  haloTexture = new THREE.CanvasTexture(c);
  haloTexture.colorSpace = THREE.SRGBColorSpace;
  return haloTexture;
}
