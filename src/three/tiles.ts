/** The ceramic letter tile used on the home page, in LingoWord and as Phrase Detective's case tokens. */
import { CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, SRGBColorSpace, type Texture, Vector2 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Stage } from "./stage";
import { contactShadow, glaze, normals } from "./textures";

export type Tone = "paper" | "blue" | "gold" | "absent" | "navy";
const COLORS: Record<Tone, { body: string; ink: string }> = {
  paper: { body: "#f4eddd", ink: "#14223a" },
  blue: { body: "#2347c5", ink: "#ffffff" },
  gold: { body: "#dda62c", ink: "#14223a" },
  absent: { body: "#667187", ink: "#ffffff" },
  navy: { body: "#1a2a47", ink: "#e9c057" },
};
export const TILE = 1;
export const THICK = 0.34;
const SIZE = 256;

export class TileFactory {
  private geometry = new RoundedBoxGeometry(TILE, TILE, THICK, 5, 0.085);
  private shadowGeometry = new PlaneGeometry(1.36, 1.36);
  private shadow: Texture | null;
  private glaze = glaze(SIZE);
  private bodies = new Map<Tone, MeshPhysicalMaterial>();
  private faces = new Map<string, MeshPhysicalMaterial>();

  constructor(
    private stage: Stage,
    private family: string,
    private weight = 500,
  ) {
    this.shadow = stage.fx.contact ? contactShadow() : null;
  }

  private material(tone: Tone) {
    const { fx } = this.stage;
    return new MeshPhysicalMaterial({
      color: new Color(COLORS[tone].body),
      roughness: fx.roughness ? 1 : 0.5,
      roughnessMap: fx.roughness ? this.glaze.roughnessMap : null,
      clearcoat: fx.roughness ? 0.3 : 0,
      clearcoatRoughness: 0.3,
    });
  }

  private body(tone: Tone) {
    let m = this.bodies.get(tone);
    if (!m) this.bodies.set(tone, (m = this.material(tone)));
    return m;
  }

  /** A letter pressed into the glaze: the same drawing gives the ink, the groove and its shading. */
  private face(text: string, tone: Tone, back: boolean) {
    const key = `${text}|${tone}|${back}`;
    const known = this.faces.get(key);
    if (known) return known;
    const { fx } = this.stage;
    const draw = (background: string, ink: string, blur = 0) => {
      const c = document.createElement("canvas");
      c.width = c.height = SIZE;
      const g = c.getContext("2d", { willReadFrequently: blur > 0 })!;
      g.fillStyle = background;
      g.fillRect(0, 0, SIZE, SIZE);
      if (blur) g.filter = `blur(${blur}px)`;
      let px = 138;
      g.font = `${this.weight} ${px}px ${this.family}`;
      const wide = g.measureText(text).width;
      if (wide > 185) g.font = `${this.weight} ${(px = (px * 185) / wide)}px ${this.family}`;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      const box = g.measureText(text);
      g.fillStyle = ink;
      g.fillText(text, SIZE / 2, SIZE / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
      return { c, g };
    };
    const { c, g } = draw(COLORS[tone].body, COLORS[tone].ink);
    const material = this.material(tone);
    if (fx.noise) {
      const image = g.getImageData(0, 0, SIZE, SIZE);
      for (let i = 0; i < SIZE * SIZE; i++) {
        const k = 1 + (this.glaze.ripple[i] - 0.5) * 0.13 + (this.glaze.pits[i] - 0.5) * 0.06;
        for (let ch = 0; ch < 3; ch++) image.data[i * 4 + ch] *= k;
      }
      g.putImageData(image, 0, 0);
    }
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    material.color.set("#ffffff");
    material.map = map;
    if (fx.normals) {
      const depth = draw("#fff", "#000", 1.6).g.getImageData(0, 0, SIZE, SIZE).data;
      const height = new Float32Array(SIZE * SIZE);
      // Canvas rows run down and texture rows run up.
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) {
          const i = y * SIZE + x;
          height[(SIZE - 1 - y) * SIZE + x] = (depth[i * 4] / 255) * 1.1 + this.glaze.ripple[i] * 0.9 + this.glaze.pits[i] * 0.12;
        }
      material.normalMap = normals(height, SIZE, SIZE, 1.25);
      material.normalScale = new Vector2(0.9, 0.9);
    }
    if (back)
      for (const t of [material.map, material.normalMap]) {
        // Seen after the tile turns over its horizontal edge, so the letter must be drawn upside down.
        t?.center.set(0.5, 0.5);
        if (t) t.rotation = Math.PI;
      }
    if (back && material.normalMap) material.normalScale.set(-0.9, -0.9);
    this.faces.set(key, material);
    return material;
  }

  make(text: string, tone: Tone): Tile {
    const group = new Group();
    const body = this.body(tone);
    const mesh = new Mesh(this.geometry, [body, body, body, body, this.face(text, tone, false), body]);
    mesh.castShadow = mesh.receiveShadow = this.stage.fx.shadows;
    mesh.position.z = THICK / 2;
    group.add(mesh);
    let shade: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
    if (this.shadow) {
      shade = new Mesh(this.shadowGeometry, new MeshBasicMaterial({ alphaMap: this.shadow, map: this.shadow, transparent: true, opacity: 0.6, depthWrite: false }));
      shade.position.z = 0.006;
      group.add(shade);
    }
    const slab = mesh;
    return {
      group,
      mesh,
      lift: (z) => {
        slab.position.z = THICK / 2 + z;
        if (shade) shade.material.opacity = 0.6 * Math.max(0, 1 - z * 0.8);
      },
      dress: (t, next) => {
        const b = this.body(next);
        slab.material = [b, b, b, b, this.face(t, next, false), b];
        slab.rotation.x = 0;
      },
      flip: (t, next, delay, length, done) => {
        const old = slab.material as MeshPhysicalMaterial[];
        const nextBody = this.body(next);
        slab.material = [...old.slice(0, 5), this.face(t, next, true)];
        let swapped = false;
        this.stage.tween(
          length,
          (v) => {
            slab.rotation.x = -Math.PI * v;
            slab.position.z = THICK / 2 + Math.sin(Math.PI * v) * 0.62;
            if (shade) shade.material.opacity = 0.6 - Math.sin(Math.PI * v) * 0.42;
            if (!swapped && v > 0.5) {
              swapped = true;
              slab.material = [nextBody, nextBody, nextBody, nextBody, old[4], this.face(t, next, true)];
            }
          },
          {
            delay,
            ease: (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2),
            done: () => {
              slab.material = [nextBody, nextBody, nextBody, nextBody, this.face(t, next, false), nextBody];
              slab.rotation.x = 0;
              this.stage.wake();
              done?.();
            },
          },
        );
      },
    };
  }

  dispose() {
    this.geometry.dispose();
    this.shadowGeometry.dispose();
    this.shadow?.dispose();
    this.glaze.roughnessMap.dispose();
    for (const m of [...this.faces.values(), ...this.bodies.values()]) {
      m.map?.dispose();
      m.normalMap?.dispose();
      m.dispose();
    }
  }
}

export interface Tile {
  group: Group;
  mesh: Mesh;
  /** Height above the desk. */
  lift(z: number): void;
  dress(text: string, tone: Tone): void;
  flip(text: string, tone: Tone, delay: number, length: number, done?: () => void): void;
}
