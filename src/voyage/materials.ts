/** Textures and materials for the pirate world. Each surface has colour, relief and roughness made from the same height field. */
import { CanvasTexture, Color, type DataTexture, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { fbm, normals, paint, roughness } from "../three/textures";
import type { Quality } from "./quality";
import { random } from "./noise";

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cap = (v: number) => Math.min(1, Math.max(0, v));

/** Sawn planks: seams, end joints, nails, grain and weather. */
function planks(size: number, rows: number, dark: RGB, light: RGB, wear: RGB, seed: number) {
  const grain = fbm(size, size, 4, 64, 4, seed);
  const stain = fbm(size, size, 4, 4, 4, seed + 7);
  const height = new Float32Array(size * size);
  const color: RGB[] = [];
  const r = random(seed);
  const tone = Array.from({ length: rows }, () => r());
  const joint = Array.from({ length: rows }, () => r());
  for (let y = 0, i = 0; y < size; y++) {
    const row = Math.floor((y / size) * rows);
    const v = ((y / size) * rows) % 1;
    const seam = Math.min(v, 1 - v) * (size / rows);
    for (let x = 0; x < size; x++, i++) {
      const u = (x / size + joint[row]) % 1;
      const end = Math.min(u, 1 - u) * size;
      const gap = cap(Math.min(seam / 2.2, end / 2));
      const nail = end < size * 0.03 && end > size * 0.014 && Math.abs(v - 0.5) > 0.2 && Math.abs(v - 0.5) < 0.2 + 7 / (size / rows) ? 1 : 0;
      const g = grain[i];
      height[i] = gap * 0.8 + g * 0.45 - nail * 0.25;
      let c = mix(dark, light, cap(g * 0.75 + tone[row] * 0.55 - 0.15));
      c = mix(c, wear, cap((stain[i] - 0.5) * 1.5));
      c = mix([14, 9, 7], c, 0.12 + gap * 0.88);
      color[i] = nail ? [34, 28, 25] : c;
    }
  }
  return { map: paint(size, size, true, (i) => color[i]), normalMap: normals(height, size, size, 3.2), roughnessMap: roughness(grain, size, size, 0.62, 0.98) };
}

/** Coursed stone blocks with worn edges. */
function masonry(size: number) {
  const pits = fbm(size, size, 16, 16, 5, 301);
  const moss = fbm(size, size, 4, 4, 5, 311);
  const height = new Float32Array(size * size);
  const edge = new Float32Array(size * size);
  const r = random(5);
  const tones = Array.from({ length: 64 }, () => r());
  const block = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const row = Math.floor((y / size) * 6);
      const v = ((y / size) * 6) % 1;
      const uu = (x / size) * 3 + (row % 2) * 0.5;
      const u = uu % 1;
      const d = Math.min(Math.min(v, 1 - v) / 6, Math.min(u, 1 - u) / 3) * size;
      edge[i] = cap(d / 5 - pits[i] * 0.6);
      block[i] = tones[(row * 7 + (Math.floor(uu) % 3)) % 64];
      height[i] = edge[i] * 1.6 + pits[i] * 1.3;
    }
  return {
    map: paint(size, size, true, (i) => {
      const c = mix([92, 86, 74], [168, 156, 130], cap(pits[i] * 0.8 + block[i] * 0.4 - 0.05));
      return mix(mix([38, 36, 30], c, 0.25 + edge[i] * 0.75), [62, 78, 38], cap((moss[i] - 0.52) * 4) * 0.75);
    }),
    normalMap: normals(height, size, size, 2.6),
    roughnessMap: roughness(pits, size, size, 0.78, 1),
  };
}

