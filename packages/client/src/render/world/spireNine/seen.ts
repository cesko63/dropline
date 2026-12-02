import type * as THREE from 'three';

/** Answers kept waiting at most; past that the card is far behind and a frame goes unasked. */
const QUEUE = 4;

/**
 * Whether a mesh has lately put any pixel on the screen, asked of the card itself:
 * an occlusion query round its draw. The card answers a frame or two later, so
 * `since` counts answers (about frames) since one said yes. A frame it was not
 * drawn at all (out of view, or `ask` said no) counts as a no.
 */
export class Seen {
  /** Answers since the mesh was last seen; large to begin with, until the first yes. */
  since = 1e9;
  private readonly gl: WebGL2RenderingContext;
  private readonly waiting: WebGLQuery[] = [];
  private live: WebGLQuery | null = null;
  private asked = false;

  constructor(renderer: THREE.WebGLRenderer, mesh: THREE.Mesh, ask: (camera: THREE.Camera) => boolean) {
    const gl = (this.gl = renderer.getContext() as WebGL2RenderingContext);
    mesh.onBeforeRender = (_r, _s, camera) => {
      if (this.live || this.asked || this.waiting.length >= QUEUE || !ask(camera)) return;
      this.live = gl.createQuery();
      if (this.live) gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, this.live);
    };
    mesh.onAfterRender = () => {
      if (!this.live) return;
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      this.waiting.push(this.live);
      this.live = null;
      this.asked = true;
    };
  }

  /** Once a frame, before drawing: take in the answers that have come. */
  update(): void {
    const gl = this.gl;
    if (!this.asked && !this.waiting.length) this.since++;
    this.asked = false;
    while (this.waiting.length && gl.getQueryParameter(this.waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.waiting.shift()!;
      this.since = gl.getQueryParameter(q, gl.QUERY_RESULT) ? 0 : this.since + 1;
      gl.deleteQuery(q);
    }
  }
}
