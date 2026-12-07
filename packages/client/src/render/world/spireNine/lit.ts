import * as THREE from 'three';
import { PARTICLE } from '../../fx/particles';
import { MOVER_AIR, moves } from '../world';
import { AIR_PLAIN, G, LIGHT, LIGHT_UNIFORMS, NOISE } from './glsl';

/**
 * The game's own things (pilots, mechs, the arm, effects) in the map's light.
 * three.js' materials keep their colours, roughness and wear; what falls on them
 * comes from the baked light, the sun's shadows, the sky and the moving lamps,
 * as it does on the walls.
 */

/** Where a point of the thing is in the world. The first-person scene has a world of its own: there the eye's place and turn are put in. */
const PLACE = 'uniform mat4 uEyeMat; varying vec3 vAirP;\n';
const PI = '#define PI 3.14159265\n';
const VERT = 'vAirP = ( uEyeMat * mvPosition ).xyz;';

/** What a lit material may use from glsl.ts. (three.js has its own PI.) */
const LIT = `${LIGHT_UNIFORMS} ${NOISE.replace(/#define PI .*\n/, '')} ${LIGHT} ${AIR_PLAIN}`;

const STANDARD = /* glsl */ `
  vec3 litV = normalize( mat3( uEyeMat ) * vViewPosition );
  vec3 litN = normalize( mat3( uEyeMat ) * normal ), litG = normalize( mat3( uEyeMat ) * nonPerturbedNormal );
  vec3 litF0 = mix( vec3( .04 ), diffuseColor.rgb, metalnessFactor );
  reflectedLight.directDiffuse = shade( vAirP, litG, litN, litV, diffuseColor.rgb, clamp( roughnessFactor, .06, 1. ), metalnessFactor, shadowAt( vAirP, litG, gl_FragCoord.xy, 5 ), vec4( 0. ) );
  #ifdef NEAR
    // Never so dark that the player's own hands are lost.
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3( .055, .06, .07 );
  #endif
`;

/** A mark on a surface: flat, so its direction is read off the picture. */
const MARK = /* glsl */ `
  vec3 litN = normalize( cross( dFdx( vAirP ), dFdy( vAirP ) ) ); if ( dot( litN, cameraPosition - vAirP ) < 0. ) litN = - litN;
  vec3 litI, litR; float litO; gi( vAirP + litN * .5, litN, litN, litI, litR, litO );
  outgoingLight *= litI + uSunCol / PI * max( dot( litN, uSun ), 0. ) * shadowAt( vAirP, litN, gl_FragCoord.xy, 4 ) + lampAt( vAirP, litN, litN, vec3( 1. ), vec3( 0. ), 1. );
  #include <opaque_fragment>`;

/** Smoke, dust and blood: lit once per puff, from above and from below. `litColor` and `shadeColor` only scale it. */
const PUFF = /* glsl */ `
  vec3 puffP = ( uEyeMat * modelViewMatrix * vec4( iPos.xyz, 1. ) ).xyz; vec3 puffA, puffB, puffR; float puffO;
  gi( puffP, normalize( uSun + vec3( 0., 1., 0. ) ), uSun, puffA, puffR, puffO ); gi( puffP, vec3( 0., - 1., 0. ), uSun, puffB, puffR, puffO );
  float puffS = 0.; for ( int i = 0; i < 4; i ++ ) puffS += .25 * shadowAt( puffP + vec3( h12( vec2( float( i ), 1. ) ) - .5, h12( vec2( float( i ), 2. ) ) - .5, h12( vec2( float( i ), 3. ) ) - .5 ) * iPos.w * .7, vec3( 0. ), vec2( 0. ), 1 );
  vec3 puffL = lampGlow( puffP );
  vLit = ( puffA + uSunCol * puffS * .13 + puffL ) * litColor; vShade = ( mix( puffA, puffB, .7 ) * .8 + uSunCol * puffS * .02 + puffL * .35 ) * shadeColor;`;

