/** Smoke, spray, sparks, fire, rain and lightning. Two fixed pools of sprites, so nothing is created during play. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, type MeshStandardMaterial, NormalBlending, Points, type Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type PerspectiveCamera } from "three";
import type { Quality } from "./quality";
import type { Sky } from "./sky";

interface Kind {
  life: [number, number];
  size: [number, number];
  color: [string, string];
  alpha: number;
  gravity: number;
  drag: number;
  glow: boolean;
}
const KINDS = {
  smoke: { life: [1.6, 3.6], size: [1.1, 6.5], color: ["#d9d3c6", "#8b8984"], alpha: 0.5, gravity: 0.35, drag: 1.7, glow: false },
  darkSmoke: { life: [2, 4.6], size: [0.9, 5.5], color: ["#3b3531", "#191a1c"], alpha: 0.55, gravity: 1.3, drag: 0.8, glow: false },
  dust: { life: [0.5, 1.3], size: [0.22, 0.85], color: ["#c9b48d", "#a8977b"], alpha: 0.13, gravity: 0.15, drag: 2.6, glow: false },
  wisp: { life: [1.6, 3.6], size: [0.2, 1.7], color: ["#b9b2a6", "#8d8b88"], alpha: 0.13, gravity: 0.7, drag: 0.7, glow: false },
  spray: { life: [0.6, 1.4], size: [0.5, 2.3], color: ["#f4faf9", "#cfe2e2"], alpha: 0.3, gravity: -9, drag: 0.5, glow: false },
  mist: { life: [2.5, 5], size: [2.5, 8], color: ["#e6efee", "#dfe8e8"], alpha: 0.12, gravity: 0.1, drag: 0.4, glow: false },
  flash: { life: [0.08, 0.16], size: [1.6, 3.2], color: ["#fff0c0", "#ff8a2c"], alpha: 1, gravity: 0, drag: 0, glow: true },
  fire: { life: [0.3, 0.9], size: [0.9, 0.25], color: ["#ffc25c", "#d6330e"], alpha: 0.85, gravity: 3, drag: 1, glow: true },
  spark: { life: [0.2, 0.6], size: [0.045, 0.012], color: ["#fff3cf", "#ff8b2a"], alpha: 1, gravity: -9.8, drag: 0.5, glow: true },
  glint: { life: [0.9, 2.4], size: [0.02, 0.006], color: ["#ffe9a8", "#ffb93c"], alpha: 0.9, gravity: 0.12, drag: 0.7, glow: true },
  splinter: { life: [0.7, 1.7], size: [0.16, 0.1], color: ["#6d4a2e", "#38251a"], alpha: 1, gravity: -9.8, drag: 0.3, glow: false },
} satisfies Record<string, Kind>;
export type EffectName = keyof typeof KINDS;

class Pool {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private position: BufferAttribute;
  private look: BufferAttribute;
  private color: BufferAttribute;
  private live: { v: Vector3; age: number; life: number; kind: Kind; scale: number }[] = [];
  private next = 0;

  constructor(
    private size: number,
    glow: boolean,
    noise: Texture,
  ) {
    const g = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(size * 3), 3);
    this.look = new BufferAttribute(new Float32Array(size * 3), 3);
    this.color = new BufferAttribute(new Float32Array(size * 3), 3);
    g.setAttribute("position", this.position);
    g.setAttribute("look", this.look);
    g.setAttribute("color", this.color);
    for (let i = 0; i < size; i++) this.live.push({ v: new Vector3(), age: 1, life: 0, kind: KINDS.smoke as Kind, scale: 1 });
    this.points = new Points(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: glow ? AdditiveBlending : NormalBlending,
        uniforms: { height: { value: 800 }, noiseMap: { value: noise }, light: { value: new Color(1, 1, 1) }, glow: { value: glow ? 1 : 0 } },
        vertexShader: `attribute vec3 look, color; varying vec3 c; varying vec2 l; uniform float height;
          void main(){ c = color; l = look.yz; vec4 e = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * e; gl_PointSize = min(look.x * height * projectionMatrix[1][1] / max(-e.z, .1) * .5, 900.); }`,
        fragmentShader: `varying vec3 c; varying vec2 l; uniform sampler2D noiseMap; uniform vec3 light; uniform float glow;
          void main(){ vec2 p = gl_PointCoord - .5; float r = length(p) * 2.; if (r > 1. || l.x <= 0.) discard;
            float a = l.y * 6.28; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
            float n = texture2D(noiseMap, q * .55 + l.y).r;
            float body = glow > .5 ? pow(1. - r, 1.6) : smoothstep(1., .25, r + (n - .5) * .95);
            // Lit from above, so that smoke has a top and an underside.
            vec3 col = glow > .5 ? c * 2.2 : c * light * (.62 + .5 * smoothstep(.35, -.4, p.y + (n - .5) * .4));
            gl_FragColor = vec4(col, body * l.x);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
  }

  spawn(kind: Kind, at: Vector3, velocity: Vector3, spread: number, scale: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.size;
    const p = this.live[i];
    p.kind = kind;
    p.age = 0;
    p.life = kind.life[0] + Math.random() * (kind.life[1] - kind.life[0]);
    p.scale = scale * (0.7 + Math.random() * 0.6);
    // Points inside a sphere, denser towards the middle.
    const s = () => (Math.random() + Math.random() - 1) * spread;
    p.v.set(velocity.x + s(), velocity.y + s(), velocity.z + s());
    this.position.setXYZ(i, at.x + s() * 0.05, at.y + s() * 0.05, at.z + s() * 0.05);
    this.look.setZ(i, Math.random());
  }

  update(delta: number, height: number, light: Color) {
    this.points.material.uniforms.height.value = height;
    this.points.material.uniforms.light.value.copy(light);
    const a = new Color();
    const b = new Color();
    for (let i = 0; i < this.size; i++) {
      const p = this.live[i];
      if (p.age >= p.life) {
        this.look.setY(i, 0);
        continue;
      }
      p.age += delta;
      const t = Math.min(1, p.age / p.life);
      p.v.y += p.kind.gravity * delta;
      p.v.multiplyScalar(Math.exp(-p.kind.drag * delta));
      this.position.setXYZ(i, this.position.getX(i) + p.v.x * delta, this.position.getY(i) + p.v.y * delta, this.position.getZ(i) + p.v.z * delta);
      this.look.setX(i, (p.kind.size[0] + (p.kind.size[1] - p.kind.size[0]) * Math.sqrt(t)) * p.scale);
      this.look.setY(i, p.kind.alpha * Math.min(1, t * 12) * (1 - t) ** 1.2);
      a.set(p.kind.color[0]).lerp(b.set(p.kind.color[1]), t);
      this.color.setXYZ(i, a.r, a.g, a.b);
    }
    this.position.needsUpdate = this.look.needsUpdate = this.color.needsUpdate = true;
  }
}

export interface Ball {
  at: Vector3;
  v: Vector3;
  from: "player" | "enemy";
  live: boolean;
}

export class Effects {
  readonly balls: Ball[] = [];
  private smoke: Pool;
  private glow: Pool;
  private shot: InstancedMesh;
  private rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private bolt: LineSegments<BufferGeometry, LineBasicMaterial>;
  private strike = 4;
  private light = new Color();
  onThunder: ((distance: number) => void) | null = null;
  readonly all;

  constructor(scene: Scene, noise: Texture, iron: MeshStandardMaterial, private q: Quality) {
    this.smoke = new Pool(q.particles, false, noise);
    this.glow = new Pool(Math.round(q.particles * 0.7), true, noise);
    this.shot = new InstancedMesh(new SphereGeometry(0.16, 12, 8), iron, 24);
    this.shot.frustumCulled = false;
    this.shot.count = 0;
    const drops = q.level === "low" ? 700 : 2200;
    const p = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) {
      const [x, y, z] = [Math.random(), Math.random(), Math.random()];
      p.set([x, y, z, x, y, z], i * 6);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    this.rain = new LineSegments(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, eye: { value: new Vector3() }, amount: { value: 0 }, light: { value: new Color() } },
        vertexShader: `uniform float time; uniform vec3 eye; varying float a;
          void main(){ vec3 box = vec3(46., 26., 46.); vec3 s = position; vec3 p = s * box; p.y -= time * (24. + s.x * 7.); p.x += time * 5.; p = mod(p - eye, box) - box * .5 + eye;
            float end = float(gl_VertexID % 2); p += vec3(-.17, .85, 0.) * end; a = 1. - end; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
        fragmentShader: "uniform float amount; uniform vec3 light; varying float a; void main(){ gl_FragColor = vec4(light, a * .28 * amount); }",
      }),
    );
    this.rain.frustumCulled = false;
    this.bolt = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xdfe8ff, transparent: true, fog: false }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.all = [this.smoke.points, this.glow.points, this.shot, this.rain, this.bolt];
    scene.add(...this.all);
  }

  emit(name: EffectName, at: Vector3, count: number, velocity = new Vector3(), spread = 1, scale = 1) {
    const kind = KINDS[name] as Kind;
    const pool = kind.glow ? this.glow : this.smoke;
    const n = this.q.level === "low" ? Math.ceil(count * 0.5) : count;
    for (let i = 0; i < n; i++) pool.spawn(kind, at, velocity, spread, scale);
  }

  cannon(at: Vector3, way: Vector3) {
    this.emit("flash", at, 3, way.clone().multiplyScalar(6), 2, 1);
    this.emit("fire", at, 7, way.clone().multiplyScalar(11), 5, 0.8);
    this.emit("smoke", at, 13, way.clone().multiplyScalar(12), 6);
    this.emit("spark", at, 14, way.clone().multiplyScalar(17), 9);
  }
  splash(at: Vector3, size = 1) {
    this.emit("spray", at, Math.round(24 * size), new Vector3(0, 7.5 * size, 0), 4 * size, size);
    this.emit("mist", at, 3, new Vector3(0, 1.5, 0), 2, 0.7 * size);
  }
  impact(at: Vector3) {
    this.emit("flash", at, 2, new Vector3(), 1, 0.7);
    this.emit("fire", at, 12, new Vector3(0, 2, 0), 6);
    this.emit("splinter", at, 22, new Vector3(0, 5, 0), 11);
    this.emit("darkSmoke", at, 14, new Vector3(0, 2, 0), 4);
    this.emit("spark", at, 16, new Vector3(0, 4, 0), 12);
  }

  update(delta: number, time: number, sky: Sky, camera: PerspectiveCamera, pixels: number) {
    const n = sky.now;
    this.light.copy(n.sun).multiplyScalar(Math.min(1, n.power * 0.2)).add(new Color().copy(n.horizon).multiplyScalar(n.ambient * 0.55));
    this.smoke.update(delta, pixels, this.light);
    this.glow.update(delta, pixels, this.light);
    const m = new Matrix4();
    let count = 0;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (!b.live) {
        this.balls.splice(i, 1);
        continue;
      }
      if (count < 24) this.shot.setMatrixAt(count++, m.makeTranslation(b.at.x, b.at.y, b.at.z));
    }
    this.shot.count = count;
    this.shot.instanceMatrix.needsUpdate = true;

    this.rain.visible = n.rain > 0.02;
    if (this.rain.visible) {
      const u = this.rain.material.uniforms;
      u.time.value = time;
      u.eye.value.copy(camera.position);
      u.amount.value = n.rain;
      u.light.value.copy(this.light).multiplyScalar(1.4);
      this.strike -= delta * n.rain;
      if (this.strike < 0) this.lightning(camera, sky);
    }
    sky.flash = Math.max(0, sky.flash - delta * 3.4);
    // Real lightning flickers.
    if (this.bolt.visible) {
      this.bolt.material.opacity = sky.flash * (0.6 + Math.random() * 0.4);
      if (sky.flash <= 0.05) this.bolt.visible = false;
    }
  }

  private lightning(camera: PerspectiveCamera, sky: Sky) {
    this.strike = 5 + Math.random() * 9;
    const forward = camera.getWorldDirection(new Vector3());
    const angle = Math.atan2(forward.x, forward.z) + (Math.random() - 0.5) * 1.5;
    const distance = 500 + Math.random() * 700;
    const top = new Vector3(camera.position.x + Math.sin(angle) * distance, 330, camera.position.z + Math.cos(angle) * distance);
    const points: number[] = [];
    const branch = (from: Vector3, steps: number, width: number) => {
      let a = from.clone();
      for (let i = 0; i < steps && a.y > 0; i++) {
        const b = a.clone().add(new Vector3((Math.random() - 0.5) * width, -330 / 24, (Math.random() - 0.5) * width));
        for (const o of [0, 0.9, -0.9]) points.push(a.x + o, a.y, a.z, b.x + o, b.y, b.z);
        if (Math.random() < 0.16 && steps > 8) branch(b, 7, width * 1.5);
        a = b;
      }
    };
    branch(top, 25, 34);
    this.bolt.geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
    this.bolt.visible = true;
    sky.flash = 1;
    this.onThunder?.(distance);
  }

  dispose() {
    for (const o of this.all) {
      o.geometry.dispose();
      (o.material as ShaderMaterial).dispose();
    }
  }
}
