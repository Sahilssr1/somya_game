import { BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, type Object3D, MeshPhysicalMaterial, type MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry, type Material } from "three";
import type { Materials } from "./materials";
import { random } from "./noise";

/** An iron-bound chest, half buried, with gold and one lost page inside. */
export class Chest {
  readonly root = new Group();
  private lid = new Group();
  private glow = new PointLight(0xffcf8c, 0, 7, 1.9);
  private page: Mesh;
  open = 0;

  /** Every lamp slows everything near it, so a world with many chests asks for them without. */
  constructor(m: Materials, lit = true) {
    const add = (parent: Group, g: BufferGeometry, material: Material, x = 0, y = 0, z = 0) => {
      const mesh = new Mesh(g, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const W = 1.15;
    const D = 0.72;
    const H = 0.5;
    const t = 0.05;
    for (const s of [-1, 1]) {
      add(this.root, new BoxGeometry(W, H, t, 4, 2, 1), m.hull, 0, H / 2, s * (D / 2));
      add(this.root, new BoxGeometry(t, H, D), m.hull, s * (W / 2), H / 2, 0);
      for (const y of [0.05, H - 0.05]) add(this.root, new BoxGeometry(W + 0.09, 0.075, 0.03), m.iron, 0, y, s * (D / 2 + 0.03));
      for (const x of [-0.4, 0, 0.4]) {
        add(this.root, new BoxGeometry(0.085, H, 0.024), m.iron, x, H / 2, s * (D / 2 + 0.034));
        for (const y of [0.05, 0.25, 0.45]) add(this.root, new SphereGeometry(0.018, 10, 8), m.trim, x, y, s * (D / 2 + 0.05));
      }
      const ring = add(this.root, new TorusGeometry(0.08, 0.014, 8, 20), m.iron, s * (W / 2 + 0.05), 0.26, 0);
      ring.rotation.y = Math.PI / 2;
    }
    add(this.root, new BoxGeometry(W, 0.05, D), m.hullDark, 0, 0.03, 0);

    this.lid.position.set(0, H, -D / 2);
    const R = D / 2;
    const top = new CylinderGeometry(R, R, W, 22, 4, true, 0, Math.PI).rotateZ(Math.PI / 2);
    const wood = m.hull.clone();
    wood.side = 2;
    add(this.lid, top, wood, 0, 0, R);
    for (const s of [-1, 1]) {
      const cap = new CylinderGeometry(R, R, t, 22, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
      add(this.lid, cap, m.hull, s * (W / 2), 0, R);
    }
    for (const x of [-0.4, 0, 0.4]) {
      const band = new TorusGeometry(R + 0.012, 0.022, 6, 26, Math.PI).rotateY(Math.PI / 2);
      band.scale(2, 1, 1);
      add(this.lid, band, m.iron, x, 0, R);
    }
    add(this.lid, new BoxGeometry(0.2, 0.22, 0.045), m.trim, 0, -0.03, D + 0.05);
    add(this.lid, new TorusGeometry(0.03, 0.011, 8, 16), m.iron, 0, -0.03, D + 0.078);
    this.root.add(this.lid);

    // Coins heaped inside and spilled on the sand.
    const r = random(77);
    const count = 230;
    const coins = new InstancedMesh(new CylinderGeometry(0.034, 0.034, 0.007, 18), m.gold, count);
    const matrix = new Matrix4();
    const q = new Quaternion();
    const v = new Vector3();
    const one = new Vector3(1, 1, 1);
    for (let i = 0; i < count; i++) {
      const spilled = i > 196;
      const x = (r() - 0.5) * (spilled ? 2 : W * 0.86);
      const z = spilled ? D / 2 + 0.1 + r() * 0.8 : (r() - 0.5) * D * 0.82;
      const heap = 0.34 + 0.14 * Math.cos((x / W) * Math.PI) * Math.cos((z / D) * Math.PI) - r() * 0.05;
      q.setFromAxisAngle(v.set(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5).normalize(), spilled ? r() * 0.5 : r() * 1.4);
      matrix.compose(v.set(x, spilled ? 0.03 : heap, z), q, one);
      coins.setMatrixAt(i, matrix);
    }
    coins.receiveShadow = true;
    this.root.add(coins);
    add(this.root, new BoxGeometry(W * 0.9, 0.3, D * 0.88), m.trim, 0, 0.17, 0);
    for (const [x, z, color] of [[-0.3, 0.14, 0x4a0612], [0.32, 0.05, 0x05301f], [0.12, -0.16, 0x0a1748]] as const) {
      const gem = new Mesh(new IcosahedronGeometry(0.036, 1), new MeshPhysicalMaterial({ color, roughness: 0.05, clearcoat: 1, flatShading: true }));
      gem.position.set(x, 0.49, z);
      this.root.add(gem);
    }
    this.page = new Mesh(new PlaneGeometry(0.3, 0.4, 8, 8), m.page);
    const p = this.page.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getY(i) * 7) * 0.02 + p.getX(i) ** 2 * 0.6);
    this.page.geometry.computeVertexNormals();
    this.root.add(this.page);
    this.glow.position.set(0, 0.72, 0.1);
    if (lit) this.root.add(this.glow);
    this.root.visible = false;
    this.set(0, 0);
  }

  /** Lets another module merge the fixed parts, keeping the lid and page movable. */
  compact(merge: (group: Group, keep: Object3D[]) => void) {
    merge(this.root, [this.lid, this.page]);
  }

  set(open: number, time: number) {
    this.open = open;
    const e = open * open * (3 - 2 * open);
    this.lid.rotation.x = -e * 1.95;
    this.glow.intensity = e * (2.6 + Math.sin(time * 3) * 0.3);
    this.page.position.set(0, 0.4 + e * 0.62 + Math.sin(time * 1.4) * 0.015 * e, 0.06);
    this.page.rotation.set(-0.25 + (1 - e) * -1.2, Math.sin(time * 0.8) * 0.22 * e, 0.06);
    this.page.visible = e > 0.12;
    (this.page.material as MeshStandardMaterial).emissiveIntensity = e * 0.07;
  }
}
