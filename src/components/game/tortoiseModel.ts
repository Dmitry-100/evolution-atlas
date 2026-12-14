import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// All parts face +X. Work in shell radii so the map, raft and portraits share
// the same proportions. Bake surface detail into the geometry, not draw calls.
function builder(detailed: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  function oval(
    hex: string,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    tilt = 0,
  ) {
    const geo = new THREE.SphereGeometry(
      1,
      detailed ? 14 : 7,
      detailed ? 10 : 5,
    );
    geo.scale(rx, ry, rz).rotateZ(tilt).translate(x, y, z);
    geo.deleteAttribute("uv");
    const color = new THREE.Color(hex);
    const colors = new THREE.BufferAttribute(
      new Float32Array(geo.attributes.position.count * 3),
      3,
    );
    for (let j = 0; j < colors.count; j++)
      colors.setXYZ(j, color.r, color.g, color.b);
    geo.setAttribute("color", colors);
    parts.push(geo);
  }
  function finish() {
    const result = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    return result;
  }
  return { parts, oval, finish };
}

type UV = [number, number];

// Five vertebral plates, paired costal plates and a segmented marginal rim.
// Each polygon follows the curved carapace from the crown down to the lip.
// The saddleback has a flatter crown and a high, flared opening over the neck.
function shell(form: number, detailed: boolean) {
  const { parts, oval, finish } = builder(detailed);
  const saddle = form / 2;
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const rings = detailed
    ? [
        [1, 0, 0.24],
        [0.975, 0.01, 0.52],
        [0.93, 0.022, 1.24],
        [0.86, 0.026, 0.88],
        [0.74, 0.029, 0.71],
        [0.7, 0.032, 1.05],
        [0.56, 0.036, 0.71],
        [0.52, 0.038, 0.96],
        [0.39, 0.042, 0.72],
        [0.35, 0.044, 0.89],
        [0.2, 0.047, 0.75],
        [0, 0.05, 0.88],
      ]
    : [
        [1, 0, 0.28],
        [0.9, 0.027, 1.15],
        [0, 0.044, 0.86],
      ];
  function plate(corners: UV[], shade: string) {
    // Subdivide the perimeter in parameter space. The plates remain flush at
    // the seams as the shell curves away from the viewer.
    const vertices = detailed
      ? corners.flatMap(([x, y], i): UV[] => {
          const [u, v] = corners[(i + 1) % corners.length];
          return [
            [x, y],
            [(u + 2 * x) / 3, (v + 2 * y) / 3],
            [(2 * u + x) / 3, (2 * v + y) / 3],
          ];
        })
      : corners;
    const n = vertices.length;
    const u0 = vertices.reduce((sum, v) => sum + v[0], 0) / n;
    const v0 = vertices.reduce((sum, v) => sum + v[1], 0) / n;
    const color = new THREE.Color(shade);
    const start = positions.length / 3;
    for (const [r, lift, tint] of rings) {
      const offset = positions.length / 3;
      for (let k = 0; k < n; k++) {
        const u = ((u0 + (vertices[k][0] - u0) * r) * Math.PI) / 2;
        const v = ((v0 + (vertices[k][1] - v0) * r) * Math.PI) / 2;
        const x = Math.sin(u),
          z = Math.cos(u) * Math.sin(v);
        const arch = Math.max(0, x) ** 5 * (1 - z * z) ** 4;
        const dome = Math.cos(u) * Math.cos(v);
        positions.push(
          x * (0.84 + lift),
          0.38 +
            (0.69 - saddle * 0.24) * dome +
            (saddle * 0.385 + 0.025) * arch +
            lift,
          z * (0.61 - 0.06 * saddle + lift),
        );
        colors.push(color.r * tint, color.g * tint, color.b * tint);
        if (offset === start) continue;
        const a = offset + k,
          b = offset + ((k + 1) % n);
        indices.push(a - n, a, b - n, a, b, b - n);
      }
    }
  }
  // The longitudinal bands share seam vertices, including at the two poles.
  for (let i = 0; i < 5; i++) {
    const a = (i - 2.5) / 2.5,
      b = (i - 1.5) / 2.5,
      mid = (a + b) / 2;
    plate(
      [
        [a, -0.21],
        [mid, -0.34],
        [b, -0.21],
        [b, 0.21],
        [mid, 0.34],
        [a, 0.21],
      ],
      i % 2 ? "#957750" : "#a1815b",
    );
    for (const side of [-1, 1]) {
      const flank: UV[] = [
        [a, 0.21],
        [mid, 0.34],
        [b, 0.21],
        [b, 0.8],
        [mid, 0.76],
        [a, 0.8],
      ];
      const strip = (points: UV[], shade: string) =>
        plate(
          (side === 1 ? points : points.reverse()).map(([u, v]) => [
            u,
            side * v,
          ]),
          shade,
        );
      strip(flank, i % 2 ? "#856743" : "#8e704e");
      strip(
        [
          [a, 0.8],
          [mid, 0.76],
          [mid, 1],
          [a, 1],
        ],
        "#b39161",
      );
      strip(
        [
          [mid, 0.76],
          [b, 0.8],
          [b, 1],
          [mid, 1],
        ],
        "#aa8455",
      );
    }
  }
  const carapace = new THREE.BufferGeometry();
  carapace.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  carapace.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  carapace.setIndex(indices);
  carapace.computeVertexNormals();
  parts.push(carapace);
  // Fill the space behind the lifted forward rim on the saddle-backed form.
  if (saddle)
    oval(
      "#5a5141",
      0.54,
      0.405 + 0.083 * saddle,
      0,
      0.235,
      0.19 + saddle * 0.065,
      0.29,
    );
  oval("#5c5141", -0.02, 0.355, 0, 0.82, 0.153, 0.595 - saddle * 0.06);
  oval("#c19965", -0.02, 0.285, 0, 0.7, 0.124, 0.5);
  oval("#766952", -0.79, 0.29, 0, 0.15, 0.05, 0.048, 0.4);
  return finish();
}

