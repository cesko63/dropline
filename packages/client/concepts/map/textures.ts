import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * CONCEPT ONLY. Every surface of the mockup comes from this one pair of texture
 * arrays, drawn once on the GPU: A = colour + height, B = slope xy, roughness, mask.
 * The mask is the share of the surface that takes the paint tint.
 */
export const L = {
  panel: 0, concrete: 1, asphalt: 2, paver: 3, plaster: 4, paint: 5, rust: 6, corrugated: 7,
  machine: 8, wood: 9, tile: 10, tread: 11, dirt: 12, roof: 13, fabric: 14, brick: 15, bark: 16, clad: 17,
} as const;
export type Layer = (typeof L)[keyof typeof L];

/** Metres one repeat covers, and metalness where the mask is off / on. */
export const LAYERS: [cell: number, metalBare: number, metalMasked: number][] = [
  [4, 0, 0], [5, 0, 0], [5, 0, 0], [2.4, 0, 0], [5, 0, 0], [3, 0.75, 0.05], [2.5, 0.55, 0.7], [2.4, 0.6, 0.1],
  [4, 0.4, 0.55], [2, 0, 0], [1.6, 0, 0], [1, 0.8, 0.5], [3, 0, 0], [4, 0, 0], [1.2, 0, 0], [1.6, 0, 0], [1, 0, 0], [4, 0.5, 0.35],
];

const GEN = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
uniform int uId;
uniform int uPass;
out vec4 outC;

float h21(vec2 p, float s){
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u) + uint(int(s*131.0)) * 2798796415u;
  uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n) * (1.0/4294967295.0);
}
float vn(vec2 p, vec2 per, float s){
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  vec2 a=mod(i,per), b=mod(i+1.,per);
  return mix(mix(h21(a,s),h21(vec2(b.x,a.y),s),f.x),mix(h21(vec2(a.x,b.y),s),h21(b,s),f.x),f.y);
}
float fbm(vec2 uv, vec2 f, int oct, float s){
  float a=.5,r=0.,n=0.;
  for(int i=0;i<oct;i++){ r+=a*vn(uv*f,f,s+float(i)*7.); n+=a; f*=2.; a*=.5; }
  return r/n;
}
float fbm(vec2 uv, float f, int oct, float s){ return fbm(uv,vec2(f),oct,s); }
// x = F1, y = F2-F1, z = cell id
vec3 voro(vec2 uv, float f, float s){
  vec2 p=uv*f, i=floor(p), q=fract(p); float d1=9.,d2=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y), c=mod(i+g,f); vec2 o=vec2(h21(c,s),h21(c,s+3.));
    float d=length(g+o-q); if(d<d1){d2=d1;d1=d;id=h21(c,s+9.);} else if(d<d2)d2=d;
  }
  return vec3(d1,d2-d1,id);
}
float line(float x, float at, float w, float soft){ float d=abs(fract(x-at+.5)-.5); return 1.-smoothstep(w,w+soft,d); }
float sat(float x){return clamp(x,0.,1.);}

