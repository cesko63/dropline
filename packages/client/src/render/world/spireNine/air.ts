import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { compile, material } from './material';
import { LIGHT_UNIFORMS, NOISE, SKY, uniforms } from './glsl';

/**
 * Lit fog: marched through the sun's shadow and the baked light at half size, so
 * shafts of sun and the haze round neon come out of it. Beyond the map it is one
 * layer of evening air.
 */

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam;
vec3 worldAt(vec2 uv, float d){ vec4 p=uInvVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
`;

function pass(frag: string, u: Record<string, THREE.IUniform>, defines: Record<string, string> = {}): THREE.ShaderMaterial {
  return material({ uniforms: u, defines, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
}

export class Air {
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly march: THREE.ShaderMaterial;
  private readonly blur: THREE.ShaderMaterial;
  private readonly inv = new THREE.Matrix4();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    steam: THREE.Vector4[],
    steps: number,
  ) {
    const half = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false } as const;
    this.rt = new THREE.WebGLRenderTarget(4, 4, half);
    this.rtB = new THREE.WebGLRenderTarget(4, 4, half);
    const cam = { tDepth: { value: null }, uInvVP: { value: this.inv }, uCam: { value: new THREE.Vector3() } };
    const columns = Array.from({ length: 10 }, (_, i) => steam[i] ?? new THREE.Vector4());
    this.march = pass(
      `${DEPTH} ${LIGHT_UNIFORMS} varying vec2 vUv; uniform vec4 uSteam[10];
      ${NOISE}
      ${SKY}
      void main(){
        float d=texture2D(tDepth,vUv).x; vec3 p=worldAt(vUv,d); vec3 dir=p-uCam; float dist=length(dir); dir/=dist; bool sky=d>=1.;
        float L=min(sky?1e4:dist,130.); float j=ign(gl_FragCoord.xy);
        float cs=dot(dir,uSun); float g=.72; float ph=(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*cs,1.5))*.75+.25*.0796;
        vec3 acc=vec3(0.); float tr=1.;
        // The steam columns this ray passes through, and where along it: most pass none,
        // and a step need only look at those. (Each column's reach, as below, at its widest.)
        int near[10]; vec2 span[10]; int nn=0;
        for(int k=0;k<10;k++){ vec4 s=uSteam[k]; if(s.w<=0.) break;
          float R=.75+.098*s.w; vec2 o=uCam.xz-s.xz; float a=dot(dir.xz,dir.xz), b=dot(o,dir.xz), c=dot(o,o)-R*R;
          vec2 tt=vec2(-1e9,1e9);
          if(a>1e-8){ float h=b*b-a*c; if(h<0.) continue; h=sqrt(h); tt=vec2(-b-h,-b+h)/a; } else if(c>0.) continue;
          if(abs(dir.y)>1e-6){ vec2 ty=(vec2(s.y,s.y+s.w)-uCam.y)/dir.y; tt=vec2(max(tt.x,min(ty.x,ty.y)),min(tt.y,max(ty.x,ty.y))); } else if(uCam.y<s.y||uCam.y>s.y+s.w) continue;
          tt=vec2(max(tt.x,0.),min(tt.y,L)); if(tt.x>tt.y) continue;
          near[nn]=k; span[nn]=tt; nn++; }
        for(int i=0;i<STEPS;i++){
          float f0=float(i)/float(STEPS), f1=(float(i)+1.)/float(STEPS); float a=L*f0*f0, b=L*f1*f1; float t=mix(a,b,j); float ds=b-a;
          vec3 q=uCam+dir*t; if(q.y<-.5) break;
          float dn=.0012+.0062*exp(-max(q.y,0.)/5.5)*(.45+1.1*fbm3(q*.11+vec3(uTime*.05,0.,uTime*.03),2));
          dn+=.0065*smoothstep(-30.,-75.,q.z)*exp(-max(q.y,0.)/14.);
          for(int n=0;n<nn;n++){ if(t<span[n].x||t>span[n].y) continue; vec4 s=uSteam[near[n]]; vec3 e=q-s.xyz; float hh=e.y/s.w; if(hh<0.||hh>1.) continue; float rr=(.25+hh*.28*s.w*.35); float m=smoothstep(rr,0.,length(e.xz-vec2(sin(uTime*.7+hh*4.),cos(uTime*.5+hh*3.))*hh*.5)); if(m<=0.) continue; dn+=m*1.1*(1.-hh)*smoothstep(.35,.75,fbm3(q*1.5-vec3(0.,uTime*1.5,0.),3)+.15*(1.-hh)); }
          vec4 sc=uShadowMat*vec4(q,1.); float sh=1.; vec3 sp=sc.xyz/sc.w; if(all(greaterThan(sp,vec3(0.)))&&all(lessThan(sp,vec3(1.)))) sh=texture(uShadow,vec3(sp.xy,sp.z-.0005));
          vec3 amb=vec3(.16,.15,.22);
          if(uGiOn>.5){ vec3 uv=(q-uGiOrg+.25)/uGiDim; vec3 ed=abs(uv-.5); if(max(ed.x,ed.z)<.49){ uv.y=clamp(uv.y,.02,.98); amb=texture(uGiL,uv).rgb/max(texture(uGiD,vec3(uv.x,(uv.y+2.)/3.,uv.z)).w,.08); } }
          vec3 li=uSunCol*sh*ph*.62+amb*.85;
          float e=exp(-dn*ds); acc+=tr*(1.-e)*li; tr*=e; if(tr<.01) break;
        }
        // Beyond the map: one layer of evening air, the colour of the sky low in that direction.
        if(dist>130.||sky){
          float far=(sky?900.:dist)-130.; vec3 hd=normalize(vec3(dir.x,max(dir.y,.0)*.35+.015,dir.z)); vec3 hc=skyBase(hd);
          float hf=exp(-max(uCam.y+dir.y*min(far+130.,600.),0.)/85.); float k=sky?smoothstep(.14,-.02,dir.y)*.55:1.-exp(-far*.0024*(.25+.75*hf));
          acc+=tr*k*hc*.70; tr*=1.-k;
        }
        gl_FragColor=vec4(safe(acc),tr);
      }`,
      { ...cam, ...uniforms(), uSteam: { value: columns } },
      { STEPS: String(steps) },
    );
    this.blur = pass(
      `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv; ${DEPTH}
      float ld(vec2 uv){ return length(worldAt(uv,texture2D(tDepth,uv).x)-uCam); }
      void main(){ float c=ld(vUv); vec4 s=vec4(0.); float w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uDir*float(i); float k=exp(-float(i*i)*.14)*exp(-abs(ld(u)-c)/(c*.10+.2)); s+=texture2D(tIn,u)*k; w+=k; } gl_FragColor=s/w; }`,
      { ...cam, tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
    );
    compile(renderer, [this.march, this.blur]);
  }

  set steps(n: number) {
    if (this.march.defines.STEPS === String(n)) return;
    this.march.defines.STEPS = String(n);
    this.march.needsUpdate = true;
  }

  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /** The fog between the eye and each pixel of a `w` by `h` picture: added light, and in alpha what gets through. */
  draw(camera: THREE.PerspectiveCamera, depth: THREE.Texture, w: number, h: number): THREE.Texture {
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    if (this.rt.width !== hw || this.rt.height !== hh) {
      this.rt.setSize(hw, hh);
      this.rtB.setSize(hw, hh);
    }
    this.inv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    for (const m of [this.march, this.blur]) {
      m.uniforms.tDepth.value = depth;
      (m.uniforms.uCam.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    }
    this.run(this.march, this.rt);
    const b = this.blur.uniforms;
    b.tIn.value = this.rt.texture;
    b.uDir.value.set(2 / w, 0);
    this.run(this.blur, this.rtB);
    b.tIn.value = this.rtB.texture;
    b.uDir.value.set(0, 2 / h);
    this.run(this.blur, this.rt);
    return this.rt.texture;
  }
}
