import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, LIGHT_UNIFORMS, NOISE, SKY, uniforms } from './glsl';

/** CONCEPT ONLY. From the raw HDR picture to the screen: contact shade, lit fog, bloom, grade. */

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

function pass(frag: string, u: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
}

const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform vec2 uRes;
vec3 worldAt(vec2 uv, float d){ vec4 p=uInvVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
`;

export class Post {
  hdr: THREE.WebGLRenderTarget;
  private ao: THREE.WebGLRenderTarget;
  private aoB: THREE.WebGLRenderTarget;
  private fog: THREE.WebGLRenderTarget;
  private fogB: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private ldr: THREE.WebGLRenderTarget;
  private quad = new FullScreenQuad();
  private mAo: THREE.ShaderMaterial;
  private mAoBlur: THREE.ShaderMaterial;
  private mFog: THREE.ShaderMaterial;
  private mFogBlur: THREE.ShaderMaterial;
  private mDown: THREE.ShaderMaterial;
  private mUp: THREE.ShaderMaterial;
  mFinal: THREE.ShaderMaterial;
  private mFxaa: THREE.ShaderMaterial;
  private inv = new THREE.Matrix4();

  constructor(private renderer: THREE.WebGLRenderer) {
    const half = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false } as const;
    this.hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.hdr.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = new THREE.WebGLRenderTarget(4, 4, { ...half, type: THREE.UnsignedByteType });
    this.aoB = this.ao.clone();
    this.fog = new THREE.WebGLRenderTarget(4, 4, half);
    this.fogB = this.fog.clone();
    this.ldr = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.UnsignedByteType });
    for (let i = 0; i < 7; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, half));
    const cam = { tDepth: { value: this.hdr.depthTexture }, uInvVP: { value: this.inv }, uCam: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() } };

    this.mAo = pass(
      `${DEPTH} uniform mat4 uVP; varying vec2 vUv; ${NOISE}
      void main(){
        float d=texture2D(tDepth,vUv).x; if(d>=1.){ gl_FragColor=vec4(1.); return; }
        vec3 p=worldAt(vUv,d); vec2 px=1./uRes;
        vec3 r=worldAt(vUv+vec2(px.x,0.),texture2D(tDepth,vUv+vec2(px.x,0.)).x)-p, l=p-worldAt(vUv-vec2(px.x,0.),texture2D(tDepth,vUv-vec2(px.x,0.)).x);
        vec3 u=worldAt(vUv+vec2(0.,px.y),texture2D(tDepth,vUv+vec2(0.,px.y)).x)-p, b=p-worldAt(vUv-vec2(0.,px.y),texture2D(tDepth,vUv-vec2(0.,px.y)).x);
        vec3 dx=dot(r,r)<dot(l,l)?r:l, dy=dot(u,u)<dot(b,b)?u:b; vec3 n=normalize(cross(dx,dy));
        float dist=length(p-uCam); float a=ign(gl_FragCoord.xy)*6.2832; float occ=0.; float R=.9;
        vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))), bt=cross(n,t);
        for(int i=0;i<14;i++){
          float f=(float(i)+.5)/14.; float th=float(i)*2.39996+a; float rr=sqrt(f); float z=sqrt(1.-f*.95);
          vec3 s=(t*cos(th)*rr+bt*sin(th)*rr+n*z)*R*mix(.12,1.,f*f);
          vec3 q=p+n*(.015+dist*.0015)+s; vec4 c=uVP*vec4(q,1.); vec2 uv=c.xy/c.w*.5+.5; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) continue;
          vec3 w=worldAt(uv,texture2D(tDepth,uv).x); float ds=length(w-uCam), dq=length(q-uCam);
          occ+=step(ds,dq-.01)*smoothstep(R*1.8,R*.5,dq-ds);
        }
        float v=1.-occ/14.; v=mix(v,1.,smoothstep(60.,140.,dist)); gl_FragColor=vec4(pow(v,1.5));
      }`,
      { ...cam, uVP: { value: new THREE.Matrix4() } },
    );
    this.mAoBlur = pass(
      `${DEPTH} uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
      float ld(vec2 uv){ return length(worldAt(uv,texture2D(tDepth,uv).x)-uCam); }
      void main(){ float c=ld(vUv); vec4 s=vec4(0.); float w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uDir*float(i); float d=ld(u); float k=exp(-float(i*i)*.12)*exp(-abs(d-c)/(c*.02+.05)); s+=texture2D(tIn,u)*k; w+=k; } gl_FragColor=s/w; }`,
      { ...cam, tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
    );

    // Fog: marched through the shadow map and the baked light, so shafts and neon haze come for free.
    this.mFog = pass(
      `${DEPTH} ${LIGHT_UNIFORMS} varying vec2 vUv; uniform vec4 uSteam[10];
      ${NOISE}
      ${SKY}
      void main(){
        float d=texture2D(tDepth,vUv).x; vec3 p=worldAt(vUv,d); vec3 dir=p-uCam; float dist=length(dir); dir/=dist; bool sky=d>=1.;
        float L=min(sky?1e4:dist,130.); int N=30; float j=ign(gl_FragCoord.xy+vec2(0.));
        float cs=dot(dir,uSun); float g=.72; float ph=(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*cs,1.5))*.75+.25*.0796;
        vec3 acc=vec3(0.); float tr=1.;
        float t0=0.;
        for(int i=0;i<N;i++){
          float f0=float(i)/float(N), f1=(float(i)+1.)/float(N); float a=L*f0*f0, b=L*f1*f1; float t=mix(a,b,j); float ds=b-a;
          vec3 q=uCam+dir*t; if(q.y<-.5) break;
          float dn=.0012+.0062*exp(-max(q.y,0.)/5.5)*(.45+1.1*fbm3(q*.11+vec3(uTime*.05,0.,uTime*.03),2));
          dn+=.0065*smoothstep(-30.,-75.,q.z)*exp(-max(q.y,0.)/14.);
          vec3 stc=vec3(0.);
          for(int k=0;k<10;k++){ vec4 s=uSteam[k]; if(s.w<=0.) break; vec3 e=q-s.xyz; float hh=e.y/s.w; if(hh<0.||hh>1.) continue; float rr=(.25+hh*.28*s.w*.35); float m=smoothstep(rr,0.,length(e.xz-vec2(sin(uTime*.7+hh*4.),cos(uTime*.5+hh*3.))*hh*.5)); if(m<=0.) continue; dn+=m*1.1*(1.-hh)*smoothstep(.35,.75,fbm3(q*1.5-vec3(0.,uTime*1.5,0.),3)+.15*(1.-hh)); }
          vec4 sc=uShadowMat*vec4(q,1.); float sh=1.; vec3 sp=sc.xyz/sc.w; if(all(greaterThan(sp,vec3(0.)))&&all(lessThan(sp,vec3(1.)))) sh=texture(uShadow,vec3(sp.xy,sp.z-.0005));
          vec3 amb=vec3(.16,.15,.22);
          if(uGiOn>.5){ vec3 uv=(q-uGiOrg+.25)/uGiDim; vec3 ed=abs(uv-.5); if(max(ed.x,ed.z)<.49){ uv.y=clamp(uv.y,.02,.98); float w=1./max(texture(uGiA,uv).x,.08); amb=vec3(texture(uGiR,uv).x,texture(uGiG,uv).x,texture(uGiB,uv).x)*w; } }
          vec3 li=uSunCol*sh*ph*.62+amb*.85;
          float e=exp(-dn*ds); acc+=tr*(1.-e)*li; tr*=e; if(tr<.01) break;
        }
        // beyond the map: one layer of evening air, the colour of the sky low in that direction
        if(dist>130.||sky){
          float far=(sky?900.:dist)-130.; vec3 hd=normalize(vec3(dir.x,max(dir.y,.0)*.35+.015,dir.z)); vec3 hc=skyBase(hd);
          float hf=exp(-max(uCam.y+dir.y*min(far+130.,600.),0.)/85.); float k=sky?smoothstep(.14,-.02,dir.y)*.55:1.-exp(-far*.0024*(.25+.75*hf));
          acc+=tr*k*hc*.70; tr*=1.-k;
        }
        gl_FragColor=vec4(safe(acc),tr);
      }`,
      { ...cam, ...uniforms(), uSteam: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) } },
    );
    this.mFogBlur = pass(
      `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv; ${DEPTH}
      float ld(vec2 uv){ return length(worldAt(uv,texture2D(tDepth,uv).x)-uCam); }
      void main(){ float c=ld(vUv); vec4 s=vec4(0.); float w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uDir*float(i); float k=exp(-float(i*i)*.14)*exp(-abs(ld(u)-c)/(c*.10+.2)); s+=texture2D(tIn,u)*k; w+=k; } gl_FragColor=s/w; }`,
      { ...cam, tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
    );

    this.mDown = pass(
      `uniform sampler2D tIn; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
      vec3 T(vec2 o){ return min(texture2D(tIn,vUv+o*uPx).rgb,vec3(60.)); }
      float k(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))*uFirst); }
      void main(){
        vec3 a=T(vec2(-2.,2.)),b=T(vec2(0.,2.)),c=T(vec2(2.,2.)),d=T(vec2(-2.,0.)),e=T(vec2(0.)),f=T(vec2(2.,0.)),g=T(vec2(-2.,-2.)),h=T(vec2(0.,-2.)),i=T(vec2(2.,-2.)),j=T(vec2(-1.,1.)),l=T(vec2(1.,1.)),m=T(vec2(-1.,-1.)),n=T(vec2(1.,-1.));
        vec3 q0=(j+l+m+n)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25;
        float w0=.5*k(q0),w1=.125*k(q1),w2=.125*k(q2),w3=.125*k(q3),w4=.125*k(q4);
        gl_FragColor=vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4),1.);
      }`,
      { tIn: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    );
    this.mUp = pass(
      `uniform sampler2D tIn; uniform sampler2D tBase; uniform vec2 uPx; uniform float uMix; varying vec2 vUv;
      void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.)/16.; s+=w*texture2D(tIn,vUv+vec2(x,y)*uPx).rgb; } gl_FragColor=vec4(mix(texture2D(tBase,vUv).rgb,s,uMix),1.); }`,
      { tIn: { value: null }, tBase: { value: null }, uPx: { value: new THREE.Vector2() }, uMix: { value: 0.5 } },
    );
    this.mFinal = pass(
      `uniform sampler2D tHdr,tAo,tFog,tBloom,tTiny; uniform vec2 uPx; uniform float uTime,uExposure,uBloom,uGrain; varying vec2 vUv; ${NOISE}
      vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); v=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v; return clamp(v,0.,1.); }
      vec3 scene(vec2 u){ vec3 c=texture2D(tHdr,u).rgb; float l=dot(c,vec3(.3,.6,.1)); float ao=texture2D(tAo,u).r; c*=mix(1.,ao,.85*smoothstep(3.,.6,l)); vec4 f=texture2D(tFog,u); return c*f.a+f.rgb; }
      void main(){
        vec2 q=vUv-.5; float r2=dot(q,q); vec2 ca=q*r2*.006;
        vec3 c=vec3(scene(vUv+ca).r,scene(vUv).g,scene(vUv-ca).b);
        vec3 bl=texture2D(tBloom,vUv).rgb; c=mix(c,bl,uBloom); c+=bl*bl*.012;
        float av=0.; for(int y=0;y<4;y++)for(int x=0;x<6;x++){ vec3 tc=texture2D(tTiny,(vec2(x,y)+.5)/vec2(6.,4.)).rgb; av+=log(.02+dot(min(tc,vec3(4.)),vec3(.2126,.7152,.0722))); } av=exp(av/24.);
        float ae=clamp(pow(.31/av,.55),.80,1.75);
        c*=uExposure*ae; c*=1.-.85*r2;
        // grade: cool shadows, warm light, more colour
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,c*vec3(.86,.99,1.16),smoothstep(.22,.0,l)*.75); c=mix(c,c*vec3(.95,1.0,1.07),smoothstep(.75,.15,l)*.6); c=mix(c,c*vec3(1.03,1.0,.97),smoothstep(.5,1.8,l)*.6);
        c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.22),0.);
        c=aces(c*.92); c=pow(c,vec3(1./2.2));
        c=mix(c,c*c*(3.-2.*c),.30);
        c+=(h12(gl_FragCoord.xy+fract(uTime)*91.)-.5)*uGrain;
        gl_FragColor=vec4(c,1.);
      }`,
      { tHdr: { value: null }, tAo: { value: null }, tFog: { value: null }, tBloom: { value: null }, tTiny: { value: null }, uPx: { value: new THREE.Vector2() }, uTime: G.uTime, uExposure: { value: 1.2 }, uBloom: { value: 0.07 }, uGrain: { value: 0.022 } },
    );
    this.mFxaa = pass(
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
      { tIn: { value: null }, uPx: { value: new THREE.Vector2() } },
    );
  }

  set steam(list: THREE.Vector4[]) {
    const u = this.mFog.uniforms.uSteam.value as THREE.Vector4[];
    u.forEach((v, i) => (i < list.length ? v.copy(list[i]) : v.set(0, 0, 0, 0)));
  }

  setSize(w: number, h: number): void {
    this.hdr.setSize(w, h);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.ao.setSize(hw, hh);
    this.aoB.setSize(hw, hh);
    this.fog.setSize(hw, hh);
    this.fogB.setSize(hw, hh);
    this.ldr.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
  }

  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /** After the scene is in `hdr`: everything up to the finished picture on `to`. */
  render(camera: THREE.PerspectiveCamera, to: THREE.WebGLRenderTarget | null): void {
    const w = this.hdr.width, h = this.hdr.height;
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.inv.copy(vp).invert();
    for (const m of [this.mAo, this.mAoBlur, this.mFog, this.mFogBlur]) {
      m.uniforms.uCam.value.copy(camera.position);
      m.uniforms.uRes.value.set(w, h);
    }
    this.mAo.uniforms.uVP.value.copy(vp);
    this.run(this.mAo, this.ao);
    this.mAoBlur.uniforms.tIn.value = this.ao.texture;
    this.mAoBlur.uniforms.uDir.value.set(2 / w, 0);
    this.run(this.mAoBlur, this.aoB);
    this.mAoBlur.uniforms.tIn.value = this.aoB.texture;
    this.mAoBlur.uniforms.uDir.value.set(0, 2 / h);
    this.run(this.mAoBlur, this.ao);

    this.run(this.mFog, this.fog);
    this.mFogBlur.uniforms.tIn.value = this.fog.texture;
    this.mFogBlur.uniforms.uDir.value.set(2 / w, 0);
    this.run(this.mFogBlur, this.fogB);
    this.mFogBlur.uniforms.tIn.value = this.fogB.texture;
    this.mFogBlur.uniforms.uDir.value.set(0, 2 / h);
    this.run(this.mFogBlur, this.fog);

    let src = this.hdr.texture, sw = w, sh = h;
    this.mips.forEach((m, i) => {
      this.mDown.uniforms.tIn.value = src;
      this.mDown.uniforms.uPx.value.set(1 / sw, 1 / sh);
      this.mDown.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.run(this.mDown, m);
      src = m.texture;
      sw = m.width;
      sh = m.height;
    });
    // Back up the chain, each level blended into the one above (written to a spare the same size).
    let up: THREE.Texture = this.mips[this.mips.length - 1].texture;
    for (let i = this.mips.length - 2; i >= 0; i--) {
      const base = this.mips[i];
      const spare = this.spare(i, base);
      this.mUp.uniforms.tIn.value = up;
      this.mUp.uniforms.tBase.value = base.texture;
      this.mUp.uniforms.uPx.value.set(1 / this.mips[i + 1].width, 1 / this.mips[i + 1].height);
      this.mUp.uniforms.uMix.value = 0.62;
      this.run(this.mUp, spare);
      up = spare.texture;
    }
    const f = this.mFinal.uniforms;
    f.tHdr.value = this.hdr.texture;
    f.tAo.value = this.ao.texture;
    f.tFog.value = this.fog.texture;
    f.tBloom.value = up;
    f.tTiny.value = this.mips[5].texture;
    f.uPx.value.set(1 / w, 1 / h);
    this.run(this.mFinal, this.ldr);
    this.mFxaa.uniforms.tIn.value = this.ldr.texture;
    this.mFxaa.uniforms.uPx.value.set(1 / w, 1 / h);
    this.run(this.mFxaa, to);
  }
  private spares: THREE.WebGLRenderTarget[] = [];
  private spare(i: number, like: THREE.WebGLRenderTarget): THREE.WebGLRenderTarget {
    let s = this.spares[i];
    if (!s) s = this.spares[i] = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    if (s.width !== like.width || s.height !== like.height) s.setSize(like.width, like.height);
    return s;
  }
}
