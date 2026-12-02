import * as THREE from 'three';
import { LAYERS } from './textures';
import { material } from './material';
import { AIR, LIGHT, LIGHT_UNIFORMS, NOISE, SKY, uniforms } from './glsl';

/** The map's materials. They light themselves from the baked light, the sun's fixed shadow and the sky; the scene's own lights do not reach them yet. */

const cells = LAYERS.map((l) => l[0].toFixed(2)).join(',');
const mbare = LAYERS.map((l) => l[1].toFixed(2)).join(',');
const mmask = LAYERS.map((l) => l[2].toFixed(2)).join(',');
const N = LAYERS.length;

/** All solid surfaces: world-mapped textures, grime, rain, machine veins, moss. */
export function surfaceMaterial(ground: boolean): THREE.ShaderMaterial {
  return material({
    defines: ground ? { GROUND: 1 } : { USE_BATCHING: 1 },
    uniforms: uniforms(),
    vertexShader: /* glsl */ `
      attribute vec4 aCol; attribute vec4 aMat;
      varying vec3 vP; varying vec3 vN; varying vec3 vC; flat varying vec4 vM;
      #include <batching_pars_vertex>
      void main(){
        vec4 w=vec4(position,1.); vec3 n=normal;
        #ifdef USE_BATCHING
          mat4 bm=getBatchingMatrix(getIndirectIndex(gl_DrawID)); w=bm*w; float bs=length(bm[0].xyz); n=mat3(bm)*n/bs;
        #endif
        w=modelMatrix*w; vP=w.xyz; vN=mat3(modelMatrix)*n; vC=aCol.rgb*aCol.rgb; vM=aMat; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_UNIFORMS}
      uniform mediump sampler2DArray uTexA; uniform mediump sampler2DArray uTexB; uniform mediump sampler2DArray uTexC;
      uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn; uniform float uWet;
      varying vec3 vP; varying vec3 vN; varying vec3 vC; flat varying vec4 vM;
      const float CELL[${N}]=float[${N}](${cells});
      const float MB[${N}]=float[${N}](${mbare});
      const float MM[${N}]=float[${N}](${mmask});
      ${NOISE}
      ${LIGHT}
      ${AIR}
      // LITE (Low): the same walls, light and signs, with less cut into the surface by hand.
      #ifdef LITE
        #define MOSS_N macro2
        #define RUN_N macro2
        #define SHADOW_TAPS 4
      #else
        #define MOSS_N fbm2(vP.xz*1.1+vP.y*.8+4.,4)
        #define RUN_N fbm2(vec2((vP.x+vP.z)*2.3,vP.y*.22),4)
        #define SHADOW_TAPS 10
      #endif
      void main(){
        if(vP.y<uClip) discard;
        float len=length(vN); vec3 Ng=vN/max(len,1e-4); float edge=sat((.93-len)*4.5);
        int l=int(vM.x+.5); float inv=1./CELL[l]; float weather=vM.z/128.;
        vec3 w=pow(abs(Ng),vec3(8.)); w/=w.x+w.y+w.z;
        vec3 q=vP*inv; vec3 dx=dFdx(q), dy=dFdy(q);
        vec4 A=vec4(0.); vec2 C=vec2(0.); vec3 slope=vec3(0.);
        if(w.x>.04){ vec2 u=q.zy; vec3 ul=vec3(u,float(l)); A+=textureGrad(uTexA,ul,dx.zy,dy.zy)*w.x; C+=textureGrad(uTexC,ul,dx.zy,dy.zy).rg*w.x; vec2 b=textureGrad(uTexB,ul,dx.zy,dy.zy).rg; slope+=w.x*vec3(0.,b.y*2.-1.,b.x*2.-1.); }
        if(w.y>.04){ vec2 u=q.xz; vec3 ul=vec3(u,float(l)); A+=textureGrad(uTexA,ul,dx.xz,dy.xz)*w.y; C+=textureGrad(uTexC,ul,dx.xz,dy.xz).rg*w.y; vec2 b=textureGrad(uTexB,ul,dx.xz,dy.xz).rg; slope+=w.y*vec3(b.x*2.-1.,0.,b.y*2.-1.); }
        if(w.z>.04){ vec2 u=q.xy; vec3 ul=vec3(u,float(l)); A+=textureGrad(uTexA,ul,dx.xy,dy.xy)*w.z; C+=textureGrad(uTexC,ul,dx.xy,dy.xy).rg*w.z; vec2 b=textureGrad(uTexB,ul,dx.xy,dy.xy).rg; slope+=w.z*vec3(b.x*2.-1.,b.y*2.-1.,0.); }
        vec3 tex=A.rgb*A.rgb; float hgt=A.a, ro=C.x, mk=C.y;
        float macro=fbm2(vP.xz*.21+vP.y*.17,4), macro2=vn2(vP.zx*.9+vP.y*1.3);
        tex*=.78+.44*macro;
        vec3 alb=mix(tex,tex*vC,mk); float me=mix(MB[l],MM[l],mk); ro=clamp(ro*vM.y/128.,.05,1.);
        // raw concrete: the boards it was cast against, each day's pour, tie holes, years of rain
        #ifndef LITE
        if(vM.w>.5&&vM.w<1.5){
          bool lie=w.y>max(w.x,w.z); vec2 b=lie?vP.xz:(w.x>w.z?vP.zy:vP.xy); vec2 fw=fwidth(b)+1e-4;
          float lift=floor(b.y/2.4), ly=fract(b.y/2.4)*2.4; float bx=b.x/.2+h11(lift*3.7)*5., bd=floor(bx), bf=fract(bx);
          float nearB=1.-smoothstep(.05,.22,max(fw.x,fw.y)), nearT=1.-smoothstep(.012,.05,max(fw.x,fw.y));
          float tone=h12(vec2(bd,lift*7.)+3.); alb*=mix(1.,.86+.28*tone,nearB); alb*=.90+.20*h11(lift*1.9+floor(b.x/7.2)*5.3);
          float gw=.08+fw.x*7.; float gr=smoothstep(.5-gw,.5,abs(bf-.5))*(.08/gw); alb*=1.-.28*gr*nearB;
          vec3 tg=lie?vec3(1.,0.,0.):(w.x>w.z?vec3(0.,0.,1.):vec3(1.,0.,0.)); slope+=tg*((h12(vec2(bd,lift))-.5)*.22+(bf-.5)*gr*.9)*nearB;
          float pour=1.-smoothstep(.02,.02+max(.02,fw.y),min(ly,2.4-ly)); alb*=1.-.5*pour*(1.-smoothstep(.15,.5,fw.y));
          float col=1.-smoothstep(.016,.016+max(.012,fw.x),abs(fract(b.x/3.6+.5)-.5)*3.6); alb*=1.-.45*col*(1.-smoothstep(.12,.4,fw.x));
          vec2 tq=abs(fract(vec2(b.x/1.8,(b.y+.6)/1.2))-.5)*vec2(1.8,1.2); alb*=1.-.5*nearT*(1.-smoothstep(.024,.04,length(tq)));
          if(!lie){ float st=fbm2(vec2(b.x*1.05,b.y*.045+3.),4), st2=fbm2(vec2(b.x*3.4,b.y*.09),3);
            alb*=1.-.56*smoothstep(.45,.62,st)*(.45+.55*st2); alb=mix(alb,alb*vec3(1.10,1.02,.90)+.012,smoothstep(.55,.72,st2)*.6);
            alb*=1.-.22*exp(-(2.4-ly)*1.6); }
          ro=min(1.,ro+.06);
        }
        #endif

        // worn edges
        float wear=edge*smoothstep(.30,.62,macro2*.6+hgt*.5)*min(weather,1.);
        alb=mix(alb,mix(alb*1.35+.02,vec3(.40,.38,.36),.2),wear*.42);
        // grime: splashed up from the ground, run down from ledges
        float side=1.-abs(Ng.y);
        float run=RUN_N;
        float splash=smoothstep(1.4,0.,vP.y+macro2*.7)*side;
        float grime=weather*(.55*splash+.42*side*smoothstep(.48,.78,run)+.35*smoothstep(.45,.75,macro)*(1.-side));
        alb*=1.-.55*sat(grime); ro=mix(ro,min(1.,ro+.12),sat(grime));
        // soft moss and dust in the south, where things still grow
        float south=smoothstep(-6.,18.,vP.z+(macro-.5)*18.);
        float up=smoothstep(.55,.92,Ng.y);
        vec2 ga=uGiOn>.5?giOpen(giClamp(giUv(vP+Ng*.7))):vec2(1.);
        float moss=south*weather*smoothstep(.60,.72,MOSS_N+.16*(up-.5)+.14*splash)*step(.01,up+splash+.25*step(4.,vP.y))*(l==2||l==8?.12:1.)*(l==3?.5:1.);
        moss*=.55*smoothstep(.35,.8,uGiOn>.5?sat(ga.x*2.):1.); if(l==9||l==5||l==17||l==14) moss*=.15;
        alb=mix(alb,vec3(.085,.125,.030)*(.7+.8*macro2),moss*.65); ro=mix(ro,.95,moss*.7); me*=1.-moss;

        vec3 Nn=normalize(Ng+slope*(l==1||l==0?.6:1.)*(1.-.35*moss));
        // rain: damp everywhere the sky reaches, puddles where the ground dips
        float vis=uGiOn>.5?sat(ga.x/max(ga.y,.02)*1.7):1.;
        float wet=uWet*smoothstep(.05,.40,vis);
        float damp=wet*(.30+.70*up)*(.55+.45*smoothstep(.3,.6,macro));
        alb*=1.-.42*damp*(1.-me); ro=mix(ro,ro*.55,damp*.85);
        float pud=0.;
        vec4 refl=vec4(0.);
        #ifdef GROUND
          float pn=fbm2(vP.xz*.16+3.7,4)*.72+fbm2(vP.xz*.62,3)*.28;
          pud=wet*smoothstep(.500,.560,pn+(.5-hgt)*.14);
          float film=wet*smoothstep(.40,.52,pn+(.5-hgt)*.2)*.6;
          vec2 rp=vP.xz*1.6; float t=uTime*.5;
          vec2 rip=vec2(vn2(rp+vec2(t,t*.7))-.5,vn2(rp+vec2(-t*.8,t)+9.)-.5)*.018;
          Nn=normalize(mix(Nn,vec3(rip.x,1.,rip.y),max(pud,film*.6)));
          alb*=1.-.55*pud; ro=mix(ro,.045,max(pud,film*.75)); me*=1.-pud;
          if(uReflOn>.5&&up>.5&&vP.y<.2){
            vec4 rc=uReflMat*vec4(vP,1.); vec2 ru=rc.xy/rc.w; float dist=length(cameraPosition-vP);
            ru+=Nn.xz*vec2(.16,.22)*mix(.45,1.,pud);
            float lod=ro*5.2; vec3 s=vec3(0.); float st=ro*.085+.0015; float j=ign(gl_FragCoord.xy)-.5;
            for(int i=-2;i<=2;i++) s+=textureLod(uRefl,ru+vec2((h12(gl_FragCoord.xy+float(i))-.5)*ro*.02,(float(i)+j)*st),lod).rgb;
            refl=vec4(s/5.,smoothstep(.75,.35,ro));
          }
        #endif
        // Z.E.R.O's roots: crimson light in the cracks, thicker the further north
        float north=smoothstep(-16.,-64.,vP.z+(macro-.5)*34.)*step(.01,weather)*step(vM.w,.5);
        vec3 glow=vec3(0.);
        if(north>.01){
          vec3 vp=vP*.34; vp+=.6*vec3(vn3(vP*.5),vn3(vP*.5+7.),vn3(vP*.5+13.));
          float rd=1.-abs(2.*fbm3(vp,3)-1.); float vein=smoothstep(.980,.995,rd)*smoothstep(.25,.7,north+vn3(vP*.13)-.45)*smoothstep(.44,.62,vn3(vP*.11+31.));
          float core=smoothstep(.990,.998,rd)*vein;
          float pulse=.55+.45*sin(uTime*1.3-length(vP.xz-vec2(0.,-120.))*.22+vn3(vP*.2)*5.);
          glow+=(vec3(1.5,.05,.08)*vein*.5+vec3(4.2,.42,.30)*core)*pulse*(l==8?.35:1.);
          alb*=1.-.6*smoothstep(.93,.975,rd)*north;
          alb=mix(alb,alb*vec3(.62,.56,.60),north*.6);
        }
        vec3 V=normalize(cameraPosition-vP);
        float sh=shadowAt(vP,Ng,gl_FragCoord.xy,SHADOW_TAPS);
        vec3 c=shade(vP,Ng,Nn,V,alb,ro,me,sh,refl)+glow;
        if(l==14) c+=alb*uSunCol/PI*(max(dot(-Nn,uSun),0.)*.75+.12)*shadowAt(vP,-Ng,gl_FragCoord.xy,4);
        gl_FragColor=vec4(airSolid(safe(c),vP),1.);
      }`,
  });
}

