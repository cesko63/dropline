import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { DETAIL, SuitForge, cyl, lathe, limb, panel, slab, withDetail, type V3 } from '../pilot/vanguard/forge';
import { KIND, glowMaterial, suitMaterial, surf, type Surface } from '../pilot/vanguard/surface';
import { gunMarkMaterial } from './marks';

/**
 * Shapes, surfaces and materials for the arm gun (render/weapon), built with
 * the suits' own tools (pilot/vanguard/forge.ts), so the weapon is made of the
 * same stuff as the suit it hangs on and is cut finer or coarser by the same
 * detail levels. Metres, -Z forward along the barrel, +Y up, -X the side the
 * player sees in first person.
 *
 * Every piece of the gun is built once per side and detail level and shared
 * by every pilot of that side (`Shop`): a dozen pilots carry a dozen guns but
 * the card holds the shapes once.
 */

export const HALF_PI = Math.PI / 2;
export type P2 = [number, number];
export type { V3 };

// ---------------------------------------------------------------------------
// Shapes

/** A cylinder along Z; `r2` is the front (-Z) end. */
export const zcyl = (r: number, len: number, sides = 16, r2 = r): THREE.BufferGeometry => cyl(r, len, sides, r2).rotateX(-HALF_PI);
/** A cylinder along X; `r2` is the +X end. */
export const xcyl = (r: number, len: number, sides = 12, r2 = r): THREE.BufferGeometry => cyl(r, len, sides, r2).rotateZ(-HALF_PI);
/** A turned part along Z: points are [radius, distance forward], back to front. */
export const zlathe = (pts: P2[], sides = 24, crease = 40): THREE.BufferGeometry => lathe(pts, sides, crease).rotateX(-HALF_PI);

/** A ring turned round Z: a band `w` long from radius `r0` out to `r1`, its edges chamfered. */
export function band(r0: number, r1: number, w: number, sides = 24, c = Math.min(0.0012, w / 4)): THREE.BufferGeometry {
  return zlathe(
    [
      [r0, -w / 2],
      [r1 - c, -w / 2],
      [r1, -w / 2 + c],
      [r1, w / 2 - c],
      [r1 - c, w / 2],
      [r0, w / 2],
    ],
    sides,
  );
}

/** A regular polygon outline, counter-clockwise; with the default turn its flats face up, down and to the sides. */
export function ngon(r: number, n: number, rot = Math.PI / n, cx = 0, cy = 0): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i * Math.PI * 2) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** A rounded rectangle outline, counter-clockwise. */
export function rrect(w: number, h: number, r: number, cx = 0, cy = 0, segs = 3): P2[] {
  const rr = Math.min(r, w / 2 - 1e-5, h / 2 - 1e-5);
  const out: P2[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - rr, -h / 2 + rr, -HALF_PI],
    [w / 2 - rr, h / 2 - rr, 0],
    [-w / 2 + rr, h / 2 - rr, HALF_PI],
    [-w / 2 + rr, -h / 2 + rr, Math.PI],
  ];
  for (const [x, y, a0] of corners)
    for (let k = 0; k <= segs; k++) {
      const a = a0 + (k / segs) * HALF_PI;
      out.push([cx + x + rr * Math.cos(a), cy + y + rr * Math.sin(a)]);
    }
  return out;
}

/** A slot with round ends, `len` long (along x, or y) and `w` wide. */
export const stadium = (len: number, w: number, cx = 0, cy = 0, alongY = false): P2[] =>
  alongY ? rrect(w, len, w / 2, cx, cy, 4) : rrect(len, w, w / 2, cx, cy, 4);

export const circle = (r: number, n = 16, cx = 0, cy = 0): P2[] => ngon(r, n, 0, cx, cy);

/** An outline with holes cut through it (XY), extruded `depth` along Z, centred, with a small bevel. */
export function holed(outline: P2[], holes: P2[][], depth: number, bevel = 0.0007): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const b = Math.min(bevel, depth * 0.4);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0003, depth - 2 * b),
    bevelEnabled: b > 0.0002,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 4,
  });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  return toCreasedNormals(g, THREE.MathUtils.degToRad(38));
}

