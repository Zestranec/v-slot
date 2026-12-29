import { FramebufferTexture, LinearFilter, Vector2, Vector3, Vector4, type Camera, type WebGLRenderer } from 'three';

/**
 * Capture the already lit background under the plume, after smoke, before
 * sparks and HUD. All coordinates here are drawing-buffer pixels from the
 * bottom left, including for a cropped camera and adaptive resolution.
 */
export class HeatRefraction {
  readonly image = { value: new FramebufferTexture(1, 1) };
  readonly rect = { value: new Vector4() };
  readonly pixels = { value: 1 };
  private size = new Vector2();
  private start = new Vector2();
  private p = new Vector3();

  capture(renderer: WebGLRenderer, camera: Camera, vertices: Float32Array): void {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size);
    let left = w, right = 0, bottom = h, top = 0;
    for (let i = 0; i < vertices.length; i += 3) {
      this.p.fromArray(vertices, i).project(camera);
      if (!Number.isFinite(this.p.x) || !Number.isFinite(this.p.y)) continue;
      const x = (.5 + .5 * this.p.x) * w, y = (.5 + .5 * this.p.y) * h;
      left = Math.min(left, x); right = Math.max(right, x);
      bottom = Math.min(bottom, y); top = Math.max(top, y);
    }
    const box = this.rect.value;
    // Allow room for refracted samples, and grow in blocks rather than
    // reallocating a texture every time the dragon changes direction.
    const extent = (span: number, prev: number, limit: number) =>
      Math.min(limit, Math.max(prev, 256, Math.ceil((span + 48) / 256) * 256));
    const width = extent(right - left, box.z, w), height = extent(top - bottom, box.w, h);
    if (box.z !== width || box.w !== height) {
      this.image.value.dispose();
      const texture = new FramebufferTexture(width, height);
      texture.magFilter = texture.minFilter = LinearFilter;
      this.image.value = texture;
    }
    const x = Math.max(0, Math.min(w - width, Math.floor(left - 24)));
    const y = Math.max(0, Math.min(h - height, Math.floor(bottom - 24)));
    box.set(x, y, width, height);
    this.pixels.value = Math.min(5, w * camera.projectionMatrix.elements[0] / (2 * camera.position.z));
    renderer.copyFramebufferToTexture(this.image.value, this.start.set(x, y));
  }
}