void surf(int id, vec2 uv, out vec3 a, out float h, out float r, out float m){
  a=vec3(.5); h=.5; r=.8; m=1.;
  if(id==0){ // cast concrete, board marked panels
    float n=fbm(uv,4.,6,1.), fine=fbm(uv,64.,3,2.);
    vec2 pn=vec2(uv.x*2., uv.y*4.); float pid=h21(floor(mod(pn,vec2(2.,4.))),5.);
    float board=floor(uv.x*32.); float bo=h21(vec2(mod(board,32.),floor(pn.y)),8.);
    h=.6+.05*bo+.10*(n-.5)+.10*(fine-.5);
    h-=.02*line(uv.x*32.,0.,.04,.05);
    float seam=max(line(pn.x,0.,.006,.006),line(pn.y,0.,.009,.009)); h-=.45*seam;
    vec2 tq=abs(fract(pn+.5)-.5)-vec2(.25,.25); vec2 tw=tq/vec2(2.,4.)*4.; float tie=1.-smoothstep(.016,.026,length(tw)); h-=.3*tie;
    vec3 v=voro(uv,42.,3.); float bug=(1.-smoothstep(.05,.11,v.x))*step(.86,v.z); h-=.10*bug;
    float stain=fbm(uv,vec2(22.,3.),5,14.);
    a=vec3(.50,.495,.48)*(.80+.28*n+.10*(bo-.5)+.10*(pid-.5)); a*=1.-.35*seam-.45*tie-.25*bug; a*=.82+.30*stain; a+=.04*(fine-.5);
    r=.78+.15*fine-.15*(1.-stain);
  } else if(id==1){ // plain weathered concrete
    float n=fbm(uv,3.,6,21.), fine=fbm(uv,80.,3,22.); vec3 v=voro(uv,60.,23.);
    float pit=(1.-smoothstep(.05,.14,v.x))*step(.9,v.z);
    vec3 c=voro(uv+.035*vec2(fbm(uv,9.,3,24.)),4.,25.); float crack=(1.-smoothstep(.003,.012,c.y))*smoothstep(.60,.70,fbm(uv,4.,3,26.));
    h=.55+.22*(n-.5)+.14*(fine-.5)-.18*pit-.35*crack;
    float st=fbm(uv,vec2(16.,3.),5,27.);
    a=vec3(.49,.48,.46)*(.72+.42*n); a*=.84+.28*st; a*=1.-.3*pit-.55*crack; r=.80+.16*(fine-.5);
  } else if(id==2){ // asphalt
    float n=fbm(uv,4.,5,31.), m2=fbm(uv,10.,4,33.); vec3 v=voro(uv,150.,32.), v2=voro(uv,90.,36.);
    float stone=smoothstep(.55,.12,v.x);
    vec3 c=voro(uv+.06*vec2(fbm(uv,6.,4,34.),fbm(uv,6.,4,35.)),3.,37.); float crack=(1.-smoothstep(.004,.015,c.y))*smoothstep(.54,.66,fbm(uv,3.,4,40.));
    float patchy=smoothstep(.56,.60,fbm(uv,2.,3,39.));
    h=.5+.24*stone*(.4+.6*v.z)+.25*(n-.5)-.5*crack*(1.-patchy)+.1*patchy;
    a=vec3(.062,.064,.070)*(.75+.5*n)+vec3(.085)*stone*step(.72,v.z)+.03*step(.86,v2.z)*smoothstep(.3,.1,v2.x);
    a*=1.-.6*crack; a=mix(a,a*.62,patchy*.6); r=.88-.10*stone+.08*(m2-.5);
  } else if(id==3){ // stone pavers
    vec2 p=uv*vec2(4.,8.); p.x+=.5*mod(floor(p.y),2.); vec2 c=mod(floor(p),vec2(4.,8.)); float id2=h21(c,41.);
    vec2 f=fract(p); vec2 e=min(f,1.-f)*vec2(2.,1.); float ed=min(e.x,e.y); float joint=1.-smoothstep(.03,.075,ed);
    float n=fbm(uv,6.,5,42.), fine=fbm(uv,90.,2,43.); float tilt=(f.x-.5)*(id2-.5)*.3+(f.y-.5)*(h21(c,44.)-.5)*.3;
    float ex=step(.55,fract(fine*7.+n*3.))*.08;
    h=.62+tilt+.08*(id2-.5)+.1*(fine-.5)-.5*joint-ex;
    a=mix(vec3(.40,.385,.37),vec3(.29,.295,.31),step(.62,id2))*(.75+.4*n)*(.88+.2*id2); a*=1.-.65*joint; a=mix(a,vec3(.10,.12,.06),joint*smoothstep(.5,.7,fbm(uv,5.,4,46.))*.6);
    r=.72+.2*(fine-.5)+.1*joint;
  } else if(id==4){ // painted plaster, flaking
    float n=fbm(uv,3.,5,51.), fine=fbm(uv,70.,3,52.); float fl=fbm(uv,5.,6,53.);
    float fl2=fl+.34*(fbm(uv,22.,4,54.)-.5); float chip=smoothstep(.69,.71,fl2); float rim=smoothstep(.665,.695,fl2)-chip;
    float st=fbm(uv,vec2(26.,2.),5,55.);
    vec3 c=voro(uv+.05*vec2(fbm(uv,8.,3,56.)),5.,57.); float crack=(1.-smoothstep(.003,.014,c.y))*smoothstep(.5,.6,fbm(uv,3.,3,58.));
    h=.62+.10*(fine-.5)+.08*(n-.5)-.22*chip-.2*crack;
    vec3 pc=vec3(.86)*(.82+.2*n)*(.80+.28*st); vec3 bare=vec3(.40,.375,.345)*(.7+.5*fine);
    a=mix(pc,bare,chip)*(1.-.4*crack)*(1.-.25*rim); r=mix(.62,.9,chip)+.1*(fine-.5); m=1.-chip;
  } else if(id==5){ // painted metal panel
    vec2 pn=uv*vec2(2.,2.); float seam=max(line(pn.x,0.,.006,.005),line(pn.y,0.,.006,.005));
    vec2 q=abs(fract(pn)-.5); vec2 bq=abs(q-vec2(.45)); float bolt=1.-smoothstep(.011,.016,length(bq));
    vec2 bq2=abs(q-vec2(.45,.0)); bolt=max(bolt,1.-smoothstep(.011,.016,length(bq2)));
    float n=fbm(uv,4.,5,61.), fine=fbm(uv,100.,2,62.);
    float w=fbm(uv,28.,4,63.)*.42+fbm(uv,5.,4,66.)*.58+.14*seam+.08*bolt; float chip=smoothstep(.715,.735,w);
    float scr=smoothstep(.80,.84,fbm(uv,vec2(3.,90.),3,64.))*smoothstep(.45,.6,n);
    float run=smoothstep(.62,.8,fbm(uv,vec2(40.,2.),4,65.))*.5;
    h=.6-.35*seam+.16*bolt-.07*chip-.04*scr+.03*(fine-.5);
    vec3 pc=vec3(.80)*(.82+.25*n); vec3 rust=mix(vec3(.20,.085,.04),vec3(.10,.06,.045),fine);
    a=mix(pc,rust,chip); a=mix(a,vec3(.34,.33,.32),scr*(1.-chip)*.6); a=mix(a,a*vec3(.62,.46,.36),run); a*=1.-.5*seam;
    r=mix(.42+.16*n,.82,chip)+.12*run; m=1.-max(chip,scr*.5);
  } else if(id==6){ // structural steel, part rusted
    float n=fbm(uv,4.,6,71.), fine=fbm(uv,60.,4,72.), st=fbm(uv,vec2(30.,3.),4,73.);
    float p=smoothstep(.36,.43,n*.55+fbm(uv,16.,4,75.)*.45+.10*(fine-.5)); vec3 v=voro(uv,46.,74.); float fl=(1.-smoothstep(.1,.3,v.x))*step(.5,v.z);
    h=.5+.16*(fine-.5)+.08*p-.08*fl;
    a=mix(mix(vec3(.17,.07,.032),vec3(.30,.125,.045),fine),vec3(.56),p*.92); a*=.74+.42*st; r=mix(.86,.58,p)+.1*(fine-.5); m=p;
  } else if(id==7){ // corrugated painted steel
    float w=fract(uv.x*12.); float prof=smoothstep(.06,.24,w)-smoothstep(.56,.74,w);
    float n=fbm(uv,3.,5,81.), fine=fbm(uv,90.,2,82.); float dent=fbm(uv,3.,3,83.);
    float chip=smoothstep(.70,.72,fbm(uv,26.,4,84.)*.45+fbm(uv,5.,4,86.)*.55+.03*prof);
    float run=smoothstep(.58,.8,fbm(uv,vec2(36.,2.),4,85.))*.6;
    h=.25+.45*prof+.10*(dent-.5)-.03*chip;
    vec3 pc=vec3(.78)*(.80+.28*n); vec3 rust=mix(vec3(.22,.09,.04),vec3(.12,.06,.04),fine);
    a=mix(pc,rust,chip); a=mix(a,a*vec3(.55,.40,.30),run); a*=.80+.22*prof; r=mix(.48,.85,chip)+.1*run; m=1.-chip;
  } else if(id==8){ // machine plates: overlapping shards, thin channels
    vec2 w=uv+.02*vec2(fbm(uv,6.,2,91.)-.5); vec3 v=voro(w,5.,92.), v2=voro(w+.11,13.,93.);
    float g1=1.-smoothstep(.012,.035,v.y), g2=(1.-smoothstep(.01,.05,v2.y))*step(.45,v.z);
    float fine=fbm(uv,90.,2,94.), n=fbm(uv,5.,4,95.);
    float hat=step(.5,fract((uv.x+uv.y)*64.))*step(.82,v.z);
    h=.45+.30*v.z+.12*v2.z*step(.45,v.z)-.5*g1-.22*g2-.05*hat+.03*(fine-.5);
    a=vec3(.60)*(.55+.5*v.z)*(.8+.35*n); a*=1.-.55*g1-.3*g2; r=mix(.26,.62,v.z)+.14*(n-.5)+.2*g1; m=1.;
  } else if(id==9){ // planks
    vec2 p=uv*vec2(8.,1.); float b=mod(floor(p.x),8.); float o=h21(vec2(b,3.),101.); float yy=uv.y+o;
    float g=fbm(vec2(uv.x+.013*fbm(uv,6.,3,103.),yy),vec2(96.,4.),4,102.+b); float gap=line(p.x,0.,.03,.03); float end=line(yy,0.,.002,.003);
    float n=fbm(uv,5.,4,104.);
    h=.55+.14*(g-.5)+.10*(o-.5)-.5*max(gap,end);
    a=mix(vec3(.30,.20,.12),vec3(.42,.32,.21),g)*(.7+.5*o)*(.8+.4*n); a*=1.-.75*max(gap,end); r=.78+.15*(g-.5);
  } else if(id==10){ // glazed tile
    vec2 p=uv*vec2(8.,16.); p.x+=.5*mod(floor(p.y),2.); vec2 c=mod(floor(p),vec2(8.,16.)); float id2=h21(c,111.); vec2 f=fract(p);
    vec2 e=min(f,1.-f)*vec2(2.,1.); float ed=min(e.x,e.y); float j=1.-smoothstep(.04,.07,ed); float pil=smoothstep(.04,.3,ed);
    float n=fbm(uv,5.,5,112.); float miss=step(.965,id2); float grime=smoothstep(.5,.8,n);
    h=.4+.25*pil*(1.-miss)-.3*j-.25*miss+.02*(id2-.5); a=vec3(.82)*(.84+.22*id2)*(1.-.3*grime); a=mix(a,vec3(.30,.28,.26),max(j*.85,miss));
    r=mix(.14+.25*grime,.85,max(j,miss)); m=1.-max(j,miss);
  } else if(id==11){ // tread plate
    vec2 p=uv*14.; vec2 i=floor(p), f=fract(p)-.5; float od=mod(i.x+i.y,2.); if(od>.5) f=f.yx; f=mat2(.707,-.707,.707,.707)*f;
    float d=length(f*vec2(1.,2.8)); float lug=1.-smoothstep(.30,.40,d); float n=fbm(uv,4.,5,121.);
    h=.35+.5*lug; a=vec3(.40)*(.65+.5*n)+.1*lug; r=.48-.16*lug+.3*(n-.5); m=1.;
  } else if(id==12){ // dirt and rubble
    float n=fbm(uv,4.,6,131.); vec3 v=voro(uv,22.,132.), v2=voro(uv,60.,133.); float s=(1.-smoothstep(.10+.2*v.z,.40,v.x))*step(.86,v.z), s2=(1.-smoothstep(.15,.42,v2.x))*step(.72,v2.z);
    h=.35+.3*(n-.5)+.4*s+.18*s2; float rut=fbm(uv,vec2(3.,14.),4,134.); a=mix(vec3(.105,.085,.066),vec3(.22,.19,.155),n*.6+rut*.4); a=mix(a,vec3(.25,.235,.215)*(.5+.5*v.z),s*.7); a=mix(a,vec3(.20,.19,.175),s2*.4); r=.92;
  } else if(id==13){ // roofing felt and gravel
    vec3 v=voro(uv,110.,141.); float n=fbm(uv,4.,5,142.); float lap=line(uv.y*4.,0.,.012,.01)+line(uv.x*2.,0.,.006,.006);
    h=.45+.2*smoothstep(.5,.1,v.x)+.2*(n-.5)+.12*lap; a=vec3(.20,.195,.19)*(.7+.5*n)*(.8+.4*v.z); a*=1.-.4*sat(lap); r=.9;
  } else if(id==14){ // woven cloth
    vec2 p=uv*90.; float wv=.5+.5*sin(p.x*6.283)*sin(p.y*6.283); float n=fbm(uv,3.,5,151.), fold=fbm(uv,vec2(9.,2.),4,152.);
    h=.4+.15*wv+.5*fold; a=vec3(.82)*(.75+.35*n)*(.75+.4*fold); r=.9;
  } else if(id==15){ // brick
    vec2 p=uv*vec2(7.,20.); p.x+=.5*mod(floor(p.y),2.); vec2 c=mod(floor(p),vec2(7.,20.)); float id2=h21(c,161.); vec2 f=fract(p); vec2 e=min(f,1.-f)*vec2(2.6,1.);
    float ed=min(e.x,e.y); float n=fbm(uv,40.,3,162.); float j=1.-smoothstep(.07,.16,ed+.08*(n-.5)); float big=fbm(uv,3.,5,163.);
    h=.6-.4*j+.15*(n-.5)+.08*(id2-.5); a=mix(vec3(.62,.60,.58),vec3(.86),id2)*(.7+.4*n); a=mix(a,vec3(.42,.40,.37),j); a*=.75+.4*big; r=.85; m=1.-j;
  } else if(id==16){ // bark
    float g=fbm(uv+.03*fbm(uv,4.,3,172.),vec2(16.,4.),5,171.); h=g; a=mix(vec3(.07,.05,.04),vec3(.22,.17,.13),g); r=.92;
  } else { // composite cladding
    vec2 pn=uv*vec2(2.,4.); vec2 c=floor(mod(pn,vec2(2.,4.))); float id2=h21(c,181.); float seam=max(line(pn.x,0.,.007,.005),line(pn.y,0.,.012,.008));
    float n=fbm(uv,4.,5,182.), st=fbm(uv,vec2(30.,2.),4,183.), brush=fbm(uv,vec2(2.,200.),2,184.);
    h=.6-.5*seam+.05*(id2-.5); a=vec3(.78)*(.86+.18*id2)*(.82+.3*st); a*=1.-.6*seam; r=.30+.18*n+.12*(brush-.5)+.1*(id2-.5); m=1.;
  }
}
void main(){
  vec3 a; float h,r,m; surf(uId,vUv,a,h,r,m);
  if(uPass==0){ outC=vec4(sqrt(clamp(a,0.,1.)),clamp(h,0.,1.)); return; }
  float e=1./1024.; vec3 t; float hx,hy,q,q2; surf(uId,fract(vUv+vec2(e,0.)),t,hx,q,q2); surf(uId,fract(vUv+vec2(0.,e)),t,hy,q,q2);
  vec2 g=vec2(h-hx,h-hy)/e*.012;
  outC=vec4(clamp(g*.5+.5,0.,1.),clamp(r,.04,1.),clamp(m,0.,1.));
}`;

export interface SurfaceTextures {
  a: THREE.Texture;
  b: THREE.Texture;
}

export function makeSurfaceTextures(renderer: THREE.WebGLRenderer, size = 1024): SurfaceTextures {
  const n = LAYERS.length;
  const mk = (): THREE.WebGLArrayRenderTarget => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, n, { depthBuffer: false });
    const t = rt.texture;
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.generateMipmaps = true;
    return rt;
  };
  const A = mk();
  const B = mk();
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uId: { value: 0 }, uPass: { value: 0 } },
    vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: GEN,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(mat);
  for (const [pass, rt] of [[0, A], [1, B]] as const) {
    mat.uniforms.uPass.value = pass;
    for (let i = 0; i < n; i++) {
      mat.uniforms.uId.value = i;
      renderer.setRenderTarget(rt, i);
      quad.render(renderer);
    }
  }
  renderer.setRenderTarget(null);
  quad.dispose();
  mat.dispose();
  return { a: A.texture, b: B.texture };
}