/** A side profile (x forward, y up), extruded `width` across X: plates and blades seen from the side. */
export const side = (profile: P2[], width: number, bevel = 0.0012, holes: P2[][] = []): THREE.BufferGeometry =>
  (holes.length ? holed(profile, holes, width, bevel) : slab(profile, width, bevel)).rotateY(HALF_PI);
/** A plan outline (x right, y forward), extruded `height` up. */
export const plan = (outline: P2[], height: number, bevel = 0.0012, holes: P2[][] = []): THREE.BufferGeometry =>
  (holes.length ? holed(outline, holes, height, bevel) : slab(outline, height, bevel)).rotateX(-HALF_PI);
/** A front outline (x right, y up), extruded `depth` along Z. */
export const front = (outline: P2[], depth: number, bevel = 0.0012, holes: P2[][] = []): THREE.BufferGeometry =>
  holes.length ? holed(outline, holes, depth, bevel) : slab(outline, depth, bevel);

/** A flat plate on a face of a regular prism round Z: `holes` in the plate's own (across, along) space. */
export function prismFace(apothem: number, angle: number, sideLen: number, len: number, thick: number, holes: P2[][] = []): THREE.BufferGeometry {
  return holed(rrect(sideLen, len, 0.0006), holes, thick, 0.0005)
    .rotateX(HALF_PI)
    .translate(0, apothem - thick / 2, 0)
    .rotateZ(-angle);
}

/** Knurled: a short body turned round Z with fine ribs along it. */
export function knurl(r: number, len: number, ribs = 28, depth = 0.07): THREE.BufferGeometry {
  const g = limb(
    [
      [-len / 2, r * 0.94, r * 0.94],
      [-len / 2 + len * 0.12, r, r],
      [len / 2 - len * 0.12, r, r],
      [len / 2, r * 0.94, r * 0.94],
    ],
    { sides: ribs * 2, rows: 6 },
  );
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = Math.atan2(x, -z);
    const k = 1 - depth * (0.5 + 0.5 * Math.cos(a * ribs));
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  g.computeVertexNormals();
  return g.rotateX(-HALF_PI);
}

/** A barrel with flutes milled along it, along Z. */
export function fluteZ(r: number, len: number, flutes = 6, depth = 0.16, r2 = r): THREE.BufferGeometry {
  const g = limb(
    [
      [-len / 2, r, r],
      [len / 2, r2, r2],
    ],
    { sides: flutes * 6, rows: 2 },
  );
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    if (Math.abs(x) + Math.abs(z) < 1e-6) continue;
    const a = Math.atan2(x, -z);
    const c = Math.cos(a * flutes);
    const k = 1 - depth * Math.max(0, c) ** 0.6;
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  const ng = toCreasedNormals(g.toNonIndexed(), THREE.MathUtils.degToRad(50));
  // Limbs loft along +Y bottom to top: the second key is the front.
  return ng.rotateX(-HALF_PI);
}

/** A curved plate round the Z axis: radius R (outer face), z0..z1, angles a0..a1 from the top toward +X. */
export function shellZ(R: number, z0: number, z1: number, a0: number, a1: number, thick: number, cy = 0, edge = 0.0009): THREE.BufferGeometry {
  return panel(
    (u, v) => {
      const a = a0 + (a1 - a0) * v;
      return new THREE.Vector3(R * Math.sin(a), cy + R * Math.cos(a), z0 + (z1 - z0) * u);
    },
    {
      nu: 4,
      nv: Math.max(6, Math.round(Math.abs(a1 - a0) * 9)),
      thick,
      edge,
      edgeSegs: 2,
      size: [Math.abs(z1 - z0), Math.abs(a1 - a0) * R],
      crease: 50,
    },
  );
}

