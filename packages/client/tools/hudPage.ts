// The page side of `pnpm read:spire-nine hud` (spireNineRead.ts): how well the HUD's
// words read over the brightest there is behind them, a white sign. The HUD is put
// over white twice, once as it is and once with its letters see-through (their
// shadows stay), and the difference is where the letters are. Each line of text is
// read as its letters' cores against what is just around them.
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface Line {
  text: string;
  /** Letter height in pixels. */
  size: number;
  /** Letters against just around them, as WCAG counts contrast: 1 to 21. */
  ratio: number;
}

const D = (): any => (window as any).dropline;
const NO_LETTERS = 'hud-no-letters';

/** The HUD in play, with a line in the feed and a tip, over `background` instead of the world, standing still. */
export async function prepare(background: string): Promise<void> {
  const g = D();
  g.manual = true;
  document.getElementById('overlay')!.classList.add('hidden');
  g.hud.showOverlay(false);
  g.hud.addNote('PILOT 7', 'JOINED', true);
  g.hud.addNote('PILOT 3', 'JOINED', false);
  g.hud.setCoach('Hold SPACE in the air to use the jetpack');
  g.frame(0.5);
  (document.getElementById('view') as HTMLElement).style.visibility = 'hidden';
  document.body.style.background = background;
  // Once what comes in has come in, nothing moves between the two pictures.
  await new Promise((ok) => setTimeout(ok, 1500));
  const style = document.createElement('style');
  style.textContent = `#hud, #hud * { transition: none !important; animation-play-state: paused !important; }
    .${NO_LETTERS} #hud, .${NO_LETTERS} #hud * { color: transparent !important; }`;
  document.head.append(style);
}

/** Letters drawn (`on`), or only their shadows. */
export function letters(on: boolean): void {
  document.body.classList.toggle(NO_LETTERS, !on);
}

/** The compass fades out over the outer 18% at each end (styles.css): what is there is meant to fade. */
const FADE = 0.18;

function inFade(el: Element, box: DOMRect): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (getComputedStyle(e).maskImage === 'none') continue;
    const strip = e.getBoundingClientRect();
    const mid = (box.left + box.right) / 2;
    return mid < strip.left + strip.width * FADE || mid > strip.right - strip.width * FADE;
  }
  return false;
}

/** Every piece of text on the HUD that can be seen, with where it is. */
function lines(): { text: string; box: DOMRect; size: number }[] {
  const out: { text: string; box: DOMRect; size: number }[] = [];
  const walker = document.createTreeWalker(document.getElementById('hud')!, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent?.trim();
    const el = n.parentElement!;
    if (!text || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const box = range.getBoundingClientRect();
    if (box.width < 1 || box.height < 1 || box.right < 0 || box.bottom < 0 || box.left > innerWidth || box.top > innerHeight) continue;
    if (inFade(el, box)) continue;
    out.push({ text, box, size: parseFloat(getComputedStyle(el).fontSize) });
  }
  return out;
}

async function pixels(png: string): Promise<ImageData> {
  const img = await createImageBitmap(await (await fetch(png)).blob());
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
  c.drawImage(img, 0, 0);
  return c.getImageData(0, 0, img.width, img.height);
}

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** `withLetters` and `withoutLetters` are screenshots after `letters(true)` and `letters(false)`. */
export async function measure(withLetters: string, withoutLetters: string): Promise<Line[]> {
  const a = await pixels(withLetters), b = await pixels(withoutLetters);
  const w = a.width;
  const lum = (d: Uint8ClampedArray, i: number): number => 0.2126 * LINEAR[d[i]] + 0.7152 * LINEAR[d[i + 1]] + 0.0722 * LINEAR[d[i + 2]];
  const out: Line[] = [];
  for (const { text, box, size } of lines()) {
    const x0 = Math.max(0, Math.floor(box.left)), x1 = Math.min(w, Math.ceil(box.right));
    const y0 = Math.max(0, Math.floor(box.top)), y1 = Math.min(a.height, Math.ceil(box.bottom));
    // Letter pixels: those the letters themselves change.
    const letter = new Set<number>();
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 24) letter.add(y * w + x);
      }
    if (letter.size < 4) continue;
    // Their cores: the brighter or darker half, whichever way the letters go from what is behind them.
    const own: number[] = [], around: number[] = [];
    let lighter = 0;
    for (const p of letter) lighter += lum(a.data, p * 4) > lum(b.data, p * 4) ? 1 : -1;
    for (const p of letter) own.push(lum(a.data, p * 4));
    own.sort((x, y) => (lighter > 0 ? y - x : x - y));
    // Around them: the pixels next to the letters, their edge.
    for (const p of letter) {
      for (const d of [-1, 1, -w, w]) {
        const q = p + d;
        if (!letter.has(q) && q >= 0 && q < w * a.height) around.push(lum(a.data, q * 4));
      }
    }
    if (!around.length) continue;
    around.sort((x, y) => x - y);
    const core = own[Math.floor(own.length / 4)];
    const near = around[Math.floor(around.length / 2)];
    out.push({ text: text.slice(0, 40), size, ratio: Math.round(((Math.max(core, near) + 0.05) / (Math.min(core, near) + 0.05)) * 100) / 100 });
  }
  return out;
}
