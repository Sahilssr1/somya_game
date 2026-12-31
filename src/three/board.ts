import { Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Mark } from "@/lib/types";
import { addBeams, addDesk, addDust, brass, goldLeaf } from "./desk";
import { ease, type SceneFactory, Stage } from "./stage";
import { loadGlyphs, sans } from "./textures";
import { type Tile, TileFactory, type Tone } from "./tiles";

export interface BoardProps {
  cols: number;
  rows: number;
  guesses: { word: string; marks: Mark[] }[];
  draft: string;
  /** Changes whenever a guess is refused, to shake the row. */
  shake: number;
  won: boolean;
  /** Seconds between two tiles turning over. */
  stagger: number;
}
const TONE: Record<Mark, Tone> = { correct: "blue", present: "gold", absent: "absent" };
const PITCH = 1.16;

export const create: SceneFactory<BoardProps> = async (host, first, { calm, onLost }) => {
  const family = sans();
  await loadGlyphs("ABCDEFGHIJKLMNOPQRSTUVWXYZ", family, 600);
  const stage = new Stage(host, calm, onLost);
  const { cols, rows } = first;
  const w = cols * PITCH;
  const h = rows * PITCH;
  stage.light({ x: -5, y: 6, z: 7, reach: 7, window: true, bar: 0.07, fill: 0.8 });
  stage.sun.intensity = 3.1;
  addDesk(stage, 40, 30);
  addBeams(stage, [[-3, 2.6, 2.6], [2.6, 3, 2.8]], 10, 2.4, 0.05);
  const dust = addDust(stage, stage.small ? 30 : 70, new Vector3(12, 8, 3));

  // The tray: a navy frame with a brass edge, and a recess for each letter.
  const tray = new Group();
  const lacquer = new MeshStandardMaterial({ color: 0x24395f, roughness: 0.5 });
  const dark = new MeshStandardMaterial({ color: 0x101c33, roughness: 0.8 });
  const slab = (sw: number, sh: number, d: number, z: number, material: MeshStandardMaterial, radius: number) => {
    const mesh = new Mesh(new RoundedBoxGeometry(sw, sh, d, 4, radius), material);
    mesh.position.z = z;
    mesh.castShadow = mesh.receiveShadow = stage.fx.shadows;
    tray.add(mesh);
    return mesh;
  };
  slab(w + 0.72, h + 0.72, 0.3, 0.1, brass(stage, 0.32), 0.12);
  slab(w + 0.58, h + 0.58, 0.32, 0.12, lacquer, 0.12);
  const recess = new RoundedBoxGeometry(1.05, 1.05, 0.06, 3, 0.03);
  const at = (r: number, c: number) => new Vector3((c - (cols - 1) / 2) * PITCH, ((rows - 1) / 2 - r) * PITCH, 0.29);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const hole = new Mesh(recess, dark);
      hole.position.copy(at(r, c)).setZ(0.262);
      hole.receiveShadow = true;
      tray.add(hole);
    }
  stage.scene.add(tray);

  const factory = new TileFactory(stage, family, 600);
  const cells = new Map<string, { tile: Tile; text: string; mark?: Mark }>();
  const lines = Array.from({ length: rows }, () => {
    const g = new Group();
    stage.scene.add(g);
    return g;
  });

  stage.onResize = () => {
    const reach = stage.fit(w + 1.1, h + 0.8) * 1.03;
    const tilt = 0.24;
    stage.camera.position.set(0, -Math.sin(tilt) * reach, Math.cos(tilt) * reach + 0.4);
    stage.camera.lookAt(0, -0.06, 0);
  };
  stage.ambient = !calm;
  stage.onFrame = (time) => dust(time);

  let props = first;
  const sync = (next: BoardProps, opening: boolean) => {
    const current = next.guesses.length;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const key = `${r}:${c}`;
        const guess = next.guesses[r];
        const text = (guess?.word[c] ?? (r === current ? next.draft[c] : undefined) ?? "").toUpperCase();
        const mark = guess?.marks[c];
        const cell = cells.get(key);
        if (!text) {
          if (cell) {
            const { tile } = cell;
            cells.delete(key);
            stage.tween(200, (v) => (tile.lift(v * 1.1), tile.group.scale.setScalar(1 - v)), { ease: ease.linear, done: () => lines[r].remove(tile.group) });
          }
          continue;
        }
        if (!cell) {
          const tile = factory.make(text, mark ? TONE[mark] : "paper");
          tile.group.position.copy(at(r, c));
          tile.group.rotation.z = (((r * 7 + c * 13) % 9) - 4) * 0.003;
          lines[r].add(tile.group);
          cells.set(key, { tile, text, mark });
          if (!opening) stage.tween(300, (v) => tile.lift((1 - v) * 1.7), { ease: ease.drop });
        } else if (mark && !cell.mark) {
          cell.mark = mark;
          cell.text = text;
          cell.tile.flip(text, TONE[mark], c * next.stagger * 1000, 560);
        } else if (cell.text !== text) {
          cell.text = text;
          cell.tile.dress(text, mark ? TONE[mark] : "paper");
        }
      }
    if (next.shake !== props.shake && !opening) {
      const line = lines[Math.min(current, rows - 1)];
      stage.tween(380, (v) => (line.position.x = Math.sin(v * Math.PI * 5) * 0.16 * (1 - v)), { ease: ease.linear });
    }
    if (next.won && !props.won && !opening) {
      const r = next.guesses.length - 1;
      const wait = cols * next.stagger * 1000 + 480;
      for (let c = 0; c < cols; c++) {
        const { tile } = cells.get(`${r}:${c}`)!;
        stage.tween(620, (v) => tile.lift(Math.sin(v * Math.PI) * 0.75), { delay: wait + c * 80, ease: ease.linear });
      }
      setTimeout(() => goldLeaf(stage, Array.from({ length: cols }, (_, c) => at(r, c)), stage.small ? 60 : 110), wait + 120);
    }
    props = next;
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