/** Plain glow: vertex colour holds the light, alpha a flicker seed (0 = steady). */
export function glowMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    vertexShader: /* glsl */ `attribute vec4 aGlow; varying vec3 vP; varying vec4 vG; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vG=aGlow; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uClip; varying vec3 vP; varying vec4 vG; ${NOISE} ${AIR}
      void main(){ if(vP.y<uClip) discard; float f=1.; if(vG.a>0.){ float t=uTime*(2.+vG.a*3.)+vG.a*40.; f=.75+.25*step(.12,vn2(vec2(t*2.,vG.a*9.)))*(.8+.2*sin(t*9.)); if(vG.a>.8) f*=step(.18,vn2(vec2(uTime*5.,vG.a*31.))); }
        gl_FragColor=vec4(airSolid(vG.rgb*f,vP),1.); }`,
  });
}

/** Windows with a room behind each one. aWin: width, height (m), seed, share of rooms lit. */
export function windowMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    vertexShader: /* glsl */ `
      attribute vec4 aWin; attribute vec3 aTint; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vW; flat varying vec3 vT;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; vW=aWin; vT=aTint; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_UNIFORMS}
      varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vW; flat varying vec3 vT;
      ${NOISE}
      ${LIGHT}
      ${AIR}
      void main(){
        if(vP.y<uClip) discard;
        vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
        vec3 T=normalize(cross(vec3(0.,1.,0.),N)), Bt=vec3(0.,1.,0.);
        vec2 size=vW.xy; float seed=vW.z;
        // room space: x 0..w, y 0..h, z 0..depth inward
        float depth=3.2+1.5*h11(seed*3.1); vec3 ro=vec3(vUv*size,0.); vec3 rd=vec3(dot(-V,T),dot(-V,Bt),dot(V,N)); rd.z=max(rd.z,.02);
        vec3 lim=vec3(rd.x>0.?size.x:0.,rd.y>0.?size.y:0.,depth); vec3 tt=(lim-ro)/rd; tt=mix(tt,vec3(1e5),lessThan(abs(rd),vec3(1e-4)));
        float t=min(tt.x,min(tt.y,tt.z)); vec3 hp=ro+rd*t;
        float lit=step(h11(seed*7.7+1.),vW.w)*(.55+.6*h11(seed*21.));
        vec3 wall=mix(vec3(.72,.60,.48),vec3(.45,.55,.62),step(.6,h11(seed*1.7))); wall=mix(wall,vT,.45);
        vec3 col=wall; float ao=1.;
        if(t==tt.z){ float pic=step(.5,h11(seed*5.))*step(abs(hp.x-size.x*.5),.45)*step(abs(hp.y-1.6),.32); col=mix(col,vec3(.16,.22,.30)+.4*vec3(h11(seed),h11(seed+2.),h11(seed+4.)),pic);
          float shelf=step(.55,h11(seed*9.))*step(hp.y,1.9)*step(hp.x,size.x*.45); col=mix(col,vec3(.22,.14,.09)*(.6+.8*step(.5,fract(hp.x*5.+floor(hp.y*3.)*.37))),shelf); ao=.75; }
        else if(t==tt.y){ col=rd.y<0.?vec3(.26,.18,.12):vec3(.75); ao=rd.y<0.?.6:.9; }
        else ao=.8;
        vec3 lampC=mix(vec3(1.,.56,.22),vec3(1.,.76,.46),h11(seed*2.3)); lampC=mix(lampC,vT*1.2,step(.80,h11(seed*4.9)));
        vec3 lp=vec3(size.x*(.3+.4*h11(seed*12.)),size.y+.25-.5*h11(seed*14.),depth*(.35+.3*h11(seed*16.))); float ld=length(hp-lp);
        float lf=1.9/(1.+ld*ld*1.1); vec3 inside=col*ao*(lampC*lit*(.55+.7*h11(seed*8.))*(lf+.10)+vec3(.016,.022,.034));
        float tl=dot(lp-ro,rd); float dl=length(ro+rd*max(tl,0.)-lp); inside+=lampC*lit*(smoothstep(.16,.10,dl)*2.2*step(tl,t)+.10/(.06+dl*dl*6.)*.22);
        // a standing plane in the room: plants, people, furniture as silhouettes
        float zp=.9+1.2*h11(seed*6.); float tp=zp/rd.z; if(tp<t){ vec3 pp=ro+rd*tp; float f=step(pp.y,.75+.35*vn2(vec2(pp.x*3.+seed*9.,seed)))*step(.35,vn2(vec2(pp.x*1.1+seed*17.,3.))); inside=mix(inside,inside*.16,f); }
        // curtains and blinds
        float cu=h11(seed*11.); float cw=.12+.33*h11(seed*13.);
        float cloth=cu<.55?max(step(vUv.x,cw),step(1.-cw,vUv.x)):0.; vec3 cc=mix(vec3(.75,.66,.55),vT,.6)*(.65+.35*sin(vUv.x*size.x*34.));
        if(cu>.82){ float drop=1.-h11(seed*15.)*.8; cloth=step(drop,vUv.y)*step(.35,fract(vUv.y*size.y*14.)); }
        inside=mix(inside,cc*(lampC*lit*.30*(.5+.5*smoothstep(0.,1.,vUv.y))+.015),cloth*.92);
        // frame
        vec2 m=min(vUv,1.-vUv)*size; float fr=1.-step(.07,min(m.x,m.y)); float mu=step(abs(vUv.x-.5)*size.x,.035)*step(1.3,size.x); fr=max(fr,mu);
        // glass: sky reflection over the room
        vec3 wob=N+.012*vec3(vn3(vP*1.5)-.5,vn3(vP*1.5+5.)-.5,vn3(vP*1.5+9.)-.5); vec3 R=reflect(-V,normalize(wob));
        float nv=clamp(dot(N,V),.02,1.); float F=.05+.95*pow(1.-nv,5.);
        vec3 irr,rad; float vis; gi(vP+N*.7,N,R,irr,rad,vis);
        vec3 env=mix(rad,textureLod(uEnv,R,.6).rgb,smoothstep(.1,.5,vis)*smoothstep(-.1,.1,R.y));
        float sh=shadowAt(vP,N,gl_FragCoord.xy,4);
        vec3 c=inside*(1.-F)+env*F*1.15+min(sunSpec(N,V,vec3(.05),.09),vec3(20.))*uSunCol*max(dot(N,uSun),0.)*sh*.5;
        vec3 fc=shade(vP,N,N,V,vec3(.035,.036,.04),.45,.2,sh,vec4(0.));
        gl_FragColor=vec4(airSolid(safe(mix(c,fc,fr)),vP),1.);
      }`,
  });
}

