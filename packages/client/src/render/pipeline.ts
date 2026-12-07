import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { patchShaders, setShine, type Look } from './look';
import type { QualityPreset } from './quality';
import { MOVER_AIR, moves, type World } from './world/world';

/**
 * From the world to the screen in high range. The order:
 *
 *   1. solid things                         (their depth is kept)
 *   2. contact shade and fog over them
 *   3. see-through things                   (glass, smoke, fire, lasers)
 *   4. the first-person arm or cockpit      (on cleared depth)
 *   5. bloom, the eye's adaptation, the grade, edge smoothing
 *
 * Fog before 3 and 4: laid on last it would cover smoke close by and the arm.
 *
 * A map that draws itself (`world/`) brings its own lit fog for step 2.
 *
 * On Low there is no contact shade, so 1 to 3 are one pass and each surface takes
 * its own fog. (Without edge samples the depth to read would also be the depth
 * being drawn to, which WebGL forbids.)
 */

/** Layers: 0 holds what is solid, this one what is see-through. Lights are on both. */
const SEE_THROUGH = 1;
/** What has `userData.unseen`, with all in it: no picture, only the shadow (the player's own body in first person). */
const UNSEEN = 2;
/** Stencil value where something that moves (`moves`) is drawn. */
const MOVER = 1;
const MIPS = 7;
/** Seconds the eye takes to adapt most of the way. */
const ADAPT = 0.9;

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

const NOISE = /* glsl */ `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform vec2 uRes;
vec3 worldAt(vec2 uv, float d){ vec4 p=uInvVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
`;

const CURVE = /* glsl */ `
vec3 curve(vec3 v){
  v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;
  v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);
}
`;

function pass(frag: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
}

