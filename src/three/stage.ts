/** Renderer, camera, light and clock shared by every scene. Frames are drawn only while something moves. */
import {
  AmbientLight, BackSide, BoxGeometry, Color, DirectionalLight, Mesh, MeshBasicMaterial, NeutralToneMapping, NoToneMapping, type Object3D, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, SRGBColorSpace, type Texture, WebGLRenderer,
} from "three";
import { readFx } from "./fx";

export type Ease = (t: number) => number;
export const ease = {
  out: (t: number) => 1 - (1 - t) ** 4,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  linear: (t: number) => t,
  /** Falls, lands and settles with two small bounces. */
  drop: (t: number) => {
    if (t < 0.55) return (t / 0.55) ** 2;
    if (t < 0.82) return 1 - 0.09 * (1 - ((t - 0.685) / 0.135) ** 2);
    return 1 - 0.02 * (1 - ((t - 0.91) / 0.09) ** 2);
  },
} satisfies Record<string, Ease>;

interface Tween {
  start: number;
  length: number;
  ease: Ease;
  step: (v: number) => void;
  done?: () => void;
}

export interface SceneHandle<P> {
  update(props: P): void;
  dispose(): void;
}
export type SceneFactory<P> = (host: HTMLElement, props: P, options: { calm: boolean; onLost: () => void }) => Promise<SceneHandle<P>>;

export class Stage {
  readonly fx = readFx();
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(22, 1, 0.1, 80);
  readonly renderer: WebGLRenderer;
  readonly small: boolean;
  readonly sun = new DirectionalLight(0xffe6c4, 3.5);
  /** Called for every drawn frame, with seconds since the stage opened. */
  onFrame: ((time: number, delta: number) => void) | null = null;
  onResize: ((width: number, height: number) => void) | null = null;
  /** True while a scene has motion of its own, such as drifting dust. */
  ambient = false;

  private tweens: Tween[] = [];
  private raf = 0;
  private last = 0;
  private visible = false;
  private dirty = true;
  private disposed = false;
  /** Rolling frame time, and how far quality has been cut: 0 full, 1 lower resolution, 2 no idle motion. */
  private pace = 16;
  private frames = 0;
  private cut = 0;
  private observers: (() => void)[] = [];
  private environment: Texture | null = null;