/** Painted or printed pictures from the sign atlas: lit by the world, or glowing. */
export function signMaterial(kind: 'decal' | 'neon'): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `attribute vec4 aSign; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vS; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; vS=aSign; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: kind === 'neon'
      ? /* glsl */ `
        uniform sampler2D uAtlas; uniform float uTime; uniform float uClip; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vS; ${NOISE} ${AIR}
        void main(){ if(vP.y<uClip) discard; vec4 t=texture2D(uAtlas,vUv); float s=vS.w; float f=1.; if(s>0.) f=.82+.18*sin(uTime*37.+s*50.)*step(.6,vn2(vec2(uTime*1.7,s*20.))); if(s>.7) f*=mix(.15,1.,step(.22,vn2(vec2(uTime*6.,s*9.))));
          vec3 c=t.rgb*t.rgb*vS.rgb*f; if(t.a<.02) discard; gl_FragColor=vec4(airOver(c,vP),t.a); }`
      : /* glsl */ `
        ${LIGHT_UNIFORMS}
        uniform sampler2D uAtlas; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vS;
        ${NOISE}
        ${LIGHT}
        ${AIR}
        void main(){ if(vP.y<uClip) discard; vec4 t=texture2D(uAtlas,vUv); float wear=smoothstep(.36,.56,fbm2(vec2(vP.x+vP.z,vP.y)*2.1+vP.xz,4)*.62+fbm2(vec2(vP.x-vP.z,vP.y*1.3)*11.+vP.zx*3.,3)*.42+vS.w*.30); float a=t.a*wear; if(a<.02) discard;
          vec3 N=normalize(vN),V=normalize(cameraPosition-vP); if(dot(N,V)<0.) N=-N; vec3 c=shade(vP,N,N,V,t.rgb*t.rgb*vS.rgb,.6,0.,shadowAt(vP,N,gl_FragCoord.xy,6),vec4(0.)); gl_FragColor=vec4(airShaded(safe(c),vP),a); }`,
  });
}

/** Screens and holograms: moving pictures made in the shader. aHolo: colour, kind + seed. */
export function holoMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 aHolo; attribute vec2 aDim; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vH; flat varying vec2 vD; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; vH=aHolo; vD=aDim; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uClip; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vH; flat varying vec2 vD; ${NOISE} ${AIR}
      void main(){
        if(vP.y<uClip) discard;
        float kind=floor(vH.w), seed=fract(vH.w); vec2 u=vUv; vec2 p=(u-.5)*vD/min(vD.x,vD.y); float t=uTime+seed*50.;
        float gl=step(.93,vn2(vec2(t*3.,seed*9.))); u.x+=gl*(vn2(vec2(floor(u.y*24.),t*20.))-.5)*.08;
        float v=0.; vec3 c2=vH.rgb.brg;
        if(kind<.5){ float r=length(p); float a=atan(p.y,p.x); v=smoothstep(.03,.0,abs(r-.36))+smoothstep(.018,.0,abs(r-.30))*step(.35,fract(a*3.+t*.3))+smoothstep(.02,.0,abs(r-.24))*step(.6,fract(a*1.6-t*.5)); v+=.25*smoothstep(.36,.0,r)*(.6+.4*sin(r*40.-t*3.)); }
        else if(kind<1.5){ float w=0.; for(int i=0;i<5;i++){ float f=float(i); w+=smoothstep(.05,.0,abs(p.y+.12*sin(p.x*(2.+f)+t*(.6+f*.2)+f)+.08*f-.16)); } v=w*.8+.12; }
        else if(kind<2.5){ vec2 g=floor(u*vec2(10.,26.)+vec2(0.,t*1.6)); v=step(.48,h12(g+seed*9.))*step(.2,fract(u.y*26.+t*1.6))*.9+.06; }
        else { vec2 q=p*mat2(cos(t*.2),-sin(t*.2),sin(t*.2),cos(t*.2)); float s=abs(q.x)+abs(q.y); v=smoothstep(.03,.0,abs(s-.38))+smoothstep(.02,.0,abs(s-.26))+.3*smoothstep(.2,.0,s); }
        vec3 c=mix(vH.rgb,c2,.25*sin(u.y*5.+t*.4)+.15)*v;
        float scan=.72+.28*sin(vUv.y*vD.y*90.-t*5.); vec2 e=smoothstep(vec2(0.),vec2(.05),vUv)*smoothstep(vec2(0.),vec2(.05),1.-vUv);
        float body=.07*(.6+.4*vn2(vUv*8.+t));
        gl_FragColor=vec4((c*1.0+vH.rgb*body)*scan*e.x*e.y*(1.-.5*gl)*airAt(vP).a,1.);
      }`,
  });
}

