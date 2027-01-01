/** The bright arc a blade leaves in the air. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, type Scene, ShaderMaterial, Vector3 } from "three";
import type { Figure } from "./figure";

const LENGTH = 14;
export class Trail {
  private mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private position = new BufferAttribute(new Float32Array(LENGTH * 2 * 3), 3);
  private hilt = Array.from({ length: LENGTH }, () => new Vector3());
  private point = Array.from({ length: LENGTH }, () => new Vector3());
  private strength = 0;
  private a = new Vector3();
  private b = new Vector3();

  constructor(scene: Scene) {
    const g = new BufferGeometry();
    g.setAttribute("position", this.position);
    const u = new Float32Array(LENGTH * 2 * 2);
    const index: number[] = [];
    for (let i = 0; i < LENGTH; i++) {
      u.set([i / (LENGTH - 1), 0, i / (LENGTH - 1), 1], i * 4);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    g.setAttribute("uv", new BufferAttribute(u, 2));
    g.setIndex(index);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { strength: { value: 0 } },
        vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
        // Brightest along the edge, and gone within an eighth of a second.
        fragmentShader: "varying vec2 v; uniform float strength; void main(){ float a = pow(1. - v.x, 1.7) * smoothstep(.1, .95, v.y) * strength; gl_FragColor = vec4(vec3(.86, .93, 1.) * a * .5, a * .5); }",
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  /** `on` while the blade is moving fast. */
  update(figure: Figure, on: boolean, delta: number) {
    this.strength += ((on ? 1 : 0) - this.strength) * (1 - Math.exp(-delta * (on ? 40 : 13)));
    figure.blade(this.a, this.b);
    if (this.strength < 0.02) {
      this.mesh.visible = false;
      for (let i = 0; i < LENGTH; i++) {
        this.hilt[i].copy(this.a);
        this.point[i].copy(this.b);
      }
      return;
    }
    // Two steps a frame, so that a fast cut leaves a curve instead of a polygon.
    for (const t of [0.5, 1]) {
      const h = this.hilt.pop()!.lerpVectors(this.hilt[0], this.a, t);
      const p = this.point.pop()!.lerpVectors(this.point[0], this.b, t);
      this.hilt.unshift(h);
      this.point.unshift(p);
    }
    for (let i = 0; i < LENGTH; i++) {
      this.position.setXYZ(i * 2, this.hilt[i].x, this.hilt[i].y, this.hilt[i].z);
      this.position.setXYZ(i * 2 + 1, this.point[i].x, this.point[i].y, this.point[i].z);
    }
    this.position.needsUpdate = true;
    this.mesh.material.uniforms.strength.value = this.strength;
    this.mesh.visible = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