  constructor(
    private host: HTMLElement,
    public readonly calm: boolean,
    onLost: () => void,
  ) {
    this.small = matchMedia("(max-width: 799px), (pointer: coarse)").matches;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.small ? 1.75 : 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    // The neutral curve rolls off highlights like film but keeps the brand's blue and gold true.
    this.renderer.toneMapping = this.fx.grade ? NeutralToneMapping : NoToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = this.fx.shadows;
    this.renderer.shadowMap.type = PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    host.append(canvas);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (!this.disposed) onLost();
    });

    const resize = new ResizeObserver(() => this.resize());
    resize.observe(host);
    const seen = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.wake();
    });
    seen.observe(host);
    const wake = () => this.wake();
    document.addEventListener("visibilitychange", wake);
    this.observers.push(() => resize.disconnect(), () => seen.disconnect(), () => document.removeEventListener("visibilitychange", wake));
  }

  /** Warm low sun from the upper left, cool sky everywhere else. */
  light({ x = -5, y = 5, z = 5.2, reach = 5, window: panes = false, bar: thickness = 0.2, fill = 0.35 } = {}) {
    this.scene.add(new AmbientLight(0xbfd0ff, this.fx.sky ? fill * 0.4 : 1.1));
    this.sun.position.set(x, y, z);
    this.scene.add(this.sun, this.sun.target);
    if (this.fx.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(this.small ? 1024 : 2048);
      Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 24 });
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.02;
      this.sun.shadow.radius = 5;
      if (panes) this.addWindow(thickness);
    }
    if (this.fx.sky) this.addSky();
  }

  /** Window bars hang between the sun and the desk, out of shot, so that only their shadows are seen. */
  private addWindow(thickness: number) {
    const material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const bar = (w: number, h: number, x: number, y: number) => {
      const mesh = new Mesh(new BoxGeometry(w, h, 0.05), material);
      mesh.position.copy(this.sun.position).multiplyScalar(0.42);
      mesh.lookAt(0, 0, 0);
      mesh.translateX(x);
      mesh.translateY(y);
      mesh.castShadow = true;
      this.scene.add(mesh);
    };
    for (const x of [-3.9, -1.3, 1.3, 3.9]) bar(thickness, 12, x, 0);
    for (const y of [-2.6, 0.5, 3.6]) bar(12, thickness * 0.8, 0, y);
  }

  /** A small studio sky: cool dome, one large warm window, a dim floor. It lights the scene and gives metal something to reflect. */
  private addSky() {
    const sky = new Scene();
    const add = (geometry: SphereGeometry | PlaneGeometry, color: number, power: number, place?: (m: Mesh) => void) => {
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: BackSide }));
      place?.(mesh);
      sky.add(mesh);
    };
    add(new SphereGeometry(20, 24, 16), 0x5b6378, 0.6);
    const panel = (color: number, power: number, w: number, h: number, x: number, y: number, z: number) =>
      add(new PlaneGeometry(w, h), color, power, (m) => {
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        m.rotateY(Math.PI);
      });
    panel(0xffe2ba, 6.5, 6, 9, -10, 7, 6);
    panel(0xdfe8ff, 2.6, 12, 4, 6, 9, 5);
    panel(0xa9bcf0, 1.5, 5, 10, 12, -2, 4);
    panel(0xffc986, 1.6, 9, 5, 3, -11, 5);
    panel(0x6b4a2c, 0.6, 20, 20, 0, -8, -8);
    const generator = new PMREMGenerator(this.renderer);
    this.environment = generator.fromScene(sky, 0.03).texture;
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.75;
    generator.dispose();
    disposeTree(sky);
  }

  tween(ms: number, step: (v: number) => void, options: { delay?: number; ease?: Ease; done?: () => void } = {}) {
    if (this.calm) {
      step(1);
      options.done?.();
    } else {
      step(0);
      this.tweens.push({ start: performance.now() + (options.delay ?? 0), length: ms, ease: options.ease ?? ease.out, step, done: options.done });
    }
    this.wake();
  }

  /** Asks for at least one more frame. */
  wake() {
    this.dirty = true;
    if (!this.raf && !this.disposed && this.visible && !document.hidden) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed || !this.visible || document.hidden) return;
    const running = this.tweens;
    this.tweens = [];
    for (const t of running) {
      const p = Math.min(1, (now - t.start) / t.length);
      if (p >= 0) t.step(p >= 1 ? 1 : t.ease(p));
      if (p >= 1) t.done?.();
      else this.tweens.push(t);
    }
    this.dirty = false;
    this.adapt(now - this.last);
    this.onFrame?.(now / 1000, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.renderer.render(this.scene, this.camera);
    if (this.tweens.length || this.dirty || (this.ambient && !this.calm)) this.raf = requestAnimationFrame(this.frame);
  };

  /** Weak hardware gets a simpler picture instead of a slow game. */
  private adapt(ms: number) {
    this.pace += (Math.min(ms, 250) - this.pace) * 0.15;
    if (++this.frames < 24 || this.pace < 38 || this.cut === 2) return;
    this.cut++;
    this.frames = 0;
    this.pace = 16;
    if (this.cut === 1) {
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
      this.sun.shadow.mapSize.setScalar(512);
      this.sun.shadow.normalBias = 0.07;
      this.sun.shadow.bias = -0.002;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.resize();
    } else this.ambient = false;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.onResize?.(w, h);
    this.camera.updateProjectionMatrix();
    this.wake();
  }

  /** Distance at which a w by h rectangle fills the view. */
  fit(w: number, h: number): number {
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    return Math.max(h / (2 * half), w / (2 * half * this.camera.aspect));
  }

  /** Compiles shaders without blocking, then draws the first frame. */
  async ready() {
    this.resize();
    await this.renderer.compileAsync(this.scene, this.camera);
    if (!this.disposed) this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observers.forEach((off) => off());
    disposeTree(this.scene);
    this.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

export function disposeTree(root: Object3D) {
  root.traverse((node) => {
    const mesh = node as Mesh;
    mesh.geometry?.dispose();
    for (const material of [mesh.material].flat().filter(Boolean)) {
      for (const value of Object.values(material)) if ((value as Texture)?.isTexture) (value as Texture).dispose();
      material.dispose();
    }
  });
}
