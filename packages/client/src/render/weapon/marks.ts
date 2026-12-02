import * as THREE from 'three';
import type { DecalTile } from '../pilot/vanguard/forge';

/**
 * The weapon's printed markings: maker and model stencils, serials, the
 * selector's three positions, heat and ejection warnings, range ticks. One
 * 8x8 atlas drawn on a canvas, every marking worn: specks and scuffs scraped
 * out of it.
 */

export const GM = {
  armory: { c: 0, r: 0, w: 4, h: 1 },
  zero: { c: 4, r: 0, w: 4, h: 1 },
  brawler: { c: 0, r: 1, w: 4, h: 1 },
  vk7: { c: 4, r: 1, w: 4, h: 1 },
  lancet: { c: 0, r: 2, w: 4, h: 1 },
  feed: { c: 4, r: 2, w: 4, h: 1 },
  hot: { c: 0, r: 3, w: 4, h: 1 },
  coolant: { c: 4, r: 3, w: 4, h: 1 },
  serial: { c: 0, r: 4, w: 4, h: 1 },
  zserial: { c: 4, r: 4, w: 4, h: 1 },
  hazard: { c: 0, r: 5, w: 2, h: 1 },
  hazardRed: { c: 2, r: 5, w: 2, h: 1 },
  selector: { c: 4, r: 5, w: 4, h: 1 },
  eject: { c: 0, r: 6, w: 2, h: 1 },
  ticks: { c: 2, r: 6, w: 2, h: 1 },
  ga: { c: 4, r: 6, w: 2, h: 1 },
  cal: { c: 6, r: 6, w: 2, h: 1 },
  corps: { c: 0, r: 7, w: 1, h: 1 },
  zmark: { c: 1, r: 7, w: 1, h: 1 },
  warn: { c: 2, r: 7, w: 1, h: 1 },
  arrow: { c: 3, r: 7, w: 1, h: 1 },
  rifle: { c: 4, r: 7, w: 2, h: 1 },
  clear: { c: 6, r: 7, w: 2, h: 1 },
} satisfies Record<string, DecalTile>;

const S = 160;
const STENCIL = '"Arial Black", "Impact", "Haettenschweiler", sans-serif';
const SANS = '"Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif';
const MONO = '"Consolas", "Courier New", monospace';
const INK = '#e4ddc8';
const RED = '#d2283a';
const OCHRE = '#d2a63a';

