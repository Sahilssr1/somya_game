/** Turns many small parts into few draw calls. */
import { type Bone, BufferAttribute, type BufferGeometry, type Color, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Skeleton, SkinnedMesh, Sphere, Vector3, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Materials } from "@/voyage/materials";
import { type Look, Pirate } from "@/voyage/pirate";

const plainGeometry = (g: BufferGeometry, matrix: Matrix4) => {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const name of Object.keys(out.attributes)) if (!["position", "normal", "uv"].includes(name)) out.deleteAttribute(name);
  if (!out.attributes.uv) out.setAttribute("uv", new BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  return out.applyMatrix4(matrix);
};

/** Merges every fixed mesh under a group by material. Groups in `keep` stay movable and are merged on their own. */
export function compact(group: Object3D, keep: Object3D[] = []): Object3D {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const lists = new Map<Material, { parts: BufferGeometry[]; cast: boolean }>();
  const gone: Mesh[] = [];
  const walk = (node: Object3D) => {
    if (keep.includes(node)) return;
    const mesh = node as Mesh;
    if (mesh.isMesh && !(mesh as { isInstancedMesh?: boolean }).isInstancedMesh && !Array.isArray(mesh.material) && mesh.visible) {
      const entry = lists.get(mesh.material) ?? { parts: [], cast: false };
      entry.parts.push(plainGeometry(mesh.geometry, new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)));
      entry.cast ||= mesh.castShadow;
      lists.set(mesh.material, entry);
      gone.push(mesh);
    }
    node.children.forEach(walk);
  };
  walk(group);
  for (const mesh of gone) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  for (const [material, { parts, cast }] of lists) {
    const mesh = new Mesh(mergeGeometries(parts), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.forEach((p) => p.dispose());
  }
  // A kept mesh is already a single draw; a kept group is merged by itself.
  keep.forEach((k) => !(k as Mesh).isMesh && compact(k));
  return group;
}

interface Baked {
  soft: BufferGeometry;
  metal: BufferGeometry | null;
  inverses: Matrix4[];
}
const cache = new Map<string, Baked>();
let soft: MeshStandardMaterial | null = null;
let metal: MeshStandardMaterial | null = null;

/**
 * A pirate as one skinned mesh of cloth and skin, and one of metal. Figures with the same look share geometry,
 * so a camp of ten costs twenty draw calls instead of several hundred.
 */
export class Figure {
  readonly root: Object3D;
  private meshes: SkinnedMesh[] = [];
  constructor(
    m: Materials,
    readonly look: Look,
    scale = 1,
    readonly pirate = new Pirate(m, look),
  ) {
    this.root = pirate.root;
    soft ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, normalMap: m.cloth });
    soft.normalScale.setScalar(0.5);
    metal ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.27, metalness: 1 });
    const bones = pirate.movers();
    pirate.straighten();
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
    const key = JSON.stringify(look);
    let baked = cache.get(key);
    const meshes: Mesh[] = [];
    this.root.traverse((o) => (o as Mesh).isMesh && meshes.push(o as Mesh));
    if (!baked) {
      const parts: { soft: BufferGeometry[]; metal: BufferGeometry[] } = { soft: [], metal: [] };
      for (const mesh of meshes) {
        let owner: Object3D | null = mesh;
        while (owner && !bones.includes(owner)) owner = owner.parent;
        const material = mesh.material as MeshStandardMaterial;
        const g = plainGeometry(mesh.geometry, mesh.matrixWorld);
        const n = g.attributes.position.count;
        const color = new Float32Array(n * 3);
        const c: Color = material.color;
        for (let i = 0; i < n; i++) color.set([c.r, c.g, c.b], i * 3);
        const index = new Uint16Array(n * 4);
        const weight = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          index[i * 4] = owner ? bones.indexOf(owner) : 0;
          weight[i * 4] = 1;
        }
        g.setAttribute("color", new BufferAttribute(color, 3));
        g.setAttribute("skinIndex", new BufferAttribute(index, 4));
        g.setAttribute("skinWeight", new BufferAttribute(weight, 4));
        // Cloth seen from inside, such as a hood or a coat's skirt, needs a second face.
        if (material.side === 2) {
          const back = g.clone();
          const p = back.attributes.position;
          const normal = back.attributes.normal;
          for (let i = 0; i < n; i += 3)
            for (const a of [p, normal]) {
              const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
              a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1));
              a.setXYZ(i + 1, x, y, z);
            }
          for (let i = 0; i < n; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
          parts.soft.push(back);
        }
        (material.metalness > 0.5 ? parts.metal : parts.soft).push(g);
      }
      baked = { soft: mergeGeometries(parts.soft), metal: parts.metal.length ? mergeGeometries(parts.metal) : null, inverses: bones.map((b) => b.matrixWorld.clone().invert()) };
      [...parts.soft, ...parts.metal].forEach((g) => g.dispose());
      cache.set(key, baked);
    }
    for (const mesh of meshes) {
      if (bones.includes(mesh)) mesh.visible = false;
      else mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    const skeleton = new Skeleton(bones as Bone[], baked.inverses);
    for (const [g, material] of [[baked.soft, soft], [baked.metal, metal]] as const) {
      if (!g) continue;
      const mesh = new SkinnedMesh(g, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2.4);
      this.root.add(mesh);
      mesh.bind(skeleton, new Matrix4());
      this.meshes.push(mesh);
    }
    this.root.scale.setScalar(scale);
  }
  shadow(on: boolean) {
    for (const m of this.meshes) m.castShadow = on;
  }
  dispose() {
    this.root.removeFromParent();
    this.meshes.forEach((m) => m.skeleton.dispose());
  }
}
/** Shared geometry outlives single figures, and goes when the game does. */
export function disposeBaked() {
  for (const b of cache.values()) {
    b.soft.dispose();
    b.metal?.dispose();
  }
  cache.clear();
  soft?.dispose();
  metal?.dispose();
  soft = metal = null;
}
