/**
 * Writes the height of the land out as files, so that no visitor's device has to work it out while playing.
 * Run `npx tsx scripts/pirate-land.ts` after changing src/voyage/islands-data.ts. A test compares the two.
 */
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { groundHeight, ISLANDS } from "../src/voyage/islands-data";
import { WORLD } from "../src/voyage/ocean";
import { cellsOf, REACH, SEA_CELLS } from "../src/pirates/client/field";

ISLANDS.forEach((island, n) => {
  const cells = cellsOf(island.radius);
  const out = new Int16Array(cells * cells);
  let last = 0;
  for (let j = 0, i = 0; j < cells; j++) {
    for (let k = 0; k < cells; k++, i++) {
      // Each number is stored as the change from the one before, which packs far smaller.
      const h = Math.round(groundHeight(island.x + k - (cells - 1) / 2, island.z + j - (cells - 1) / 2) * 100);
      out[i] = h - last;
      last = h;
    }
  }
  const file = gzipSync(Buffer.from(out.buffer), { level: 9 });
  writeFileSync(`public/pirates/land-${n}.bin`, file);
  console.log(island.name, cells, REACH, file.length);
});
const sea = new Int8Array(SEA_CELLS * SEA_CELLS);
let last = 0;
for (let j = 0, i = 0; j < SEA_CELLS; j++)
  for (let k = 0; k < SEA_CELLS; k++, i++) {
    const d = -groundHeight(WORLD.x + ((k + 0.5) / SEA_CELLS - 0.5) * WORLD.size, WORLD.z + ((j + 0.5) / SEA_CELLS - 0.5) * WORLD.size);
    const v = Math.round((Math.max(-4, Math.min(17, d)) + 4) * 12);
    sea[i] = (v - last) << 24 >> 24;
    last = v;
  }
const file = gzipSync(Buffer.from(sea.buffer), { level: 9 });
writeFileSync("public/pirates/sea.bin", file);
console.log("sea", file.length);
