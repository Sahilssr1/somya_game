/**
 * Builds the two generated files the app ships with:
 *  - src/server/dictionary.json: words LingoWord accepts as guesses, packed by length
 *  - src/lib/atlas.json: a dotted world map plus each language's position on it
 * Run `npm run assets` after changing content/languages.json.
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { geoContains, geoNaturalEarth1 } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);

const words: string[] = require("an-array-of-english-words");
const packed: Record<string, string> = {};
for (const length of [4, 5, 6, 7]) {
  packed[length] = words
    .filter((w) => w.length === length && /^[a-z]+$/.test(w))
    .sort()
    .join("");
}
writeFileSync("src/server/dictionary.json", JSON.stringify(packed));

const world = require("world-atlas/land-110m.json");
const land = feature(world, world.objects.land) as never;
const WIDTH = 800;
const HEIGHT = 400;
const STEP = 8;
const projection = geoNaturalEarth1().scale(152).translate([WIDTH / 2 - 12, 226]);
let dots = "";
for (let row = 0; row * STEP < HEIGHT; row++) {
  for (let col = 0; col * STEP < WIDTH; col++) {
    const x = col * STEP + (row % 2 ? STEP / 2 : 0);
    const y = row * STEP;
    const point = projection.invert?.([x, y]);
    if (!point || Math.abs(point[0]) > 180 || point[1] < -56 || point[1] > 80) continue;
    if (geoContains(land, point)) dots += `M${x} ${y}h0`;
  }
}
const languages = JSON.parse(readFileSync("content/languages.json", "utf8"));
const atlas = {
  width: WIDTH,
  height: HEIGHT,
  dots,
  languages: languages.map((l: { lng: number; lat: number }) => {
    const [x, y] = projection([l.lng, l.lat])!;
    return { ...l, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }),
};
writeFileSync("src/lib/atlas.json", JSON.stringify(atlas));
console.log(`dictionary ${Object.values(packed).join("").length} chars, map ${dots.length} chars`);
