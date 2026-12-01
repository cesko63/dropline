import { unpackLight, type LightVolumes } from './light';

/**
 * Reads the baked files: fetching, decoding and unpacking them, which takes about
 * a second and is done beside the game (`unpackWorker.ts`) while it builds the map.
 */

/** The pictures of one layer of the surfaces. */
export interface LayerPictures {
  size: number;
  /** Four bytes a texel. Not an ImageBitmap: the browser takes 20 times as long to hand those to the card. */
  colour: Uint8Array<ArrayBuffer>;
  /** Height and two slopes below each other, then roughness | mask at half the size: one byte a texel. */
  grey: Uint8Array<ArrayBuffer>;
}

export interface Files {
  light: LightVolumes;
  surfaces: LayerPictures[];
  signs: ImageBitmap;
}

/** Each with the parts of it that can be handed over without a copy. */
export const READ: { [K in keyof Files]: (url: string) => Promise<[Files[K], Transferable[]]> } = {
  async light(url) {
    const stream = (await get(url)).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const v = unpackLight(new Uint8Array(await new Response(stream).arrayBuffer()));
    return [v, [v.light.buffer, v.dir.buffer]];
  },

  async surfaces(url) {
    const pictures = await Promise.all((await parts(await get(url))).map((b) => decode(b, 'from-image')));
    const out: LayerPictures[] = [];
    const size = pictures[0].width, one = reader(size, pictures[1].height);
    const texels = (p: ImageBitmap): Uint8Array<ArrayBuffer> => {
      one.drawImage(p, 0, 0);
      const { data } = one.getImageData(0, 0, p.width, p.height);
      p.close();
      return new Uint8Array(data.buffer);
    };
    for (let i = 0; i < pictures.length; i += 2) {
      const colour = texels(pictures[i]), sheet = texels(pictures[i + 1]), grey = new Uint8Array(sheet.length / 4);
      for (let k = 0; k < grey.length; k++) grey[k] = sheet[k * 4];
      out.push({ size, colour, grey });
    }
    return [out, out.flatMap((l) => [l.colour.buffer, l.grey.buffer])];
  },

  async signs(url) {
    // Top row last, as three.js has canvases.
    const picture = await decode(await get(url), 'flipY');
    return [picture, [picture]];
  },
};

async function get(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return r.blob();
}

/** The pictures in one file: how many, how long each is, then they themselves. */
export async function parts(file: Blob): Promise<Blob[]> {
  const n = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0, true);
  if (n > 1000) throw new Error('not a file of pictures');
  const sizes = new DataView(await file.slice(4, 4 + n * 4).arrayBuffer());
  let o = 4 + n * 4;
  return Array.from({ length: n }, (_, i) => {
    const size = sizes.getUint32(i * 4, true);
    return file.slice(o, (o += size), 'image/webp');
  });
}

const decode = (b: Blob, imageOrientation: ImageOrientation): Promise<ImageBitmap> => createImageBitmap(b, { imageOrientation, premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

type Reader = Pick<CanvasRenderingContext2D, 'drawImage' | 'getImageData'>;

function reader(width: number, height: number): Reader {
  const c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width, height }) : new OffscreenCanvas(width, height);
  return c.getContext('2d', { willReadFrequently: true }) as Reader;
}
