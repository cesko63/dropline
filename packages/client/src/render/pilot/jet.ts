import * as THREE from 'three';

/**
 * A suit's jet flame: a plume of burning gas under each nozzle. It is drawn by a
 * shader of its own on a plain added-light material, so the look brightens it as
 * it does every other glow:
 *
 * - white-hot at the throat, the team's colour along the body, darker toward the tip;
 * - turbulence streams down it and tears the tip apart, so it never holds still;
 * - bright knots (shock diamonds) in its first part;
 * - its edges fade where the eye looks past them, so from any side it reads as gas
 *   rather than a solid cone, and a glow at the mouth carries it when seen end on.
 *
 * One flame is a few hundred triangles and two draws; the shapes and materials are
 * shared by every pilot of a team.
 */

/** Length and widest radius of a plume before the suit's own flame size. */
const LENGTH = 0.62;
const RADIUS = 0.05;
const AROUND = 16;
const ALONG = 14;
/** Size of the glow at the mouth, before the suit's flame size. */
const MOUTH = 0.26;
/** Seconds the jets burn long and bright for a jump in the air. */
export const KICK_TIME = 0.3;

/** One clock for every plume, so the flow never jumps; seconds, kept small for the card's precision. */
const clock = { value: 0 };

/** Move the plumes' clock to now. Once a frame is enough; more does no harm. */
export function tickJets(): void {
  clock.value = (performance.now() / 1000) % 200;
}

const PARS = /* glsl */ `
uniform float uJetTime;
varying vec3 vJetN;
varying vec3 vJetP;
varying vec2 vJetUv;
varying float vJetSeed;
float jetHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float jetNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(jetHash(i), jetHash(i + vec3(1, 0, 0)), f.x), mix(jetHash(i + vec3(0, 1, 0)), jetHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(jetHash(i + vec3(0, 0, 1)), jetHash(i + vec3(1, 0, 1)), f.x), mix(jetHash(i + vec3(0, 1, 1)), jetHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`;

const PLUME = /* glsl */ `
{
  float along = vJetUv.y;
  // 1 where the eye looks straight into the gas, 0 at the plume's edge.
  float facing = abs(dot(normalize(vJetN), normalize(-vJetP)));
  float a = vJetUv.x * 6.2831853;
  vec3 q = vec3(cos(a) * 1.6, sin(a) * 1.6, along * 7.0 - uJetTime * 16.0 + vJetSeed);
  float turb = jetNoise(q) * 0.6 + jetNoise(q * 2.3 + 11.0) * 0.4;
  turb = turb * turb * 1.8;
  // Off the lip at once, thinning toward the tip, where the turbulence tears it apart.
  float body = smoothstep(0.0, 0.04, along) * pow(1.0 - along, 1.4) * smoothstep(-0.1, 0.25, turb - along * 0.8);
  float knots = pow(0.5 + 0.5 * cos(along * 42.0), 10.0) * (1.0 - smoothstep(0.05, 0.4, along));
  float soft = pow(facing, 2.0);
  // The white-hot heart: a thin thread down the middle of the first third.
  float core = pow(facing, 6.0) * (1.0 - smoothstep(0.0, 0.35, along));
  float glow = body * soft * (0.25 + 0.75 * turb) + knots * soft * 0.6;
  vec3 col = mix(diffuseColor.rgb, vec3(1.0), clamp(core * 1.2, 0.0, 1.0)) * mix(1.0, 0.45, along);
  diffuseColor = vec4(col * (glow * 0.75 + core * 1.3) * opacity, 1.0);
}
`;

let plumeGeo: THREE.BufferGeometry | null = null;

/** The plume hangs from the nozzle's mouth down its -Y: as wide as the mouth there, swelling a little, then drawing out to a point. */
function plumeGeometry(): THREE.BufferGeometry {
  if (plumeGeo) return plumeGeo;
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < ALONG; i++) {
    const v = i / (ALONG - 1);
    const swell = 0.85 + 0.4 * Math.sin(Math.PI * 0.5 * Math.min(1, v / 0.35));
    points.push(new THREE.Vector2(RADIUS * swell * Math.pow(1 - v, 0.9), -v * LENGTH));
  }
  plumeGeo = new THREE.LatheGeometry(points, AROUND);
  return plumeGeo;
}

function plumeMaterial(color: string): THREE.MeshBasicMaterial {
  // Unfogged, as the tracers are: a flame burns through the haze, and the map's light leaves it alone.
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uJetTime = clock;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vJetN;\nvarying vec3 vJetP;\nvarying vec2 vJetUv;\nvarying float vJetSeed;')
      .replace(
        '#include <project_vertex>',
        // Each nozzle burns to its own pattern: the seed is where it is.
        '#include <project_vertex>\nvJetP = mvPosition.xyz;\nvJetN = normalize(normalMatrix * normal);\nvJetUv = uv;\nvJetSeed = dot(modelMatrix[3].xyz, vec3(1.7, 2.3, 3.1));',
      );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <alphamap_fragment>', `#include <alphamap_fragment>\n${PLUME}`);
  };
  m.customProgramCacheKey = () => 'dropline-jet';
  return m;
}

const looks: { plume: THREE.MeshBasicMaterial; mouth: THREE.SpriteMaterial }[] = [];

/** A team's flame materials, shared by every pilot of the team. */
function look(team: number, color: string, halo: THREE.Texture) {
  return (looks[team] ??= {
    plume: plumeMaterial(color),
    mouth: new THREE.SpriteMaterial({ map: halo, color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
  });
}

/** One nozzle's flame, origin at its mouth, burning down -Y. `halo` is a soft round glow. */
export function jetFlame(team: number, color: string, halo: THREE.Texture): THREE.Group {
  const L = look(team === 1 ? 1 : 0, color, halo);
  const flame = new THREE.Group();
  const mouth = new THREE.Sprite(L.mouth);
  mouth.position.y = -0.03;
  mouth.scale.setScalar(MOUTH);
  flame.add(new THREE.Mesh(plumeGeometry(), L.plume), mouth);
  return flame;
}

/** How long and how wide a flame burns, as shares of its plume, and how big the glow at the mouth is. */
export function burn(flame: THREE.Object3D, length: number, width = 1, glow = 1): void {
  flame.children[0].scale.set(width, length, width);
  flame.children[1].scale.setScalar(MOUTH * glow);
}
