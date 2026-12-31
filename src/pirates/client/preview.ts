/** The pirate on show while you choose who to be. */
import { ACESFilmicToneMapping, AmbientLight, CylinderGeometry, DirectionalLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, SpotLight, WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createMaterials } from "@/voyage/materials";
import { qualityFor } from "@/voyage/quality";
import { disposeBaked, Figure } from "./bake";
import { HEROES } from "./looks";

export class HeroPreview {
  private renderer = new WebGLRenderer({ antialias: true, alpha: true });
  private scene = new Scene();
  private camera = new PerspectiveCamera(27, 1, 0.1, 30);
  private m = createMaterials(qualityFor("low"));
  private figure: Figure | null = null;
  private raf = 0;
  private time = 0;
  private spin = 0.5;
  private watch: ResizeObserver;
  constructor(
    private host: HTMLElement,
    private still: boolean,
  ) {
    const r = this.renderer;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.domElement.setAttribute("aria-hidden", "true");
    host.append(r.domElement);
    const env = new PMREMGenerator(r);
    this.scene.environment = env.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    env.dispose();
    const key = new SpotLight(0xffc98a, 90, 20, 0.6, 0.7);
    key.position.set(2.6, 4.2, 3.4);
    key.target.position.set(0, 1, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0006;
    const rim = new DirectionalLight(0x7fb0e0, 2.6);
    rim.position.set(-3, 3, -4);
    this.scene.add(key, key.target, rim, new AmbientLight(0x31445c, 0.5));
    const deck = new Mesh(new CylinderGeometry(0.95, 1.02, 0.14, 48), this.m.deck as MeshStandardMaterial);
    deck.position.y = -0.07;
    deck.receiveShadow = true;
    this.scene.add(deck);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(host);
    this.resize();
    let last = performance.now();
    const loop = (now: number) => {
      const d = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.draw(d);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  show(n: number) {
    this.figure?.dispose();
    this.figure = new Figure(this.m, { ...HEROES[n].look, detail: 1 });
    this.figure.pirate.pose("guard", 0.01);
    this.scene.add(this.figure.root);
    this.spin = 0.5;
  }
  turn(by: number) {
    this.spin += by;
  }
  private draw(d: number) {
    this.time += d;
    if (this.figure) {
      this.figure.root.rotation.y = this.spin + (this.still ? 0 : Math.sin(this.time * 0.35) * 0.35);
      this.figure.pirate.update(d, this.time);
    }
    this.renderer.render(this.scene, this.camera);
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the whole figure in view, however narrow the space is.
    const d = Math.max(4.9, 2.6 / (w / h));
    this.camera.position.set(0, 1.25, d);
    this.camera.lookAt(0, 0.98, 0);
    this.camera.updateProjectionMatrix();
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    this.figure?.dispose();
    disposeBaked();
    this.m.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