/** Clear glass sheets: reflection plus a thin tint. */
export function glassMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `attribute vec4 aGlass; varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vG; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; vG=aGlass; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_UNIFORMS}
      varying vec3 vP; varying vec3 vN; varying vec2 vUv; flat varying vec4 vG;
      ${NOISE}
      ${LIGHT}
      ${AIR}
      void main(){
        if(vP.y<uClip) discard;
        vec3 N=normalize(vN),V=normalize(cameraPosition-vP); if(dot(N,V)<0.) N=-N;
        vec2 cell=floor(vec2(vP.x+vP.z,vP.y)/vec2(2.2,2.25)); vec2 tl=(h22(cell)-.5)*.035; vec3 T=normalize(cross(vec3(0.,1.,0.),N));
        N=normalize(N+T*tl.x+vec3(0.,tl.y,0.));
        float dirt=fbm2(vec2(vP.x+vP.z,vP.y*.6)*.8,4); float nv=clamp(dot(N,V),.02,1.); float F=.16+.84*pow(1.-nv,5.);
        vec3 R=reflect(-V,N); vec3 irr,rad; float vis; gi(vP+N*.7,N,R,irr,rad,vis);
        vec3 env=mix(rad,textureLod(uEnv,R,.3).rgb,smoothstep(-.15,.1,R.y));
        float sh=shadowAt(vP,N,gl_FragCoord.xy,4);
        vec3 c=env*F*1.25+min(sunSpec(N,V,vec3(.06),.08),vec3(30.))*uSunCol*max(dot(N,uSun),0.)*sh+irr*vec3(.30,.29,.27)*smoothstep(.5,.8,dirt)*.25+vG.rgb*.20*irr;
        float a=sat(F*1.1+vG.a+.16*smoothstep(.5,.8,dirt));
        gl_FragColor=vec4(airOver(safe(c),vP),a);
      }`,
  });
}