function canvas(size: number, draw: (g: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** One palm frond, drawn leaflet by leaflet along its rib. */
const frond = () =>
  canvas(512, (g, s) => {
    const r = random(9);
    for (let i = 0; i < 58; i++) {
      const t = i / 58;
      const y = s * (0.985 - t * 0.95);
      const length = s * 0.47 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) ** 0.7;
      for (const side of [-1, 1]) {
        const l = length * (0.82 + r() * 0.2);
        const x2 = s / 2 + side * l;
        const y2 = y - l * (0.55 + t * 0.6) + (r() - 0.5) * 22;
        const shade = 0.6 + r() * 0.5;
        g.fillStyle = `rgb(${84 * shade + (r() < 0.1 ? 58 : 0)},${102 * shade},${44 * shade})`;
        g.beginPath();
        g.moveTo(s / 2, y);
        g.quadraticCurveTo(s / 2 + side * l * 0.5, y - l * 0.36 - 4, x2, y2);
        g.quadraticCurveTo(s / 2 + side * l * 0.5, y - l * 0.3 + 3, s / 2, y + 3);
        g.fill();
      }
    }
    g.strokeStyle = "#8f8a48";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(s / 2, s);
    g.lineTo(s / 2, s * 0.05);
    g.stroke();
  });

/** A spray of broad leaves for bushes and tree crowns. */
const leaves = () =>
  canvas(512, (g, s) => {
    const r = random(41);
    for (let i = 0; i < 150; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * s * 0.42;
      g.save();
      g.translate(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d);
      g.rotate(a + (r() - 0.5) * 1.6);
      const shade = 0.45 + r() * 0.6 + (i / 90) * 0.15;
      const l = s * (0.036 + r() * 0.034);
      g.fillStyle = `rgb(${66 * shade},${82 * shade},${38 * shade})`;
      g.beginPath();
      g.moveTo(-l, 0);
      g.quadraticCurveTo(0, -l * 0.52, l, 0);
      g.quadraticCurveTo(0, l * 0.52, -l, 0);
      g.fill();
      g.strokeStyle = `rgba(190,205,120,${0.25 * shade})`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-l, 0);
      g.lineTo(l, 0);
      g.stroke();
      g.restore();
    }
  });

/** Blades of beach grass, drier towards the tips. */
const grass = () =>
  canvas(256, (g, s) => {
    const r = random(63);
    for (let i = 0; i < 46; i++) {
      const x = s * (0.5 + (r() - 0.5) * 0.5);
      const tip = x + (r() - 0.5) * s * 0.75;
      const top = s * (0.04 + r() * 0.5);
      const w = 3 + r() * 3;
      const paint = g.createLinearGradient(0, s, 0, top);
      const k = 0.65 + r() * 0.5;
      paint.addColorStop(0, `rgb(${52 * k},${62 * k},${28 * k})`);
      paint.addColorStop(1, `rgb(${168 * k},${156 * k},${92 * k})`);
      g.fillStyle = paint;
      g.beginPath();
      g.moveTo(x - w, s);
      g.quadraticCurveTo(x, s * 0.55, tip, top);
      g.quadraticCurveTo(x + w, s * 0.6, x + w, s);
      g.fill();
    }
  });

