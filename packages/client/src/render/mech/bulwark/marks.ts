import * as THREE from 'three';
import type { DecalTile } from '../../pilot/vanguard/forge';

/**
 * Printed markings for the mechs, one 8x8 atlas: unit numbers, the
 * service stencils a real machine carries (no step, lift points, hot exhaust,
 * rescue, data plates), hazard stripes for moving parts and each side's
 * emblems. Every marking is worn: specks and scuffs are scraped out.
 */

export const MARK = {
  hb07: { c: 0, r: 0, w: 3, h: 1 },
  bs12: { c: 3, r: 0, w: 3, h: 1 },
  noStep: { c: 6, r: 0, w: 2, h: 1 },
  lx04: { c: 0, r: 1, w: 3, h: 1 },
  uefc: { c: 3, r: 1, w: 3, h: 1 },
  lift: { c: 6, r: 1, w: 2, h: 1 },
  hazard: { c: 0, r: 2, w: 2, h: 1 },
  hazardRed: { c: 2, r: 2, w: 2, h: 1 },
  exhaust: { c: 4, r: 2, w: 4, h: 1 },
  corps: { c: 0, r: 3, w: 2, h: 2 },
  rescue: { c: 2, r: 3, w: 2, h: 2 },
  plate: { c: 4, r: 3, w: 2, h: 1 },
  zplate: { c: 6, r: 3, w: 2, h: 1 },
  board: { c: 4, r: 4, w: 2, h: 1 },
  arrow: { c: 6, r: 4, w: 1, h: 1 },
  chevron: { c: 7, r: 4, w: 1, h: 1 },
  zero: { c: 0, r: 5, w: 4, h: 1 },
  zr: { c: 4, r: 5, w: 4, h: 1 },
  zeroWarn: { c: 0, r: 6, w: 4, h: 1 },
  zmark: { c: 4, r: 6, w: 2, h: 2 },
  redStripe: { c: 6, r: 6, w: 2, h: 1 },
  ammo: { c: 0, r: 7, w: 3, h: 1 },
  zeroAmmo: { c: 3, r: 7, w: 1, h: 1 },
  nums: { c: 6, r: 7, w: 2, h: 1 },
} satisfies Record<string, DecalTile>;

const S = 192;
const STENCIL = '"Arial Black", "Impact", "Haettenschweiler", sans-serif';
const SANS = '"Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif';
const MONO = '"Consolas", "Courier New", monospace';