/** Leaves: bent cards lit through, swaying. aLeaf: rgb, phase. */
export function leafMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aLeaf; uniform float uTime; varying vec3 vP; varying vec3 vN; varying vec3 vC;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); float t=uTime*1.2+aLeaf.a*6.28+w.x*.4+w.z*.3; float k=uv.y; w.xyz+=vec3(sin(t),.4*sin(t*1.7),cos(t*.9))*.035*k+vec3(sin(uTime*.6+w.x*.15),0.,cos(uTime*.5+w.z*.15))*.02; vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vC=aLeaf.rgb*aLeaf.rgb; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_UNIFORMS}
      varying vec3 vP; varying vec3 vN; varying vec3 vC;
      ${NOISE}
      ${LIGHT}
      ${AIR}
      void main(){
        if(vP.y<uClip) discard;
        vec3 N=normalize(vN),V=normalize(cameraPosition-vP); if(dot(N,V)<0.) N=-N;
        float sh=shadowAt(vP,N,gl_FragCoord.xy,5); vec3 irr,rad; float vis; gi(vP+vec3(0.,.3,0.),normalize(N+vec3(0.,.8,0.)),N,irr,rad,vis);
        float nl=max(dot(N,uSun),0.), bl=max(dot(-N,uSun),0.); float tr=pow(max(dot(-V,uSun),0.),3.);
        vec3 c=vC/PI*uSunCol*sh*(nl*.9+.15)+vC*vec3(1.05,1.15,.7)/PI*uSunCol*sh*(bl*.7+tr*.6)+vC*irr*1.05;
        float s=pow(max(dot(reflect(-uSun,N),V),0.),20.); c+=s*sh*.35*uSunCol*.1;
        gl_FragColor=vec4(airSolid(safe(c),vP),1.);
      }`,
  });
}

/** Far buildings: one box each, windows drawn by the shader. aTow: height, seed, lit share, side (1 south, -1 north). */
export function towerMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    vertexShader: /* glsl */ `attribute vec4 aTow; varying vec3 vP; varying vec3 vN; flat varying vec4 vT; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vT=aTow; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      ${LIGHT_UNIFORMS}
      varying vec3 vP; varying vec3 vN; flat varying vec4 vT;
      ${NOISE}
      ${SKY}
      ${AIR}
      void main(){
        if(vP.y<uClip) discard;
        vec3 N=normalize(vN),V=normalize(cameraPosition-vP); float seed=vT.y;
        vec2 u=abs(N.x)>abs(N.z)?vec2(vP.z,vP.y):vec2(vP.x,vP.y); u+=seed*37.;
        float style=floor(h11(seed*5.)*3.); vec2 cell=style<.5?vec2(2.6,3.4):style<1.5?vec2(1.6,3.6):vec2(4.4,3.2);
        vec2 g=u/cell, id=floor(g), f=fract(g); float roof=step(.7,N.y);
        vec2 aa=fwidth(g)+1e-4; float far=smoothstep(.25,.75,max(aa.x,aa.y));
        float win=smoothstep(.12-aa.x,.12+aa.x,f.x)*smoothstep(.12-aa.x,.12+aa.x,1.-f.x)*smoothstep(.24-aa.y,.24+aa.y,f.y)*smoothstep(.10-aa.y,.10+aa.y,1.-f.y); win=mix(win,.45,far)*(1.-roof);
        float rnd=h12(id+seed*91.), flr=h12(vec2(id.y,seed*7.)); float litp=vT.z*(.4+1.2*flr); float lit=mix(step(rnd,litp),litp*.8,far);
        vec3 wc=mix(vec3(1.,.60,.26),vec3(.55,.85,1.),step(.72,h12(id*1.7+seed))); wc=mix(wc,vec3(1.,.28,.62),step(.93,h12(id*2.3+seed)));
        wc=mix(wc,vec3(1.,.07,.08),step(vT.w,0.));
        vec3 base=mix(vec3(.10,.11,.14),vec3(.20,.15,.14),h11(seed*3.)); base=mix(base,vec3(.028,.028,.034),step(vT.w,0.)*.8); base*=.7+.5*fbm2(u*.06,3);
        float nl=max(dot(N,uSun),0.);
        vec3 amb=mix(vec3(.10,.09,.13),vec3(.20,.24,.42),N.y*.5+.5)+vec3(.45,.20,.10)*max(dot(N,normalize(vec3(uSun.x,0.,uSun.z))),0.)*.5+vec3(.4,.03,.06)*max(-N.z,0.)*.5;
        float selfSh=smoothstep(0.,60.,vP.y)*.6+.4;
        vec3 c=base*(uSunCol/PI*nl*selfSh+amb);
        vec3 R=reflect(-V,N); float Fr=.06+.94*pow(1.-clamp(dot(N,V),.02,1.),5.); R.y=abs(R.y);
        vec3 gl=mix(vec3(.02,.025,.035),wc*wc*(.35+1.5*h12(id*3.1+seed)),lit)+textureLod(uEnv,R,1.).rgb*Fr+textureLod(uEnv,R,2.).rgb*.10;
        float pil=smoothstep(.9-aa.x*.2,.94,abs(fract(u.x/(cell.x*3.))*2.-1.)); c=mix(c,c*.62,pil*(1.-far)); win*=1.-pil*(1.-far);
        float belt=step(.955,fract(u.y/(cell.y*7.))); c=mix(c,c*1.5+wc*.02,belt*(1.-roof)); win*=1.-belt;
        float mul=step(.46,abs(fract(f.x*2.)-.5)); gl*=mix(1.,.45,mul*(1.-far)); gl*=.55+.45*smoothstep(.2,.9,f.y+rnd*.3);
        c=mix(c,gl,win);
        gl_FragColor=vec4(airSolid(safe(c),vP),1.);
      }`,
  });
}

/** Soft additive cones: lamps, searchlights. uv.y = along, aCone: colour, strength. */
export function coneMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 aCone; varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; vC=aCone; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uClip; varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vC; ${NOISE} ${AIR}
      void main(){ if(vP.y<uClip) discard; vec3 V=normalize(cameraPosition-vP); float e=pow(sat(abs(dot(normalize(vN),V))),2.2); float a=pow(sat(1.-vUv.y),1.6)*e; a*=.7+.5*vn3(vP*.8+vec3(0.,-uTime*.2,uTime*.1)); a*=smoothstep(.5,4.,length(cameraPosition-vP)); gl_FragColor=vec4(vC.rgb*vC.a*a*airAt(vP).a,1.); }`,
  });
}

