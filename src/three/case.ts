import { BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace, TorusGeometry, Vector3 } from "three";
import { addBeams, addDesk, addDust, brass, goldLeaf } from "./desk";
import { ease, type SceneFactory, Stage } from "./stage";
import { loadGlyphs, serif } from "./textures";
import { TileFactory } from "./tiles";

export interface CaseProps {
  total: number;
  index: number;
  /** One entry per answered question. */
  answers: boolean[];
  asking: boolean;
  /** Milliseconds left when the question opened, or null without a timer. */
  remainingMs: number | null;
  limitMs: number;
}

function dial(seconds: number, family: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fbf6e8";
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  g.strokeStyle = g.fillStyle = "#14223a";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `500 62px ${family}`;
  for (let i = 0; i < seconds; i++) {
    const a = (i / seconds) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    g.lineWidth = major ? 7 : 3;
    g.beginPath();
    g.moveTo(Math.cos(a) * 230, Math.sin(a) * 230);
    g.lineTo(Math.cos(a) * (major ? 200 : 214), Math.sin(a) * (major ? 200 : 214));
    g.stroke();
    if (major) g.fillText(String(i || seconds), Math.cos(a) * 156, Math.sin(a) * 156);
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export const create: SceneFactory<CaseProps> = async (host, first, { calm, onLost }) => {
  const family = serif();
  await loadGlyphs("0123456789✓✕", family);
  const stage = new Stage(host, calm, onLost);
  stage.light({ x: -6, y: 4.4, z: 5.4, reach: 7, window: true, bar: 0.15, fill: 0.5 });
  stage.sun.intensity = 3;
  addDesk(stage, 40, 24);
  addBeams(stage, [[-3, 1.8, 2], [2.8, 2, 2.2]], 9, 2.2, 0.06);
  const dust = addDust(stage, stage.small ? 25 : 60, new Vector3(13, 4, 2.6));

  const factory = new TileFactory(stage, family);
  const tokens = Array.from({ length: first.total }, (_, i) => {
    const tile = factory.make(String(i + 1), "paper");
    tile.group.position.set(-4.1 + i * 1.18, 0, 0);
    tile.group.rotation.z = [0.03, -0.02, 0.015, -0.035, 0.02][i % 5];
    stage.scene.add(tile.group);
    return tile;
  });

  // The stopwatch.
  const watch = new Group();
  const metal = brass(stage, 0.2);
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    watch.add(mesh);
    return mesh;
  };
  add(new Mesh(new CylinderGeometry(1.08, 1, 0.36, 72).rotateX(Math.PI / 2), metal), 0, 0, 0.18);
  add(new Mesh(new TorusGeometry(1.02, 0.095, 20, 90), metal), 0, 0, 0.36);
  add(new Mesh(new CircleGeometry(0.97, 64), new MeshStandardMaterial({ map: dial(first.limitMs / 1000, family), roughness: 0.6 })), 0, 0, 0.371);
  add(new Mesh(new CylinderGeometry(0.13, 0.13, 0.22, 28), metal), 0, 1.2, 0.18);
  const crown = add(new Mesh(new CylinderGeometry(0.2, 0.2, 0.2, 28), metal), 0, 1.38, 0.18);
  add(new Mesh(new TorusGeometry(0.25, 0.035, 12, 40), metal), 0, 1.64, 0.18);
  const hand = new Group();
  const needle = new Mesh(new BoxGeometry(0.035, 0.98, 0.022), new MeshStandardMaterial({ color: 0xb3161c, roughness: 0.35 }));
  needle.position.y = 0.32;
  needle.castShadow = true;
  hand.add(needle, new Mesh(new CylinderGeometry(0.075, 0.075, 0.05, 24).rotateX(Math.PI / 2), metal));
  hand.position.z = 0.43;
  watch.add(hand);
  const glass = new Mesh(new CircleGeometry(0.97, 48), new MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.03, clearcoat: 1 }));
  glass.position.z = 0.47;
  watch.add(glass);
  watch.position.set(3.55, -0.12, 0);
  watch.rotation.z = -0.13;
  stage.scene.add(watch);

  let end = 0;
  let opened: string | null = null;
  stage.ambient = !calm;
  stage.onFrame = (time) => {
    dust(time);
    if (end) {
      const left = Math.max(0, end - performance.now());
      hand.rotation.z = -(1 - left / first.limitMs) * Math.PI * 2;
      if (!left) end = 0;
      if (calm) stage.wake();
    }
  };
  stage.onResize = () => {
    const reach = stage.fit(10.6, 3.3) * 1.02;
    stage.camera.position.set(0, -reach * 0.42, reach * 0.91);
    stage.camera.lookAt(0, 0.1, 0.1);
  };

  let done = 0;
  const sync = (next: CaseProps, opening: boolean) => {
    for (; done < next.answers.length; done++) {
      const right = next.answers[done];
      if (opening) tokens[done].dress(right ? "✓" : "✕", right ? "blue" : "gold");
      else {
        const { group } = tokens[done];
        tokens[done].flip(right ? "✓" : "✕", right ? "blue" : "gold", 0, 620, () => right && goldLeaf(stage, [group.position.clone()], 18));
      }
    }
    tokens.forEach((t, i) => {
      const y = next.asking && i === next.index ? 0.3 : 0;
      const from = t.group.position.y;
      if (from !== y) stage.tween(opening ? 1 : 420, (v) => (t.group.position.y = from + (y - from) * v), { ease: ease.out });
    });
    const key = next.asking && next.remainingMs !== null ? String(next.index) : null;
    if (key !== opened) {
      opened = key;
      stage.tween(200, (v) => (crown.position.y = 1.38 - Math.sin(v * Math.PI) * 0.08), { ease: ease.linear });
      if (key) end = performance.now() + next.remainingMs!;
      else {
        end = 0;
        const from = hand.rotation.z;
        if (!next.asking) stage.tween(500, (v) => (hand.rotation.z = from * (1 - v)), { delay: 500, ease: ease.inOut });
      }
    }
    stage.wake();
  };
  sync(first, true);
  await stage.ready();
  return {
    update: (next) => sync(next, false),
    dispose() {
      factory.dispose();
      stage.dispose();
    },
  };
};
