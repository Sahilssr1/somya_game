import { Vector3 } from "three";
import { addBeams, addDesk, addDust } from "./desk";
import { ease, type SceneFactory, Stage } from "./stage";
import { loadGlyphs, serif } from "./textures";
import { type Tile, TileFactory, type Tone } from "./tiles";

type Word = { tiles: string[]; rtl?: boolean };
/** Every row keeps its number of tiles, so tiles turn over in place. */
const ROWS: Word[][] = [
  [{ tiles: ["H", "E", "L", "L", "O"] }, { tiles: ["H", "A", "L", "L", "O"] }, { tiles: ["С", "Ә", "Л", "Е", "М"] }],
  [{ tiles: ["न", "म", "स्", "ते"] }, { tiles: ["C", "I", "A", "O"] }, { tiles: ["Γ", "Ε", "Ι", "Α"] }],
  [{ tiles: ["П", "Р", "И", "В", "Е", "Т"] }, { tiles: ["S", "A", "L", "A", "A", "M"] }],
  [{ tiles: ["வ", "ண", "க்", "க", "ம்"] }, { tiles: ["S", "A", "L", "U", "T"] }, { tiles: ["안", "녕", "하", "세", "요"] }],
  [{ tiles: ["ש", "ל", "ו", "ם"], rtl: true }, { tiles: ["H", "O", "L", "A"] }, { tiles: ["ন", "ম", "স্কা", "র"] }],
];
const TONES: Tone[][] = [
  ["paper", "gold", "paper", "blue", "paper"],
  ["blue", "paper", "gold", "paper"],
  ["paper", "blue", "paper", "paper", "gold", "blue"],
  ["gold", "paper", "blue", "paper", "paper"],
  ["blue", "paper", "gold", "paper"],
];

export const create: SceneFactory<Record<string, never>> = async (host, _, { calm, onLost }) => {
  const family = serif();
  await loadGlyphs(ROWS.flat().flatMap((w) => w.tiles).join(""), family);
  const stage = new Stage(host, calm, onLost);
  stage.light({ x: -6, y: 5.2, z: 4.6, reach: 8, window: true });
  addDesk(stage, 46, 34);
  addBeams(stage, [[-3.4, 2.4, 2.2], [0.8, 3, 2.5], [4.2, 3.4, 2.4]], 11, 2.1, 0.075);
  const dust = addDust(stage, stage.small ? 70 : 170, new Vector3(16, 10, 4));

  const factory = new TileFactory(stage, family);
  let seed = 3;
  const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const rows: Tile[][] = ROWS.map((choices, r) =>
    choices[0].tiles.map((text, i) => {
      const tile = factory.make(text, TONES[r][i]);
      const column = choices[0].rtl ? choices[0].tiles.length - 1 - i : i;
      const indent = [0, 0.55, 0, 0.5, 1.1][r];
      tile.group.position.set((column + indent - 2.6) * 1.12 + jitter() * 0.03, (2 - r) * 1.12 + jitter() * 0.03, 0);
      tile.group.rotation.z = jitter() * 0.035;
      stage.scene.add(tile.group);
      stage.tween(720, (v) => tile.lift((1 - v) * 5), { delay: 150 + (r * 5 + i) * 55, ease: ease.drop });
      return tile;
    }),
  );

  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let wide = true;
  let reach = 14;
  stage.onResize = (w, h) => {
    wide = w >= 800;
    // On wide screens the headline owns the left half; on phones the tiles sit under it.
    reach = wide ? stage.fit(16, 9.4) : stage.fit(7.4, 0.1) * 1.06;
    stage.camera.setViewOffset(w, h, wide ? -w * 0.225 : 0, wide ? 0 : -h * 0.28, w, h);
  };
  const aim = new Vector3();
  let nextTurn = performance.now() / 1000 + 3.4;
  let step = 0;
  const shown = ROWS.map(() => 0);
  stage.ambient = true;
  stage.onFrame = (time) => {
    dust(time);
    pointer.sx += (pointer.x - pointer.sx) * 0.05;
    pointer.sy += (pointer.y - pointer.sy) * 0.05;
    const drift = calm ? 0 : Math.sin(time * 0.17) * 0.35;
    stage.camera.position.set(pointer.sx * 0.9 + drift + 1.6, -reach * 0.52 + pointer.sy * 0.5, reach * 0.8);
    stage.camera.up.set(0, 1, 0);
    stage.camera.lookAt(aim.set(0.15, -0.1, 0));
    if (!calm && time > nextTurn) {
      nextTurn = time + 2.6;
      const r = [1, 3, 0, 4, 2][step++ % 5];
      shown[r] = (shown[r] + 1) % ROWS[r].length;
      const word = ROWS[r][shown[r]];
      const first = ROWS[r][0];
      rows[r].forEach((tile, i) => {
        // `rows` follows the first word's reading order; the next word may read the other way.
        const column = first.rtl ? rows[r].length - 1 - i : i;
        const index = word.rtl ? rows[r].length - 1 - column : column;
        tile.flip(word.tiles[index], TONES[r][(i + shown[r]) % TONES[r].length], column * 95, 760);
      });
    }
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = 1 - (e.clientY / innerHeight) * 2;
  };
  if (!calm) window.addEventListener("pointermove", move, { passive: true });
  await stage.ready();
  return {
    update() {},
    dispose() {
      window.removeEventListener("pointermove", move);
      factory.dispose();
      stage.dispose();
    },
  };
};
