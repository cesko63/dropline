import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, NOISE, SKY, SUN_DIR } from './glsl';

/**
 * Bounced light. The map's boxes are put into a 0.5 m voxel grid;
 * a 1 m grid of probes then traces rays through it on the GPU (sky, sun on
 * surfaces, glowing surfaces, every lamp) and keeps the result as volume
 * textures, which surfaces and fog read. Baked once, behind the load screen.
 */
export interface Lamp {
  p: [number, number, number];
  /** Radiant intensity, linear rgb. */
  c: [number, number, number];
  range: number;
  /** Optional aim and cosine of the cone's half angle. */
  d?: [number, number, number];
  cone?: number;
}

const VOX = 0.5;
const ORG = [-70, -2, -90] as const;
const VD = [280, 72, 360] as const;
const PD = [140, 36, 180] as const;

export class Voxels {
  alb = new Uint8Array(VD[0] * VD[1] * VD[2] * 4);
  emi = new Uint8Array(VD[0] * VD[1] * VD[2] * 4);
  private at(i: number, j: number, k: number): number {
    return (i + VD[0] * (j + VD[1] * k)) * 4;
  }
  /** Oriented box: centre, half size, rotation. Emission is radiance, linear rgb. */
  box(c: THREE.Vector3, h: THREE.Vector3, q: THREE.Quaternion | null, rgb: [number, number, number], glow?: [number, number, number]): void {
    const r = q ? Math.hypot(h.x, h.y, h.z) : 0;
    const ex = q ? new THREE.Vector3(r, r, r) : h;
    const lo = [0, 1, 2].map((a) => Math.max(0, Math.floor((c.getComponent(a) - ex.getComponent(a) - ORG[a]) / VOX - 0.5)));
    const hi = [0, 1, 2].map((a) => Math.min(VD[a] - 1, Math.ceil((c.getComponent(a) + ex.getComponent(a) - ORG[a]) / VOX + 0.5)));
    const inv = q ? q.clone().invert() : null;
    const p = new THREE.Vector3();
    const hx = Math.max(h.x, 0.251), hy = Math.max(h.y, 0.251), hz = Math.max(h.z, 0.251);
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
      p.set(ORG[0] + (i + 0.5) * VOX - c.x, ORG[1] + (j + 0.5) * VOX - c.y, ORG[2] + (k + 0.5) * VOX - c.z);
      if (inv) p.applyQuaternion(inv);
      if (Math.abs(p.x) >= hx || Math.abs(p.y) >= hy || Math.abs(p.z) >= hz) continue;
      const o = this.at(i, j, k);
      this.alb[o] = rgb[0] * 255;
      this.alb[o + 1] = rgb[1] * 255;
      this.alb[o + 2] = rgb[2] * 255;
      this.alb[o + 3] = 255;
      if (glow) for (let a = 0; a < 3; a++) this.emi[o + a] = Math.min(255, Math.sqrt(glow[a] / 8) * 255);
    }
  }
  /** Which surface voxels the sun reaches. */
  sunlight(): void {
    const s = SUN_DIR;
    const step = [Math.sign(s.x), Math.sign(s.y), Math.sign(s.z)];
    const inv = [1 / Math.abs(s.x), 1 / Math.abs(s.y), 1 / Math.abs(s.z)];
    const A = this.alb;
    for (let k = 1; k < VD[2] - 1; k++) for (let j = 1; j < VD[1] - 1; j++) for (let i = 1; i < VD[0] - 1; i++) {
      const o = this.at(i, j, k);
      if (!A[o + 3]) continue;
      // Only voxels with an open side toward the sun.
      const open = !A[this.at(i + step[0], j, k) + 3] || !A[this.at(i, j + 1, k) + 3] || !A[this.at(i, j, k + step[2]) + 3];
      if (!open) continue;
      let x = i, y = j, z = k;
      const t = [0.5 * inv[0], 0.5 * inv[1], 0.5 * inv[2]];
      let hit = false;
      let first = true;
      for (let n = 0; n < 260; n++) {
        if (t[0] < t[1] && t[0] < t[2]) {
          x += step[0];
          t[0] += inv[0];
        } else if (t[1] < t[2]) {
          y += step[1];
          t[1] += inv[1];
        } else {
          z += step[2];
          t[2] += inv[2];
        }
        if (x < 0 || y < 0 || z < 0 || x >= VD[0] || y >= VD[1] || z >= VD[2]) break;
        if (A[this.at(x, y, z) + 3]) {
          if (first && n < 2) continue;
          hit = true;
          break;
        }
        first = false;
      }
      if (!hit) this.emi[o + 3] = 255;
    }
  }
  textures(): [THREE.Data3DTexture, THREE.Data3DTexture] {
    return [this.alb, this.emi].map((d) => {
      const t = new THREE.Data3DTexture(d, VD[0], VD[1], VD[2]);
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.unpackAlignment = 4;
      t.needsUpdate = true;
      return t;
    }) as [THREE.Data3DTexture, THREE.Data3DTexture];
  }
}