function head(detailed: boolean) {
  const { oval, finish } = builder(detailed);
  oval("#978669", 0.03, 0.015, 0, 0.196, 0.143, 0.134);
  oval("#bfaa83", 0.097, -0.055, 0, 0.133, 0.072, 0.11);
  oval("#473829", 0.155, -0.026, 0, 0.102, 0.02, 0.104, -0.07);
  oval("#c3a475", 0.16, 0.017, 0, 0.102, 0.065, 0.108, -0.2);
  for (const sign of [-1, 1]) {
    oval("#5e4a32", 0.102, 0.054, sign * 0.103, 0.058, 0.057, 0.035);
    oval("#211e12", 0.107, 0.054, sign * 0.124, 0.037, 0.037, 0.025);
    if (!detailed) continue;
    oval("#ae8d56", 0.115, 0.053, sign * 0.133, 0.032, 0.033, 0.021);
    oval("#181d15", 0.121, 0.055, sign * 0.144, 0.024, 0.026, 0.016);
    oval("#fff9df", 0.132, 0.066, sign * 0.157, 0.007, 0.007, 0.005);
    oval("#a7956e", 0.086, 0.098, sign * 0.089, 0.07, 0.026, 0.033, -0.15);
    oval("#352b1a", 0.245, 0.044, sign * 0.044, 0.013, 0.012, 0.011);
    for (let j = 0; j < 4; j++)
      oval(
        "#807358",
        -0.055 + j * 0.039,
        -0.012 + (j % 2) * 0.025,
        sign * 0.123,
        0.024,
        0.022,
        0.01,
      );
  }
  return finish();
}

