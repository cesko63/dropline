import * as THREE from 'three';
import { LAYERS } from './textures';
import type { LayerPictures } from './unpack';

/**
 * Presses pictures into the block formats graphics cards read directly, on the
 * card itself while loading: a quarter of the memory. Pictures come as small files
 * (`baked.ts`); block data would be far too big to download.
 *
 * BC3 holds colour and a fourth number, BC5 two numbers. A card without them
 * gets plain pictures at half the size.
 */

const BC3 = 0x83f3;
const BC5 = 0x8dbd;

const HEAD = /* glsl */ `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const VERT = `${HEAD} void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`;

/** A layer's pictures put together: the colour picture, and the grey one with height, slopes (below each other) and roughness | mask at half the size. */
const JOIN = `${HEAD}
uniform sampler2D uCol; uniform sampler2D uGrey; uniform int uPart; out vec4 o;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); int n=textureSize(uCol,0).x; ivec2 h=p>>1;
  if(uPart==0) o=vec4(texelFetch(uCol,p,0).rgb,texelFetch(uGrey,p,0).r);
  else o=vec4(texelFetch(uGrey,p+ivec2(0,n),0).r,texelFetch(uGrey,p+ivec2(0,2*n),0).r,texelFetch(uGrey,h+ivec2(0,3*n),0).r,texelFetch(uGrey,h+ivec2(n/2,3*n),0).r);
}`;
const COPY = `${HEAD}
uniform sampler2D uSrc; uniform int uLevel; uniform int uPart; out vec4 o;
void main(){ vec4 t=texelFetch(uSrc,ivec2(gl_FragCoord.xy),uLevel); o=uPart==0?t:uPart==1?vec4(t.rg,0.,1.):vec4(t.ba,0.,1.); }`;

/** One block of 4 by 4 texels to 16 bytes. uPart: 0 BC3, 1 BC5 of red and green, 2 BC5 of blue and alpha. */
const BLOCK = `${HEAD}
uniform sampler2D uSrc; uniform int uLevel; uniform int uPart; uniform int uRow; out uvec4 o;
vec4 t[16];
uvec2 one(int ch){
  float lo=1.,hi=0.; for(int i=0;i<16;i++){ float v=t[i][ch]; lo=min(lo,v); hi=max(hi,v); }
  uint a=uint(hi*255.+.5), b=uint(lo*255.+.5); if(a==b) return uvec2(a|(b<<8),0u);
  // Eight steps from the highest to the lowest: 0, 2 ... 7, 1.
  float A=float(a)/255., s=7./(A-float(b)/255.); uvec2 w=uvec2(a|(b<<8),0u);
  for(int i=0;i<16;i++){
    int q=int(clamp((A-t[i][ch])*s+.5,0.,7.)); uint c=q==0?0u:q==7?1u:uint(q+1);
    int at=16+i*3; if(at<32){ w.x|=c<<uint(at); if(at>29) w.y|=c>>uint(32-at); } else w.y|=c<<uint(at-32);
  }
  return w;
}
uint to565(vec3 c){ uvec3 q=uvec3(clamp(c,0.,1.)*vec3(31.,63.,31.)+.5); return (q.r<<11)|(q.g<<5)|q.b; }
vec3 of565(uint c){ return vec3(float(c>>11),float((c>>5)&63u),float(c&31u))/vec3(31.,63.,31.); }
uvec2 colour(){
  // What cannot be seen at all does not count.
  vec3 m=vec3(0.); float n=0.; for(int i=0;i<16;i++){ float k=uPart==0&&t[i].a<=0.?1e-4:1.; m+=t[i].rgb*k; n+=k; } m/=n;
  mat3 c=mat3(0.); for(int i=0;i<16;i++){ vec3 d=(t[i].rgb-m)*(t[i].a<=0.?1e-2:1.); c+=mat3(d*d.x,d*d.y,d*d.z); }
  vec3 ax=vec3(.3,.6,.1); for(int i=0;i<6;i++){ vec3 x=c*ax; float l=dot(x,x); if(l<1e-12) break; ax=x/sqrt(l); } ax=normalize(ax);
  float lo=0.,hi=0.; for(int i=0;i<16;i++) if(t[i].a>0.){ float d=dot(t[i].rgb-m,ax); lo=min(lo,d); hi=max(hi,d); }
  vec3 e0=m+ax*hi, e1=m+ax*lo; uint a=to565(e0), b=to565(e1), w=0u;
  // Twice: pick steps for the ends, then move the ends to where those steps fit best.
  for(int k=0;k<2;k++){
    vec3 p0=of565(a),p1=of565(b),d=p0-p1; float dd=dot(d,d); w=0u;
    float aa=0.,ab=0.,bb=0.; vec3 xa=vec3(0.),xb=vec3(0.);
    for(int i=0;i<16;i++){
      float f=dd>0.?clamp(dot(p0-t[i].rgb,d)/dd,0.,1.):0.; int q=int(f*3.+.5);
      w|=(q==0?0u:q==3?1u:uint(q+1))<<uint(i*2);
      float g=float(q)/3., k1=t[i].a<=0.?1e-3:1.; aa+=k1*(1.-g)*(1.-g); ab+=k1*g*(1.-g); bb+=k1*g*g; xa+=k1*(1.-g)*t[i].rgb; xb+=k1*g*t[i].rgb;
    }
    float det=aa*bb-ab*ab; if(k==1||abs(det)<1e-4) break;
    uint na=to565((xa*bb-xb*ab)/det), nb=to565((xb*aa-xa*ab)/det); if(na==a&&nb==b) break; a=na; b=nb;
  }
  return uvec2(a|(b<<16),w);
}
void main(){
  ivec2 p=(ivec2(gl_FragCoord.xy)-ivec2(0,uRow))*4, n=textureSize(uSrc,uLevel)-1;
  for(int i=0;i<16;i++) t[i]=texelFetch(uSrc,min(p+ivec2(i&3,i>>2),n),uLevel);
  o=uPart==0?uvec4(one(3),colour()):uPart==1?uvec4(one(0),one(1)):uvec4(one(2),one(3));
}`;

/** A texture of three.js' that is already on the card. */
export type Pressed = THREE.ExternalTexture;

/** Something being made: what it is, and its pressed levels on their way to it. */
interface Sheet {
  target: number;
  t: WebGLTexture;
  part: number;
  w: number;
  h: number;
  levels: number;
  n: number;
  waiting: WebGLTexture[];
}

export class Press {
  private readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, WebGLProgram>();
  private readonly checked = new Set<WebGLProgram>();
  private readonly frame: WebGLFramebuffer;
  private readonly lent: WebGLBuffer;
  /** False on cards without the block formats. */
  readonly blocks: boolean;

  constructor(private readonly renderer: THREE.WebGLRenderer, blocks = true) {
    const gl = (this.gl = renderer.getContext() as WebGL2RenderingContext);
    this.blocks = blocks && gl.getExtension('WEBGL_compressed_texture_s3tc') !== null && gl.getExtension('EXT_texture_compression_rgtc') !== null;
    this.frame = gl.createFramebuffer();
    this.lent = gl.createBuffer();
    // The card starts on these now, to have them ready when the pictures are.
    for (const [name, code] of this.blocks ? [['join', JOIN], ['block', BLOCK]] : [['join', JOIN], ['copy', COPY]]) this.programs.set(name, this.program(code));
  }

  /** Before the first picture: a state of its own. */
  begin(): void {
    const gl = this.gl;
    while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost());
    gl.bindVertexArray(null);
    for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(c);
    gl.colorMask(true, true, true, true);
    for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, 0], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 4], [gl.PACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0]]) gl.pixelStorei(k, v);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
  }

  /** The surfaces: colour and height, slopes, and roughness and mask (half the size). `smaller` halves them all that often. */
  surfaces(layers: LayerPictures[], smaller: number): { a: Pressed; b: Pressed; c: Pressed } {
    const gl = this.gl;
    if (!this.blocks) smaller = Math.max(smaller, 1);
    let out: Sheet[] = [];
    let j: WebGLTexture[] = [];
    layers.forEach((l, i) => {
      const n = l.size, rows = l.grey.length / n;
      const col = this.texture(gl.RGBA8, n, n, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, l.colour);
      const grey = this.texture(gl.R8, n, rows, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, rows, gl.RED, gl.UNSIGNED_BYTE, l.grey);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      if (i === 0) {
        j = [0, 1].map(() => this.texture(gl.RGBA8, n, n, true));
        out = [0, 1, 2].map((p) => this.array(p, n >> (smaller + (p === 2 ? 1 : 0)), LAYERS.length));
      }
      for (const p of [0, 1]) {
        this.target(j[p], 0);
        this.run('join', n, n, { uCol: col, uGrey: grey }, { uPart: p });
        gl.bindTexture(gl.TEXTURE_2D, j[p]);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.deleteTexture(col);
      gl.deleteTexture(grey);
      out.forEach((o, p) => this.fill(o, i, j[p === 0 ? 0 : 1], smaller + (p === 2 ? 1 : 0)));
    });
    for (const t of j) gl.deleteTexture(t);
    if (this.blocks) for (const o of out) this.ship(o);
    else {
      for (const o of out) {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, o.t);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      }
    }
    const [a, b, c] = out.map((o) => this.hand(gl.TEXTURE_2D_ARRAY, o.t, gl.REPEAT));
    this.check('surfaces');
    return { a, b, c };
  }

  /** One picture with see-through parts, top row last (as three.js has canvases). */
  picture2d(src: TexImageSource, smaller: number): Pressed {
    const gl = this.gl;
    const s = this.picture(src);
    const w = s.w >> smaller, h = s.h >> smaller;
    // Every level of a block format has to be a multiple of 4 in size.
    let levels = 1;
    while ((w >> levels) % 4 === 0 && (h >> levels) % 4 === 0 && w >> levels && h >> levels) levels++;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, this.blocks ? BC3 : gl.RGBA8, w, h);
    const one = { target: gl.TEXTURE_2D as number, t, part: 0, w, h, levels, n: 1, waiting: [] };
    this.fill(one, 0, s.t, smaller);
    if (this.blocks) this.ship(one);
    gl.deleteTexture(s.t);
    const out = this.hand(gl.TEXTURE_2D, t, gl.CLAMP_TO_EDGE);
    this.check('signs');
    return out;
  }

  /** Puts everything back as three.js expects it. */
  done(): void {
    const gl = this.gl;
    for (const p of this.programs.values()) gl.deleteProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(this.frame);
    gl.deleteBuffer(this.lent);
    this.renderer.resetState();
  }

  // ---- parts

  /** Throws when the card refused something. */
  private check(what: string): void {
    const e = this.gl.getError();
    if (e) throw new Error(`press: the card refused the ${what} (${e})`);
  }

  private array(part: number, size: number, n: number): Sheet {
    const gl = this.gl;
    const t = gl.createTexture();
    // Down to one block; whatever is smaller is never seen.
    const levels = this.blocks ? Math.log2(size) - 1 : Math.log2(size) + 1;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, this.blocks ? (part === 0 ? BC3 : BC5) : part === 0 ? gl.RGBA8 : gl.RG8, size, size, n);
    return { target: gl.TEXTURE_2D_ARRAY, t, part, w: size, h: size, levels, n, waiting: [] };
  }

  /** One layer of it, pressed; or drawn over plain. */
  private fill(o: Sheet, layer: number, src: WebGLTexture, from: number): void {
    const { gl } = this;
    for (let n = 0; n < o.levels; n++) {
      const w = o.w >> n, h = o.h >> n;
      if (this.blocks) {
        o.waiting[n] ??= this.texture(gl.RGBA32UI, w >> 2, (h >> 2) * o.n, false);
        this.target(o.waiting[n], 0);
        const row = (h >> 2) * layer;
        this.run('block', w >> 2, h >> 2, { uSrc: src }, { uLevel: from + n, uPart: o.part, uRow: row }, row);
        continue;
      }
      if (o.target === gl.TEXTURE_2D) this.target(o.t, n);
      else gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, o.t, n, layer);
      this.run('copy', w, h, { uSrc: src }, { uLevel: from + n, uPart: o.part });
      // The rest of an array's levels are made from this one.
      if (o.target !== gl.TEXTURE_2D) return;
    }
  }

  /** The blocks of all layers to where they are read from: a level at a time, as every trip has the card wait. */
  private ship(o: Sheet): void {
    const { gl } = this;
    o.waiting.forEach((u, n) => {
      const w = o.w >> n, h = o.h >> n, bytes = (w >> 2) * (h >> 2) * o.n * 16;
      this.target(u, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.lent);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_COPY);
      gl.readPixels(0, 0, w >> 2, (h >> 2) * o.n, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.lent);
      gl.bindTexture(o.target, o.t);
      if (o.target === gl.TEXTURE_2D) gl.compressedTexSubImage2D(o.target, n, 0, 0, w, h, BC3, bytes, 0);
      else gl.compressedTexSubImage3D(o.target, n, 0, 0, 0, w, h, o.n, o.part === 0 ? BC3 : BC5, bytes, 0);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      gl.deleteTexture(u);
    });
  }

  private picture(src: TexImageSource): { t: WebGLTexture; w: number; h: number } {
    const gl = this.gl;
    const { width: w, height: h } = src as { width: number; height: number };
    const t = this.texture(gl.RGBA8, w, h, true);
    // A bitmap was turned over when it was read; a canvas is turned here.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, src instanceof ImageBitmap ? 0 : 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.generateMipmap(gl.TEXTURE_2D);
    return { t, w, h };
  }

  private texture(format: number, w: number, h: number, mips: boolean): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.NEAREST_MIPMAP_NEAREST : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  private target(t: WebGLTexture, level: number): void {
    this.gl.framebufferTexture2D(this.gl.FRAMEBUFFER, this.gl.COLOR_ATTACHMENT0, this.gl.TEXTURE_2D, t, level);
  }

  private run(name: string, w: number, h: number, pictures: Record<string, WebGLTexture>, numbers: Record<string, number>, row = 0): void {
    const gl = this.gl;
    const p = this.programs.get(name)!;
    if (!this.checked.has(p) && !gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`press: ${name} does not compile: ${gl.getProgramInfoLog(p)}`);
    this.checked.add(p);
    gl.useProgram(p);
    Object.entries(pictures).forEach(([k, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.bindSampler(i, null);
      gl.uniform1i(gl.getUniformLocation(p, k), i);
    });
    for (const k in numbers) gl.uniform1i(gl.getUniformLocation(p, k), numbers[k]);
    gl.viewport(0, row, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  private program(frag: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    return p;
  }

  private hand(target: number, t: WebGLTexture, wrap: number): Pressed {
    const gl = this.gl;
    gl.bindTexture(target, t);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(target, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    return new THREE.ExternalTexture(t);
  }

  /** Throws away what `surfaces` or `picture2d` made. */
  static drop(renderer: THREE.WebGLRenderer, t: THREE.Texture | null): void {
    if (t instanceof THREE.ExternalTexture) renderer.getContext().deleteTexture(t.sourceTexture as WebGLTexture);
    else t?.dispose();
  }
}