let atlas: THREE.CanvasTexture | null = null;

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function markAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = c.height = S * 8;
  const g = c.getContext('2d')!;
  const box = (t: DecalTile) => [t.c * S, t.r * S, t.w * S, t.h * S] as const;
  const text = (t: DecalTile, s: string, color: string, font: string, size: number, o: { spacing?: number; dy?: number; align?: CanvasTextAlign; x?: number } = {}) => {
    const [x, y, w, h] = box(t);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = color;
    g.font = `${size}px ${font}`;
    g.textBaseline = 'middle';
    g.textAlign = o.align ?? 'center';
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing ?? 0}px`;
    g.fillText(s, o.align === 'left' ? x + (o.x ?? 14) : x + w / 2, y + h / 2 + 3 + (o.dy ?? 0));
    g.restore();
  };
  const stripes = (t: DecalTile, a: string, b: string) => {
    const [x, y, w, h] = box(t);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = a;
    g.fillRect(x, y, w, h);
    g.fillStyle = b;
    for (let i = -4; i < 12; i++) {
      g.beginPath();
      g.moveTo(x + i * 64, y + h);
      g.lineTo(x + i * 64 + 32, y + h);
      g.lineTo(x + i * 64 + 32 + h, y);
      g.lineTo(x + i * 64 + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  };
  const frameBox = (t: DecalTile, color: string, lw: number, inset: number) => {
    const [x, y, w, h] = box(t);
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  };

  // --- Unit numbers, one per frame, and the shared stencils ---------------
  text(MARK.hb07, 'HB-07', '#e9e3d2', STENCIL, 128, { spacing: 10 });
  text(MARK.bs12, 'BS-12', '#e9e3d2', STENCIL, 128, { spacing: 10 });
  text(MARK.lx04, 'LX-04', '#e9e3d2', STENCIL, 128, { spacing: 10 });
  text(MARK.uefc, 'U.E.F.C', '#e9e3d2', STENCIL, 112, { spacing: 12 });
  frameBox(MARK.noStep, '#e9e3d2', 7, 18);
  text(MARK.noStep, 'NO STEP', '#e9e3d2', STENCIL, 56, { spacing: 4 });
  {
    // A lifting eye symbol and the word.
    const [x, y, , h] = box(MARK.lift);
    g.strokeStyle = '#e9e3d2';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(x + 70, y + h / 2 - 8, 30, Math.PI * 0.95, Math.PI * 2.05);
    g.moveTo(x + 70, y + h / 2 + 22);
    g.lineTo(x + 70, y + h / 2 + 60);
    g.stroke();
    text(MARK.lift, 'LIFT', '#e9e3d2', STENCIL, 64, { align: 'left', x: 130, spacing: 4 });
  }
  stripes(MARK.hazard, '#e3b324', '#151515');
  stripes(MARK.hazardRed, '#1a1a1c', '#b3121f');
  {
    const [x, y, w, h] = box(MARK.exhaust);
    g.fillStyle = '#e3b324';
    g.fillRect(x + 6, y + 30, w - 12, h - 60);
    text(MARK.exhaust, 'DANGER  //  HOT EXHAUST  //  KEEP CLEAR', '#141414', STENCIL, 40, { spacing: 2 });
  }
  {
    // The Corps emblem: a winged chevron in a ring.
    const [x, y, w, h] = box(MARK.corps);
    const cx = x + w / 2;
    const cy = y + h / 2;
    g.strokeStyle = '#e9e3d2';
    g.fillStyle = '#e9e3d2';
    g.lineWidth = 16;
    g.beginPath();
    g.arc(cx, cy, 150, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(cx, cy - 100);
    g.lineTo(cx + 95, cy + 60);
    g.lineTo(cx + 40, cy + 60);
    g.lineTo(cx, cy - 10);
    g.lineTo(cx - 40, cy + 60);
    g.lineTo(cx - 95, cy + 60);
    g.closePath();
    g.fill();
    g.fillRect(cx - 130, cy + 85, 260, 18);
  }
  {
    // The rescue triangle a crewed machine carries by its hatch.
    const [x, y, w, h] = box(MARK.rescue);
    const cx = x + w / 2;
    g.fillStyle = '#d23a1e';
    g.beginPath();
    g.moveTo(cx, y + 30);
    g.lineTo(x + w - 26, y + h - 70);
    g.lineTo(x + 26, y + h - 70);
    g.closePath();
    g.fill();
    g.fillStyle = '#f2eee4';
    g.beginPath();
    g.moveTo(cx, y + 90);
    g.lineTo(x + w - 82, y + h - 100);
    g.lineTo(x + 82, y + h - 100);
    g.closePath();
    g.fill();
    text({ ...MARK.rescue, h: 2 }, 'RESCUE', '#d23a1e', STENCIL, 46, { dy: 150, spacing: 4 });
    g.fillStyle = '#d23a1e';
    g.font = `120px ${STENCIL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('!', cx, y + h / 2 + 20);
  }
  {
    // Data plates: riveted aluminium with stamped lines.
    for (const [t, lines, bg, ink] of [
      [MARK.plate, ['ARGENT HEAVY IND.', 'CHASSIS  AH-4  //  SER 00417', 'MAX LOAD 38 T   HYD 310 BAR'], '#b9b6ad', '#2a2a2a'],
      [MARK.zplate, ['Z.E.R.O  FOUNDRY 9', 'FRAME R9 // UNIT 0417', 'NO HUMAN SERVICE'], '#2b2c30', '#c9c9c9'],
    ] as [DecalTile, string[], string, string][]) {
      const [x, y, w, h] = box(t);
      g.fillStyle = bg;
      g.fillRect(x + 8, y + 12, w - 16, h - 24);
      g.fillStyle = ink;
      for (const [rx, ry] of [[22, 26], [w - 22, 26], [22, h - 26], [w - 22, h - 26]]) {
        g.beginPath();
        g.arc(x + rx, y + ry, 6, 0, Math.PI * 2);
        g.fill();
      }
      g.font = `24px ${MONO}`;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, x + 40, y + 52 + i * 44));
    }
  }
  text(MARK.board, 'BOARDING ▸', '#e9e3d2', STENCIL, 52, { spacing: 4 });
  {
    const [x, y, w, h] = box(MARK.arrow);
    g.fillStyle = '#e9e3d2';
    g.beginPath();
    g.moveTo(x + w / 2, y + 22);
    g.lineTo(x + w - 30, y + 100);
    g.lineTo(x + w / 2 + 28, y + 100);
    g.lineTo(x + w / 2 + 28, y + h - 22);
    g.lineTo(x + w / 2 - 28, y + h - 22);
    g.lineTo(x + w / 2 - 28, y + 100);
    g.lineTo(x + 30, y + 100);
    g.closePath();
    g.fill();
  }
  {
    const [x, y, w, h] = box(MARK.chevron);
    g.strokeStyle = '#e9e3d2';
    g.lineWidth = 22;
    g.lineJoin = 'miter';
    g.beginPath();
    g.moveTo(x + 36, y + h - 46);
    g.lineTo(x + w / 2, y + 40);
    g.lineTo(x + w - 36, y + h - 46);
    g.stroke();
  }
  text(MARK.ammo, 'AMMO FEED  30MM HEI', '#e9e3d2', STENCIL, 48, { spacing: 3 });
  text(MARK.nums, '1  2  3  4', '#e9e3d2', STENCIL, 56, { spacing: 2 });

  // --- Z.E.R.O ---------------------------------------------------------------
  text(MARK.zero, 'Z.E.R.O', '#f2f2f2', SANS, 124, { spacing: 30 });
  text(MARK.zr, 'ZR-0417', '#ff3344', SANS, 120, { spacing: 20 });
  text(MARK.zeroWarn, 'AUTONOMOUS WAR FRAME  //  NO CREW', '#e2e2e2', MONO, 36, { spacing: 1 });
  {
    const [x, y, w, h] = box(MARK.zmark);
    const cx = x + w / 2;
    g.strokeStyle = '#e6e6e6';
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(cx, y + 40);
    g.lineTo(x + w - 40, y + h - 60);
    g.lineTo(x + 40, y + h - 60);
    g.closePath();
    g.stroke();
    g.fillStyle = '#ff2a3a';
    g.beginPath();
    g.arc(cx, y + h / 2 + 30, 34, 0, Math.PI * 2);
    g.fill();
  }
  stripes(MARK.redStripe, '#9e1220', '#1a1a1c');
  text(MARK.zeroAmmo, '0417', '#d8d8d8', MONO, 44);

  // Wear: scrape specks and scuffs out of every marking.
  const r = rng(53);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) {
    const x = r() * c.width;
    const y = r() * c.height;
    g.globalAlpha = 0.4 + r() * 0.6;
    const s = r() < 0.9 ? 1 + r() * 3 : 4 + r() * 9;
    g.beginPath();
    g.ellipse(x, y, s, s * (0.4 + r()), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.5;
  g.lineWidth = 2;
  for (let i = 0; i < 900; i++) {
    const x = r() * c.width;
    const y = r() * c.height;
    const a = r() * Math.PI;
    const l = 10 + r() * 60;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  g.restore();

  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  return atlas;
}

let shared: THREE.MeshStandardMaterial | null = null;

/** The markings' material. Each mech fades its own copy under the cloak; the atlas is drawn once. */
export function markMaterial(): THREE.MeshStandardMaterial {
  return (shared ??= new THREE.MeshStandardMaterial({
    map: markAtlas(),
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.62,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  }));
}
