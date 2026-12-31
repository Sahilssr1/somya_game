import {
  AdditiveBlending, BackSide, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, Quaternion,
  ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3,
} from "three";
import atlas from "@/lib/atlas.json";
import { brass } from "./desk";
import { ease, type SceneFactory, Stage } from "./stage";
import { fbm, normals, paint, roughness, sans } from "./textures";

export interface GlobeProps {
  guesses: string[];
  answerId?: string;
}
const place = new Map(atlas.languages.map((l) => [l.id, l]));
const RADIUS = 2;

/** Matches the way three.js wraps an equirectangular picture round a sphere. */
function surface(lat: number, lng: number, radius = RADIUS): Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  return new Vector3(-Math.cos(theta) * Math.sin(phi), Math.cos(phi), Math.sin(theta) * Math.sin(phi)).multiplyScalar(radius);
}

async function landMask(width: number, height: number): Promise<Float32Array> {
  const image = new Image();
  image.src = "/textures/land.png";
  await image.decode();
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(image, 0, 0, width, height);
  const { data } = g.getImageData(0, 0, width, height);
  const mask = new Float32Array(width * height);
  // Texture rows start at the south pole.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) mask[(height - 1 - y) * width + x] = data[(y * width + x) * 4] / 255;
  return mask;
}

function numberSprite(n: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  g.fillStyle = "#101d32";
  g.arc(48, 48, 44, 0, 7);
  g.fill();
  g.fillStyle = "#e9c057";
  g.font = `700 56px ${sans()}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 48, 51);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  return new Sprite(new SpriteMaterial({ map, toneMapped: false }));
}

export const create: SceneFactory<GlobeProps> = async (host, first, { calm, onLost }) => {
  const size = matchMedia("(max-width: 799px), (pointer: coarse)").matches ? 1024 : 2048;
  const mask = await landMask(size, size / 2);
  const stage = new Stage(host, calm, onLost);
  const { fx } = stage;
  stage.light({ x: -5, y: 4, z: 5, reach: 3.4, fill: 0.2 });
  stage.sun.intensity = 3;

  // Lacquered sea, raised parchment land, and gold graticule lines, like a library globe.
  const rows = size / 2;
  const relief = fbm(size, rows, 16, 8, 5, 21);
  const age = fbm(size, rows, 8, 4, 4, 63);
  const height = new Float32Array(mask.length);
  const shine = new Float32Array(mask.length);
  const line = (i: number) => {
    const lng = ((i % size) / size) * 360;
    const lat = (Math.floor(i / size) / rows) * 180;
    const near = (v: number) => Math.min(v % 15, 15 - (v % 15));
    return Math.max(0, 1 - near(lat) / 0.16) + (lat > 8 && lat < 172 ? Math.max(0, 1 - near(lng) / (0.16 / Math.max(0.2, Math.sin((lat * Math.PI) / 180)))) : 0);
  };
  const map = paint(size, rows, true, (i) => {
    const m = mask[i];
    const g = Math.min(1, line(i)) * (1 - m) * 0.5;
    const tone = fx.noise ? 0.74 + relief[i] * 0.5 - Math.max(0, 0.45 - age[i]) * 0.9 : 1;
    const sea = [22 + 150 * g, 48 + 90 * g, 128 - 50 * g].map((v) => v * (fx.noise ? 0.78 + age[i] * 0.44 : 1));
    // The coast is inked slightly darker, where glaze would pool.
    const coast = 1 - 0.38 * (1 - Math.abs(m * 2 - 1));
    const land = [222 * tone, 203 * tone, 164 * tone];
    height[i] = m * (0.55 + relief[i] * 1.6) + g * 0.2;
    shine[i] = m * 0.62 + (1 - m) * (0.12 + age[i] * 0.3);
    return [0, 1, 2].map((k) => Math.min(255, (sea[k] + (land[k] - sea[k]) * m) * coast)) as [number, number, number];
  });
  const ball = new Mesh(
    new SphereGeometry(RADIUS, 96, 64),
    new MeshPhysicalMaterial({
      map,
      normalMap: fx.normals ? normals(height, size, rows, size === 2048 ? 2.6 : 1.7) : null,
      roughnessMap: fx.roughness ? roughness(shine, size, rows, 0, 1) : null,
      roughness: fx.roughness ? 1 : 0.5,
      clearcoat: fx.roughness ? 0.35 : 0,
      clearcoatRoughness: 0.12,
    }),
  );
  ball.receiveShadow = true;
  ball.castShadow = true;
  const globe = new Group();
  globe.add(ball);
  stage.scene.add(globe);

  // The stand: a brass meridian ring and its two pivots.
  const metal = brass(stage, 0.24);
  const ring = new Mesh(new TorusGeometry(RADIUS + 0.24, 0.055, 16, 128), metal);
  ring.rotation.y = 0.32;
  ring.castShadow = true;
  const stand = new Group();
  stand.add(ring);
  for (const s of [1, -1]) {
    const pivot = new Mesh(new CylinderGeometry(0.05, 0.075, 0.26, 20), metal);
    pivot.position.y = s * (RADIUS + 0.13);
    if (s < 0) pivot.rotation.x = Math.PI;
    stand.add(pivot);
  }
  stand.rotation.z = -0.2;
  stage.scene.add(stand);

  if (fx.beams) {
    // Air glow at the limb, brighter towards the sun.
    const air = new Mesh(
      new SphereGeometry(RADIUS * 1.13, 64, 48),
      new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { sun: { value: stage.sun.position.clone().normalize() } },
        vertexShader: "varying vec3 n; varying vec3 w; void main(){ n=normalize(normalMatrix*normal); w=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: "varying vec3 n; varying vec3 w; uniform vec3 sun; void main(){ float rim=pow(max(0.,-n.z)*2.1,3.2); float lit=.35+.65*max(0.,dot(w,sun)); gl_FragColor=vec4(vec3(.42,.58,1.)*rim*lit*.55,rim); }",
      }),
    );
    stage.scene.add(air);
  }

  const pins = new Map<string, Group>();
  const pinGold = brass(stage, 0.18);
  const pinBlue = new MeshPhysicalMaterial({ color: 0x3d63ec, roughness: 0.2, clearcoat: 1, emissive: 0x1a2f90, emissiveIntensity: 0.6 });
  const headGeometry = new SphereGeometry(0.075, 24, 16);
  const stemGeometry = new CylinderGeometry(0.013, 0.007, 0.3, 10).translate(0, 0.15, 0);
  const up = new Vector3(0, 1, 0);

  const addPin = (id: string, n: number, answer: boolean, animate: boolean, delay = 0) => {
    const spot = place.get(id);
    if (!spot || pins.has(id)) return;
    const pin = new Group();
    const head = new Mesh(headGeometry, answer ? pinBlue : pinGold);
    head.position.y = 0.32;
    head.scale.setScalar(answer ? 1.5 : 1);
    head.castShadow = true;
    const stem = new Mesh(stemGeometry, metal);
    stem.castShadow = true;
    pin.add(stem, head);
    if (!answer) {
      const label = numberSprite(n);
      label.position.y = 0.52;
      label.scale.setScalar(0.21);
      pin.add(label);
    }
    const normal = surface(spot.lat, spot.lng, 1);
    pin.quaternion.setFromUnitVectors(up, normal);
    globe.add(pin);
    pins.set(id, pin);
    const rest = normal.clone().multiplyScalar(RADIUS - 0.02);
    pin.position.copy(rest);
    if (animate) stage.tween(520, (v) => (pin.position.copy(rest).addScaledVector(normal, (1 - v) * 1.3), pin.scale.setScalar(Math.max(0.001, Math.min(1, v * 3)))), { delay, ease: ease.drop });
  };

  const addArc = (from: string, to: string, delay: number) => {
    const a = place.get(from);
    const b = place.get(to);
    if (!a || !b) return;
    const p = surface(a.lat, a.lng, 1);
    const q = surface(b.lat, b.lng, 1);
    const angle = p.angleTo(q);
    if (angle < 0.01) return;
    const points = Array.from({ length: 33 }, (_, i) => {
      const t = i / 32;
      const s = Math.sin(angle);
      const point = s < 0.001 ? p.clone() : p.clone().multiplyScalar(Math.sin((1 - t) * angle) / s).addScaledVector(q, Math.sin(t * angle) / s);
      return point.normalize().multiplyScalar(RADIUS + 0.04 + Math.sin(Math.PI * t) * angle * 0.22);
    });
    const geometry = new TubeGeometry(new CatmullRomCurve3(points), 96, 0.011, 8);
    const count = geometry.index!.count;
    globe.add(new Mesh(geometry, pinGold));
    stage.tween(1100, (v) => geometry.setDrawRange(0, Math.floor((count * v) / 48) * 48), { delay, ease: ease.inOut });
  };

  // Turning: the globe spins about its own axis and tips towards the viewer, never upside down.
  const view = { lng: 20, lat: 18 };
  const spin = { lng: 0, lat: 0 };
  const tilt = new Quaternion();
  const apply = () => {
    globe.quaternion.setFromAxisAngle(up, (-(view.lng + 90) * Math.PI) / 180);
    tilt.setFromAxisAngle(new Vector3(1, 0, 0), (view.lat * Math.PI) / 180);
    globe.quaternion.premultiply(tilt);
  };
  const flyTo = (id: string, length = 1300) => {
    const spot = place.get(id);
    if (!spot) return;
    spin.lng = spin.lat = 0;
    const from = { ...view };
    const dLng = ((spot.lng - 8 - from.lng + 540) % 360) - 180;
    const dLat = Math.max(-55, Math.min(60, spot.lat * 0.85)) - from.lat;
    stage.tween(length, (v) => {
      if (dragging) return;
      view.lng = from.lng + dLng * v;
      view.lat = from.lat + dLat * v;
      apply();
    }, { ease: ease.inOut });
  };

  let dragging = false;
  let grabbed = { x: 0, y: 0 };
  let touched = false;
  const canvas = stage.renderer.domElement;
  canvas.style.touchAction = "pan-y";
  const down = (e: PointerEvent) => {
    dragging = touched = true;
    grabbed = { x: e.clientX, y: e.clientY };
    spin.lng = spin.lat = 0;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const k = 95 / canvas.clientHeight;
    spin.lng = -(e.clientX - grabbed.x) * k;
    spin.lat = (e.clientY - grabbed.y) * k;
    grabbed = { x: e.clientX, y: e.clientY };
    view.lng += spin.lng;
    view.lat = Math.max(-65, Math.min(70, view.lat + spin.lat));
    apply();
    stage.wake();
  };
  const release = () => (dragging = false);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  stage.ambient = !calm;
  stage.onFrame = (_, delta) => {
    if (dragging) return;
    if (Math.abs(spin.lng) + Math.abs(spin.lat) > 0.01) {
      view.lng += spin.lng;
      view.lat = Math.max(-65, Math.min(70, view.lat + spin.lat));
      spin.lng *= 0.94;
      spin.lat *= 0.94;
      apply();
    } else if (!pins.size && !touched && !calm) {
      view.lng += delta * 4;
      apply();
    }
  };
  stage.onResize = () => {
    stage.camera.position.set(0, 0, stage.fit(5.05, 5.05));
    stage.camera.lookAt(0, 0, 0);
  };

  const sync = (props: GlobeProps, opening: boolean) => {
    const before = pins.size;
    props.guesses.forEach((id, i) => id !== props.answerId && addPin(id, i + 1, false, !opening, 700));
    const last = props.guesses.at(-1);
    if (props.answerId && !pins.has(props.answerId)) {
      addPin(props.answerId, 0, true, !opening, 900);
      for (const id of props.guesses) if (id !== props.answerId) addArc(id, props.answerId, opening ? 0 : 1300);
      flyTo(props.answerId, 1600);
    } else if (last && pins.size > before) flyTo(last);
    stage.wake();
  };
  apply();
  sync(first, true);
  await stage.ready();
  return {
    update: (next) => sync(next, false),
    dispose: () => stage.dispose(),
  };
};
