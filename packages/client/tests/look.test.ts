import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LOOKS, lookFrom, setShine, shineOf, toneCurve, undoToneCurve, type Gains } from '../src/render/look';

describe('look', () => {
  it('is picked by name, and anything else is the ordinary path', () => {
    expect(lookFrom('new')).toBe(LOOKS.new);
    expect(lookFrom('match')).toBe(LOOKS.match);
    expect(lookFrom(null)).toBeNull();
    expect(lookFrom('nope')).toBeNull();
    expect(lookFrom('constructor')).toBeNull();
  });

  it('sorts what shines by how it is drawn', () => {
    const add = { transparent: true, blending: THREE.AdditiveBlending } as const;
    expect(shineOf(new THREE.MeshStandardMaterial())).toBe('emissive');
    expect(shineOf(new THREE.MeshBasicMaterial(add))).toBe('glow');
    expect(shineOf(new THREE.MeshBasicMaterial({ ...add, userData: { pane: true } }))).toBe('pane');
    expect(shineOf(new THREE.MeshBasicMaterial({ toneMapped: false }))).toBe('led');
    expect(shineOf(new THREE.MeshBasicMaterial({ transparent: true }))).toBe('film');
    expect(shineOf(new THREE.LineBasicMaterial({ transparent: true }))).toBe('line');
    expect(shineOf(new THREE.MeshBasicMaterial())).toBe('marker');
    expect(shineOf(new THREE.ShaderMaterial())).toBeNull();
  });

  it('gives a material the number for its kind, and dashboards their own', () => {
    const led = (near: boolean): unknown => {
      const m = new THREE.MeshBasicMaterial({ toneMapped: false });
      setShine(m, LOOKS.new.gains, near);
      return m.defines?.SHINE;
    };
    expect(led(false)).toBe(LOOKS.new.gains.led.toFixed(3));
    expect(led(true)).toBe(LOOKS.new.gains.dash.toFixed(3));
    const plain = new THREE.MeshBasicMaterial();
    setShine(plain, { ...LOOKS.new.gains, marker: 1 } satisfies Gains);
    expect(plain.defines).toBeUndefined();
  });

  it('every look has a brightness for everything', () => {
    for (const look of Object.values(LOOKS)) for (const v of Object.values(look.gains)) expect(v).toBeGreaterThan(0);
  });

  it('undoes the tone curve for the colours fog uses', () => {
    for (const hex of ['#d08a6a', '#3a4a66', '#808080', '#c8d4e0', '#20242c']) {
      for (const exposure of [0.66, 1.05]) {
        const want = new THREE.Color(hex);
        const got = toneCurve(undoToneCurve(want.clone(), exposure), exposure);
        expect(Math.abs(got.r - want.r)).toBeLessThan(0.02);
        expect(Math.abs(got.g - want.g)).toBeLessThan(0.02);
        expect(Math.abs(got.b - want.b)).toBeLessThan(0.02);
      }
    }
  });
});
