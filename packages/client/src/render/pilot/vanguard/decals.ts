import * as THREE from 'three';
import type { DecalTile } from './forge';

/**
 * One atlas of printed markings for both factions, an 8x8 grid of tiles drawn
 * on a canvas: stencils, hazard stripes, serials, warning labels, emblems.
 * Each marking is worn: specks and scuffs are scraped out of it.
 */

export const TILE = {
  uefc: { c: 0, r: 0, w: 4, h: 1 },
  num07: { c: 4, r: 0, w: 1, h: 1 },
  num12: { c: 5, r: 0, w: 1, h: 1 },
  hazard: { c: 6, r: 0, w: 2, h: 1 },
  jetWarn: { c: 0, r: 1, w: 4, h: 1 },
  patch: { c: 4, r: 1, w: 2, h: 2 },
  barcode: { c: 6, r: 1, w: 2, h: 1 },
  callsign: { c: 0, r: 2, w: 4, h: 1 },
  corpsMark: { c: 0, r: 3, w: 2, h: 2 },
  liftArrow: { c: 6, r: 2, w: 2, h: 1 },
  bloodType: { c: 2, r: 3, w: 2, h: 1 },
  stripeBlue: { c: 2, r: 4, w: 2, h: 1 },
  zero: { c: 0, r: 5, w: 4, h: 1 },
  serial: { c: 4, r: 5, w: 4, h: 1 },
  zeroWarn: { c: 0, r: 6, w: 4, h: 1 },
  triangle: { c: 4, r: 6, w: 2, h: 2 },
  zeroBar: { c: 6, r: 6, w: 2, h: 1 },
  zeroMark: { c: 0, r: 7, w: 1, h: 1 },
  zeroSpec: { c: 1, r: 7, w: 3, h: 1 },
  redStripe: { c: 6, r: 7, w: 2, h: 1 },
  tally: { c: 4, r: 3, w: 2, h: 1 },
  uev: { c: 4, r: 4, w: 3, h: 1 },
  chevron: { c: 7, r: 4, w: 1, h: 1 },
} satisfies Record<string, DecalTile>;

const S = 128;
const STENCIL = '"Arial Black", "Impact", "Haettenschweiler", sans-serif';
const MONO = '"Consolas", "Courier New", monospace';

