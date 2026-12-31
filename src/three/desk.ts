import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, Quaternion, ShaderMaterial, Vector3 } from "three";
import type { Stage } from "./stage";
import { softDot, walnut } from "./textures";

export function addDesk(stage: Stage, width: number, height: number, repeat = 0.16) {
  const { fx } = stage;
  const wood = walnut(stage.small ? 512 : 1024);
  for (const t of Object.values(wood)) t.repeat.set(width * repeat, height * repeat);
  const material = new MeshPhysicalMaterial({
    color: fx.noise ? 0xffffff : 0x4a2f20,
    map: fx.noise ? wood.map : null,
    normalMap: fx.normals ? wood.normalMap : null,
    roughnessMap: fx.roughness ? wood.roughnessMap : null,
    roughness: fx.roughness ? 1 : 0.5,
  });
  material.normalScale.setScalar(0.5);
  const desk = new Mesh(new PlaneGeometry(width, height), material);
  desk.receiveShadow = true;
  stage.scene.add(desk);
  return desk;
}

export const brass = (stage: Stage, roughness = 0.26) => new MeshStandardMaterial({ color: 0xe6b450, metalness: 1, roughness: stage.fx.roughness ? roughness : 0.5 });

/** Dust that only shows where the sunbeam catches it. */
export function addDust(stage: Stage, count: number, box: Vector3) {
  if (!stage.fx.particles) return () => {};
  const base = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    base[i * 3] = (random() - 0.5) * box.x;
    base[i * 3 + 1] = (random() - 0.5) * box.y;
    base[i * 3 + 2] = random() * box.z;
    phase[i] = random() * 6.28;
  }
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(base.slice(), 3);
  geometry.setAttribute("position", position);
  const dust = new Points(geometry, new PointsMaterial({ map: softDot(), color: 0xffe2b4, size: 0.045, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
  stage.scene.add(dust);
  return (time: number) => {
    for (let i = 0; i < count; i++) {
      position.array[i * 3] = base[i * 3] + Math.sin(time * 0.11 + phase[i]) * 0.5;
      position.array[i * 3 + 1] = base[i * 3 + 1] + Math.cos(time * 0.09 + phase[i] * 2) * 0.4;
      position.array[i * 3 + 2] = base[i * 3 + 2] + Math.sin(time * 0.13 + phase[i] * 3) * 0.3;
    }
    position.needsUpdate = true;
  };
}

/** Sunbeams: a few overlapping sheets along the light's path, faded at the ends and edges. */
export function addBeams(stage: Stage, places: [number, number, number][], length: number, width: number, strength = 0.1) {
  if (!stage.fx.beams) return;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { color: { value: new Color(0xffd9a0) }, strength: { value: strength } },
    vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader:
      "varying vec2 v; uniform vec3 color; uniform float strength; void main(){ float across=pow(sin(v.x*3.14159),2.); float along=smoothstep(0.,.35,v.y)*smoothstep(1.,.45,v.y); gl_FragColor=vec4(color,across*along*strength); }",
  });
  const direction = stage.sun.position.clone().normalize();
  for (const [x, y, z] of places) {
    const beam = new Mesh(new PlaneGeometry(width, length), material);
    beam.position.set(x, y, z);
    beam.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction));
    stage.scene.add(beam);
  }
}

/** Gold leaf thrown up from a point, tumbling down on to the desk. */
export function goldLeaf(stage: Stage, origins: Vector3[], count = 90) {
  if (!stage.fx.particles || stage.calm) return;
  const material = brass(stage, 0.42);
  material.metalness = 0.55;
  material.color.set(0xf2bd45);
  material.emissive.set(0x5a3c08);
  material.side = DoubleSide;
  const flakes = new InstancedMesh(new PlaneGeometry(0.11, 0.15), material, count);
  flakes.frustumCulled = false;
  const items = Array.from({ length: count }, (_, i) => ({
    from: origins[i % origins.length].clone().add(new Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6, 0.3)),
    speed: new Vector3((Math.random() - 0.5) * 2.6, (Math.random() - 0.25) * 2.4, 3 + Math.random() * 3.4),
    spin: new Vector3(Math.random() * 9 - 4.5, Math.random() * 9 - 4.5, Math.random() * 6 - 3),
    size: 0.45 + Math.random() * 0.9,
  }));
  stage.scene.add(flakes);
  const matrix = new Matrix4();
  const place = new Vector3();
  const turn = new Euler();
  const quaternion = new Quaternion();
  const LENGTH = 3400;
  stage.tween(
    LENGTH,
    (v) => {
      const t = (v * LENGTH) / 1000;
      items.forEach((f, i) => {
        // Leaf is light: drag eats its sideways speed and it falls slowly.
        const drag = (1 - Math.exp(-1.5 * t)) / 1.5;
        place.copy(f.from).addScaledVector(f.speed, drag);
        place.z -= 0.95 * t * t;
        const landed = place.z < 0.03;
        if (landed) place.z = 0.03;
        turn.set(landed ? 0 : f.spin.x * t, landed ? 0 : f.spin.y * t, f.spin.z * t);
        matrix.compose(place, quaternion.setFromEuler(turn), new Vector3().setScalar(f.size * Math.min(1, (1 - v) * 5)));
        flakes.setMatrixAt(i, matrix);
      });
      flakes.instanceMatrix.needsUpdate = true;
    },
    {
      ease: (t) => t,
      done: () => {
        stage.scene.remove(flakes);
        flakes.geometry.dispose();
        material.dispose();
      },
    },
  );
}
