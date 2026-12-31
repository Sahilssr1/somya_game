import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from "three";
import { addBeams, addDesk, addDust, goldLeaf } from "./desk";
import { ease, type SceneFactory, Stage } from "./stage";
import { fbm, loadGlyphs, normals, paperGrain, serif } from "./textures";

export interface LetterProps {
  text: string;
  lives: number;
  maxLives: number;
  won: boolean;
}
const W = 7.4;
const H = 4.7;

/** The idiom, set in the brand's italic on a sheet of cotton paper. */
function print(text: string, family: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1480;
  c.height = 940;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f6efdf";
  g.fillRect(0, 0, c.width, c.height);
  const quote = `“${text}”`;
  let size = 190;
  let lines: string[] = [];
  for (; size > 60; size -= 6) {
    g.font = `italic 400 ${size}px ${family}`;
    lines = [];
    let line = "";
    for (const word of quote.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > 1220 && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (lines.length * size * 1.08 < 560 && lines.every((l) => g.measureText(l).width <= 1220)) break;
  }
  g.fillStyle = "#14223a";
  g.textAlign = "center";
  g.textBaseline = "middle";
  lines.forEach((l, i) => g.fillText(l, c.width / 2, 385 + (i - (lines.length - 1) / 2) * size * 1.08));
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export const create: SceneFactory<LetterProps> = async (host, first, { calm, onLost }) => {
  const family = serif();
  await loadGlyphs(first.text, family, 400, "italic");
  const stage = new Stage(host, calm, onLost);
  const { fx } = stage;
  stage.light({ x: -6, y: 4.6, z: 5, reach: 7, window: true, bar: 0.13, fill: 0.5 });
  stage.sun.intensity = 2.8;
  addDesk(stage, 40, 30);
  addBeams(stage, [[-2.6, 2, 2.2], [2.4, 2.6, 2.4]], 9, 2.2, 0.06);
  const dust = addDust(stage, stage.small ? 30 : 70, new Vector3(11, 7, 3));

  const grain = paperGrain(256);
  for (const t of Object.values(grain)) t.repeat.set(4, 2.5);
  const sheet = new PlaneGeometry(W, H, 48, 32);
  const p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Corners lift a little, as a folded letter does.
    const x = p.getX(i) / (W / 2);
    const y = p.getY(i) / (H / 2);
    p.setZ(i, 0.05 + 0.13 * Math.max(0, x * y) ** 3.2 + 0.07 * Math.max(0, -x * y) ** 4 + 0.012 * Math.sin(y * 9));
  }
  sheet.computeVertexNormals();
  const paper = new Mesh(
    sheet,
    new MeshStandardMaterial({ map: print(first.text, family), normalMap: fx.normals ? grain.normalMap : null, roughnessMap: fx.roughness ? grain.roughnessMap : null, roughness: fx.roughness ? 1 : 0.5 }),
  );
  paper.material.normalScale.setScalar(0.28);
  paper.castShadow = paper.receiveShadow = true;
  const letter = new Group();
  letter.add(paper);
  letter.rotation.z = 0.018;
  stage.scene.add(letter);

  // Wax seals, one for each life. Thin edges glow a little, as wax does with light behind it.
  const press = fbm(128, 128, 4, 4, 4, 91);
  const wax = (color: number, glow: number) => {
    const m = new MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.3, normalMap: fx.normals ? normals(press, 128, 128, 5) : null });
    m.normalScale.setScalar(0.45);
    if (fx.wax)
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `float edge = pow(1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 1.6);
           outgoingLight += diffuseColor.rgb * edge * ${glow.toFixed(2)};
           #include <opaque_fragment>`,
        );
      };
    return m;
  };
  const red = wax(0xb3161c, 0.9);
  const spent = wax(0x5d3a36, 0.15);
  const gold = wax(0xd9a32c, 0.6);
  /** Half of a poured disc: uneven rim, flat pressed centre. */
  const half = (side: number, seed: number) => {
    const g = new CylinderGeometry(0.36, 0.42, 0.13, 40, 3, false, side * Math.PI, Math.PI);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i);
      const z = a.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.05) continue;
      const angle = Math.atan2(z, x);
      const k = 1 + 0.07 * Math.sin(angle * 3 + seed) + 0.045 * Math.sin(angle * 7 + seed * 2.3);
      a.setX(i, x * k);
      a.setZ(i, z * k);
    }
    g.computeVertexNormals();
    return g.rotateX(Math.PI / 2);
  };
  const stampGeometry = new CylinderGeometry(0.25, 0.27, 0.03, 40).rotateX(Math.PI / 2);
  const makeSeal = (material: MeshPhysicalMaterial, seed: number) => {
    const seal = new Group();
    const parts = [half(0, seed), half(1, seed)].map((geometry) => {
      const part = new Mesh(geometry, material);
      part.castShadow = part.receiveShadow = true;
      seal.add(part);
      return part;
    });
    const stamp = new Mesh(stampGeometry, material);
    stamp.position.z = 0.058;
    stamp.receiveShadow = true;
    seal.add(stamp);
    return { seal, parts, stamp };
  };
  const seals = Array.from({ length: first.maxLives }, (_, i) => {
    const s = makeSeal(red, i * 1.7 + 1);
    s.seal.position.set((i - (first.maxLives - 1) / 2) * 1.02, -1.62, 0.12);
    s.seal.rotation.z = i * 1.3;
    letter.add(s.seal);
    return s;
  });

  stage.onResize = () => {
    const reach = stage.fit(W + 0.9, H + 0.7) * 1.03;
    stage.camera.position.set(0.2, -reach * 0.24, reach * 0.97);
    stage.camera.lookAt(0, -0.05, 0);
  };
  stage.ambient = !calm;
  stage.onFrame = (time) => dust(time);

  let props: LetterProps = { ...first, lives: first.maxLives, won: false };
  const sync = (next: LetterProps, opening: boolean) => {
    for (let i = next.lives; i < props.lives; i++) {
      const { parts, stamp, seal } = seals[i];
      for (const m of [...parts, stamp]) m.material = spent;
      stamp.visible = false;
      const turn = seal.rotation.z;
      stage.tween(opening ? 1 : 560, (v) => {
        parts[0].position.set(0, -0.1 * v, 0);
        parts[1].position.set(0.02 * v, 0.1 * v, 0.02 * v);
        parts[0].rotation.z = -0.16 * v;
        parts[1].rotation.z = 0.12 * v;
        seal.position.z = 0.12 + Math.sin(v * Math.PI) * 0.22;
        seal.rotation.z = turn + Math.sin(v * Math.PI * 4) * 0.06 * (1 - v);
      });
    }
    if (next.won && !props.won) {
      const { seal } = makeSeal(gold, 4.4);
      seal.position.set(W / 2 - 0.95, H / 2 - 0.85, 0.14);
      seal.scale.setScalar(1.5);
      letter.add(seal);
      if (!opening) {
        stage.tween(620, (v) => (seal.position.z = 0.14 + (1 - v) * 3), { ease: ease.drop });
        setTimeout(() => goldLeaf(stage, [new Vector3(W / 2 - 0.95, H / 2 - 0.85, 0.2)], 60), 360);
      }
    }
    props = next;
    stage.wake();
  };
  sync(first, true);
  await stage.ready();
  return { update: (next) => sync(next, false), dispose: () => stage.dispose() };
};