/** Drifting points: embers, dust, sparks. aPt: size, speed, phase, kind. */
export function pointMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms({ uPx: { value: 900 } }),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aPt; attribute vec3 aTint; uniform float uTime; uniform float uPx; varying vec4 vC; varying vec3 vP; ${NOISE}
      void main(){
        vec3 p=position; float t=uTime*aPt.y+aPt.z*100.; float k=aPt.w;
        if(k<.5){ p+=vec3(sin(t*.31+aPt.z*9.),sin(t*.23+aPt.z*5.),cos(t*.27))*vec3(2.5,1.,2.5); }
        else { float life=fract(t*.05+aPt.z); p.y+=life*16.; p+=vec3(sin(t*.7+aPt.z*20.),0.,cos(t*.5+aPt.z*30.))*(1.+life*3.); p.z+=life*5.; }
        vP=p; vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float s=aPt.x*uPx/max(-mv.z,.5); gl_PointSize=clamp(s,1.2,26.);
        float tw=.6+.4*sin(t*3.+aPt.z*60.); float life2=k<.5?1.:sin(fract(t*.05+aPt.z)*3.1416);
        vC=vec4(aTint*tw*life2*min(1.,s/1.6)*smoothstep(.4,1.6,-mv.z),1.); }`,
    fragmentShader: /* glsl */ `varying vec4 vC; varying vec3 vP; ${AIR} void main(){ vec2 q=gl_PointCoord-.5; float d=1.-smoothstep(.0,.5,length(q)); gl_FragColor=vec4(vC.rgb*d*d*airAt(vP).a,1.); }`,
  });
}

/** Smoke columns and steam: billboards with rolling noise. aPuff: size xy, seed, kind (0 smoke, 1 steam, 2 crimson smoke,
 * 3 crimson steam). Steam stands where pilots fight, so it is thin enough to see one through. */
export function smokeMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 aPuff; varying vec2 vUv; varying vec3 vP; flat varying vec4 vF;
      void main(){ vec3 c=position; vec3 f=cameraPosition-c; f.y=0.; f=normalize(f); vec3 r=normalize(cross(vec3(0.,1.,0.),f)); vec3 w=c+r*(uv.x-.5)*aPuff.x+vec3(0.,uv.y*aPuff.y,0.); vP=w; vUv=uv; vF=aPuff; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uClip; uniform vec3 uSun; uniform vec3 uSunCol; varying vec2 vUv; varying vec3 vP; flat varying vec4 vF; ${NOISE} ${AIR}
      #define STEAM (abs(vF.w-1.)<.5||vF.w>2.5)
      float dens(vec2 u){ float s=vF.z*40.; float sp=STEAM?.35:.045; vec2 q=vec2((u.x-.5)*2.2,u.y*3.4-uTime*sp*3.); q.x+=(fbm2(vec2(u.y*2.-uTime*sp,s),3)-.5)*1.2*u.y; float n=fbm2(q*1.7+s,5); float wd=mix(.16,.62,pow(u.y,.7)); float e=smoothstep(wd,wd*.15,abs(u.x-.5+.16*(fbm2(vec2(u.y*1.4-uTime*sp*.5,s+3.),3)-.5)*u.y*2.)); return sat(e*(n*1.7-.42))*smoothstep(0.,.06,u.y)*smoothstep(1.,.55,u.y); }
      void main(){ if(vP.y<uClip) discard; float d=dens(vUv); if(d<.004) discard; float d2=dens(vUv+vec2(-.035,.05)); float l=sat(.5+(d-d2)*2.2);
        vec3 c=vF.w<.5?mix(vec3(.05,.045,.06),vec3(.70,.34,.19),l*.75):vF.w<1.5?mix(vec3(.30,.27,.30),vec3(1.5,1.0,.7),l):mix(vec3(.03,.016,.022),vec3(.75,.10,.12),l*.6);
        c+=!STEAM?vec3(2.2,.55,.12)*smoothstep(.16,.0,vUv.y)*d*1.2:vec3(0.);
        float a=sat(d*(STEAM?.30:1.25)); vec4 air=airAt(vP); gl_FragColor=vec4((c*air.a+air.rgb)*a,a); }`,
  });
}

