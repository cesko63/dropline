import * as THREE from 'three';

/**
 * The map's shaders, with nothing three.js adds by itself: those lines differ with
 * the lights, shadows and fog of the scene a thing is drawn in, and every
 * difference is the same slow shader compiled once more.
 */

const BOTH = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp samplerCube; precision highp sampler2DShadow; precision highp sampler2DArray;
#define texture2D texture
#define textureCube texture
uniform mat4 viewMatrix; uniform vec3 cameraPosition;
`;
const VERT = `#extension GL_ANGLE_multi_draw : enable
${BOTH}
#define attribute in
#define varying out
uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
in vec3 position; in vec3 normal; in vec2 uv;
`;
const FRAG = `${BOTH}
#define varying in
layout(location = 0) out highp vec4 outColor;
#define gl_FragColor outColor
`;

export function material(p: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  return new THREE.RawShaderMaterial({ ...p, glslVersion: THREE.GLSL3, vertexShader: VERT + p.vertexShader, fragmentShader: FRAG + p.fragmentShader });
}

/** Have the card start on them all at once, before the first is needed: it works on several at a time. */
export function compile(renderer: THREE.WebGLRenderer, list: THREE.Material[]): void {
  // Asked for first: shaders of batches (batch.ts) compiled without it number all their copies 0.
  renderer.extensions.has('WEBGL_multi_draw');
  const scene = new THREE.Scene(), shape = new THREE.BufferGeometry();
  for (const m of list) scene.add(new THREE.Mesh(shape, m));
  renderer.compile(scene, new THREE.Camera());
}
