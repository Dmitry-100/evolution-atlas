import * as THREE from "three";

const { smoothstep } = THREE.MathUtils;
export const SEA_LEVEL = -0.065;
export const TAU = Math.PI * 2;

export function noise(x: number, z: number, seed: number) {
  const value = Math.sin(x * 127.1 + z * 311.7 + seed * 17.4) * 43758.5453;
  return value - Math.floor(value);
}

// Keep the shoreline, the surf and the walking surface in the same coordinates.
export function radiusAt(a: number, island: number) {
  return (
    2.46 +
    0.24 * Math.sin(a * 3 + island) +
    0.15 * Math.cos(a * 5 - island * 2) +
    0.08 * Math.sin(a * 9 + island * 3) +
    0.045 * Math.cos(a * 17 - island) +
    0.022 * Math.sin(a * 29 + island)
  );
}

function relief(x: number, z: number, island: number, inland: number) {
  const rise = smoothstep(inland, 0, 0.42);
  const r = Math.hypot(x, z);
  const edge = THREE.MathUtils.lerp(
    2.46,
    r + inland,
    smoothstep(r, 0.55, 1.88),
  );
  const hill =
    Math.sin(x * 2.4 + island) * Math.cos(z * 2.1) + Math.sin(z * 3.5 + x);
  let h =
    SEA_LEVEL +
    0.19 * rise +
    0.7 * Math.max(0, 1 - r / edge) ** 0.78 +
    hill * 0.073 * rise;
  if (island === 0)
    h += Math.max(0, 1 - Math.hypot(x + 0.5, z + 0.5) / 1.5) * 0.4;
  if (island === 2) {
    const a = Math.atan2(z + 0.25, x + 0.2);
    const ridge = 1.56 + 0.16 * Math.sin(a * 6) + 0.11 * Math.cos(a * 11);
    h +=
      Math.max(0, 1 - Math.hypot(x + 0.2, z + 0.25) / ridge) * 2.45 +
      Math.max(0, 1 - Math.hypot(x - 0.84, z - 0.42) / 0.93) * 1.05;
  }
  if (island === 5) {
    const d = Math.hypot(x - 0.25, z + 0.3);
    const a = Math.atan2(z + 0.3, x - 0.25);
    const rib = Math.sin(a * 9 + 2 * d) * 0.08 + Math.cos(a * 17) * 0.04;
    const cone = Math.max(0, 1 - d / 1.65);
    h += cone * 2.68 + rib * Math.sin(cone * Math.PI);
    // The lip encloses the lava lake even on the low side of the slope.
    h = THREE.MathUtils.lerp(
      2.51 + smoothstep(d, 0.31, 0.48) * (0.29 + rib),
      h,
      smoothstep(d, 0.48, 0.67),
    );
  }
  return h;
}

export function heightAt(x: number, z: number, island: number) {
  const inland = radiusAt(Math.atan2(z, x), island) - Math.hypot(x, z);
  return inland < -1e-6
    ? SEA_LEVEL - 0.18
    : relief(x, z, island, Math.max(0, inland));
}

// Each pair runs from exposed soil to denser vegetation.
const SOILS = [
  ["#ac8e4c", "#609339"],
  ["#c28a42", "#92a347"],
  ["#797657", "#62836a"],
  ["#daa15f", "#9caa49"],
  ["#99803e", "#32894d"],
  ["#63433a", "#4e5144"],
];

export function terrain(island: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const rings = 34,
    sectors = 128;
  const [soil, grass] = SOILS[island].map((hex) => new THREE.Color(hex));
  const sand = new THREE.Color(
    island === 5 ? "#786358" : island === 2 ? "#b9ac87" : "#e6c483",
  );
  const basalt = new THREE.Color("#393639"),
    granite = new THREE.Color("#858d8a"),
    summit = new THREE.Color("#bfc7bc");
  const c = new THREE.Color();
  for (let ring = 0; ring <= rings; ring++) {
    for (let j = 0; j < (ring ? sectors : 1); j++) {
      const a = ((j + (ring % 2) * 0.5) / sectors) * TAU;
      const edge = radiusAt(a, island);
      // Ease the coastline distortion into the mesh, keeping the summit compact.
      const f = ring / rings;
      const r = f * (2.46 + (edge - 2.46) * f * f);
      const x = r * Math.cos(a),
        z = r * Math.sin(a),
        inland = edge - r;
      const h = relief(x, z, island, inland);
      positions.push(x, h, z);
      const patch =
        Math.sin(4 * x + 2 * z) * Math.cos(5 * z - island) +
        0.5 * Math.sin(9 * x - 4 * z);
      const fleck = noise(x, z, island);
      const cover = 0.53 + 0.28 * patch + 0.25 * fleck - z * 0.083;
      c.copy(soil).lerp(grass, THREE.MathUtils.clamp(cover, 0, 1));
      if (island === 2) {
        c.lerp(granite, smoothstep(h + patch * 0.23, 0.75, 1.52));
        c.lerp(summit, smoothstep(h + patch * 0.32, 1.84, 2.94));
      }
      if (island === 5)
        c.lerp(basalt, smoothstep(h + patch * 0.18, 0.46, 1.35));
      const beach = (island === 3 ? 0.56 : 0.31) + patch * 0.12;
      c.lerp(sand, 1 - smoothstep(inland, 0.045, beach));
      c.multiplyScalar(
        (0.78 + 0.37 * fleck) * (0.6 + 0.4 * smoothstep(inland, 0, 0.13)),
      );
      colors.push(c.r, c.g, c.b);
      if (ring === 0) continue;
      const start = 1 + (ring - 1) * sectors;
      const b = start + j,
        next = start + ((j + 1) % sectors);
      if (ring === 1) indices.push(0, next, b);
      else {
        const prev = start - sectors,
          k = j + (ring % 2);
        const inner = prev + (k % sectors);
        indices.push(inner, next, b, inner, prev + ((k + 1) % sectors), next);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