/** Faces for screws and decals: the rotation that turns +Y (a screw) toward each side. */
export const FACE = {
  up: [0, 0, 0] as V3,
  down: [Math.PI, 0, 0] as V3,
  px: [0, 0, -HALF_PI] as V3,
  nx: [0, 0, HALF_PI] as V3,
  fwd: [-HALF_PI, 0, 0] as V3,
  back: [HALF_PI, 0, 0] as V3,
};

/** The rotation that turns a decal (facing -Z) toward each side, reading along the barrel. */
export const DECAL = {
  /** On the player's side, reading toward the muzzle. */
  nx: [0, HALF_PI, 0] as V3,
  /** On the outer side. */
  px: [0, -HALF_PI, 0] as V3,
  /** On top, reading toward the muzzle from the player's side. */
  up: [HALF_PI, 0, -HALF_PI] as V3,
  fwd: [0, 0, 0] as V3,
  back: [0, Math.PI, 0] as V3,
};

// ---------------------------------------------------------------------------
// Surfaces

/**
 * Everything the weapon is made of, per side. The housing wears the suit's
 * own plate (pilot/vanguard corps.ts and zero.ts): the Corps' blue-grey shell
 * over dark paint, Z.E.R.O's black ceramic; the hand and forearm in first
 * person are the suit's glove and undersuit, or the frame's crimson fibre.
 */
export interface GunPal {
  side: 0 | 1;
  /** Painted armour plate: the suit's shell. */
  plate: Surface;
  /** A second plate tone: the suit's inlays. */
  plate2: Surface;
  /** The receiver and the large barrel parts. */
  gun: Surface;
  /** Polymer, gaskets, the inside of ports. */
  dark: Surface;
  /** Bare machined steel: pins, bands, rails, bolt faces. */
  steel: Surface;
  /** Blued barrel steel. */
  black: Surface;
  /** Oxidised copper coil. */
  copper: Surface;
  brass: Surface;
  /** The side's accent paint: Corps ochre, Z.E.R.O crimson. */
  accent: Surface;
  rubber: Surface;
  /** Coated lenses: the objective and the eyepiece. */
  lens: Surface;
  eyepiece: Surface;
  /** First person: the undersuit sleeve (or the frame's fibre), the glove's palm and fingers, the frame's bones. */
  sleeve: Surface;
  glove: Surface;
  finger: Surface;
  frame: Surface;
  /** Printed shells: hull and head. */
  hull: Surface;
  head: Surface;
  /** Printed rifle cases. */
  rifle: Surface;
  /** The suit's light colour (the housing's lamps). */
  light: string;
  /** The readout's ink. */
  ink: string;
}

