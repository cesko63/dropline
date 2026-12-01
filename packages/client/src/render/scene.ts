import * as THREE from 'three';
import type { MapEnv } from '@dropline/shared';

/** Sky and light of maps that bring none of their own (the test map). */
const DEFAULT_ENV: MapEnv = {
  skyTop: '#081526',
  skyMid: '#2a4f73',
  skyHorizon: '#f2a66d',
  fog: '#8f8589',
  fogDensity: 0.0055,
  sunColor: '#ffd9b0',
  sunIntensity: 3.2,
  sunDir: [70, 78, 60],
  hemiSky: '#a9c8ee',
  hemiGround: '#5a4a40',
  hemiIntensity: 2.4,
};

/** `antialias` smooths edges drawn straight to the screen; the high-range pipeline does its own. */
export function createRenderer(canvas: HTMLCanvasElement, antialias = true): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.autoClear = false;
  return renderer;
}

export interface Environment {
  sky: THREE.Object3D;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Keeps the shadow area and sky centred on the player. */
  follow(x: number, y: number, z: number): void;
  /** The shadow is of what moves only, this far round the player (and at their height): the map has its own. */
  moving(reach: number): void;
}

/** `skyGain` brightens the sky dome, for a picture drawn in high range. */
export function createEnvironment(scene: THREE.Scene, mapEnv?: MapEnv, skyGain = 1): Environment {
  const env = mapEnv ?? DEFAULT_ENV;
  scene.fog = new THREE.FogExp2(new THREE.Color(env.fog), env.fogDensity);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(env.skyTop) },
        mid: { value: new THREE.Color(env.skyMid) },
        horizon: { value: new THREE.Color(env.skyHorizon) },
        sunTint: { value: new THREE.Color(env.sunColor) },
        sunDir: { value: new THREE.Vector3() },
        gain: { value: skyGain },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top;
        uniform vec3 mid;
        uniform vec3 horizon;
        uniform vec3 sunDir;
        uniform vec3 sunTint;
        uniform float gain;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.28, h));
          col = mix(col, top, smoothstep(0.2, 0.85, h));
          float s = max(dot(d, sunDir), 0.0);
          col += sunTint * (pow(s, 6.0) * 0.35 + pow(s, 400.0) * 3.0);
          gl_FragColor = vec4(col * gain, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(env.hemiSky, env.hemiGround, env.hemiIntensity);
  scene.add(hemi);

  // The sun sits 120 m out along its direction, so the shadow camera's depth range fits.
  const sunOffset = new THREE.Vector3(env.sunDir[0], env.sunDir[1], env.sunDir[2]).normalize().multiplyScalar(120);
  const sun = new THREE.DirectionalLight(env.sunColor, env.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -55;
  cam.right = cam.top = 55;
  cam.near = 1;
  cam.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  (sky.material as THREE.ShaderMaterial).uniforms.sunDir.value.copy(sunOffset).normalize();

  let level = false;
  return {
    sky,
    sun,
    hemi,
    moving(reach) {
      level = true;
      cam.left = cam.bottom = -reach;
      cam.right = cam.top = reach;
      cam.far = 120 + reach * 2;
      cam.updateProjectionMatrix();
    },
    follow(x, y, z) {
      // Snap to whole meters so shadow edges do not shimmer while moving.
      const sx = Math.round(x);
      const sz = Math.round(z);
      const sy = level ? Math.round(y) : 0;
      sun.target.position.set(sx, sy, sz);
      sun.position.set(sx + sunOffset.x, sy + sunOffset.y, sz + sunOffset.z);
      sky.position.set(x, y, z);
    },
  };
}
