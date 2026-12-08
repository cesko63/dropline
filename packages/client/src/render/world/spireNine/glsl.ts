import * as THREE from 'three';

/** Shader code and uniforms shared by every material of the map. */

export const SUN_DIR = new THREE.Vector3(-70, 37, 34).normalize();

/** The most moving lamps there can be at a time. */
export const LAMPS = 8;

/** One object, shared by reference: set it once and every material sees it. */
export const G = {
  uTime: { value: 0 },
  uSun: { value: SUN_DIR.clone() },
  uSunCol: { value: new THREE.Color(12.0, 8.7, 5.7) },
  uShadow: { value: null as THREE.Texture | null },
  uShadowMat: { value: new THREE.Matrix4() },
  uShadowPx: { value: new THREE.Vector2(1, 1) },
  /** How far the shadow's edge is blurred, in texels: about 7 cm. */
  uShadowR: { value: 1 },
  /** The shadow of what moves: follows the player, read on top of the fixed one. */
  uMove: { value: null as THREE.Texture | null },
  uMoveMat: { value: new THREE.Matrix4() },
  uMovePx: { value: new THREE.Vector2(1, 1) },
  uMoveOn: { value: 0 },
  /** Shots, blasts and fires: where and how far they reach, and their light. */
  uLampP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
  uLampC: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) },
  uLampN: { value: 0 },
  /** The same for the first-person scene: the flash of the player's own weapon. */
  uNearP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
  uNearC: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) },
  uNearN: { value: 0 },
  /** Where the eye is and how it is turned. */
  uEyeMat: { value: new THREE.Matrix4() },
  /** The bounced light (`light.ts`): how much of each colour, and from where with the open sky. */
  uGiL: { value: null as THREE.Texture | null },
  uGiD: { value: null as THREE.Texture | null },
  uGiOrg: { value: new THREE.Vector3() },
  uGiDim: { value: new THREE.Vector3(1, 1, 1) },
  uGiOn: { value: 0 },
  uEnv: { value: null as THREE.Texture | null },
  uTexA: { value: null as THREE.Texture | null },
  uTexB: { value: null as THREE.Texture | null },
  uTexC: { value: null as THREE.Texture | null },
  uRefl: { value: null as THREE.Texture | null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflOn: { value: 1 },
  /** Nothing below this height is drawn (the reflection pass). */
  uClip: { value: -1000 },
  uWet: { value: 1 },
  uAtlas: { value: null as THREE.Texture | null },
  /** The fog and contact shade in front of what is solid, for see-through things to take too (`AIR`). */
  uAirFog: { value: null as THREE.Texture | null },
  uAirAo: { value: null as THREE.Texture | null },
  uAirPx: { value: new THREE.Vector2(1, 1) },
  /** 0 none, 1 from the pictures above, 2 worked out on the spot (Low). */
  uAirMode: { value: 0 },
  uAirShade: { value: 0 },
  /** 1 with Reduce motion: signs hold steady and screens move slowly (`FLICK`, `holoMaterial`). */
  uCalm: { value: 0 },
};