function leg(detailed: boolean) {
  const { oval, finish } = builder(detailed);
  oval("#756954", 0, 0.25, 0, 0.142, 0.241, 0.128, 0.22);
  oval("#8a795d", 0.035, 0.108, 0, 0.146, 0.125, 0.142);
  if (detailed) {
    for (let i = 0; i < 3; i++) {
      oval(
        "#cdb88f",
        0.165 - Math.abs(i - 1) * 0.021,
        0.041,
        (i - 1) * 0.062,
        0.046,
        0.032,
        0.027,
        -0.38,
      );
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4 + i * 0.34;
        oval(
          i % 2 ? "#89775e" : "#948065",
          0.027 - i * 0.015 + 0.113 * Math.cos(a),
          0.134 + i * 0.07,
          0.099 * Math.sin(a),
          0.042,
          0.038,
          0.045,
        );
      }
    }
  }
  return finish();
}

function neck(detailed: boolean) {
  const { oval, finish } = builder(detailed);
  oval("#908064", 0.5, 0, 0, 0.64, 0.124, 0.123);
  if (detailed)
    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      oval(
        i % 2 ? "#9e8b68" : "#998768",
        t,
        0,
        0,
        0.113,
        0.16 - t * 0.053,
        0.15 - t * 0.05,
      );
    }
  return finish();
}

export function tortoiseParts(detailed: boolean) {
  return {
    shells: [0, 1, 2].map((form) => shell(form, detailed)),
    head: head(detailed),
    neck: neck(detailed),
    leg: leg(detailed),
    material: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
    }),
  };
}

const shellTints = ["#ffe0b0", "#dac8a7", "#979d9d"].map(
  (c) => new THREE.Color(c),
);

/** Batch only the moving parts. A colony takes at most six draw calls. */
export function tortoiseBatch(
  parts: ReturnType<typeof tortoiseParts>,
  parent: THREE.Group,
  capacity: number,
) {
  function batch(geometry: THREE.BufferGeometry, max = capacity) {
    const mesh = new THREE.InstancedMesh(geometry, parts.material, max);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(mesh);
    return mesh;
  }
  const shells = parts.shells.map((geo) => batch(geo)),
    heads = batch(parts.head),
    necks = batch(parts.neck),
    legs = batch(parts.leg, capacity * 4);
  const meshes = [...shells, heads, necks, legs];
  const part = new THREE.Object3D(),
    root = new THREE.Object3D();
  function put(
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    tilt = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ) {
    part.position.set(x, y, z);
    part.rotation.z = tilt;
    part.scale.set(sx, sy, sz);
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count++, part.matrix.premultiply(root.matrix));
  }
  function place(
    profile: readonly number[],
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
    stride = 0,
    walk = 0,
    graze = 0,
    pitch = 0,
    roll = 0,
  ) {
    const [size, climate, diet, mobility] = profile;
    root.position.set(x, y, z);
    root.rotation.set(roll, yaw, pitch, "YZX");
    root.scale.setScalar(scale * (0.77 + size * 0.145));
    root.updateMatrix();
    const lift = mobility * 0.046 + Math.abs(Math.sin(stride)) * 0.012 * walk;
    const carapace = shells[Math.round(diet)];
    carapace.setColorAt(carapace.count, shellTints[Math.round(climate)]);
    put(carapace, 0, lift, 0);
    const reach = 0.578 + diet * 0.133;
    const angle = 0.095 + diet * 0.375 - graze * (0.52 + diet * 0.23);
    const height = 0.34 + lift;
    put(necks, 0.46, height, 0, angle, reach);
    put(
      heads,
      0.46 + Math.cos(angle) * reach,
      height + Math.sin(angle) * reach,
      0,
      angle * 0.36 - 0.1,
    );
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1,
        front = i < 2 ? 1 : -1;
      const step = stride + i * Math.PI * 0.5;
      const swing = Math.sin(step) * walk;
      put(
        legs,
        front * 0.495 + swing * 0.084,
        Math.max(0, Math.cos(step)) * 0.07 * walk,
        side * 0.325,
        swing * 0.21,
        front > 0 ? 1 : 0.94,
        1 + lift * 2.6,
        1,
      );
    }
  }
  return {
    begin() {
      for (const mesh of meshes) mesh.count = 0;
    },
    place,
    end() {
      for (const mesh of meshes) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      meshes.forEach((mesh) => mesh.dispose());
    },
  };
}