const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler3D;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
uniform sampler3D uAlb; uniform sampler3D uEmi;
uniform sampler3D uPR; uniform sampler3D uPG; uniform sampler3D uPB; uniform sampler3D uPA;
uniform highp sampler2D uLights; uniform highp usampler2D uLists;
uniform int uSlice; uniform int uRays; uniform float uSeed; uniform float uBounce; uniform vec3 uSun; uniform vec3 uSunCol;
const vec3 ORG=vec3(${ORG.map((v) => v.toFixed(1)).join(',')}); const ivec3 VD=ivec3(${VD.join(',')}); const vec3 PD=vec3(${PD.map((v) => v.toFixed(1)).join(',')});
${NOISE}
${SKY}
bool solid(ivec3 v){ return texelFetch(uAlb,v,0).a>.5; }
// returns 1 hit, 0 escaped, 2 too far
int march(vec3 ro, vec3 rd, float maxT, out ivec3 v, out vec3 n, out float t){
  vec3 p=(ro-ORG)/${VOX}; v=ivec3(floor(p)); vec3 s=sign(rd); vec3 inv=1./max(abs(rd),vec3(1e-5));
  vec3 tm=(s*(vec3(v)-p)+s*.5+.5)*inv; n=vec3(0.); t=0.; float lim=maxT/${VOX};
  for(int i=0;i<170;i++){
    if(tm.x<tm.y&&tm.x<tm.z){ v.x+=int(s.x); t=tm.x; tm.x+=inv.x; n=vec3(-s.x,0.,0.); }
    else if(tm.y<tm.z){ v.y+=int(s.y); t=tm.y; tm.y+=inv.y; n=vec3(0.,-s.y,0.); }
    else { v.z+=int(s.z); t=tm.z; tm.z+=inv.z; n=vec3(0.,0.,-s.z); }
    if(t>lim){ t=lim*${VOX}; return 2; }
    if(any(lessThan(v,ivec3(0)))||any(greaterThanEqual(v,VD))){ t*=${VOX}; return 0; }
    if(solid(v)){ t*=${VOX}; return 1; }
  }
  t*=${VOX}; return 2;
}
float gm(vec4 s, vec3 n){ float R=max(s.x,1e-5); float l=length(s.yzw); float ra=min(l/R,.98); float q=.5*(1.+dot(s.yzw/max(l,1e-6),n)); float p=1.+2.*ra; float a=(1.-ra)/(1.+ra); return R*(a+(1.-a)*(p+1.)*pow(max(q,1e-4),p)); }
vec3 prev(vec3 p, vec3 n){ vec3 uv=clamp((p-ORG+.25)/PD,.5/PD,1.-.5/PD); vec4 a=texture(uPA,uv); float w=1./max(a.x,.05); return vec3(gm(texture(uPR,uv)*w,n),gm(texture(uPG,uv)*w,n),gm(texture(uPB,uv)*w,n)); }
void main(){
  ivec3 ip=ivec3(ivec2(gl_FragCoord.xy),uSlice); vec3 P=ORG+vec3(ip)+.25;
  ivec3 pv=ivec3(floor((P-ORG)/${VOX}));
  if(solid(pv)){ o0=o1=o2=o3=vec4(0.); return; }
  vec4 R=vec4(0.),Gg=vec4(0.),B=vec4(0.); float sky=0.;
  for(int i=0;i<uRays;i++){
    vec2 xi=fract(vec2((float(i)+.5)/float(uRays),float(i)*.61803399)+h22(vec2(ip.xy)+vec2(float(uSlice)*7.13,uSeed*3.71)));
    float z=1.-2.*xi.x, r=sqrt(max(0.,1.-z*z)), a=6.2831853*xi.y; vec3 d=vec3(r*cos(a),z,r*sin(a));
    ivec3 v; vec3 n; float t; int k=march(P,d,90.,v,n,t); vec3 Lr;
    if(k==0){ Lr=d.y>-.02?skyBase(d):vec3(.06,.05,.06); if(d.y>0.) sky+=2.; }
    else if(k==2){ Lr=vec3(.05,.05,.07); }
    else {
      vec4 al=texelFetch(uAlb,v,0), em=texelFetch(uEmi,v,0);
      Lr=em.rgb*em.rgb*8.+al.rgb/PI*uSunCol*max(dot(n,uSun),0.)*em.a;
      if(uBounce>0.) Lr+=al.rgb*prev(P+d*t+n*.6,n)*uBounce;
    }
    Lr=min(Lr,vec3(14.));
    R+=Lr.r*vec4(1.,d); Gg+=Lr.g*vec4(1.,d); B+=Lr.b*vec4(1.,d);
  }
  float inv=1./float(uRays); R*=inv; Gg*=inv; B*=inv; sky*=inv;
  // every lamp in reach
  int cnt=int(texelFetch(uLists,ivec2(0,uSlice),0).r);
  for(int i=0;i<cnt;i++){
    int li=int(texelFetch(uLists,ivec2(i+1,uSlice),0).r);
    vec4 a=texelFetch(uLights,ivec2(0,li),0), c=texelFetch(uLights,ivec2(1,li),0), dd=texelFetch(uLights,ivec2(2,li),0);
    vec3 jit=(vec3(h12(vec2(ip.xy)+uSeed+float(i)),h12(vec2(ip.yx)+uSeed*1.7+float(i)+float(uSlice)),h12(vec2(ip.xy)*1.3+uSeed*2.3+float(uSlice)))-.5)*.7;
    vec3 to=a.xyz+jit-P; float dist=length(to); if(dist>a.w) continue; vec3 d=to/max(dist,.01);
    float cone=1.; if(c.w>-1.){ cone=smoothstep(c.w,mix(c.w,1.,.35),dot(-d,dd.xyz)); if(cone<=0.) continue; }
    float fall=cone/max(dist*dist,.36)*pow(max(0.,1.-pow(dist/a.w,4.)),2.);
    ivec3 v; vec3 n; float t; int k=march(P,d,max(dist-.6,.01),v,n,t); if(k==1) continue;
    vec3 F=c.rgb*fall/(4.*PI); R+=F.r*vec4(1.,d); Gg+=F.g*vec4(1.,d); B+=F.b*vec4(1.,d);
  }
  o0=R; o1=Gg; o2=B; o3=vec4(1.,sky,0.,1.);
}`;

const MAX_PER_SLICE = 220;

export class GiBake {
  private a: THREE.WebGL3DRenderTarget;
  private b: THREE.WebGL3DRenderTarget;
  private mat: THREE.RawShaderMaterial;
  private quad: FullScreenQuad;
  private slice = 0;
  private round = 0;
  private stage = 0;
  /** Rounds and rays for each stage: direct, then bounces. */
  private plan: [rounds: number, rays: number][] = [[6, 32], [8, 40], [26, 48]];
  done = false;

  constructor(private renderer: THREE.WebGLRenderer, vox: Voxels, lamps: Lamp[]) {
    const mk = (): THREE.WebGL3DRenderTarget => {
      const rt = new THREE.WebGL3DRenderTarget(PD[0], PD[1], PD[2], { depthBuffer: false, count: 4 } as THREE.RenderTargetOptions);
      for (const t of rt.textures) {
        t.format = THREE.RGBAFormat;
        t.type = THREE.HalfFloatType;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.wrapS = t.wrapT = (t as THREE.Data3DTexture).wrapR = THREE.ClampToEdgeWrapping;
        t.generateMipmaps = false;
      }
      return rt;
    };
    this.a = mk();
    this.b = mk();
    const [alb, emi] = vox.textures();
    const ld = new Float32Array(Math.max(1, lamps.length) * 12);
    lamps.forEach((l, i) => {
      ld.set([...l.p, l.range, ...l.c, l.cone ?? -2, ...(l.d ?? [0, -1, 0]), 0], i * 12);
    });
    const lt = new THREE.DataTexture(ld, 3, Math.max(1, lamps.length), THREE.RGBAFormat, THREE.FloatType);
    lt.needsUpdate = true;
    const lists = new Uint32Array((MAX_PER_SLICE + 1) * PD[2]);
    for (let s = 0; s < PD[2]; s++) {
      const z = ORG[2] + s + 0.25;
      const near = lamps.map((l, i) => [i, Math.abs(l.p[2] - z) - l.range] as const).filter((e) => e[1] < 0).sort((p, q) => p[1] - q[1]).slice(0, MAX_PER_SLICE);
      lists[s * (MAX_PER_SLICE + 1)] = near.length;
      near.forEach((e, k) => (lists[s * (MAX_PER_SLICE + 1) + 1 + k] = e[0]));
    }
    const li = new THREE.DataTexture(lists, MAX_PER_SLICE + 1, PD[2], THREE.RedIntegerFormat, THREE.UnsignedIntType);
    li.internalFormat = 'R32UI';
    li.needsUpdate = true;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uAlb: { value: alb }, uEmi: { value: emi }, uLights: { value: lt }, uLists: { value: li },
        uPR: { value: null }, uPG: { value: null }, uPB: { value: null }, uPA: { value: null },
        uSlice: { value: 0 }, uRays: { value: 8 }, uSeed: { value: 0 }, uBounce: { value: 0 }, uSun: G.uSun, uSunCol: G.uSunCol,
      },
      vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ConstantAlphaFactor,
      blendDst: THREE.OneMinusConstantAlphaFactor,
    });
    this.quad = new FullScreenQuad(this.mat);
    G.uGiOrg.value.set(...ORG);
    G.uGiDim.value.set(...PD);
  }

  get progress(): number {
    const total = this.plan.reduce((s, p) => s + p[0] * p[1], 0);
    let n = 0;
    for (let i = 0; i < this.stage; i++) n += this.plan[i][0] * this.plan[i][1];
    if (!this.done) n += (this.round + this.slice / PD[2]) * this.plan[this.stage][1];
    return n / total;
  }

  /** Render some slices; call until `done`. */
  step(slices: number): void {
    if (this.done) return;
    const r = this.renderer;
    const keep = r.getRenderTarget();
    const auto = r.autoClear;
    r.autoClear = false;
    for (let n = 0; n < slices && !this.done; n++) {
      const [rounds, rays] = this.plan[this.stage];
      const write = this.stage % 2 ? this.b : this.a;
      const read = this.stage % 2 ? this.a : this.b;
      const u = this.mat.uniforms;
      u.uSlice.value = this.slice;
      u.uRays.value = rays;
      u.uSeed.value = this.round + this.stage * 50 + 1;
      u.uBounce.value = this.stage === 0 ? 0 : 1;
      u.uPR.value = read.textures[0];
      u.uPG.value = read.textures[1];
      u.uPB.value = read.textures[2];
      u.uPA.value = read.textures[3];
      this.mat.blendAlpha = 1 / (this.round + 1);
      r.setRenderTarget(write, this.slice);
      this.quad.render(r);
      if (++this.slice === PD[2]) {
        this.slice = 0;
        if (++this.round === rounds) {
          this.round = 0;
          this.publish(write);
          if (++this.stage === this.plan.length) {
            this.done = true;
            this.stage--;
          }
        }
      }
    }
    r.autoClear = auto;
    r.setRenderTarget(keep);
  }
  private publish(rt: THREE.WebGL3DRenderTarget): void {
    G.uGiR.value = rt.textures[0];
    G.uGiG.value = rt.textures[1];
    G.uGiB.value = rt.textures[2];
    G.uGiA.value = rt.textures[3];
    G.uGiOn.value = 1;
  }
}
