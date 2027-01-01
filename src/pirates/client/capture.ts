/**
 * Winning a word. Its letters, or the answers it offers, come out of the stone as solid pieces and hang in front of you.
 * The pieces are drawn here; the page lays real buttons over them, so that fingers, mice, keyboards and screen readers all work.
 */
import { CanvasTexture, Color, Group, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, type PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clamp } from "@/voyage/noise";
import type { Lesson, Puzzle } from "../shared/protocol";

const FONT = '"IM Fell English", "Noto Serif Devanagari", Georgia, serif';
/** Everything is laid out about three metres off and then shrunk towards the eye, which looks the same. */
export const NEAR = 0.34;
interface Piece {
  /** `l3` is the fourth loose letter, `s0` the first empty place, `o1` the second answer. */
  key: string;
  mesh: Mesh;
  at: Vector3;
  goal: Vector3;
  turn: number;
  scale: number;
  goalScale: number;
  size: [number, number];
  shake: number;
  heat: number;
  goalHeat: number;
  delay: number;
}
/** A spot on the screen for the page to put a button on. */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}
function plate(text: string, w: number, h: number, style: "letter" | "answer" | "empty" | "word"): { face: CanvasTexture; glow: CanvasTexture } {
  const k = 256 / Math.max(w, h);
  const draw = (glow: boolean) => {
    const c = document.createElement("canvas");
    c.width = Math.round(w * k * (style === "answer" ? 2 : 1));
    c.height = Math.round(h * k * (style === "answer" ? 2 : 1));
    const x = c.getContext("2d")!;
    // The glowing copy keeps a dim picture of the plate itself, so that it can be read at night.
    x.fillStyle = glow ? (style === "answer" ? "#77683f" : style === "empty" ? "#17120c" : "#2b2013") : style === "answer" ? "#dcc595" : style === "empty" ? "#3a2f22" : "#55432c";
    x.fillRect(0, 0, c.width, c.height);
    if (!glow) {
      // Grain and worn edges.
      for (let i = 0; i < 900; i++) {
        x.fillStyle = `rgba(${Math.random() < 0.5 ? "20,12,4" : "255,240,205"},${Math.random() * 0.07})`;
        x.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 14, 1 + Math.random() * 2);
      }
      x.strokeStyle = style === "answer" ? "#8a6a35" : "#c99a45";
      x.lineWidth = c.height * 0.035;
      x.strokeRect(x.lineWidth * 1.6, x.lineWidth * 1.6, c.width - x.lineWidth * 3.2, c.height - x.lineWidth * 3.2);
    }
    if (text) {
      let size = c.height * (style === "answer" ? 0.4 : 0.68);
      x.textAlign = "center";
      x.textBaseline = "middle";
      const lines = [text];
      x.font = `400 ${size}px ${FONT}`;
      const wide = c.width * 0.86;
      if (x.measureText(text).width > wide && style === "answer" && text.includes(" ")) {
        // Long answers break in two near the middle.
        const words = text.split(" ");
        let cutAt = 1;
        for (let i = 1; i < words.length; i++) if (Math.abs(words.slice(0, i).join(" ").length - text.length / 2) < Math.abs(words.slice(0, cutAt).join(" ").length - text.length / 2)) cutAt = i;
        lines.splice(0, 1, words.slice(0, cutAt).join(" "), words.slice(cutAt).join(" "));
      }
      while (size > 10 && Math.max(...lines.map((l) => x.measureText(l).width)) > wide) {
        size *= 0.94;
        x.font = `400 ${size}px ${FONT}`;
      }
      x.fillStyle = glow ? (style === "answer" ? "#1a0f04" : "#ffd98a") : style === "answer" ? "#2a1a0c" : "#ffe3a3";
      lines.forEach((l, i) => x.fillText(l, c.width / 2, c.height * 0.53 + (i - (lines.length - 1) / 2) * size * 1.05));
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { face: draw(false), glow: draw(true) };
}

export class Capture {
  readonly group = new Group();
  private pieces = new Map<string, Piece>();
  private age = 0;
  private won = -1;
  private aspect = 1;
  private from = new Vector3();
  private letters: string[] = [];
  private placed: number[] = [];
  private word: Mesh | null = null;
  /** Called every frame with where each piece is on the screen. */
  onSpots: ((spots: Map<string, Spot>) => void) | null = null;
  private spots = new Map<string, Spot>();

  constructor(
    private camera: PerspectiveCamera,
    readonly puzzle: Puzzle,
    /** Where the word comes out of, in the world. */
    source: Vector3,
    private burst: (at: Vector3, count: number) => void,
  ) {
    // Small and close, so that nobody and nothing can stand in front of it.
    this.group.scale.setScalar(NEAR);
    camera.add(this.group);
    this.group.updateWorldMatrix(true, false);
    this.from.copy(source).applyMatrix4(camera.matrixWorldInverse).divideScalar(NEAR);
    this.from.z = Math.min(this.from.z, -2);
    this.letters = puzzle.letters ?? [];
    this.placed = [...(puzzle.placed ?? [])];
    if (puzzle.options) puzzle.options.forEach((o, i) => this.add(`o${i}`, o, "answer", i));
    else {
      for (let i = 0; i < (puzzle.length ?? puzzle.letters?.length ?? 0); i++) this.add(`s${i}`, "", "empty", i);
      this.letters.forEach((l, i) => this.add(`l${i}`, l, "letter", i));
      // In a chorus, the letters the other voice holds stay dim.
      if (puzzle.mine) this.letters.forEach((_, i) => !puzzle.mine!.includes(i) && (this.pieces.get(`l${i}`)!.goalHeat = 0.12));
    }
    this.layout(camera.aspect);
  }
  private add(key: string, text: string, style: "letter" | "answer" | "empty", i: number) {
    const size: [number, number] = style === "answer" ? [1.25, 0.34] : [0.3, 0.36];
    const { face, glow } = plate(text, ...size, style);
    const edge = new MeshStandardMaterial({ color: style === "answer" ? 0xb08f55 : 0xc9953c, roughness: 0.34, metalness: style === "answer" ? 0 : 0.85, emissive: 0x6b4512, emissiveIntensity: 0.35, transparent: true });
    const front = new MeshStandardMaterial({ map: face, emissiveMap: glow, emissive: new Color(1, 1, 1), emissiveIntensity: 0.5, roughness: 0.7, transparent: true });
    const g = new RoundedBoxGeometry(size[0], size[1], 0.06, 3, 0.026);
    const mesh = new Mesh(g, [edge, edge, edge, edge, front, edge] as Material[]);
    // Drawn over the scenery, so that no bush can stand in front of an answer.
    for (const m of [edge, front]) m.depthTest = true;
    mesh.renderOrder = 20;
    mesh.position.copy(this.from);
    mesh.scale.setScalar(0.01);
    this.group.add(mesh);
    this.pieces.set(key, { key, mesh, at: this.from.clone(), goal: new Vector3(), turn: Math.random() * 6, scale: 0.01, goalScale: 1, size, shake: 0, heat: 0.5, goalHeat: 0.5, delay: 0.25 + i * 0.055 + (style === "empty" ? 0 : 0.3) });
  }

  /** Sets the pieces out to suit the shape of the screen. */
  private layout(aspect: number) {
    this.aspect = aspect;
    const depth = 2.9;
    const tall = Math.tan((this.camera.fov * Math.PI) / 360) * depth;
    const wide = tall * aspect;
    const row = (keys: string[], y: number, size: number, gap: number, arc: number) => {
      const step = size + gap;
      keys.forEach((k, i) => {
        const p = this.pieces.get(k)!;
        const u = i - (keys.length - 1) / 2;
        p.goal.set(u * step, y - Math.abs(u * step) ** 2 * arc, -depth + Math.abs(u * step) * 0.12);
        p.goalScale = size / p.size[0];
      });
    };
    const keys = (c: string) => [...this.pieces.keys()].filter((k) => k[0] === c);
    const upright = aspect < 0.9;
    const options = keys("o");
    if (options.length) {
      const across = upright ? 1 : options.length > 3 || wide < 1.7 ? 2 : Math.min(options.length, 3);
      const size = Math.min(1.3, (wide * 1.8) / across - 0.1);
      const rows = Math.ceil(options.length / across);
      const high = (size / 1.25) * 0.34 + 0.09;
      for (let j = 0; j < rows; j++) row(options.slice(j * across, (j + 1) * across), (upright ? 0.02 : -0.12) * tall + ((rows - 1) / 2 - j) * high, size, 0.1, 0);
      return;
    }
    const sockets = keys("s");
    const most = Math.floor((wide * 1.86) / 0.2);
    const size = clamp((wide * 1.84) / Math.min(Math.max(sockets.length, 5), most) - 0.045, 0.15, 0.3);
    const fit = Math.max(3, Math.floor((wide * 1.86) / (size + 0.045)));
    const rows = Math.ceil(sockets.length / fit);
    for (let j = 0; j < rows; j++) row(sockets.slice(j * fit, (j + 1) * fit), tall * (upright ? 0.2 : 0.16) + (rows - 1 - j) * size * 1.35, size, 0.045, 0.02);
    const loose = this.letters.map((_, i) => `l${i}`).filter((k) => !this.placed.includes(Number(k.slice(1))));
    const all = this.letters.length;
    const per = Math.min(fit, upright ? Math.max(4, Math.ceil(all / 2)) : Math.max(5, Math.ceil(all / (all > 9 ? 2 : 1))));
    // Loose letters keep their own places when others leave.
    for (let j = 0; j * per < all; j++) {
      const line = this.letters.map((_, i) => `l${i}`).slice(j * per, (j + 1) * per);
      const step = size * 1.08 + 0.06;
      line.forEach((k, i) => {
        if (!loose.includes(k)) return;
        const u = i - (line.length - 1) / 2;
        const p = this.pieces.get(k)!;
        p.goal.set(u * step, -tall * (upright ? 0.14 : 0.24) - j * size * 1.45 - u * u * 0.012, -depth + Math.abs(u) * 0.03);
        p.goalScale = (size * 1.08) / p.size[0];
      });
    }
    this.placed.forEach((n, i) => {
      const p = this.pieces.get(`l${n}`)!;
      p.goal.copy(this.pieces.get(`s${i}`)!.goal).setZ(-depth + 0.06);
      p.goalScale = size / p.size[0];
    });
  }

  // ------------------------------------------------------------ From the page

  /** Shows these letters in the places, in this order. */
  arrange(placed: number[]) {
    for (const n of placed) if (!this.placed.includes(n)) this.pieces.get(`l${n}`)!.goalHeat = 1.5;
    for (const n of this.placed) if (!placed.includes(n)) this.pieces.get(`l${n}`)!.goalHeat = 0.5;
    this.placed = [...placed];
    this.layout(this.aspect);
  }
  hover(key: string | null) {
    for (const p of this.pieces.values()) if (p.key[0] !== "s" && !this.placed.includes(Number(p.key.slice(1)))) p.goalHeat = p.key === key ? 1.25 : 0.5;
  }
  /** These were wrong. */
  refuse(keys?: string[]) {
    for (const p of this.pieces.values()) if (!keys || keys.includes(p.key)) p.shake = 0.5;
  }
  /** The word comes together in its own script, and then belongs to you. */
  win(lesson: Lesson | undefined) {
    this.won = 0;
    for (const p of this.pieces.values()) {
      p.goalHeat = 2.6;
      p.goal.set((Math.random() - 0.5) * 0.5, 0.18 + (Math.random() - 0.5) * 0.25, -2.7);
      p.goalScale *= 0.25;
      p.delay = this.age;
    }
    if (!lesson) return;
    const w = Math.min(2.3, 0.34 * Math.max(3, [...lesson.text].length) * 0.72 + 0.3);
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 320;
    const x = c.getContext("2d")!;
    x.textAlign = "center";
    x.textBaseline = "middle";
    let size = 200;
    x.font = `400 ${size}px ${FONT}`;
    while (x.measureText(lesson.text).width > 940) x.font = `400 ${(size *= 0.94)}px ${FONT}`;
    x.fillStyle = "#fff";
    x.fillText(lesson.text, 512, 170);
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    // Bright enough to bloom by itself. It writes its depth, so that the lens stays focused on it.
    const m = new MeshBasicMaterial({ map, color: new Color(3.2, 2.35, 1.1), transparent: true, opacity: 0, alphaTest: 0.02, fog: false });
    this.word = new Mesh(new PlaneGeometry(Math.max(w, 1.5), Math.max(w, 1.5) * 0.3125), m);
    this.word.position.set(0, 0.18, -2.6);
    this.word.renderOrder = 22;
    this.group.add(this.word);
  }

  update(delta: number, time: number, width: number, height: number) {
    this.age += delta;
    if (Math.abs(this.camera.aspect - this.aspect) > 0.01 && this.won < 0) this.layout(this.camera.aspect);
    const v = new Vector3();
    this.spots.clear();
    for (const p of this.pieces.values()) {
      if (this.age < p.delay) continue;
      // Out of the stone in a curve, quick at first and gentle at the end.
      const k = 1 - Math.exp(-delta * (this.won >= 0 ? 6 : 7.5));
      p.at.lerp(p.goal, k);
      p.scale += (p.goalScale - p.scale) * k;
      p.turn *= Math.exp(-delta * 4.6);
      p.shake = Math.max(0, p.shake - delta);
      p.heat += (p.goalHeat - p.heat) * (1 - Math.exp(-delta * 10));
      const i = p.key.charCodeAt(1);
      const float = p.key[0] === "s" ? 0 : 0.008;
      p.mesh.position.set(p.at.x + Math.sin(p.shake * 42) * p.shake * 0.06, p.at.y + Math.sin(time * 1.5 + i) * float, p.at.z);
      p.mesh.rotation.set(Math.sin(time * 0.9 + i) * 0.05 * (float ? 1 : 0), p.turn + Math.sin(time * 0.7 + i * 2) * 0.09 * (float ? 1 : 0), 0);
      p.mesh.scale.setScalar(Math.max(0.001, p.scale));
      const front = (p.mesh.material as MeshStandardMaterial[])[4];
      front.emissiveIntensity = p.heat * (p.shake > 0 ? 0.3 : 1);
      front.color.setRGB(1, p.shake > 0 ? 0.45 : 1, p.shake > 0 ? 0.4 : 1);
      if (this.won >= 0) for (const m of p.mesh.material as Material[]) m.opacity = clamp(1 - (this.won - 0.35) * 2.4);
      if (this.won < 0) {
        v.copy(p.mesh.position).applyMatrix4(this.camera.projectionMatrix);
        const s = this.camera.projectionMatrix.elements;
        const w = ((p.size[0] * p.scale) / -p.mesh.position.z) * s[0] * width * 0.5;
        const h = ((p.size[1] * p.scale) / -p.mesh.position.z) * s[5] * height * 0.5;
        this.spots.set(p.key, { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, w, h });
      }
    }
    if (this.won >= 0) {
      const before = this.won;
      this.won += delta;
      if (before < 0.5 && this.won >= 0.5) this.burst(v.set(0, 0.18, -2.6).applyMatrix4(this.group.matrixWorld), 60);
      if (this.word) {
        const t = clamp((this.won - 0.45) * 2.2);
        const m = this.word.material as MeshBasicMaterial;
        m.opacity = t;
        this.word.scale.setScalar(0.7 + 0.3 * (1 - (1 - t) ** 3));
        // It rises out of the way of what is said about it.
        this.word.position.y = 0.18 + clamp((this.won - 1.1) * 1.3) * 0.34;
      }
    }
    this.onSpots?.(this.spots);
  }
  dispose() {
    this.group.traverse((o) => {
      const mesh = o as Mesh;
      mesh.geometry?.dispose();
      for (const m of (Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) as MeshStandardMaterial[]) {
        m.map?.dispose();
        m.emissiveMap?.dispose();
        m.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