/** The sky dome: clouds, the wound over the harvester, the moon and the orbital ring. */
export function skyMaterial(): THREE.ShaderMaterial {
  return material({
    uniforms: uniforms(),
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vD;
      ${NOISE}
      ${SKY}
      float cloud(vec2 p, int o){ vec2 q=p+.55*vec2(fbm2(p*.7+3.1,3),fbm2(p*.7+8.3,3)); return fbm2(q,o); }
      vec2 twist(vec2 p, vec2 c, out float eye){ vec2 d=p-c; float r=length(d); eye=exp(-r*r*.30); float a=2.6*exp(-r*.33)+uTime*.012*exp(-r*.4); float s=sin(a),k=cos(a); return c+mat2(k,-s,s,k)*d; }
      void main(){
        vec3 d=normalize(vD); vec3 c=skyBase(d); float h=d.y;
        if(h>.02){
          // stars come out overhead
          vec3 sp=d*220.; vec3 si=floor(sp); float sr=h13(si); float st=step(.9965,sr)*smoothstep(.5,.05,length(fract(sp)-.5)); c+=st*vec3(.8,.9,1.)*smoothstep(.22,.7,h)*(.5+.5*sin(uTime*2.+sr*900.));
          // the moon, low in the east
          vec3 md=normalize(vec3(.62,.34,.40)); float ma=dot(d,md); float mr=.0052; if(ma>1.-mr*3.){ vec3 mx=normalize(cross(md,vec3(0.,1.,0.))),my=cross(mx,md); vec2 mp=vec2(dot(d,mx),dot(d,my))/sqrt(2.*mr); float rr=dot(mp,mp); if(rr<1.){ vec3 mn=vec3(mp,sqrt(1.-rr)); float ml=sat(dot(mn,normalize(vec3(-.75,.2,.55)))); float cr=fbm2(mp*3.2+2.,5); vec3 mc=vec3(.86,.80,.84)*(.55+.6*cr)*ml*.75; float e=smoothstep(1.,.965,rr); c=mix(c,mc+c*.45,e*.85); } } c+=vec3(.25,.22,.30)*pow(max(ma,0.),90.)*.35;
          // the orbital ring, a broken arc with lights still on it
          vec3 rn=normalize(vec3(.30,.42,.86)); float rd=dot(d,rn)-.18; float al=atan(d.y,d.x); float rw=.0022; float seg=step(.16,fract(al*9.))*step(.10,vn2(vec2(al*3.,2.))); float rg=smoothstep(rw,rw*.4,abs(rd))*seg; c=mix(c,c*.6+vec3(.55,.40,.36),rg*.75*smoothstep(.04,.25,h)); c+=vec3(1.,.8,.5)*smoothstep(rw,0.,abs(rd))*step(.9,fract(al*70.))*seg*.8*smoothstep(.04,.2,h);
        }
        if(h>.0){
          vec2 p=d.xz/(h+.16)*1.05; float eye; vec2 vc=vec2(.15,-2.35); p=twist(p,vc,eye); vec2 wind=vec2(uTime*.006,uTime*.002);
          vec2 sd=normalize(uSun.xz)*.22;
          // high thin sheets
          float hi=smoothstep(.50,.86,cloud(p*vec2(.55,1.4)*1.1+wind*2.+40.,5));
          float az=.5+.5*dot(normalize(d.xz),normalize(uSun.xz));
          float nw=pow(max(-normalize(d.xz).y,0.),4.)*smoothstep(1.,.0,h);
          vec3 hiC=mix(vec3(.34,.30,.42),vec3(2.4,1.25,.62),az*az*az); c=mix(c,hiC,hi*.50*smoothstep(.0,.2,h)*(1.-nw));
          // heavy banks
          float n=cloud(p*1.15+wind,6); float cov=.505-.14*eye-.05*smoothstep(.45,.1,h); float den=smoothstep(cov,cov+.20,n);
          float n2=cloud(p*1.15+wind+sd,5); float n3=cloud(p*1.15+wind+sd*2.2,4);
          float lit=sat(.5+(n-n2)*2.6+(n-n3)*1.4); float edge=smoothstep(.75,.15,den);
          vec3 dark=mix(vec3(.055,.11,.23),vec3(.32,.21,.27),az); vec3 bright=mix(vec3(.70,.42,.42),vec3(3.8,1.95,.82),pow(az,1.5));
          vec3 cc=mix(dark,bright,lit*lit*(.35+.65*edge)); cc+=bright*edge*.18*az*(1.-nw);
          // lit from below by the harvester
          cc=mix(cc,mix(vec3(.020,.008,.020),vec3(.80,.085,.060),lit*lit*(.35+.65*smoothstep(.7,.0,h))),nw*.95);
          float flash=pow(sat(vn2(vec2(uTime*1.7,4.))-.62)*2.6,3.)+.18; cc+=vec3(1.1,.085,.075)*eye*(.08+.8*lit*lit)*den*(.45+flash);
          c=mix(c,cc,den*.93*smoothstep(.0,.10,h));
          c+=vec3(1.7,.20,.12)*exp(-dot(p-vc,p-vc)*3.)*(.5+.5*flash);
        }
        gl_FragColor=vec4(safe(c),1.);
      }`,
  });
}
