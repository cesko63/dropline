import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MechFrame } from '@dropline/shared';
import { DETAIL, withDetail, type BoneMeshes, type V3 } from '../pilot/vanguard/forge';
import { pack } from '../pilot/vanguard/skinned';
import { bulwark } from './bulwark/bulwark';
import type { Actuator, MechModel } from './bulwark/kit';
import { MECH_BONES, type MechBone } from './kit';

/**
 * A mech as it is drawn: its Bulwark build (mech/bulwark) cut at three detail
 * levels, each merged into a few skinned meshes on the mech skeleton (body,
 * lights, the vent's glow, the pod's glow, markings) so a whole machine draws
 * in a handful of calls. Every part is rigidly bound to its one bone and kept
 * in that bone's space, so the surface detail never swims as a joint turns.
 */

/** Metres from the camera at which each detail level takes over. */
export const MECH_LOD_AT = [0, 22, 60] as const;

/** One detail level as skinned geometry, bone indices in `MECH_BONES` order. */
export interface MechLevel {
  body: THREE.BufferGeometry;
  /** Lights and optics, lit with the cockpit's power. */
  glow?: THREE.BufferGeometry;
  /** The radiator's core, which breathes. */
  vent?: THREE.BufferGeometry;
  /** The rocket pod's tubes, which flare as a rocket leaves. */
  pod?: THREE.BufferGeometry;
  decal?: THREE.BufferGeometry;
  triangles: number;
}

export interface MechLook {
  levels: MechLevel[];
  /** The cannon arm at each detail level, bone by bone: the first-person cockpit shows it. */
  arms: BoneMeshes[];
  /** Every leg actuator, both sides. */
  actuators: Actuator[];
  /** Actuator barrels' colour. */
  barrel: string;
  thrusters: MechModel['thrusters'];
  muzzle: V3;
  podMuzzle: V3;
  grime: number;
  glowBoost: number;
  /** A faint cast so a dark frame never sinks into shadow, already at its strength. */
  emissive: THREE.Color;
}

const looks = new Map<string, MechLook>();

/** A frame's mech in a side's finish (0 the Corps, 1 Z.E.R.O). Built on first use and shared by every mech of the pair. */
export function mechLook(frame: MechFrame, team: number): MechLook {
  const t: 0 | 1 = team === 1 ? 1 : 0;
  const key = `${frame.id}:${t}`;
  let look = looks.get(key);
  if (!look) {
    const built = DETAIL.map((d) => withDetail(d, () => bulwark(frame.id, t)));
    const m = built[0];
    look = {
      levels: built.map(skinLevel),
      arms: built.map((b) => b.bones.armR ?? {}),
      actuators: mirrored(m.actuators),
      barrel: m.barrel,
      thrusters: m.thrusters,
      muzzle: m.muzzle,
      podMuzzle: m.podMuzzle,
      grime: m.grime,
      glowBoost: m.glowBoost,
      emissive: new THREE.Color(m.emissive ?? '#000000').multiplyScalar(m.emissiveIntensity ?? 1),
    };
    // Only the arm is kept bone by bone; the rest lives on in the skinned levels.
    built.forEach((b) => {
      for (const [bone, parts] of Object.entries(b.bones) as [MechBone, BoneMeshes][]) {
        if (bone === 'armR') continue;
        parts.body?.dispose();
        parts.glow?.dispose();
        parts.decal?.dispose();
      }
    });
    looks.set(key, look);
  }
  return look;
}

/** Actuators are given for the left leg: each gets its mirror image on the right. */
function mirrored(acts: Actuator[]): Actuator[] {
  const flip = (b: MechBone): MechBone => (b.endsWith('L') ? `${b.slice(0, -1)}R` : b.endsWith('R') ? `${b.slice(0, -1)}L` : b) as MechBone;
  return acts.flatMap((a) => [a, { a: flip(a.a), pa: [-a.pa[0], a.pa[1], a.pa[2]] as V3, b: flip(a.b), pb: [-a.pb[0], a.pb[1], a.pb[2]] as V3, r: a.r }]);
}

/** Merges one build into a skinned geometry per material. */
function skinLevel(m: MechModel): MechLevel {
  const merged = (kind: keyof BoneMeshes, keep: (bone: MechBone) => boolean): THREE.BufferGeometry | undefined => {
    const list: THREE.BufferGeometry[] = [];
    MECH_BONES.forEach((bone, i) => {
      const geo = keep(bone) ? m.bones[bone]?.[kind] : undefined;
      if (!geo) return;
      const g = geo.clone();
      const n = g.getAttribute('position').count;
      const index = new Uint8Array(n * 4);
      const weight = new Uint8Array(n * 4);
      for (let v = 0; v < n; v++) {
        index[v * 4] = i;
        weight[v * 4] = 255;
      }
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(index, 4));
      g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weight, 4, true));
      list.push(g);
    });
    if (!list.length) return undefined;
    const out = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!out) throw new Error(`mech ${kind} parts do not share their attributes`);
    return pack(out);
  };
  const all = (): boolean => true;
  return {
    body: merged('body', all)!,
    glow: merged('glow', (b) => b !== 'vent' && b !== 'pod'),
    vent: merged('glow', (b) => b === 'vent'),
    pod: merged('glow', (b) => b === 'pod'),
    decal: merged('decal', all),
    triangles: m.triangles,
  };
}
