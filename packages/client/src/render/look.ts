import * as THREE from 'three';
import type { MapEnv } from '@dropline/shared';

/**
 * A look: how the picture is made from the light in the world. Without one the
 * game draws straight to the screen, as it always has; with one it goes through
 * the high-range pipeline (`pipeline.ts`). `?look=` picks it.
 */
export interface Look {
  id: string;
  /** Draws solid things first, lays contact shade and fog over them, then draws what is see-through. */
  layered: boolean;
  /** Film grade, bloom and the eye's adaptation; off, only the tone curve the game always used. */
  graded: boolean;
  /** Brightness of the finished picture. */
  exposure: number;
  /** Changes to the map's own sky and light. */
  env: Partial<MapEnv>;
  /** Brightness of the sky dome. */
  sky: number;
  gains: Gains;
}

/**
 * How bright everything that shines is drawn: the one table to tune when the
 * light of the world changes. 1 is what the game's own numbers say.
 */
export interface Gains {
  /** Lights on suits and mechs: plain colours that never took the tone curve. */
  led: number;
  /** The same on the first-person arm and dashboards: near the eye, and bright enough already to lose their colour. */
  dash: number;
  /** Added light: tracers, muzzle flashes, lasers, halos. Faint parts fade as fast as they did on the screen. */
  glow: number;
  /** Added light in wide sheets to see and aim through: shields. */
  pane: number;
  /** The player's own shield, which they look through. */
  ownPane: number;
  /** Unlit solid shapes: the markers over allies. */
  marker: number;
  /** Unlit see-through shapes: bullet holes, the drop ring, the warning over a bot. */
  film: number;
  /** See-through lines: box outlines, the shield's rim. Blended in high range they come out brighter than on the screen. */
  line: number;
  /** Lit surfaces that also shine: vents, conduits, hot barrels. */
  emissive: number;
  /** Fire, sparks and embers. */
  fire: number;
  /** Daylight on smoke, dust and blood. */
  smoke: number;
  /** Light thrown on the world by shots, blasts and fires. */
  flash: number;
  /** The light on the first-person arm and the cockpit. */
  arm: number;
}

const ONE: Gains = { led: 1, dash: 1, glow: 1, pane: 1, ownPane: 1, marker: 1, film: 1, line: 1, emissive: 1, fire: 1, smoke: 1, flash: 1, arm: 1 };

export const LOOKS: Record<string, Look> = {
  /** Today's picture through the new pipeline: for checking that the pipeline itself changes nothing. */
  match: { id: 'match', layered: false, graded: false, exposure: 1.05, env: {}, sky: 1, gains: { ...ONE, led: 1.6, dash: 0.9, pane: 0.5, ownPane: 0.2, line: 0.3 } },
  /** The light range of the approved Spire Nine look, on whatever the map is made of so far. */
  new: {
    id: 'new',
    layered: true,
    graded: true,
    exposure: 1.2,
    env: { sunColor: '#ffddb7', sunIntensity: 12 },
    sky: 1.5,
    gains: { led: 2, dash: 1.1, glow: 3, pane: 0.8, ownPane: 0.35, marker: 1.6, film: 0.8, line: 0.4, emissive: 1.3, fire: 2.8, smoke: 0.5, flash: 2.6, arm: 1.7 },
  },
};

/** The look named in the address (`?look=new`), or null for the game's own path to the screen. */
export function lookFrom(name: string | null): Look | null {
  return name !== null && Object.hasOwn(LOOKS, name) ? LOOKS[name] : null;
}

/** The kind of shine a material has, or null for one the look leaves alone. */
export function shineOf(m: THREE.Material): Exclude<keyof Gains, 'dash' | 'ownPane' | 'fire' | 'smoke' | 'flash' | 'arm'> | null {
  if (m instanceof THREE.MeshStandardMaterial) return 'emissive';
  const flat = m instanceof THREE.MeshBasicMaterial || m instanceof THREE.SpriteMaterial || m instanceof THREE.LineBasicMaterial;
  if (!flat) return null;
  if (m.blending === THREE.AdditiveBlending) return m.userData.pane ? 'pane' : 'glow';
  if (!m.toneMapped) return 'led';
  if (m.transparent) return m instanceof THREE.LineBasicMaterial ? 'line' : 'film';
  return 'marker';
}

let patched = false;

/** Teach the built-in materials to be brightened by a number given to each (`SHINE`). Materials without one are untouched. */
export function patchShaders(): void {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk;
  C.emissivemap_fragment += '\n#if defined( SHINE ) && defined( STANDARD )\n\ttotalEmissiveRadiance *= SHINE;\n#endif\n';
  C.opaque_fragment = C.opaque_fragment.replace(
    'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
    '#if defined( SHINE ) && ! defined( STANDARD )\n\toutgoingLight *= SHINE;\n\t#ifdef SHINE_FADE\n\t\toutgoingLight *= sqrt( diffuseColor.a );\n\t#endif\n#endif\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );',
  );
}

/** Give one material its brightness. Call once, before it is first drawn; `near` is the first-person scene. */
export function setShine(m: THREE.Material, gains: Gains, near = false): void {
  const kind = shineOf(m);
  const gain = kind && gains[near && kind === 'led' ? 'dash' : near && kind === 'pane' ? 'ownPane' : kind];
  if (!gain || gain === 1) return;
  m.defines = { ...m.defines, SHINE: gain.toFixed(3) };
  if (kind === 'glow' || kind === 'pane') m.defines.SHINE_FADE = '';
  m.needsUpdate = true;
}

// --- The tone curve, for the few colours that must come out of it unchanged -------

/** The film curve three.js calls ACES Filmic, as it draws a linear colour (exposure included). */
export function toneCurve(c: THREE.Color, exposure: number): THREE.Color {
  const k = exposure / 0.6;
  const [r, g, b] = [c.r * k, c.g * k, c.b * k];
  const f = (v: number): number => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const x = f(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const y = f(0.076 * r + 0.90834 * g + 0.01566 * b);
  const z = f(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const s = (v: number): number => Math.min(1, Math.max(0, v));
  return c.setRGB(s(1.60475 * x - 0.53108 * y - 0.07367 * z), s(-0.10208 * x + 1.10813 * y - 0.00605 * z), s(-0.00327 * x - 0.07276 * y + 1.07602 * z));
}

const OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
const IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();

/** The colour that `toneCurve` turns into this one. Colours no light can reach come out as the nearest. */
export function undoToneCurve(c: THREE.Color, exposure: number): THREE.Color {
  const v = new THREE.Vector3(c.r, c.g, c.b).applyMatrix3(OUT);
  const un = (y: number): number => {
    const t = Math.min(0.98, Math.max(0, y));
    // t = (v² + a v - b) / (c v² + d v + e), solved for v.
    const qa = 1 - 0.983729 * t;
    const qb = 0.0245786 - 0.432951 * t;
    const qc = -0.000090537 - 0.238081 * t;
    return (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
  };
  v.set(un(v.x), un(v.y), un(v.z)).applyMatrix3(IN).multiplyScalar(0.6 / exposure);
  return c.setRGB(Math.max(0, v.x), Math.max(0, v.y), Math.max(0, v.z));
}