export const GUN_PAL: GunPal[] = [
  {
    side: 0,
    plate: surf('#747d85', 0.46, 0.28, 0.6, KIND.paint),
    plate2: surf('#5d666e', 0.5, 0.28, 0.6, KIND.paint),
    gun: surf('#2a2e33', 0.46, 0.4, 0.4, KIND.paint),
    dark: surf('#16181a', 0.72, 0.0, 0.15, KIND.rubber),
    steel: surf('#8f9397', 0.3, 1, 0.15, KIND.metal),
    black: surf('#26282a', 0.4, 0.85, 0.2, KIND.metal),
    copper: surf('#a8693a', 0.36, 1, 0.1, KIND.metal),
    brass: surf('#b8924a', 0.3, 1, 0.1, KIND.metal),
    accent: surf('#a8842c', 0.55, 0.1, 0.55, KIND.paint),
    rubber: surf('#1b1c1e', 0.82, 0.0, 0.3, KIND.rubber),
    lens: surf('#2d6c92', 0.05, 0, 0, KIND.glass),
    eyepiece: surf('#8a5a22', 0.05, 0, 0, KIND.glass),
    sleeve: surf('#1b1d21', 0.82, 0, 0.35, KIND.fabric),
    glove: surf('#2a2e33', 0.85, 0, 0.4, KIND.fabric),
    finger: surf('#1b1d21', 0.82, 0, 0.35, KIND.fabric),
    frame: surf('#262a2f', 0.48, 0.35, 0.5, KIND.paint),
    hull: surf('#4e5a2e', 0.5, 0.0, 0.1, KIND.rubber),
    head: surf('#b8924a', 0.28, 1, 0.05, KIND.metal),
    rifle: surf('#b8924a', 0.26, 1, 0.05, KIND.metal),
    light: '#5fe0ff',
    ink: '#ffb347',
  },
  {
    side: 1,
    plate: surf('#26282c', 0.5, 0.15, 0.4, KIND.ceramic),
    plate2: surf('#17181b', 0.44, 0.12, 0.4, KIND.ceramic),
    gun: surf('#1a1b1e', 0.42, 0.45, 0.28, KIND.paint),
    dark: surf('#0b0c0e', 0.7, 0.0, 0.12, KIND.rubber),
    steel: surf('#5f6369', 0.36, 1, 0.2, KIND.metal),
    black: surf('#151618', 0.38, 0.85, 0.15, KIND.metal),
    copper: surf('#8c5a32', 0.38, 1, 0.12, KIND.metal),
    brass: surf('#9f8a5c', 0.3, 1, 0.1, KIND.metal),
    accent: surf('#8e1520', 0.5, 0.1, 0.45, KIND.paint),
    rubber: surf('#121314', 0.8, 0.0, 0.15, KIND.rubber),
    lens: surf('#8a2230', 0.05, 0, 0, KIND.glass),
    eyepiece: surf('#6a2a1a', 0.05, 0, 0, KIND.glass),
    sleeve: surf('#3a1216', 0.58, 0.05, 0.4, KIND.rubber),
    glove: surf('#5f6369', 0.46, 1, 0.3, KIND.metal),
    finger: surf('#3a3d42', 0.42, 0.85, 0.35, KIND.metal),
    frame: surf('#3a3d42', 0.42, 0.85, 0.35, KIND.metal),
    hull: surf('#6e1018', 0.45, 0.0, 0.1, KIND.rubber),
    head: surf('#8c9096', 0.26, 1, 0.05, KIND.metal),
    rifle: surf('#59604f', 0.4, 0.6, 0.1, KIND.paint),
    light: '#ff2236',
    ink: '#ff3d4e',
  },
];

// ---------------------------------------------------------------------------
// Materials

/** What a piece is drawn with: one material for its body, one for its lights, one for its marks, one for glass. */
export interface GunMats {
  body: THREE.Material;
  glow: THREE.Material;
  decal: THREE.Material;
  glass: THREE.Material;
}

const mats: GunMats[] = [];

/**
 * The gun's materials for a side, shared by every gun of that side in the world.
 * The first-person arm has a set of its own (`near`): a map lights the eye's own
 * scene its own way (render/pipeline.ts), and a material keeps the light of the
 * scene it is first drawn in.
 */
export function gunMats(side: 0 | 1, near = false): GunMats {
  return (mats[side + (near ? 2 : 0)] ??= {
    body: suitMaterial({ grime: 0.25, chips: 0.35, scale: 1.3 }),
    glow: glowMaterial(3),
    decal: gunMarkMaterial(),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#b8ccd6',
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      specularIntensity: 1,
    }),
  });
}

/** Heat on metal: black, dull red, orange, then yellow at its hottest. */
const RAMP: [number, number, number, number][] = [
  [0, 0, 0, 0],
  [0.25, 0.22, 0.025, 0.004],
  [0.5, 0.62, 0.1, 0.015],
  [0.75, 1.0, 0.33, 0.05],
  [1, 1.0, 0.62, 0.26],
];

export function heatColor(h: number, out: THREE.Color): THREE.Color {
  const t = Math.max(0, Math.min(1, h));
  let i = 0;
  while (i < RAMP.length - 2 && t > RAMP[i + 1][0]) i++;
  const a = RAMP[i];
  const b = RAMP[i + 1];
  const u = (t - a[0]) / (b[0] - a[0]);
  return out.setRGB(a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u);
}

