/** Turns many small parts into few draw calls. */
import { BufferAttribute, type BufferGeometry, type Material, Matrix4, Mesh, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