export const NOISE = /* glsl */ `
#define PI 3.14159265
float sat(float x){ return clamp(x,0.,1.); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm2(vec2 p,int o){ float a=.5,r=0.,n=0.; for(int i=0;i<o;i++){ r+=a*vn2(p); n+=a; p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return r/n; }
float fbm3(vec3 p,int o){ float a=.5,r=0.,n=0.; for(int i=0;i<o;i++){ r+=a*vn3(p); n+=a; p=p*2.03+11.7; a*=.5; } return r/n; }
vec3 safe(vec3 c){ return (c.r>=0.&&c.g>=0.&&c.b>=0.)?min(c,vec3(120.)):vec3(0.); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

/**
 * How bright a flickering light is now, by its seed (0 is steady; after NOISE). Up
 * to 0.7 a faint, slow buzz; above, a failing tube that drops out, at most twice a
 * second: three flashes a second is the limit for people sensitive to flashing
 * light. Steady with Reduce motion.
 */
export const FLICK = /* glsl */ `
uniform float uCalm;
float flick(float s){
  if(s<=0.||uCalm>.5) return 1.;
  float t=uTime+s*40.; float f=1.-.08*vn2(vec2(t*1.5,s*9.));
  if(s>.7){ float h=h12(vec2(floor(t*2.),s*31.)); f*=mix(1.,.3,step(.55,h)*step(fract(t*2.),.3)); }
  return f;
}
`;

/** The sky without its clouds: also what the bounce light sees. */
export const SKY = /* glsl */ `
vec3 skyBase(vec3 d){
  float h=d.y;
  vec2 dx=normalize(d.xz+vec2(1e-4)), sx=normalize(uSun.xz);
  float az=.5+.5*dot(dx,sx); float az2=az*az;
  vec3 zen=vec3(.028,.12,.36);
  vec3 mid=mix(vec3(.09,.33,.62),vec3(.60,.44,.46),az2);
  vec3 hor=mix(vec3(.32,.38,.56),vec3(3.0,1.42,.55),az2*az);
  vec3 c=mix(hor,mid,smoothstep(-.02,.22,h)); c=mix(c,zen,smoothstep(.12,.80,h));
  float sd=max(dot(d,uSun),0.);
  c+=vec3(1.0,.56,.22)*(pow(sd,5.)*.40+pow(sd,48.)*1.6);
  float n=pow(max(-dx.y,0.),6.)*smoothstep(.62,-.02,h);
  c=mix(c,mix(vec3(.62,.075,.075),vec3(.10,.018,.05),smoothstep(.02,.40,h)),n*.90);
  c=mix(c,vec3(.10,.095,.11)+hor*.10,smoothstep(.01,-.22,h));
  return c;
}
`;

export const LIGHT_UNIFORMS = /* glsl */ `
uniform float uTime; uniform vec3 uSun; uniform vec3 uSunCol;
uniform highp sampler2DShadow uShadow; uniform mat4 uShadowMat; uniform vec2 uShadowPx; uniform float uShadowR;
uniform highp sampler2DShadow uMove; uniform mat4 uMoveMat; uniform vec2 uMovePx; uniform float uMoveOn;
uniform vec4 uLampP[${LAMPS}]; uniform vec3 uLampC[${LAMPS}]; uniform int uLampN;
uniform highp sampler3D uGiL; uniform highp sampler3D uGiD;
uniform vec3 uGiOrg; uniform vec3 uGiDim; uniform float uGiOn;
uniform samplerCube uEnv;
uniform float uClip;
`;

/**
 * Air in front of a thing. Solid things take theirs from the pipeline; what is
 * see-through is drawn after that and takes it here, from a plain sum (`airOwn`:
 * as much as there is up to the thing itself). On Low everything does.
 */
export const AIR_PLAIN = /* glsl */ `
uniform float uAirMode;
vec4 airPlain(vec3 p){
  vec3 d=p-cameraPosition; float z=length(d); d/=max(z,1e-3);
  float h=exp(-max((p.y+cameraPosition.y)*.5,0.)/9.);
  float tr=exp(-min(z,130.)*(.0012+.0046*h)-max(z-130.,0.)*.0016);
  vec3 s=normalize(vec3(-70.,37.,34.)); float az=.5+.5*dot(normalize(d.xz+1e-4),normalize(s.xz)); float n=pow(max(-normalize(d.xz+1e-4).y,0.),4.);
  vec3 c=mix(vec3(.20,.23,.34),vec3(1.05,.60,.34),az*az*az); c=mix(c,vec3(.34,.07,.08),n*.8);
  return vec4(c*(1.-tr),tr);
}
vec3 airOwn(vec3 c, vec3 p){ if(uAirMode<.5) return c; vec4 a=airPlain(p); return c*a.a+a.rgb; }
vec3 airOwnAdd(vec3 c, vec3 p){ return uAirMode<.5?c:c*airPlain(p).a; }
`;

/** The same for what lies on a surface or far off: the fog of the solid thing behind it. */
export const AIR = /* glsl */ `
${AIR_PLAIN}
uniform sampler2D uAirFog; uniform sampler2D uAirAo; uniform vec2 uAirPx; uniform float uAirShade;
vec4 airAt(vec3 p){ return uAirMode<.5?vec4(0.,0.,0.,1.):uAirMode<1.5?texture2D(uAirFog,gl_FragCoord.xy*uAirPx):airPlain(p); }
vec3 airOver(vec3 c, vec3 p){ if(uAirMode<.5) return c; vec4 a=airAt(p); return c*a.a+a.rgb; }
vec3 airShaded(vec3 c, vec3 p){ if(uAirMode<.5) return c; if(uAirMode<1.5&&uAirShade>0.){ float l=dot(c,vec3(.3,.6,.1)); c*=mix(1.,texture2D(uAirAo,gl_FragCoord.xy*uAirPx).r,uAirShade*smoothstep(3.,.6,l)); } vec4 a=airAt(p); return c*a.a+a.rgb; }
vec3 airSolid(vec3 c, vec3 p){ if(uAirMode<1.5) return c; vec4 a=airPlain(p); return c*a.a+a.rgb; }
`;

export const LIGHT = /* glsl */ `
#ifndef GI_LIFT
#define GI_LIFT .7
#define GI_GAIN 1.
#endif
// the shadow of what moves: crisp, and gone where its picture ends
float moveAt(vec3 p, vec3 n, float an){
  vec3 q=(uMoveMat*vec4(p+n*.05,1.)).xyz; vec2 e=abs(q.xy-.5)*2.; float m=max(e.x,e.y);
  if(m>=1.||q.z<=0.||q.z>=1.) return 1.;
  float s=0.; for(int i=0;i<4;i++){ float t=float(i)*1.5708+an; s+=texture(uMove,vec3(q.xy+vec2(cos(t),sin(t))*(i<2?.6:1.4)*uMovePx,q.z-.0004)); }
  return mix(s*.25,1.,smoothstep(.85,1.,m));
}
float shadowAt(vec3 p, vec3 n, vec2 frag, int taps){
  vec4 c=uShadowMat*vec4(p+n*.07,1.); vec3 q=c.xyz/c.w;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 1.;
  q.z-=.0007; float s=0.; float an=ign(frag)*6.2832;
  for(int i=0;i<taps;i++){
    float r=sqrt((float(i)+.5)/float(taps))*uShadowR; float t=float(i)*2.39996+an;
    s+=texture(uShadow,vec3(q.xy+vec2(cos(t),sin(t))*r*uShadowPx,q.z));
  }
  if(s>0.&&uMoveOn>.5) s*=moveAt(p,n,an);
  return s/float(taps);
}
float gm(vec4 s, vec3 n){
  float R=max(s.x,1e-5); float l=length(s.yzw); float ra=min(l/R,.98);
  float q=.5*(1.+dot(s.yzw/max(l,1e-6),n)); float p=1.+2.*ra; float a=(1.-ra)/(1.+ra);
  return R*(a+(1.-a)*(p+1.)*pow(max(q,1e-4),p));
}
vec3 giUv(vec3 p){ return (p-uGiOrg+.25)/uGiDim; }
vec3 giClamp(vec3 uv){ return clamp(uv,.5/uGiDim,1.-.5/uGiDim); }
vec4 giTier(vec3 uv, float n){ return texture(uGiD,vec3(uv.x,(uv.y+n)/3.,uv.z)); }
// x = share of open sky (not yet over y), y = how much of it is open air
vec2 giOpen(vec3 uv){ return giTier(uv,2.).zw; }
// irr = diffuse light / pi, rad = light arriving from direction r, vis = share of open sky
void gi(vec3 p, vec3 n, vec3 r, out vec3 irr, out vec3 rad, out float vis){
  vec3 hemi=mix(vec3(.16,.14,.15),vec3(.24,.40,.62),n.y*.5+.5)+vec3(.35,.18,.09)*max(dot(n,normalize(vec3(uSun.x,0.,uSun.z))),0.)*.6+vec3(.30,.03,.06)*max(-n.z,0.)*.5;
  vec3 uv=giUv(p);
  vec2 o=max(abs(uv.xz-.5)-.485,0.)*uGiDim.xz; float out1=uGiOn>.5?sat((o.x+o.y)/6.):1.;
  if(out1>=1.){ irr=hemi; rad=hemi; vis=1.; return; }
  uv=giClamp(uv);
  vec4 t0=giTier(uv,0.),t1=giTier(uv,1.),a=giTier(uv,2.); float w=1./max(a.w,.02);
  vec3 l=texture(uGiL,uv).rgb*w;
  vec4 R=l.r*vec4(1.,t0.xyz*w*2.-1.),Gg=l.g*vec4(1.,vec3(t0.w,t1.xy)*w*2.-1.),B=l.b*vec4(1.,vec3(t1.zw,a.x)*w*2.-1.);
  irr=vec3(gm(R,n),gm(Gg,n),gm(B,n));
  rad=max(vec3(R.x,Gg.x,B.x)+2.4*vec3(dot(R.yzw,r),dot(Gg.yzw,r),dot(B.yzw,r)),0.)+.15*vec3(R.x,Gg.x,B.x);
  vis=a.z*w;
  irr=mix(irr,hemi,out1); rad=mix(rad,hemi,out1); vis=mix(vis,1.,out1);
}
vec3 envBrdf(vec3 f0, float ro, float nv){
  vec4 r=ro*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
  float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y; vec2 ab=vec2(-1.04,1.04)*a+r.zw; return f0*ab.x+ab.y;
}
vec3 specOf(vec3 N, vec3 V, vec3 L, vec3 f0, float ro){
  vec3 H=normalize(L+V); float nh=sat(dot(N,H)),nl=sat(dot(N,L)),nv=clamp(dot(N,V),.03,1.),vh=sat(dot(V,H));
  float a=max(ro*ro,.004),a2=a*a; float d=nh*nh*(a2-1.)+1.; float D=a2/(PI*d*d);
  float k=(ro+1.)*(ro+1.)/8.; float g=1./((nl*(1.-k)+k)*(nv*(1.-k)+k))*.25;
  vec3 F=f0+(1.-f0)*pow(sat(1.-vh),5.); return D*g*F;
}
vec3 sunSpec(vec3 N, vec3 V, vec3 f0, float ro){ return specOf(N,V,uSun,f0,ro); }
// what the moving lamps throw on a surface
vec3 lampAt(vec3 P, vec3 N, vec3 V, vec3 df, vec3 f0, float ro){
  vec3 c=vec3(0.);
  for(int i=0;i<uLampN;i++){
    vec3 l=uLampP[i].xyz-P; float d2=dot(l,l), k=d2/(uLampP[i].w*uLampP[i].w); if(k>=1.) continue;
    l/=sqrt(max(d2,1e-4)); float nl=dot(N,l); if(nl<=0.) continue;
    float w=1.-k*k; c+=uLampC[i]*(w*w*nl/max(d2,.04))*(df/PI+min(specOf(N,V,l,f0,max(ro,.15)),vec3(4.)));
  }
  return c;
}
// the same through smoke: from all sides
vec3 lampGlow(vec3 P){
  vec3 c=vec3(0.);
  for(int i=0;i<uLampN;i++){ vec3 l=uLampP[i].xyz-P; float d2=dot(l,l), k=d2/(uLampP[i].w*uLampP[i].w); if(k>=1.) continue; float w=1.-k*k; c+=uLampC[i]*(w*w*.08/max(d2,.6)); }
  return c;
}
// refl.a = 1 replaces the sky reflection with refl.rgb
vec3 shade(vec3 P, vec3 Ng, vec3 N, vec3 V, vec3 alb, float ro, float me, float sh, vec4 refl){
  vec3 f0=mix(vec3(.04),alb,me), df=alb*(1.-me); float nv=clamp(dot(N,V),.03,1.);
  float nl=max(dot(N,uSun),0.);
  vec3 c=vec3(0.);
  if(nl>0.&&sh>0.) c+=(df/PI+min(sunSpec(N,V,f0,ro),vec3(6.)))*uSunCol*nl*sh;
  vec3 R=reflect(-V,N); vec3 irr,rad; float vis; gi(P+Ng*GI_LIFT,N,R,irr,rad,vis);
  c+=df*irr*GI_GAIN+lampAt(P,N,V,df,f0,ro);
  vec3 env=textureLod(uEnv,R,ro*6.5).rgb;
  float lim=dot(irr,vec3(.33)); env=mix(env,env*min(1.,(lim+.05)/(dot(env,vec3(.33))+.05)*2.),smoothstep(.25,.8,ro));
  float open=smoothstep(.10,.62,vis)*smoothstep(-.25,.15,R.y);
  vec3 sp=mix(rad,env,open); sp=mix(sp,refl.rgb,refl.a);
  c+=sp*envBrdf(f0,ro,nv);
  return c;
}
`;

export function uniforms(extra: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
  return { ...(G as unknown as Record<string, THREE.IUniform>), ...extra };
}