let atlas: THREE.CanvasTexture | null = null;

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function decalAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = c.height = S * 8;
  const g = c.getContext('2d')!;
  const box = (t: DecalTile) => [t.c * S, t.r * S, t.w * S, t.h * S] as const;

  const text = (t: DecalTile, s: string, color: string, font: string, size: number, opts: { spacing?: number; align?: CanvasTextAlign } = {}) => {
    const [x, y, w, h] = box(t);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = color;
    g.font = `${size}px ${font}`;
    g.textBaseline = 'middle';
    g.textAlign = opts.align ?? 'center';
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${opts.spacing ?? 0}px`;
    g.fillText(s, opts.align === 'left' ? x + 8 : x + w / 2, y + h / 2 + 2);
    g.restore();
  };

  // --- Corps ---------------------------------------------------------------
  text(TILE.uefc, 'U.E.F.C', '#e6e1d3', STENCIL, 92, { spacing: 10 });
  // Stencil bridges cut through the letters.
  {
    const [x, y, w, h] = box(TILE.uefc);
    g.save();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 14; i++) g.fillRect(x + 30 + i * 34, y + h / 2 - 3, 4, 8);
    g.restore();
  }
  text(TILE.num07, '07', '#e6e1d3', STENCIL, 96);
  text(TILE.num12, '12', '#e8c23e', STENCIL, 96);
  {
    const [x, y, w, h] = box(TILE.hazard);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = '#e0b12a';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#16171a';
    for (let i = -4; i < 10; i++) {
      g.beginPath();
      g.moveTo(x + i * 44, y + h);
      g.lineTo(x + i * 44 + 22, y + h);
      g.lineTo(x + i * 44 + 22 + h, y);
      g.lineTo(x + i * 44 + h, y);
      g.fill();
    }
    g.restore();
  }
  {
    const [x, y, w, h] = box(TILE.jetWarn);
    g.fillStyle = '#d9ab2b';
    g.fillRect(x + 4, y + 22, w - 8, h - 44);
    g.strokeStyle = '#141414';
    g.lineWidth = 5;
    g.strokeRect(x + 12, y + 30, w - 24, h - 60);
    text(TILE.jetWarn, 'DANGER  //  JET EXHAUST  //  STAND CLEAR', '#141414', STENCIL, 26, { spacing: 2 });
  }
  {
    // A unit patch: a woven roundel, a winged chevron, a band of stars.
    const [x, y, w, h] = box(TILE.patch);
    const cx = x + w / 2, cy = y + h / 2, r = w / 2 - 8;
    g.fillStyle = '#2b3122';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#b89a45';
    g.lineWidth = 8;
    g.stroke();
    g.fillStyle = '#c9a84e';
    g.beginPath();
    g.moveTo(cx - 70, cy - 10);
    g.lineTo(cx, cy + 40);
    g.lineTo(cx + 70, cy - 10);
    g.lineTo(cx + 70, cy + 14);
    g.lineTo(cx, cy + 64);
    g.lineTo(cx - 70, cy + 14);
    g.closePath();
    g.fill();
    g.font = `bold 30px ${STENCIL}`;
    g.textAlign = 'center';
    g.fillText('DROP 7', cx, cy - 44);
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      const sx = cx + i * 24;
      const sy = cy - 6;
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = k % 2 === 0 ? 8 : 3.5;
        g.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
      }
      g.fill();
    }
  }
  const barcode = (t: DecalTile, color: string, seed: number, label: string) => {
    const [x, y, w, h] = box(t);
    const r = rng(seed);
    g.fillStyle = color;
    let px = x + 10;
    while (px < x + w - 14) {
      const bw = 2 + Math.floor(r() * 5);
      if (r() > 0.35) g.fillRect(px, y + 16, bw, h - 50);
      px += bw + 2;
    }
    g.font = `20px ${MONO}`;
    g.textAlign = 'left';
    g.fillText(label, x + 10, y + h - 18);
  };
  barcode(TILE.barcode, '#e6e1d3', 11, 'UEFC-JK-4471-B');
  text(TILE.callsign, 'VESPER', '#e6e1d3', STENCIL, 84, { spacing: 14 });
  {
    // Corps mark: a spearhead over three bars.
    const [x, y, w, h] = box(TILE.corpsMark);
    const cx = x + w / 2, cy = y + h / 2;
    g.fillStyle = '#e6e1d3';
    g.beginPath();
    g.moveTo(cx, cy - 100);
    g.lineTo(cx + 52, cy + 10);
    g.lineTo(cx + 14, cy - 8);
    g.lineTo(cx, cy + 30);
    g.lineTo(cx - 14, cy - 8);
    g.lineTo(cx - 52, cy + 10);
    g.closePath();
    g.fill();
    for (let i = 0; i < 3; i++) g.fillRect(cx - 60 + i * 6, cy + 44 + i * 18, 120 - i * 12, 10);
  }
  {
    const [x, y, w, h] = box(TILE.liftArrow);
    g.fillStyle = '#e8c23e';
    g.beginPath();
    g.moveTo(x + 20, y + h / 2);
    g.lineTo(x + 70, y + 20);
    g.lineTo(x + 70, y + 46);
    g.lineTo(x + w - 20, y + 46);
    g.lineTo(x + w - 20, y + h - 46);
    g.lineTo(x + 70, y + h - 46);
    g.lineTo(x + 70, y + h - 20);
    g.closePath();
    g.fill();
  }
  text(TILE.bloodType, 'O NEG', '#e6e1d3', STENCIL, 64, { spacing: 4 });
  {
    const [x, y, w, h] = box(TILE.stripeBlue);
    g.fillStyle = '#3d8fd0';
    g.fillRect(x, y + 34, w, 22);
    g.fillRect(x, y + 70, w, 10);
  }
  {
    // Kill tally: groups of five.
    const [x, y, , h] = box(TILE.tally);
    g.fillStyle = '#e6e1d3';
    for (let gi = 0; gi < 3; gi++) {
      const gx = x + 14 + gi * 80;
      for (let i = 0; i < 4; i++) g.fillRect(gx + i * 14, y + 26, 6, h - 52);
      g.save();
      g.translate(gx + 22, y + h / 2);
      g.rotate(-0.9);
      g.fillRect(-40, -3, 80, 6);
      g.restore();
    }
  }

  // The faction lettering and the thigh chevron from the user's concept sheets.
  text(TILE.uev, 'UEV', '#e6e1d3', '"Bahnschrift SemiBold", "Bahnschrift", "Segoe UI", sans-serif', 100, { spacing: 4 });
  {
    const [x, y, w, h] = box(TILE.chevron);
    g.strokeStyle = '#a3a6ab';
    g.lineWidth = 11;
    g.lineJoin = 'miter';
    g.beginPath();
    g.moveTo(x + 30, y + h - 26);
    g.lineTo(x + w / 2, y + 24);
    g.lineTo(x + w - 30, y + h - 26);
    g.stroke();
  }

  // --- Z.E.R.O ---------------------------------------------------------------
  text(TILE.zero, 'Z.E.R.O', '#f2f2f2', '"Bahnschrift", "Segoe UI", sans-serif', 96, { spacing: 26 });
  text(TILE.serial, 'Z-0417', '#ff3344', '"Bahnschrift", "Segoe UI", sans-serif', 96, { spacing: 18 });
  text(TILE.zeroWarn, 'AUTONOMOUS UNIT  //  LETHAL FORCE AUTHORISED', '#e8e8e8', MONO, 24, { spacing: 1 });
  {
    const [x, y, w, h] = box(TILE.triangle);
    g.strokeStyle = '#ff2b3c';
    g.lineWidth = 14;
    g.lineJoin = 'miter';
    g.beginPath();
    g.moveTo(x + w / 2, y + 26);
    g.lineTo(x + w - 22, y + h - 30);
    g.lineTo(x + 22, y + h - 30);
    g.closePath();
    g.stroke();
    g.fillStyle = '#ff2b3c';
    g.fillRect(x + w / 2 - 8, y + 92, 16, 80);
    g.fillRect(x + w / 2 - 8, y + 186, 16, 16);
  }
  barcode(TILE.zeroBar, '#f0f0f0', 23, 'ZP//0417//R9');
  {
    // Z.E.R.O mark: a ring cut by a slash.
    const [x, y, w, h] = box(TILE.zeroMark);
    const cx = x + w / 2, cy = y + h / 2;
    g.strokeStyle = '#ff2b3c';
    g.lineWidth = 12;
    g.beginPath();
    g.arc(cx, cy, 40, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(cx - 50, cy + 50);
    g.lineTo(cx + 50, cy - 50);
    g.stroke();
  }
  text(TILE.zeroSpec, 'CHASSIS R9 // PROTOCOL ACTIVE', '#d8d8d8', MONO, 22, { align: 'left' });
  {
    const [x, y, w, h] = box(TILE.redStripe);
    g.fillStyle = '#ff2b3c';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(x + 10 + i * 40, y + 20);
      g.lineTo(x + 30 + i * 40, y + 20);
      g.lineTo(x + 50 + i * 40, y + h / 2);
      g.lineTo(x + 30 + i * 40, y + h - 20);
      g.lineTo(x + 10 + i * 40, y + h - 20);
      g.lineTo(x + 30 + i * 40, y + h / 2);
      g.closePath();
      g.fill();
    }
  }

  // Wear: scrape specks and scuffs out of every marking.
  const r = rng(91);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5200; i++) {
    const x = r() * c.width;
    const y = r() * c.height;
    g.globalAlpha = 0.4 + r() * 0.6;
    const s = r() < 0.9 ? 1 + r() * 2.5 : 3 + r() * 6;
    g.beginPath();
    g.ellipse(x, y, s, s * (0.4 + r()), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.5;
  g.lineWidth = 1.5;
  for (let i = 0; i < 500; i++) {
    const x = r() * c.width;
    const y = r() * c.height;
    const a = r() * Math.PI;
    const l = 8 + r() * 40;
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

/** The markings' material, shared by every suit. */
export function decalMaterial(): THREE.MeshStandardMaterial {
  return (shared ??= new THREE.MeshStandardMaterial({
    map: decalAtlas(),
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