/** A material that glows with heat: the heat-sink pads, the coolant window, the printer's element. */
export function heatMaterial(base = '#1d1e1f', metal = 0.7): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: base, roughness: 0.45, metalness: metal, emissive: '#000000', emissiveIntensity: 1 });
}

export function setHeat(m: THREE.MeshStandardMaterial, h: number, boost = 1): void {
  heatColor(h, m.emissive);
  m.emissiveIntensity = (0.6 + 2.4 * h) * boost;
}

// ---------------------------------------------------------------------------
// Pieces: parts merged into one mesh per moving piece, built once and shared.

export type GF = SuitForge<'p'>;

export interface Stats {
  tris: number;
  calls: number;
}

interface Built {
  body?: THREE.BufferGeometry;
  glow?: THREE.BufferGeometry;
  decal?: THREE.BufferGeometry;
  one?: THREE.BufferGeometry;
}

/** The shapes of one thing (the gun, the first-person arm) for one side at one detail level, in the order it is built. */
const kits = new Map<string, Built[]>();

/**
 * Builds one copy of a weapon. The first copy of a (thing, side, level) makes
 * each shape; every later copy takes the same shapes in the same order, so a
 * builder must ask for its pieces in an order that never changes.
 */
export class Shop {
  readonly stats: Stats = { tris: 0, calls: 0 };
  readonly K: GunPal;
  readonly M: GunMats;
  private readonly kit: Built[];
  private i = 0;

  constructor(
    what: string,
    readonly side: 0 | 1,
    /** Detail level, as the suits' (`DETAIL`): 0 close up, 1 the middle distance, 2 far off. */
    readonly level: number,
    /** Pieces cast shadows. */
    private readonly shadows = true,
    /** Drawn in the first-person scene (`gunMats`). */
    near = false,
  ) {
    this.K = GUN_PAL[side];
    this.M = gunMats(side, near);
    const key = `${what} ${side} ${level}`;
    let kit = kits.get(key);
    if (!kit) kits.set(key, (kit = []));
    this.kit = kit;
  }

  private take(make: () => Built): Built {
    let b = this.kit[this.i];
    if (!b) this.kit[this.i] = b = withDetail(DETAIL[this.level], make);
    this.i++;
    return b;
  }

  /** A moving piece: its parts merged into one body mesh, plus its lights and marks. */
  piece(build: (f: GF) => void): THREE.Group {
    const b = this.take(() => {
      const f = new SuitForge<'p'>(0.035);
      build(f);
      return f.build().p ?? {};
    });
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry | undefined, mat: THREE.Material, cast: boolean, order = 0) => {
      if (!geo) return;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast && this.shadows;
      m.receiveShadow = cast;
      m.renderOrder = order;
      g.add(m);
      this.count(geo);
    };
    add(b.body, this.M.body, true);
    add(b.glow, this.M.glow, false);
    add(b.decal, this.M.decal, false, 1);
    return g;
  }

  /** A single mesh in its own material (heat, glass). */
  single(make: () => THREE.BufferGeometry, mat: THREE.Material, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0]): THREE.Mesh {
    const b = this.take(() => ({ one: make() }));
    const m = new THREE.Mesh(b.one!, mat);
    m.position.set(...p);
    m.rotation.set(...r);
    this.count(b.one!);
    return m;
  }

  private count(geo: THREE.BufferGeometry): void {
    this.stats.calls++;
    this.stats.tris += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  }
}

/** A cap screw with a hex socket, its head on a face (`rot` from FACE turns it from +Y). */
export function screw(f: GF, K: GunPal, at: V3, rot: V3, r = 0.0026): void {
  f.add('p', cyl(r, r * 0.8, 10).translate(0, r * 0.4, 0), K.steel, at, { rot });
  f.add('p', cyl(r * 0.5, 0.0005, 6).translate(0, r * 0.8 + 0.0002, 0), K.dark, at, { rot });
}