/** True where the graphics card can draw to a high-range picture. Without it the game draws straight to the screen. */
export function highRangeWorks(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const ok = gl.getExtension('EXT_color_buffer_float') !== null || gl.getExtension('EXT_color_buffer_half_float') !== null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

/**
 * How a picture of light without see-through parts is kept: 4 bytes a pixel where
 * the card can draw to that, half the memory of the usual 8. Its steps (1.6%, blue 3%)
 * are finer than the grain the finished picture gets.
 */
export function lightFormat(renderer: THREE.WebGLRenderer): { type: THREE.TextureDataType; format: THREE.PixelFormat } {
  return renderer.extensions.has('EXT_color_buffer_float') ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
}

export class Pipeline {
  /** The picture in the light's own range: multisampled while drawn, with a depth picture to read. */
  readonly hdr: THREE.WebGLRenderTarget;
  private readonly ao: THREE.WebGLRenderTarget;
  private readonly aoB: THREE.WebGLRenderTarget;
  private readonly mips: THREE.WebGLRenderTarget[] = [];
  private readonly ups: THREE.WebGLRenderTarget[] = [];
  /** The eye's adaptation: one pixel, read from one and written to the other. */
  private eye: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly ldr: THREE.WebGLRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly mAo: THREE.ShaderMaterial;
  private readonly mBlur: THREE.ShaderMaterial;
  private readonly mAir: THREE.ShaderMaterial;
  private readonly mAirLit: THREE.ShaderMaterial;
  private readonly mDown: THREE.ShaderMaterial;
  private readonly mUp: THREE.ShaderMaterial;
  private readonly mEye: THREE.ShaderMaterial;
  private readonly mFinal: THREE.ShaderMaterial;
  private readonly mEdges: THREE.ShaderMaterial;
  private readonly inv = new THREE.Matrix4();
  private readonly vp = new THREE.Matrix4();
  private readonly size = new THREE.Vector2();
  private readonly known = new WeakSet<THREE.Material>();
  private readonly lit = new WeakSet<THREE.Light>();
  private readonly lamps: THREE.PointLight[] = [];
  private readonly nearLamps: THREE.PointLight[] = [];
  private sun: THREE.DirectionalLight | null = null;
  private contactShade = true;
  private firstEye = true;
  private time = 0;
  private world: World | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly look: Look,
  ) {
    patchShaders();
    renderer.toneMapping = THREE.NoToneMapping;
    const half = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false } as const;
    const light = { ...half, ...lightFormat(renderer) };
    // The stencil marks what moves, so that it takes less of a world's fog.
    this.hdr = new THREE.WebGLRenderTarget(4, 4, { ...lightFormat(renderer), samples: 4, stencilBuffer: true });
    this.hdr.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedInt248Type);
    this.hdr.depthTexture.format = THREE.DepthStencilFormat;
    this.ao = new THREE.WebGLRenderTarget(4, 4, { ...half, type: THREE.UnsignedByteType });
    this.aoB = this.ao.clone();
    this.ldr = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.UnsignedByteType });
    for (let i = 0; i < MIPS; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, light));
    for (let i = 0; i < MIPS - 1; i++) this.ups.push(new THREE.WebGLRenderTarget(4, 4, light));
    const eye = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.eye = [eye(), eye()];

    const cam = { tDepth: { value: this.hdr.depthTexture }, uInvVP: { value: this.inv }, uCam: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() } };
    this.mAo = pass(
      `${DEPTH} uniform mat4 uVP; varying vec2 vUv; ${NOISE}
      void main(){
        float d=texture2D(tDepth,vUv).x; if(d>=1.){ gl_FragColor=vec4(1.); return; }
        vec3 p=worldAt(vUv,d); vec2 px=1./uRes; float dist=length(p-uCam);
        if(dist>140.){ gl_FragColor=vec4(1.); return; }
        vec3 r=worldAt(vUv+vec2(px.x,0.),texture2D(tDepth,vUv+vec2(px.x,0.)).x)-p, l=p-worldAt(vUv-vec2(px.x,0.),texture2D(tDepth,vUv-vec2(px.x,0.)).x);
        vec3 u=worldAt(vUv+vec2(0.,px.y),texture2D(tDepth,vUv+vec2(0.,px.y)).x)-p, b=p-worldAt(vUv-vec2(0.,px.y),texture2D(tDepth,vUv-vec2(0.,px.y)).x);
        vec3 dx=dot(r,r)<dot(l,l)?r:l, dy=dot(u,u)<dot(b,b)?u:b; vec3 n=normalize(cross(dx,dy));
        float a=ign(gl_FragCoord.xy)*6.2832, occ=0.; const float R=.9;
        vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))), bt=cross(n,t);
        for(int i=0;i<14;i++){
          float f=(float(i)+.5)/14., th=float(i)*2.39996+a, rr=sqrt(f), z=sqrt(1.-f*.95);
          vec3 s=(t*cos(th)*rr+bt*sin(th)*rr+n*z)*R*mix(.12,1.,f*f);
          vec3 q=p+n*(.015+dist*.0015)+s; vec4 c=uVP*vec4(q,1.); vec2 uv=c.xy/c.w*.5+.5; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) continue;
          vec3 w=worldAt(uv,texture2D(tDepth,uv).x); float ds=length(w-uCam), dq=length(q-uCam);
          occ+=step(ds,dq-.01)*smoothstep(R*1.8,R*.5,dq-ds);
        }
        float v=mix(1.-occ/14.,1.,smoothstep(60.,140.,dist)); gl_FragColor=vec4(pow(v,1.5));
      }`,
      { ...cam, uVP: { value: this.vp } },
    );
    this.mBlur = pass(
      `${DEPTH} uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
      float ld(vec2 uv){ return length(worldAt(uv,texture2D(tDepth,uv).x)-uCam); }
      void main(){ float c=ld(vUv); vec4 s=vec4(0.); float w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uDir*float(i); float k=exp(-float(i*i)*.12)*exp(-abs(ld(u)-c)/(c*.02+.05)); s+=texture2D(tIn,u)*k; w+=k; } gl_FragColor=s/w; }`,
      { ...cam, tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
    );
    // Laid over the solid picture by blending, so every multisample keeps its own colour:
    // picture = fog added + picture * (what gets through the fog * contact shade).
    this.mAir = pass(
      `uniform highp sampler2D tDepth; uniform sampler2D tAo,tHdr; uniform float uAo,uFogDensity; uniform vec3 uFog; uniform vec2 uNearFar; varying vec2 vUv;
      void main(){
        float d=texture2D(tDepth,vUv).x; if(d>=1.) discard;
        float z=uNearFar.x*uNearFar.y/(uNearFar.y-d*(uNearFar.y-uNearFar.x));
        float tr=exp(-uFogDensity*uFogDensity*z*z);
        float sh=1.;
        if(uAo>0.){ float l=dot(texture2D(tHdr,vUv).rgb,vec3(.3,.6,.1)); sh=mix(1.,texture2D(tAo,vUv).r,uAo*smoothstep(3.,.6,l)); }
        gl_FragColor=vec4(uFog*(1.-tr),tr*sh);
      }`,
      { tDepth: cam.tDepth, tAo: { value: this.ao.texture }, tHdr: { value: this.hdr.texture }, uAo: { value: 0 }, uFogDensity: { value: 0 }, uFog: { value: new THREE.Color() }, uNearFar: { value: new THREE.Vector2(0.05, 1200) } },
    );
    // The same from a world's own fog, which is in front of the sky too. What moves takes
    // the `uThin` power of it.
    this.mAirLit = pass(
      `uniform highp sampler2D tDepth; uniform sampler2D tAo,tHdr,tFog; uniform float uAo,uThin; varying vec2 vUv;
      void main(){
        float sh=1.; vec4 f=texture2D(tFog,vUv);
        if(uThin<1.){ float t=pow(f.a,uThin); f.rgb*=(1.-t)/max(1.-f.a,1e-4); f.a=t; }
        if(uAo>0.&&texture2D(tDepth,vUv).x<1.){ float l=dot(texture2D(tHdr,vUv).rgb,vec3(.3,.6,.1)); sh=mix(1.,texture2D(tAo,vUv).r,uAo*smoothstep(3.,.6,l)); }
        gl_FragColor=vec4(f.rgb,f.a*sh);
      }`,
      { tDepth: cam.tDepth, tAo: { value: this.ao.texture }, tHdr: { value: this.hdr.texture }, tFog: { value: null }, uAo: { value: 0 }, uThin: { value: 1 } },
    );
    this.mAirLit.stencilWrite = true;
    this.mAirLit.stencilRef = MOVER;
    for (const m of [this.mAir, this.mAirLit]) {
      m.transparent = true;
      m.blending = THREE.CustomBlending;
      m.blendSrc = THREE.OneFactor;
      m.blendDst = THREE.SrcAlphaFactor;
      m.blendSrcAlpha = THREE.ZeroFactor;
      m.blendDstAlpha = THREE.OneFactor;
    }

    this.mDown = pass(
      `uniform sampler2D tIn; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
      vec3 T(vec2 o){ return min(texture2D(tIn,vUv+o*uPx).rgb,vec3(60.)); }
      float k(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))*uFirst); }
      void main(){
        vec3 a=T(vec2(-2.,2.)),b=T(vec2(0.,2.)),c=T(vec2(2.,2.)),d=T(vec2(-2.,0.)),e=T(vec2(0.)),f=T(vec2(2.,0.)),g=T(vec2(-2.,-2.)),h=T(vec2(0.,-2.)),i=T(vec2(2.,-2.)),j=T(vec2(-1.,1.)),l=T(vec2(1.,1.)),m=T(vec2(-1.,-1.)),n=T(vec2(1.,-1.));
        vec3 q0=(j+l+m+n)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25;
        float w0=.5*k(q0),w1=.125*k(q1),w2=.125*k(q2),w3=.125*k(q3),w4=.125*k(q4);
        vec3 o=(q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4);
        // One broken pixel would spread over the whole screen from here.
        gl_FragColor=vec4((o.r>=0.&&o.g>=0.&&o.b>=0.)?o:vec3(0.),1.);
      }`,
      { tIn: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    );
    this.mUp = pass(
      `uniform sampler2D tIn,tBase; uniform vec2 uPx; varying vec2 vUv;
      void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.)/16.; s+=w*texture2D(tIn,vUv+vec2(x,y)*uPx).rgb; } gl_FragColor=vec4(mix(texture2D(tBase,vUv).rgb,s,.62),1.); }`,
      { tIn: { value: null }, tBase: { value: null }, uPx: { value: new THREE.Vector2() } },
    );
    // How bright the picture is, as the eye comes to see it: it follows over time, so a muzzle flash does not darken the world.
    this.mEye = pass(
      `uniform sampler2D tTiny,tWas; uniform float uRate;
      void main(){
        float av=0.; for(int y=0;y<4;y++)for(int x=0;x<6;x++){ vec3 c=texture2D(tTiny,(vec2(x,y)+.5)/vec2(6.,4.)).rgb; av+=log(.02+dot(min(c,vec3(4.)),vec3(.2126,.7152,.0722))); }
        float now=clamp(pow(.31/exp(av/24.),.55),.80,1.75);
        gl_FragColor=vec4(mix(texture2D(tWas,vec2(.5)).r,now,uRate));
      }`,
      { tTiny: { value: null }, tWas: { value: null }, uRate: { value: 1 } },
    );
    this.mFinal = pass(
      `uniform sampler2D tHdr,tBloom,tEye; uniform vec2 uPx; uniform float uTime,uExposure; varying vec2 vUv; ${NOISE} ${CURVE}
      void main(){
      #ifdef GRADED
        vec2 q=vUv-.5; float r2=dot(q,q); vec2 ca=q*r2*.006;
        vec3 c=vec3(texture2D(tHdr,vUv+ca).r,texture2D(tHdr,vUv).g,texture2D(tHdr,vUv-ca).b);
        vec3 bl=texture2D(tBloom,vUv).rgb; c=mix(c,bl,.07); c+=bl*bl*.012;
        c*=uExposure*texture2D(tEye,vec2(.5)).r; c*=1.-.85*r2;
        // The grade: cool shadows, warm light, more colour.
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,c*vec3(.86,.99,1.16),smoothstep(.22,.0,l)*.75); c=mix(c,c*vec3(.95,1.0,1.07),smoothstep(.75,.15,l)*.6); c=mix(c,c*vec3(1.03,1.0,.97),smoothstep(.5,1.8,l)*.6);
        c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.22),0.);
        c=pow(curve(c*.92),vec3(1./2.2));
        c=mix(c,c*c*(3.-2.*c),.30);
        c+=(h12(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.022;
        gl_FragColor=vec4(c,1.);
      #else
        // What three.js does on its way to the screen.
        vec3 c=curve(texture2D(tHdr,vUv).rgb*uExposure/.6);
        gl_FragColor=vec4(mix(pow(c,vec3(.41666))*1.055-.055,c*12.92,vec3(lessThanEqual(c,vec3(.0031308)))),1.);
      #endif
      }`,
      { tHdr: { value: this.hdr.texture }, tBloom: { value: this.ups[0].texture }, tEye: { value: null }, uPx: { value: new THREE.Vector2() }, uTime: { value: 0 }, uExposure: { value: look.exposure } },
      look.graded ? { GRADED: '' } : {},
    );
    // Edge smoothing on the finished picture, and a little sharpening where there is no edge.
    this.mEdges = pass(
      `uniform sampler2D tIn; uniform vec2 uPx; varying vec2 vUv;
      float lm(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
      void main(){
        vec3 m=texture2D(tIn,vUv).rgb; float nw=lm(texture2D(tIn,vUv+vec2(-1.,-1.)*uPx).rgb),ne=lm(texture2D(tIn,vUv+vec2(1.,-1.)*uPx).rgb),sw=lm(texture2D(tIn,vUv+vec2(-1.,1.)*uPx).rgb),se=lm(texture2D(tIn,vUv+vec2(1.,1.)*uPx).rgb),mm=lm(m);
        float mn=min(mm,min(min(nw,ne),min(sw,se))),mx=max(mm,max(max(nw,ne),max(sw,se)));
        vec3 blur=(texture2D(tIn,vUv+vec2(uPx.x,0.)).rgb+texture2D(tIn,vUv-vec2(uPx.x,0.)).rgb+texture2D(tIn,vUv+vec2(0.,uPx.y)).rgb+texture2D(tIn,vUv-vec2(0.,uPx.y)).rgb)*.25;
        if(mx-mn<max(.05,mx*.14)){ gl_FragColor=vec4(clamp(m+(m-blur)*.30,0.,1.),1.); return; }
        vec2 d=vec2(-((nw+ne)-(sw+se)),((nw+sw)-(ne+se))); float rd=max((nw+ne+sw+se)*.03125,.0078125); d=clamp(d/(min(abs(d.x),abs(d.y))+rd),-8.,8.)*uPx;
        vec3 a=.5*(texture2D(tIn,vUv+d*(1./3.-.5)).rgb+texture2D(tIn,vUv+d*(2./3.-.5)).rgb); vec3 b=a*.5+.25*(texture2D(tIn,vUv-d*.5).rgb+texture2D(tIn,vUv+d*.5).rgb);
        float lb=lm(b); gl_FragColor=vec4(lb<mn||lb>mx?a:b,1.);
      }`,
      { tIn: { value: this.ldr.texture }, uPx: { value: new THREE.Vector2() } },
    );
  }

  /** The map draws itself from now on. */
  setWorld(world: World): void {
    this.world = world;
    this.mFinal.uniforms.uExposure.value = this.look.exposure * world.exposure;
  }

  setQuality(q: QualityPreset): void {
    this.world?.setQuality(q);
    this.contactShade = q.contactShade;
    if (this.hdr.samples !== q.samples) {
      this.hdr.dispose();
      this.hdr.samples = q.samples;
    }
  }

  /** Follow the canvas' size in pixels. */
  resize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (this.hdr.width === w && this.hdr.height === h) return;
    this.hdr.setSize(w, h);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.ao.setSize(hw, hh);
    this.aoB.setSize(hw, hh);
    this.ldr.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.ups.forEach((m, i) => m.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
  }

  /** Meet what was added since last time: its brightness, and the layer it is drawn in. */
  private sort(o: THREE.Object3D, near = false, unseen = false): void {
    unseen ||= o.userData.unseen === true;
    const mat = (o as THREE.Mesh).material;
    if (o instanceof THREE.Light) {
      o.layers.enable(SEE_THROUGH);
      if (!this.lit.has(o)) {
        this.lit.add(o);
        if (o instanceof THREE.PointLight) {
          o.color.multiplyScalar(this.look.gains.flash);
          (near ? this.nearLamps : this.lamps).push(o);
        } else if (o instanceof THREE.DirectionalLight && o.castShadow) {
          this.sun = o;
          o.shadow.camera.layers.enable(UNSEEN);
        }
      }
    } else if (mat) {
      const one = Array.isArray(mat) ? mat[0] : mat;
      if (Array.isArray(mat)) for (const m of mat) this.meet(m, near);
      else this.meet(mat, near);
      const layer = unseen ? UNSEEN : one.transparent ? SEE_THROUGH : 0;
      if (!o.layers.isEnabled(layer)) o.layers.set(layer);
    }
    for (const c of o.children) this.sort(c, near, unseen);
  }

  private meet(m: THREE.Material, near: boolean): void {
    if (this.known.has(m)) return;
    this.known.add(m);
    setShine(m, this.look.gains, near);
    this.world?.adopt(m, near);
    if (moves(m, near)) {
      m.stencilWrite = true;
      m.stencilRef = MOVER;
      m.stencilFunc = THREE.AlwaysStencilFunc;
      m.stencilZPass = THREE.ReplaceStencilOp;
    }
    // See-through and two-sided, three.js draws the back faces and then the front ones:
    // two draws and two shaders. Where the order cannot show, one pass draws the same:
    // light that adds up, or one even colour (no picture, no vertex colours, no shader
    // of its own) that writes no depth. Five shaders fewer for glows, flames and shields.
    const plain = m as THREE.MeshBasicMaterial;
    const even = !plain.map && !plain.alphaMap && !m.vertexColors && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile;
    if (m.transparent && m.side === THREE.DoubleSide && !m.depthWrite && (m.blending === THREE.AdditiveBlending || even)) m.forceSinglePass = true;
  }

  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /**
   * Compile every shader the picture needs, behind the start screen: the world's
   * and the arm's as this pipeline draws them, and its own passes.
   */
  warm(scene: THREE.Scene, camera: THREE.Camera, arm: THREE.Scene, armCamera: THREE.Camera, draw = false): void {
    const r = this.renderer;
    this.resize();
    this.sort(scene);
    this.sort(arm, true);
    r.setRenderTarget(this.hdr);
    const fog = scene.fog;
    // Layered, the solid world is drawn without fog: those shaders are the ones the first
    // frames need, so the card starts on them first.
    if (this.look.layered && fog) {
      scene.fog = null;
      r.compile(scene, camera);
      scene.fog = fog;
    }
    r.compile(scene, camera);
    r.compile(arm, armCamera);
    if (draw) {
      if (this.world && camera instanceof THREE.PerspectiveCamera) {
        this.world.warm?.(camera, this.hdr.width, this.hdr.height);
        r.setRenderTarget(this.hdr);
      }
      // Drawn once, models and pictures go to the card now rather than at their first sight.
      const [a, b] = [camera.layers.mask, armCamera.layers.mask];
      camera.layers.enable(SEE_THROUGH);
      armCamera.layers.enable(SEE_THROUGH);
      r.render(scene, camera);
      r.render(arm, armCamera);
      camera.layers.mask = a;
      armCamera.layers.mask = b;
    }
    r.setRenderTarget(null);
  }

  /** Has the card start on the shaders of `root` alone, lit as it will be in `scene`. */
  warmEarly(root: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    this.resize();
    this.sort(root);
    r.setRenderTarget(this.hdr);
    const fog = scene.fog;
    if (this.look.layered) scene.fog = null;
    r.compile(root, camera, scene);
    scene.fog = fog;
    r.setRenderTarget(null);
  }

  /** Draw one frame. `arm` is the first-person scene over the world, or null when there is none. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, arm: { scene: THREE.Scene; camera: THREE.Camera } | null, dt: number): void {
    const r = this.renderer;
    const { hdr, look } = this;
    this.time += dt;
    this.sort(scene);
    const layered = look.layered && hdr.samples > 0;
    if (this.world) {
      camera.updateMatrixWorld();
      this.world.moving(camera, this.lamps, this.nearLamps, this.sun);
      this.world.prepare(camera, hdr.width, hdr.height, dt, layered);
    }

    r.setRenderTarget(hdr);
    r.clear();
    if (layered) {
      const fog = scene.fog;
      const shadows = r.shadowMap.autoUpdate;
      hdr.resolveDepthBuffer = true;
      scene.fog = null;
      camera.layers.set(0);
      r.render(scene, camera);
      scene.fog = fog;

      hdr.resolveDepthBuffer = false;
      this.air(camera, fog);

      r.shadowMap.autoUpdate = false;
      const auto = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      camera.layers.set(SEE_THROUGH);
      r.setRenderTarget(hdr);
      r.render(scene, camera);
      scene.matrixWorldAutoUpdate = auto;
      r.shadowMap.autoUpdate = shadows;
      camera.layers.set(0);
    } else {
      hdr.resolveDepthBuffer = false;
      camera.layers.enable(SEE_THROUGH);
      r.render(scene, camera);
      camera.layers.set(0);
    }
    if (arm) {
      this.sort(arm.scene, true);
      arm.camera.layers.enable(SEE_THROUGH);
      r.setRenderTarget(hdr);
      r.clearDepth();
      r.render(arm.scene, arm.camera);
    }
    this.finish(dt);
    r.setRenderTarget(null);
  }

  /** Contact shade and fog over the solid picture. */
  private air(camera: THREE.PerspectiveCamera, fog: THREE.Scene['fog']): void {
    const w = this.hdr.width, h = this.hdr.height;
    const ao = this.contactShade;
    if (ao) {
      this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.inv.copy(this.vp).invert();
      for (const m of [this.mAo, this.mBlur]) {
        (m.uniforms.uCam.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
        m.uniforms.uRes.value.set(w, h);
      }
      this.run(this.mAo, this.ao);
      const b = this.mBlur.uniforms;
      b.tIn.value = this.ao.texture;
      b.uDir.value.set(2 / w, 0);
      this.run(this.mBlur, this.aoB);
      b.tIn.value = this.aoB.texture;
      b.uDir.value.set(0, 2 / h);
      this.run(this.mBlur, this.ao);
    }
    if (this.world) {
      const t = this.world.fog(camera, this.hdr.depthTexture!, w, h);
      if (t) {
        const u = this.mAirLit.uniforms;
        u.uAo.value = ao ? 0.85 : 0;
        u.tFog.value = t;
        // The map, then what moves.
        u.uThin.value = 1;
        this.mAirLit.stencilFunc = THREE.NotEqualStencilFunc;
        this.run(this.mAirLit, this.hdr);
        u.uThin.value = MOVER_AIR;
        this.mAirLit.stencilFunc = THREE.EqualStencilFunc;
        this.run(this.mAirLit, this.hdr);
        this.world.seeThrough(ao ? this.ao.texture : null, 0.85);
        return;
      }
    }
    const u = this.mAir.uniforms;
    u.uAo.value = ao ? 0.85 : 0;
    u.uNearFar.value.set(camera.near, camera.far);
    if (fog instanceof THREE.FogExp2) {
      u.uFogDensity.value = fog.density;
      u.uFog.value.copy(fog.color);
    } else u.uFogDensity.value = 0;
    this.run(this.mAir, this.hdr);
  }

  /** The high-range picture to the screen. */
  private finish(dt: number): void {
    const w = this.hdr.width, h = this.hdr.height;
    const f = this.mFinal.uniforms;
    f.uPx.value.set(1 / w, 1 / h);
    f.uTime.value = this.time;
    if (!this.look.graded) {
      this.run(this.mFinal, null);
      return;
    }
    let src = this.hdr.texture, sw = w, sh = h;
    const d = this.mDown.uniforms;
    for (let i = 0; i < MIPS; i++) {
      const m = this.mips[i];
      d.tIn.value = src;
      d.uPx.value.set(1 / sw, 1 / sh);
      d.uFirst.value = i === 0 ? 1 : 0;
      this.run(this.mDown, m);
      src = m.texture;
      sw = m.width;
      sh = m.height;
    }
    let up: THREE.Texture = this.mips[MIPS - 1].texture;
    const u = this.mUp.uniforms;
    for (let i = MIPS - 2; i >= 0; i--) {
      u.tIn.value = up;
      u.tBase.value = this.mips[i].texture;
      u.uPx.value.set(1 / this.mips[i + 1].width, 1 / this.mips[i + 1].height);
      this.run(this.mUp, this.ups[i]);
      up = this.ups[i].texture;
    }
    const [was, now] = this.eye;
    const e = this.mEye.uniforms;
    e.tTiny.value = this.mips[5].texture;
    e.tWas.value = was.texture;
    e.uRate.value = this.firstEye ? 1 : 1 - Math.exp((-dt * 2.3) / ADAPT);
    this.firstEye = false;
    this.run(this.mEye, now);
    this.eye = [now, was];
    f.tEye.value = now.texture;
    this.run(this.mFinal, this.ldr);
    this.mEdges.uniforms.uPx.value.set(1 / w, 1 / h);
    this.run(this.mEdges, null);
  }
}