/** The torn page: lines of many scripts around one missing word. */
const page = () =>
  canvas(512, (g, s) => {
    g.fillStyle = "#cdb886";
    g.fillRect(0, 0, s, s);
    const r = random(88);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},20,${r() * 0.07})`;
      g.beginPath();
      g.arc(r() * s, r() * s, r() * 26, 0, 7);
      g.fill();
    }
    g.fillStyle = "#3a2714";
    g.textAlign = "center";
    g.font = "26px Georgia, serif";
    const lines = ["verbum · λόγος · शब्द · كلمة", "слово · słowo · orð · focal", "言葉 · 말 · 词 · คำ · từ", "palabra · mot · parola", "neno · igama · ọ̀rọ̀ · kupu", "szó · sana · kelime · hitz", "పదం · சொல் · শব্দ · ಪದ"];
    lines.forEach((l, i) => g.fillText(l, s / 2, 70 + i * 62 + (i > 3 ? 0 : 0)));
    g.strokeStyle = "#3a2714";
    g.lineWidth = 2;
    g.strokeRect(26, 26, s - 52, s - 52);
  });

const emblem = () =>
  canvas(512, (g, s) => {
    g.fillStyle = "#12100f";
    g.fillRect(0, 0, s, s);
    g.translate(s / 2, s / 2);
    // Crossed quills over an open eye: the mark of the Lexicon, not a skull.
    g.strokeStyle = g.fillStyle = "#d8cfbb";
    g.lineWidth = 13;
    for (const side of [-1, 1]) {
      g.save();
      g.rotate(side * 0.72);
      g.beginPath();
      g.moveTo(0, 190);
      g.lineTo(0, -120);
      g.stroke();
      g.beginPath();
      g.moveTo(0, -210);
      g.quadraticCurveTo(56, -120, 6, 10);
      g.quadraticCurveTo(-46, -110, 0, -210);
      g.fill();
      g.restore();
    }
    g.fillStyle = "#12100f";
    g.beginPath();
    g.ellipse(0, 0, 118, 66, 0, 0, 7);
    g.fill();
    g.lineWidth = 11;
    g.beginPath();
    g.ellipse(0, 0, 104, 52, 0, 0, 7);
    g.stroke();
    g.fillStyle = "#d8cfbb";
    g.beginPath();
    g.arc(0, 0, 27, 0, 7);
    g.fill();
  });

export type Materials = ReturnType<typeof createMaterials>;

/** Leaves, cloth and wax let some light through: add a soft glow where the sun is behind them. */
export function translucent(material: MeshStandardMaterial, amount: number) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
       #if NUM_DIR_LIGHTS > 0
         float behind = max(dot(-normal, directionalLights[0].direction), 0.) * .7 + pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.), 3.) * .6;
         reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * behind * ${amount.toFixed(2)};
       #endif`,
    );
  };
  return material;
}