let atlas: THREE.CanvasTexture | null = null;

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function gunAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = c.height = S * 8;
  const g = c.getContext('2d')!;
  const box = (t: DecalTile) => [t.c * S, t.r * S, t.w * S, t.h * S] as const;
  const clip = (t: DecalTile, fn: (x: number, y: number, w: number, h: number) => void) => {
    const [x, y, w, h] = box(t);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    fn(x, y, w, h);
    g.restore();
  };
  const text = (t: DecalTile, s: string, color: string, font: string, size: number, o: { spacing?: number; dy?: number; align?: CanvasTextAlign; x?: number } = {}) =>
    clip(t, (x, y, w, h) => {
      g.fillStyle = color;
      g.font = `${size}px ${font}`;
      g.textBaseline = 'middle';
      g.textAlign = o.align ?? 'center';
      if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing ?? 0}px`;
      // Shrink a line that would run past its tile.
      const room = w - 36 - (o.align === 'left' ? (o.x ?? 12) : 0);
      const wide = g.measureText(s).width;
      if (wide > room) g.font = `${Math.floor((size * room) / wide)}px ${font}`;
      g.fillText(s, o.align === 'left' ? x + (o.x ?? 12) : x + w / 2, y + h / 2 + 4 + (o.dy ?? 0));
    });
  const stripes = (t: DecalTile, a: string, b: string) =>
    clip(t, (x, y, w, h) => {
      g.fillStyle = a;
      g.fillRect(x, y + 20, w, h - 40);
      g.fillStyle = b;
      for (let i = -4; i < 14; i++) {
        g.beginPath();
        g.moveTo(x + i * 56, y + h - 20);
        g.lineTo(x + i * 56 + 28, y + h - 20);
        g.lineTo(x + i * 56 + 28 + h - 40, y + 20);
        g.lineTo(x + i * 56 + h - 40, y + 20);
        g.closePath();
        g.fill();
      }
    });
  const bandText = (t: DecalTile, bg: string, s: string, ink: string, size: number) => {
    clip(t, (x, y, w, h) => {
      g.fillStyle = bg;
      g.fillRect(x + 4, y + 34, w - 8, h - 68);
    });
    text(t, s, ink, STENCIL, size, { spacing: 3 });
  };

  text(GM.armory, 'U.E.F.C  ARMORY', INK, STENCIL, 66, { spacing: 6 });
  text(GM.zero, 'Z.E.R.O', RED, STENCIL, 104, { spacing: 16 });
  text(GM.brawler, 'BRAWLER  12G', INK, STENCIL, 74, { spacing: 5 });
  text(GM.vk7, 'VK-7  CARBINE', INK, STENCIL, 72, { spacing: 5 });
  text(GM.lancet, 'LANCET  .338', INK, STENCIL, 76, { spacing: 5 });
  text(GM.feed, 'PRINT FEED  ▶', INK, SANS, 70, { spacing: 6 });
  bandText(GM.hot, OCHRE, 'CAUTION · HOT SURFACE', '#141414', 52);
  bandText(GM.coolant, '#d8d2c0', 'COOLANT · EJECTS HOT', '#141414', 52);
  text(GM.serial, 'SN 4471-0932-K', INK, MONO, 68, { spacing: 2 });
  text(GM.zserial, 'ZR//ARM-09', RED, MONO, 76, { spacing: 4 });
  stripes(GM.hazard, OCHRE, '#141414');
  stripes(GM.hazardRed, '#18181a', '#b3121f');
  {
    // The selector's three positions, as engraved round the dial.
    const [x, y, w, h] = box(GM.selector);
    g.fillStyle = INK;
    g.font = `64px ${SANS}`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    ['SG', 'CB', 'LS'].forEach((s, i) => {
      const cx = x + w * (0.18 + i * 0.32);
      g.fillText(s, cx, y + h / 2 + 4);
      if (i < 2) g.fillRect(cx + w * 0.11, y + h / 2 - 4, w * 0.1, 8);
    });
  }
  {
    const [x, y, , h] = box(GM.eject);
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(x + 40, y + h / 2 + 30);
    g.lineTo(x + 70, y + h / 2 - 34);
    g.lineTo(x + 100, y + h / 2 + 30);
    g.closePath();
    g.fill();
    text(GM.eject, 'EJECT', INK, STENCIL, 64, { align: 'left', x: 120, spacing: 4 });
  }
  clip(GM.ticks, (x, y, w, h) => {
    g.fillStyle = INK;
    for (let i = 0; i <= 12; i++) {
      const long = i % 4 === 0;
      g.fillRect(x + 12 + i * ((w - 24) / 12) - 3, y + (long ? 24 : 60), 6, long ? h - 48 : h - 120);
    }
  });
  text(GM.ga, '12 GA', INK, STENCIL, 70, { spacing: 4 });
  text(GM.cal, '.338 LM', INK, STENCIL, 64, { spacing: 3 });
  text(GM.rifle, '6.8 CL', INK, STENCIL, 70, { spacing: 4 });
  {
    const [x, y, w, h] = box(GM.clear);
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.strokeRect(x + 10, y + 30, w - 20, h - 60);
    text(GM.clear, 'KEEP HANDS CLEAR', INK, SANS, 40, { spacing: 2 });
  }
  {
    // The Corps emblem: a chevron in a ring.
    const [x, y, w, h] = box(GM.corps);
    const cx = x + w / 2;
    const cy = y + h / 2;
    g.strokeStyle = INK;
    g.lineWidth = 12;
    g.beginPath();
    g.arc(cx, cy, 64, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(cx - 40, cy + 14);
    g.lineTo(cx, cy - 26);
    g.lineTo(cx + 40, cy + 14);
    g.stroke();
  }
  {
    // Z.E.R.O: a struck-through ring.
    const [x, y, w, h] = box(GM.zmark);
    const cx = x + w / 2;
    const cy = y + h / 2;
    g.strokeStyle = RED;
    g.lineWidth = 14;
    g.beginPath();
    g.arc(cx, cy, 58, 0, Math.PI * 2);
    g.moveTo(cx - 62, cy + 62);
    g.lineTo(cx + 62, cy - 62);
    g.stroke();
  }
  {
    const [x, y, w, h] = box(GM.warn);
    g.fillStyle = OCHRE;
    g.beginPath();
    g.moveTo(x + w / 2, y + 16);
    g.lineTo(x + w - 14, y + h - 18);
    g.lineTo(x + 14, y + h - 18);
    g.closePath();
    g.fill();
    g.fillStyle = '#141414';
    g.fillRect(x + w / 2 - 7, y + 58, 14, 50);
    g.fillRect(x + w / 2 - 7, y + 116, 14, 14);
  }
  {
    const [x, y, w, h] = box(GM.arrow);
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(x + 30, y + 40);
    g.lineTo(x + w - 30, y + h / 2);
    g.lineTo(x + 30, y + h - 40);
    g.closePath();
    g.fill();
  }

  // Wear: specks and scuffs scraped out of every marking.
  const r = rng(11);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(0,0,0,${0.35 + r() * 0.65})`;
    g.beginPath();
    g.arc(r() * S * 8, r() * S * 8, 0.8 + r() * 3.2, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 220; i++) {
    g.strokeStyle = `rgba(0,0,0,${0.4 + r() * 0.5})`;
    g.lineWidth = 0.6 + r() * 1.4;
    const x = r() * S * 8;
    const y = r() * S * 8;
    const a = r() * Math.PI;
    const l = 8 + r() * 36;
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

/** The marks' material, shared by both sides (the atlas holds both sides' marks). Without a page (tests) it has no picture. */
export function gunMarkMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: typeof document === 'undefined' ? null : gunAtlas(),
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.6,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
}
