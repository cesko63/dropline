import * as THREE from 'three';
import { ZONE_CONTESTED, ZONE_EMPTY, type MapZone, type MatchState } from '@dropline/shared';
import { ALLY_ZONE, ENEMY_ZONE } from './mechAvatar';

/** Both teams in the zone: amber, and it pulses. Nobody in it: plain white. */
export const CONTESTED_ZONE = '#ffc23a';
export const EMPTY_ZONE = '#e9eef5';
const WHITE = new THREE.Color('#ffffff');

/** The colour of the zone for a player on `team`: theirs, the enemy's, contested or empty. */
export function zoneColor(holder: number, team: number): string {
  if (holder === ZONE_EMPTY) return EMPTY_ZONE;
  if (holder === ZONE_CONTESTED) return CONTESTED_ZONE;
  return holder === team ? ALLY_ZONE : ENEMY_ZONE;
}

/** Bright at the floor, gone at the top: the wall's light, as a texture up its height. */
function fadeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#000');
  grad.addColorStop(0.75, '#555');
  grad.addColorStop(1, '#fff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Hold the zone in the world: a ring on its floor, a faint disc inside it and
 * a wall of light round its edge that fades upward, all in the colour of who
 * holds it. Drawn for the zone in play only; nothing in a skirmish.
 */
export class ZoneView {
  readonly root = new THREE.Group();
  private readonly color = new THREE.Color();
  private readonly fade = fadeTexture();
  private readonly ringMat = this.material(0.9, false);
  private readonly fillMat = this.material(0.08, false);
  private readonly wallMat = this.material(0.5, true);
  private readonly ring = new THREE.Mesh(new THREE.BufferGeometry(), this.ringMat);
  private readonly fill = new THREE.Mesh(new THREE.BufferGeometry(), this.fillMat);
  private readonly wall = new THREE.Mesh(new THREE.BufferGeometry(), this.wallMat);
  /** The zone the meshes are built for. */
  private built: MapZone | null = null;

  constructor() {
    this.wallMat.map = this.fade;
    this.ring.rotation.x = this.fill.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.07;
    this.fill.position.y = 0.06;
    this.root.add(this.ring, this.fill, this.wall);
    this.root.visible = false;
  }

  private material(opacity: number, additive: boolean): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
  }

  private build(z: MapZone): void {
    this.built = z;
    for (const mesh of [this.ring, this.fill, this.wall]) mesh.geometry.dispose();
    this.ring.geometry = new THREE.RingGeometry(z.radius - 0.35, z.radius, 72);
    this.fill.geometry = new THREE.CircleGeometry(z.radius - 0.35, 72);
    this.wall.geometry = new THREE.CylinderGeometry(z.radius, z.radius, z.height, 72, 1, true);
    this.wall.position.y = z.height / 2;
    this.root.position.set(z.pos[0], z.pos[1], z.pos[2]);
  }

  /** `team` is the local player's; `time` in seconds drives the pulse while contested. */
  update(m: MatchState, team: number, time: number): void {
    const z = m.zone;
    this.root.visible = z !== null;
    if (!z) return;
    const area = z.zones[z.index];
    if (area !== this.built) this.build(area);
    // Whiter than the side's colour, so it reads by brightness too (as the landing zone does).
    this.color.set(zoneColor(z.holder, team)).lerp(WHITE, 0.25);
    const pulse = z.holder === ZONE_CONTESTED ? 0.65 + 0.35 * Math.sin(time * 9) : 1;
    for (const mat of [this.ringMat, this.fillMat, this.wallMat]) mat.color.copy(this.color);
    // An empty zone's white wall is the brightest: kept fainter.
    this.wallMat.opacity = (z.holder === ZONE_EMPTY ? 0.3 : 0.5) * pulse;
    this.ringMat.opacity = 0.9 * pulse;
  }

  dispose(): void {
    for (const mesh of [this.ring, this.fill, this.wall]) mesh.geometry.dispose();
    for (const mat of [this.ringMat, this.fillMat, this.wallMat]) mat.dispose();
    this.fade.dispose();
  }
}