export function createMaterials(q: Quality) {
  const S = q.texture;
  const owned: Texture[] = [];
  const keep = <T extends Texture>(t: T, repeat?: [number, number]): T => {
    owned.push(t);
    if (repeat) {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(...repeat);
    }
    return t;
  };
  const set = (maps: { map: DataTexture; normalMap: DataTexture; roughnessMap: DataTexture }) => {
    Object.values(maps).forEach((t) => keep(t));
    return maps;
  };

  // Four noises in one tiling texture, shared by clouds, terrain and foam.
  const n1 = fbm(S, S, 4, 4, 6, 1);
  const n2 = fbm(S, S, 8, 8, 6, 2);
  const n3 = fbm(S, S, 32, 32, 4, 3);
  const noise = keep(paint(S, S, false, (i) => [cap((n1[i] - 0.5) * 1.9 + 0.5) * 255, cap((n2[i] - 0.5) * 1.9 + 0.5) * 255, cap((n3[i] - 0.5) * 1.6 + 0.5) * 255]));
  const rippleHeight = new Float32Array(S * S);
  const ra = fbm(S, S, 8, 8, 5, 4);
  const rb = fbm(S, S, 16, 16, 4, 6);
  for (let i = 0; i < rippleHeight.length; i++) rippleHeight[i] = 1 - Math.abs(ra[i] * 2 - 1) + (1 - Math.abs(rb[i] * 2 - 1)) * 0.45;
  const ripples = keep(normals(rippleHeight, S, S, S / 60));
  const rockHeight = new Float32Array(S * S);
  for (let i = 0; i < rockHeight.length; i++) rockHeight[i] = (1 - Math.abs(n1[i] * 2 - 1)) * 1.4 + n2[i] * 0.8 + n3[i] * 0.35;
  const rockNormal = keep(normals(rockHeight, S, S, S / 85));

  // Foam is a lace of bubbles: bright walls between round gaps, at two sizes.
  const cells = new Float32Array(S * S);
  const dots = random(207);
  for (const [n, weight] of [[14, 0.62], [34, 0.38]]) {
    const at = Array.from({ length: n * n }, () => [dots(), dots()]);
    for (let y = 0, i = 0; y < S; y++)
      for (let x = 0; x < S; x++, i++) {
        const u = (x / S) * n + (n1[i] - 0.5) * 1.4;
        const v = (y / S) * n + (n2[i] - 0.5) * 1.4;
        const cx = Math.floor(u);
        const cy = Math.floor(v);
        let near = 9;
        let next = 9;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const p = at[((cy + dy + n * 4) % n) * n + ((cx + dx + n * 4) % n)];
            const d = Math.hypot(cx + dx + p[0] - u, cy + dy + p[1] - v);
            if (d < near) [near, next] = [d, near];
            else if (d < next) next = d;
          }
        cells[i] += weight * cap(1 - (next - near) * 2.4);
      }
  }
  const foam = keep(paint(S, S, false, (i) => [cells[i] * 255, cap(cells[i] * 0.45 + n3[i] * 0.6) * 255, n1[i] * 255]));

  const hullMaps = set(planks(S, 12, [44, 26, 16], [104, 66, 38], [66, 56, 48], 101));
  const deckMaps = set(planks(S, 14, [94, 72, 50], [168, 138, 102], [122, 112, 98], 131));
  const stoneMaps = set(masonry(S));

  const weave = fbm(S, S, 64, 64, 3, 151);
  const stain = fbm(S, S, 4, 4, 5, 161);
  const sailHeight = new Float32Array(S * S);
  for (let i = 0; i < sailHeight.length; i++) {
    const seam = Math.abs((((i % S) / S) * 6) % 1 - 0.5) * 2;
    sailHeight[i] = weave[i] * 0.5 + (seam > 0.96 ? 0.6 : 0);
  }
  const sailNormal = keep(normals(sailHeight, S, S, 1.6));
  const sailColor = (a: RGB, b: RGB) =>
    keep(
      paint(S, S, true, (i) => {
        const seam = Math.abs((((i % S) / S) * 6) % 1 - 0.5) * 2;
        const y = Math.floor(i / S) / S;
        return mix(mix(a, b, cap((stain[i] - 0.35) * 1.7)), [70, 56, 42], (seam > 0.965 ? 0.32 : 0) + cap(0.12 - y) * 1.6);
      }),
    );
  const sail = (map: DataTexture) => translucent(new MeshStandardMaterial({ map, normalMap: sailNormal, roughness: 0.92, side: DoubleSide }), 0.2);
  const rockColor = keep(
    paint(S, S, true, (i) => mix(mix([72, 66, 58], [158, 146, 124], cap(rockHeight[i] * 0.55 - 0.25)), [70, 78, 46], cap((n2[i] - 0.56) * 4) * 0.55)),
  );

  const timber = (color: number, maps = hullMaps, roughnessValue = 1) => new MeshStandardMaterial({ ...maps, color, roughness: roughnessValue });
  const plant = (map: Texture, amount: number) => {
    const m = new MeshStandardMaterial({ map, alphaTest: 0.42, side: DoubleSide, roughness: 0.68 });
    return translucent(m, amount);
  };
  const all = {
    hull: timber(0xffffff),
    hullDark: timber(0x6a5a52),
    hullBlack: timber(0x4b464a),
    deck: timber(0xffffff, deckMaps),
    trim: new MeshStandardMaterial({ color: 0x8b6a2c, roughness: 0.42, metalness: 0.65, normalMap: rockNormal }),
    rope: new MeshStandardMaterial({ color: 0x3b2f22, roughness: 0.95 }),
    iron: new MeshStandardMaterial({ color: 0x2a2a2d, roughness: 0.48, metalness: 0.85, normalMap: rockNormal }),
    gold: new MeshStandardMaterial({ color: 0xf0b445, roughness: 0.24, metalness: 1 }),
    sail: sail(sailColor([206, 194, 170], [150, 134, 108])),
    sailDark: sail(sailColor([88, 32, 28], [48, 22, 22])),
    flag: translucent(new MeshStandardMaterial({ map: keep(emblem()), roughness: 0.9, side: DoubleSide }), 0.3),
    glass: new MeshStandardMaterial({ color: 0x3a2410, emissive: new Color(0xffa040), emissiveIntensity: 0.6, roughness: 0.3 }),
    stone: new MeshStandardMaterial({ ...stoneMaps, roughness: 1 }),
    bark: new MeshStandardMaterial({ map: hullMaps.map, color: 0xb7a88f, normalMap: rockNormal, roughness: 0.95 }),
    frond: plant(keep(frond()), 0.38),
    leaves: plant(keep(leaves()), 0.32),
    grass: plant(keep(grass()), 0.12),
    page: new MeshStandardMaterial({ map: keep(page()), roughness: 0.9, side: DoubleSide, emissive: new Color(0xffc870), emissiveIntensity: 0 }),
    rock: new MeshStandardMaterial({ roughness: 0.94, normalMap: rockNormal, map: rockColor }),
    skin: new MeshPhysicalMaterial({ color: 0x94694f, roughness: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.6, normalMap: rockNormal }),
    skinPale: new MeshPhysicalMaterial({ color: 0xa38672, roughness: 0.62, clearcoat: 0.1, normalMap: rockNormal }),
    coat: new MeshStandardMaterial({ color: 0x1b2a47, roughness: 0.88, normalMap: sailNormal }),
    coatRed: new MeshStandardMaterial({ color: 0x521a18, roughness: 0.86, normalMap: sailNormal }),
    coatGreen: new MeshStandardMaterial({ color: 0x24402f, roughness: 0.88, normalMap: sailNormal }),
    coatPlum: new MeshStandardMaterial({ color: 0x40233f, roughness: 0.88, normalMap: sailNormal }),
    coatAsh: new MeshStandardMaterial({ color: 0x4c4a48, roughness: 0.95, normalMap: sailNormal }),
    coatInk: new MeshStandardMaterial({ color: 0x0c0d13, roughness: 0.8, normalMap: sailNormal }),
    coatSand: new MeshStandardMaterial({ color: 0x7a5f3c, roughness: 0.9, normalMap: sailNormal }),
    skinDark: new MeshPhysicalMaterial({ color: 0x5a3a29, roughness: 0.55, clearcoat: 0.1, normalMap: rockNormal }),
    linen: new MeshStandardMaterial({ color: 0x9a8c72, roughness: 0.95, normalMap: sailNormal }),
    breeches: new MeshStandardMaterial({ color: 0x4f4435, roughness: 0.92, normalMap: sailNormal }),
    waistcoat: new MeshStandardMaterial({ color: 0x6b5530, roughness: 0.75, normalMap: sailNormal }),
    leather: new MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.55, normalMap: rockNormal }),
    hair: new MeshStandardMaterial({ color: 0x1a120d, roughness: 0.78 }),
    hairGrey: new MeshStandardMaterial({ color: 0x5c554c, roughness: 0.8 }),
    eye: new MeshPhysicalMaterial({ color: 0xb9b0a2, roughness: 0.18, clearcoat: 1 }),
    iris: new MeshPhysicalMaterial({ color: 0x20140c, roughness: 0.1, clearcoat: 1 }),
    steel: new MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.2, metalness: 1 }),
  };
  for (const m of [all.trim, all.iron, all.leather]) m.normalScale.setScalar(0.35);
  for (const m of [all.skin, all.skinPale]) m.normalScale.setScalar(0.14);
  for (const m of [all.coat, all.coatRed, all.linen]) m.normalScale.setScalar(0.7);
  all.stone.normalScale.setScalar(1.1);
  return {
    ...all,
    noise,
    foam,
    ripples,
    cloth: sailNormal,
    rockNormal,
    dispose() {
      owned.forEach((t) => t.dispose());
      Object.values(all).forEach((m) => m.dispose());
    },
  };
}
