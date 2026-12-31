/** Renders public/textures/land.png, the land mask that the 3D globe is modelled from. */
import { createRequire } from "node:module";
import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const world = require("world-atlas/land-50m.json");
const d = geoPath(geoEquirectangular().scale(2048 / (2 * Math.PI)).translate([1024, 512]))(feature(world, world.objects.land));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2048, height: 1024 } });
await page.setContent(`<body style="margin:0;background:#000"><svg width="2048" height="1024" style="display:block"><path d="${d}" fill="#fff"/></svg>`);
await page.screenshot({ path: "public/textures/land.png" });
await browser.close();
