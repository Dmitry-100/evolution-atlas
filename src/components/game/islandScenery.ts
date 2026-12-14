import * as THREE from "three";
import { heightAt, noise, radiusAt, SEA_LEVEL, TAU } from "./islandTerrain";

export type Reef = { x: number; z: number; radius: number };

// Distort shared vertices consistently across facets. Darken the underside
// of each cluster so that the layers remain legible in ambient light.
function cluster(stone: boolean) {
  const geometry = stone
    ? new THREE.DodecahedronGeometry()
    : new THREE.IcosahedronGeometry(1, 1);
  const p = geometry.attributes.position,
    colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const size = 0.88 + noise(x, z, y) * 0.26;
    const shade = 0.76 + y * 0.38 + noise(y, x, z) * 0.16;
    p.setXYZ(
      i,
      x * size + y * 0.12,
      stone ? Math.min(0.66 + x * 0.16, y * size) : y * size,
      z * size,
    );
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// A folded blade with a raised central rib. Successively shorter paired
// leaflets follow an arc from the stem to the drooping tip.
function frond() {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const steps = 11;
  function vertex(t: number, side: number) {
    const width = side * Math.sin(Math.PI * t) ** 0.65;
    const y = 1.45 * t - 1.72 * t * t;
    positions.push(
      t + Math.abs(width) * 0.13,
      y - Math.abs(width) * 0.09,
      width * 0.205,
    );
    const light = (side === 0 ? 1.28 : 0.76) * (0.56 + 0.58 * t);
    colors.push(light, light, light);
  }
  for (let n = 0; n < steps; n++) {
    const a = n / steps,
      b = (n + 1) / steps;
    const k = positions.length / 3;
    vertex(a, 0);
    vertex(b, 0);
    for (const side of [-1, 1]) {
      const i = positions.length / 3;
      vertex(a, side);
      vertex(b - 0.018, side);
      if (side > 0) indices.push(k, i, i + 1, k, i + 1, k + 1);
      else indices.push(k, i + 1, i, k, k + 1, i + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function tuft() {
  const positions: number[] = [],
    colors: number[] = [];
  for (let n = 0; n < 9; n++) {
    const a = n * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const r = 0.15 + 0.085 * n;
    positions.push(
      0.13 * x - 0.12 * z,
      0,
      0.13 * z + 0.12 * x,
      r * x + 0.19,
      1.25 - r * 0.7,
      r * z,
      0.13 * x + 0.12 * z,
      0,
      0.13 * z - 0.12 * x,
    );
    colors.push(0.4, 0.43, 0.37, 1.5, 1.4, 1.1, 0.54, 0.6, 0.46);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

type Part = { transform: THREE.Matrix4; color: THREE.Color };
const UP = new THREE.Vector3(0, 1, 0);
const greens = [
  "#3e7634",
  "#899533",
  "#446450",
  "#689237",
  "#286e4b",
  "#788044",
];
const stoneColors = [
  "#655e4a",
  "#926d4d",
  "#696e70",
  "#8e755d",
  "#535951",
  "#413a3a",
];

export function sceneryKit() {
  const wood = new THREE.CylinderGeometry(0.63, 1, 1, 6);
  const crown = cluster(false),
    basalt = cluster(true),
    blade = frond(),
    grass = tuft();
  // Tiny flowers, fruit and pebbles share one low-detail, non-shadow-casting batch.
  const detail = new THREE.IcosahedronGeometry(1, 0);
  const solid = new THREE.MeshStandardMaterial({
    roughness: 1,
    flatShading: true,
  });
  const mottled = new THREE.MeshStandardMaterial({
    roughness: 1,
    vertexColors: true,
    flatShading: true,
  });
  const thin = new THREE.MeshStandardMaterial({
    roughness: 1,
    vertexColors: true,
    side: THREE.DoubleSide,
  });

  return function populate(parent: THREE.Group, island: number) {
    const reefs: Reef[] = [];
    const canopy: Part[] = [],
      branches: Part[] = [],
      fronds: Part[] = [],
      clumps: Part[] = [],
      details: Part[] = [],
      rocks: Part[] = [];
    const mountain = island === 2 || island === 5;
    const wet = island === 0 || island === 4;
    // Separate from the simulation: the same stands and outcrops persist on reload.
    let seed = 0;
    const rand = () => noise(++seed, 73, island);
    const dummy = new THREE.Object3D();
    function put(
      parts: Part[],
      hex: string,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      yaw = 0,
      tilt = 0,
      light = 1,
    ) {
      dummy.position.set(x, y, z);
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(0, yaw, tilt, "YXZ");
      dummy.updateMatrix();
      parts.push({
        transform: dummy.matrix.clone(),
        color: new THREE.Color(hex).multiplyScalar(light),
      });
    }
    function stem(
      a: THREE.Vector3,
      b: THREE.Vector3,
      width: number,
      color = "#795133",
    ) {
      dummy.position.lerpVectors(a, b, 0.5);
      dummy.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
      dummy.scale.set(width, a.distanceTo(b) + 0.015, width);
      dummy.updateMatrix();
      branches.push({
        transform: dummy.matrix.clone(),
        color: new THREE.Color(color),
      });
    }
    function rosette(p: THREE.Vector3, size: number, large: boolean) {
      const n = large ? 12 : 7;
      const phase = rand() * TAU;
      for (let j = 0; j < n; j++) {
        const s = size * (0.72 + 0.35 * rand());
        put(
          fronds,
          j % 3 ? greens[island] : "#84ae39",
          p.x,
          p.y,
          p.z,
          s,
          s,
          s,
          phase + j * 2.4,
          (j / n) * 0.91 - (large ? 0.31 : 0.04),
          0.72 + (0.66 * j) / n,
        );
      }
    }
    function palm(base: THREE.Vector3, s: number, angle: number) {
      const lean = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      let start = base;
      for (let j = 1; j <= 7; j++) {
        const t = j / 7;
        const end = base.clone().addScaledVector(lean, s * 0.39 * t * (2 - t));
        end.y += t * 1.38 * s;
        stem(
          start,
          end,
          s * (0.085 - t * 0.033),
          j % 2 ? "#92653d" : "#815433",
        );
        start = end;
      }
      rosette(start, s * 0.89, true);
      for (let j = 0; j < 3; j++) {
        const r = 0.076 * s;
        put(
          details,
          "#b9903c",
          start.x + r * Math.cos(j * 2),
          start.y - r,
          start.z + r * Math.sin(j * 2),
          r,
          1.2 * r,
          r,
        );
      }
    }
    function tree(base: THREE.Vector3, s: number) {
      const fork = base
        .clone()
        .add(
          new THREE.Vector3(
            (rand() - 0.5) * 0.24 * s,
            0.57 * s,
            (rand() - 0.5) * 0.23 * s,
          ),
        );
      stem(base, fork, 0.111 * s);
      const phase = rand() * TAU;
      const spread = wet ? 0.31 : 0.41;
      for (let j = 0; j < 5; j++) {
        const a = phase + j * 2.4;
        const radius = j ? spread * s * (0.6 + rand() * 0.57) : 0;
        const tip = fork
          .clone()
          .add(
            new THREE.Vector3(
              radius * Math.cos(a),
              (j ? 0.21 + rand() * 0.26 : wet ? 0.63 : 0.43) * s,
              radius * Math.sin(a),
            ),
          );
        stem(fork, tip, 0.052 * s, "#624329");
        const w = s * (0.24 + 0.131 * rand());
        const green =
          rand() < 0.32
            ? island === 4
              ? "#539c46"
              : "#81a636"
            : greens[island];
        put(
          canopy,
          green,
          tip.x,
          tip.y,
          tip.z,
          w * 1.22,
          w * (wet ? 0.77 : 0.52),
          w,
          a,
          rand() * 0.25 - 0.12,
          j ? 0.7 + rand() * 0.52 : 1.23,
        );
        // Offset the smaller sprays toward the outside of each branch.
        for (const side of [-1, 1]) {
          const direction = a + side * 0.86;
          const f = w * (0.42 + 0.25 * noise(j, side, a));
          put(
            canopy,
            green,
            tip.x + 0.82 * w * Math.cos(direction),
            tip.y + w * (0.29 + side * 0.15),
            tip.z + 0.82 * w * Math.sin(direction),
            f,
            f * (wet ? 0.76 : 0.47),
            f * 0.85,
            -direction,
            0.13,
            1.05 + noise(side, j, a) * 0.55,
          );
        }
      }
    }
    function opuntia(p: THREE.Vector3, s: number) {
      const a = (rand() - 0.5) * 1.88;
      const root = p.clone();
      root.y += 0.38 * s;
      stem(p, root, 0.087 * s);
      put(
        canopy,
        "#64803b",
        p.x,
        root.y + 0.16 * s,
        p.z,
        0.2 * s,
        0.34 * s,
        0.092 * s,
        a,
      );
      for (const side of [-1, 1]) {
        const y = root.y + (0.49 + rand() * 0.16) * s;
        const x = p.x + 0.21 * side * Math.cos(a) * s,
          z = p.z - 0.21 * side * Math.sin(a) * s;
        put(
          canopy,
          "#86a043",
          x,
          y,
          z,
          0.162 * s,
          0.302 * s,
          0.074 * s,
          a,
          -0.54 * side,
        );
        for (const shift of [0.07, 0.21]) {
          const d = shift * side * s;
          put(
            details,
            side > 0 ? "#ffd13a" : "#ef5531",
            x + d * Math.cos(a),
            y + (0.31 - shift * 0.23) * s,
            z - d * Math.sin(a),
            0.052 * s,
            0.076 * s,
            0.052 * s,
            a,
            -side * 0.45,
          );
        }
      }
    }

    // Leave the foreground meadow and the ring traversed by mountain colonies open.
    const grove: THREE.Vector3[] = [];
    const trees = [22, 11, 7, 11, 24, 6][island];
    for (let attempt = 0; attempt < 160 && grove.length < trees; attempt++) {
      const a = Math.PI + 0.13 + rand() * (Math.PI - 0.26);
      const edge = radiusAt(a, island);
      const r = mountain
        ? edge - 0.26
        : 0.39 + Math.sqrt(rand()) * (edge - 0.75);
      const x = r * Math.cos(a),
        z = r * Math.sin(a);
      if ((mountain && r < 2.12) || z > -0.33) continue;
      const p = new THREE.Vector3(x, heightAt(x, z, island) - 0.053, z);
      if (grove.some((q) => q.distanceTo(p) < (wet ? 0.49 : 0.62))) continue;
      grove.push(p);
      const s = 0.61 + 0.56 * rand();
      if (
        (island === 3 && grove.length % 3 !== 0) ||
        (wet && r > 1.55 && grove.length % 4 === 0)
      )
        palm(p, s, a);
      else if (
        island === 5 ||
        (island === 1 && grove.length % 4 !== 0) ||
        island === 3
      )
        opuntia(p, s);
      else tree(p, mountain ? s * 0.56 : s);
    }

    // Cluster shingle around a few prominent headlands and below the waterline.
    for (let j = 0; j < (mountain ? 18 : 11); j++) {
      const a = j * 2.4 + island + 0.37 * rand();
      const size = (mountain ? 0.24 : 0.16) + rand() * 0.21;
      const offset = rand() * 0.44 - 0.24;
      for (let k = 0; k < 9; k++) {
        const b = a + (rand() - 0.5) * k * 0.094;
        const r = radiusAt(b, island) + offset + (rand() - 0.5) * 0.095 * k;
        const x = r * Math.cos(b),
          z = r * Math.sin(b);
        const w = size / (1 + k * 0.56);
        const y = Math.max(SEA_LEVEL, heightAt(x, z, island));
        const h = w * (0.48 + rand() * (mountain ? 1.45 : 0.71));
        put(
          rocks,
          stoneColors[island],
          x,
          y - 0.07 * h,
          z,
          w,
          h,
          w * 0.82,
          rand() * TAU,
          rand() * 0.78 - 0.39,
          0.68 + rand() * 0.87,
        );
        if (y < SEA_LEVEL + w) reefs.push({ x, z, radius: w * 0.74 });
      }
    }
    if (mountain) {
      for (let j = 0; j < 105; j++) {
        const a = Math.floor(j / 6) * 2.4 + 0.14 * Math.sin(j * 3.2),
          r = (island === 5 ? 0.51 : 0.08) + rand() * 0.98;
        const x = (island === 5 ? 0.25 : -0.2) + r * Math.cos(a),
          z = -0.3 + r * Math.sin(a);
        const w = 0.047 + 0.148 * rand();
        put(
          rocks,
          island === 5 ? "#423838" : "#868988",
          x,
          heightAt(x, z, island) - 0.38 * w,
          z,
          w * 0.84,
          w * (1.6 + rand()),
          w * 0.7,
          -a,
          0.58,
          0.7 + rand() * 0.51,
        );
      }
    }

    const herbs = wet ? 225 : mountain ? 85 : 162;
    for (let j = 0; j < herbs; j++) {
      const a = rand() * TAU,
        r = Math.sqrt(rand()) * (radiusAt(a, island) - 0.25);
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        y = heightAt(x, z, island);
      if (mountain && y > 1.04) continue;
      const sheltered = mountain ? r > 2.15 : z < -0.2 || r > 1.98;
      const s = (0.053 + rand() * 0.089) * (sheltered ? 1.42 : 0.72);
      put(
        clumps,
        wet ? "#8ba738" : j % 3 ? "#c8a554" : "#929142",
        x,
        y - 0.016,
        z,
        s,
        s * 1.35,
        s,
        a,
        0,
        0.61 + rand(),
      );
      if (!sheltered) continue;
      if (wet && j % 3 === 0) {
        rosette(new THREE.Vector3(x, y, z), s * 2.1, false);
      } else if (j % 4 === 0) {
        put(
          canopy,
          greens[island],
          x,
          y + s * 0.32,
          z,
          s * 1.5,
          s,
          s * 1.32,
          a,
        );
        for (let k = 0; k < 5; k++) {
          const d = s * 0.86;
          put(
            details,
            j % 8 ? "#ffd65a" : "#fa8747",
            x + Math.cos(k * 2.4) * d,
            y + s * (0.91 + rand() * 0.35),
            z + Math.sin(k * 2.4) * d,
            0.028,
            0.033,
            0.028,
          );
        }
      }
    }

    // Low pebble and wildflower patches break up the meadow without hiding a shell.
    for (let patch = 0; patch < 38; patch++) {
      const a = rand() * TAU;
      const r = (radiusAt(a, island) - 0.22) * Math.sqrt(rand());
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const flowersHere = !mountain && patch % 3 === 0;
      for (let j = 0; j < 5; j++) {
        const px = x + 0.043 * j * Math.cos(j * 2.4 + a),
          pz = z + 0.037 * j * Math.sin(j * 2.4 + a);
        const h = heightAt(px, pz, island);
        if (h < SEA_LEVEL || h > 1.1) continue;
        const s = (0.035 + 0.046 * rand()) / (1 + j * 0.39);
        if (flowersHere) {
          put(clumps, greens[island], px, h - 0.014, pz, s, 0.077, s, a + j);
          put(
            details,
            patch % 2 ? "#ffe687" : "#f59836",
            px,
            h + 0.06,
            pz,
            0.022,
            0.018,
            0.022,
          );
        } else
          put(
            details,
            stoneColors[island],
            px,
            h,
            pz,
            s,
            s * 0.68,
            s * 0.74,
            a + j,
            0.14,
            0.9 + 0.82 * rand(),
          );
      }
    }

    function batch(
      name: string,
      parts: Part[],
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
    ) {
      const mesh = new THREE.InstancedMesh(geo, mat, parts.length);
      mesh.name = name;
      parts.forEach(({ transform, color }, i) => {
        mesh.setMatrixAt(i, transform);
        mesh.setColorAt(i, color);
      });
      mesh.castShadow = parts !== clumps && parts !== details;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    batch("wood", branches, wood, solid);
    batch("outcrops", rocks, basalt, mottled);
    batch("flowers-and-pebbles", details, detail, solid);
    const leaves = [
      batch("canopy", canopy, crown, mottled),
      batch("tufts", clumps, grass, thin),
    ];
    if (fronds.length) leaves.push(batch("fronds", fronds, blade, thin));
    return { leaves, reefs };
  };
}