const FOG = 'gl_FragColor.rgb = airOwn( gl_FragColor.rgb, vAirP );';
const FOG_ADD = 'gl_FragColor.rgb = airOwnAdd( gl_FragColor.rgb, vAirP );';
/** On Low, as the pipeline does when it draws in layers: what moves takes less of the air. */
const FOG_MOVER = /* glsl */ `if ( uAirMode > .5 ) { vec4 litA = airPlain( vAirP ); float litT = pow( litA.a, ${MOVER_AIR.toFixed(3)} );
  gl_FragColor.rgb = gl_FragColor.rgb * litT + litA.rgb * ( 1. - litT ) / max( 1. - litA.a, 1e-4 ); }`;

type Patch = (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => void;

const NONE = /#include <(lights_pars_begin|lights_physical_pars_fragment|lights_physical_fragment|lights_fragment_maps|lights_fragment_end|shadowmap_pars_fragment|shadowmap_pars_vertex|shadowmap_vertex|fog_pars_vertex|fog_pars_fragment)>/g;

/** `near`: the first-person scene, which has the eye's own lamps, no fog, and no shadow of moving things. */
function patch(kind: 'standard' | 'mark' | 'flat' | 'puff', add: boolean, fog: boolean, near: boolean, mover: boolean): Patch {
  return (s) => {
    Object.assign(s.uniforms, G as unknown as Record<string, THREE.IUniform>);
    if (near) Object.assign(s.uniforms, { uLampP: G.uNearP, uLampC: G.uNearC, uLampN: G.uNearN, uMoveOn: { value: 0 } });
    const air = near || !fog ? '' : add ? FOG_ADD : mover ? FOG_MOVER : FOG;
    const lit = `${PLACE}${LIT}`, plain = `${PLACE}${AIR_PLAIN}`;
    let v = s.vertexShader, f = s.fragmentShader;
    if (kind === 'puff') {
      v = `${add ? PLACE : `${PI}${lit}`}\n${v.replace(PARTICLE.light, add ? '' : PUFF).replace(PARTICLE.place, VERT)}`;
      f = `${plain}\n${f.replace(PARTICLE.fog, air)}`;
    } else {
      v = v.replace('#include <common>', `#include <common>\n${PLACE}`).replace('#include <fog_vertex>', VERT);
      f = f.replace('#include <common>', `#include <common>\n${kind === 'flat' ? plain : lit}`).replace('#include <fog_fragment>', air);
    }
    if (kind === 'standard') f = f.replace('#include <lights_fragment_begin>', STANDARD);
    if (kind === 'mark') f = f.replace('#include <opaque_fragment>', MARK);
    // Who moves gets more of the light around them than a wall would: they have to be seen in the shade.
    const head = `#define GI_GAIN ${near ? '1.' : '1.7'}\n#define GI_LIFT .3\n${near ? '#define NEAR\n' : ''}`;
    s.vertexShader = head + v.replace(NONE, '');
    s.fragmentShader = head + f.replace(NONE, '');
  };
}

const patches = new Map<string, Patch>();

/** Put a material of the game's own in the map's light. Once, before it is first drawn. */
export function adopt(m: THREE.Material, near: boolean): void {
  const std = m instanceof THREE.MeshStandardMaterial, puff = m.userData.particles === true;
  // The map's own, and other shaders that stand for themselves.
  if (!std && !puff && m instanceof THREE.ShaderMaterial) return;
  const add = m.blending === THREE.AdditiveBlending;
  const fog = (m as THREE.MeshBasicMaterial).fog !== false;
  const kind = std ? 'standard' : puff ? 'puff' : m.userData.mark === true ? 'mark' : 'flat';
  if (kind === 'flat' && (near || !fog)) return;
  const mover = moves(m, near);
  const key = `${kind} ${add} ${fog} ${near} ${mover}`;
  let p = patches.get(key);
  if (!p) patches.set(key, (p = patch(kind, add, fog, near, mover)));
  m.onBeforeCompile = p;
  m.customProgramCacheKey = () => `spire-nine ${key}`;
  m.needsUpdate = true;
}
