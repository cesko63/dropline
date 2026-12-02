import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CASE_KINDS, Casings } from '../src/render/weapon/casings';
import { ArmGun, steadyGun, type Ejection } from '../src/render/weapon/gun';

/**
 * The suit's arm gun (render/weapon): built for both suits at the three detail
 * levels, each lighter than the last; every gun of a side shares its shapes;
 * a shot throws its case only once the form is out and its action has cycled;
 * the still copy drawn at range is one mesh; spent cases land and go.
 */
describe('arm gun', () => {
  for (const side of [0, 1] as const) {
    it(`${side ? 'Z.E.R.O' : 'Corps'}: each level lighter than the last`, () => {
      const t0 = performance.now();
      const stats = [0, 1, 2].map((level) => new ArmGun(side, level, false).stats);
      const ms = performance.now() - t0;
      console.log(`side ${side}: ${stats.map((s) => `${Math.round(s.tris / 100) / 10}k/${s.calls}`).join(' · ')} (tris/draws), built in ${ms.toFixed(0)} ms`);
      expect(stats[1].tris).toBeLessThan(stats[0].tris * 0.75);
      expect(stats[2].tris).toBeLessThan(stats[1].tris);
      expect(stats[0].tris).toBeGreaterThan(1000);
    });
  }

  it('every gun of a side shares its shapes', () => {
    const a = new ArmGun(0, 1);
    const b = new ArmGun(0, 1);
    const geos = (g: ArmGun): THREE.BufferGeometry[] => {
      const out: THREE.BufferGeometry[] = [];
      g.root.traverse((o) => {
        if (o instanceof THREE.Mesh) out.push(o.geometry);
      });
      return out;
    };
    const ga = geos(a);
    const gb = geos(b);
    expect(ga.length).toBe(gb.length);
    expect(ga.every((g, i) => g === gb[i])).toBe(true);
  });

  it('throws a case after the action cycles, only with a form out', () => {
    const gun = new ArmGun(1, 1);
    const thrown: Ejection[] = [];
    gun.onEject = (e) => thrown.push(e);
    gun.update(0, 'carbine');
    expect(gun.form?.id).toBe('carbine');
    gun.fire();
    gun.update(0, 'carbine');
    expect(thrown.length).toBe(0);
    for (let i = 0; i < 6; i++) gun.update(1 / 60, 'carbine');
    expect(thrown.map((e) => e.kind)).toEqual(['rifle']);
    // Mid-change there is no barrel to cycle: a shot throws nothing.
    gun.update(1 / 60, 'scattergun');
    gun.fire();
    for (let i = 0; i < 30; i++) gun.update(1 / 60, 'scattergun');
    expect(thrown.length).toBe(1);
  });

  it('holds each form still as one mesh at range', () => {
    for (const id of ['carbine', 'scattergun', 'longshot', 'none']) {
      const near = steadyGun(0, id, 1);
      expect(near.body).not.toBeNull();
      expect(steadyGun(0, id, 1)).toBe(near);
      const far = steadyGun(0, id, 2);
      expect(far.body!.index ? far.body!.index.count : far.body!.attributes.position.count).toBeLessThanOrEqual(
        near.body!.index ? near.body!.index.count : near.body!.attributes.position.count,
      );
    }
  });

  it('cases fall to the floor, lie there, and go', () => {
    const cases = new Casings(0, 4, 1, false);
    cases.rest = 1;
    for (const kind of CASE_KINDS) cases.spawn(kind, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 2, 0), new THREE.Quaternion(), 0, 1);
    expect(cases.count).toBe(3);
    for (let i = 0; i < 60 * 3; i++) cases.update(1 / 60);
    expect(cases.count).toBe(0);
    // The pool keeps the newest.
    for (let i = 0; i < 6; i++) cases.spawn('rifle', new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), null, 0);
    expect(cases.count).toBe(4);
  });
});
