import * as THREE from 'three';
import type { MapData } from '@dropline/shared';
import json from '../../../../../../../data/maps/spire-nine.json';
import { fonts } from '../index';
import { Kit } from '../kit';
import { packLight, PD } from '../light';
import { dress } from '../places/dress';
import { paintSurfaces } from './paint';
import { GiBake } from './trace';
import { Voxels } from './voxels';

/**
 * The page (/bake.html) that `pnpm bake:spire-nine` opens in a browser: makes
 * Spire Nine's light, surfaces and signs on the graphics card and sends them back
 * to the script.
 */

const SIZE = 1024;

const send = async (name: string, body: BodyInit): Promise<void> => {
  const r = await fetch(`/__bake/${name}`, { method: 'POST', body });
  if (!r.ok) throw new Error(`${name} was not taken: ${r.status}`);
};
const say = (text: string): void => {
  document.body.append(text, document.createElement('br'));
  void send('say', text);
};

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}
/** Quality 1 keeps every pixel as it is. */
const webp = (c: HTMLCanvasElement, quality: number): Promise<Blob> => new Promise((ok, no) => c.toBlob((b) => (b?.type === 'image/webp' ? ok(b) : no(new Error('this browser cannot write WebP'))), 'image/webp', quality));

async function surfaces(renderer: THREE.WebGLRenderer): Promise<void> {
  const plain: number[][] = [];
  await paintSurfaces(renderer, async (layer, a, b) => {
    const [col, gc] = canvas(SIZE, SIZE);
    const ci = gc.createImageData(SIZE, SIZE);
    // Height and the two slopes below each other, then roughness | mask at half the size.
    const [grey, gg] = canvas(SIZE, SIZE * 3 + SIZE / 2);
    const gi = gg.createImageData(grey.width, grey.height);
    const put = (x: number, y: number, v: number): void => {
      const o = (y * SIZE + x) * 4;
      gi.data[o] = gi.data[o + 1] = gi.data[o + 2] = v;
      gi.data[o + 3] = 255;
    };
    const sum = [0, 0, 0, 0, 0, 0];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const o = (y * SIZE + x) * 4;
        for (let c = 0; c < 3; c++) ci.data[o + c] = a[o + c];
        ci.data[o + 3] = 255;
        put(x, y, a[o + 3]);
        put(x, y + SIZE, b[o]);
        put(x, y + SIZE * 2, b[o + 1]);
        for (let c = 0; c < 4; c++) sum[c] += a[o + c];
        for (let c = 0; c < 2; c++) {
          sum[4 + c] += b[o + 2 + c];
          if ((x | y) & 1) continue;
          const at = o + 2 + c;
          put((x >> 1) + (c * SIZE) / 2, (y >> 1) + SIZE * 3, (b[at] + b[at + 4] + b[at + SIZE * 4] + b[at + SIZE * 4 + 4]) / 4);
        }
      }
    }
    plain.push(sum.map((s) => Math.round(s / (SIZE * SIZE))));
    gc.putImageData(ci, 0, 0);
    gg.putImageData(gi, 0, 0);
    await send(`surface-${layer}-0`, await webp(col, 0.92));
    await send(`surface-${layer}-1`, await webp(grey, 0.86));
    say(`surface ${layer + 1} of 18`);
  }, SIZE);
  await send('plain', JSON.stringify(plain));
}

async function light(renderer: THREE.WebGLRenderer, kit: Kit, vox: Voxels): Promise<void> {
  const bake = new GiBake(renderer, vox, kit.lamps);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let last = 0;
  while (!bake.done) {
    bake.step(60);
    gl.finish();
    await new Promise((r) => setTimeout(r));
    if (bake.progress > last + 0.1 || bake.done) say(`light ${Math.round((last = bake.progress) * 100)}%`);
  }
  const rt = bake.result!;
  const frame = gl.createFramebuffer();
  const volumes = rt.textures.map((t) => {
    const out = new Float32Array(PD[0] * PD[1] * PD[2] * 4), slice = PD[0] * PD[1] * 4;
    const { __webglTexture: tex } = renderer.properties.get(t) as { __webglTexture: WebGLTexture };
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame);
    for (let z = 0; z < PD[2]; z++) {
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
      gl.readPixels(0, 0, PD[0], PD[1], gl.RGBA, gl.FLOAT, out.subarray(z * slice, (z + 1) * slice));
    }
    return out;
  });
  if (gl.getError()) throw new Error('the light could not be read back');
  await send('light', packLight(volumes[0], volumes[1], volumes[2], volumes[3]));
}

async function run(): Promise<void> {
  const only = new URLSearchParams(location.search).get('only')?.split(',');
  const wants = (part: string): boolean => !only || only.includes(part);
  const renderer = new THREE.WebGLRenderer();
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  say(`on ${info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'an unknown card'}`);
  await fonts();
  const vox = new Voxels();
  const kit = new Kit(null, vox);
  dress(kit, json as unknown as MapData);
  vox.sunlight();
  if (wants('signs')) {
    await send('signs', await webp(kit.atlas.canvas!, 1));
    await send('signTable', JSON.stringify(kit.atlas.table));
  }
  if (wants('surfaces')) await surfaces(renderer);
  if (wants('light')) await light(renderer, kit, vox);
  await send('done', '');
}

run().catch((e: unknown) => send('failed', e instanceof Error ? (e.stack ?? e.message) : String(e)));
