import * as THREE from "three";
import { noise, radiusAt, SEA_LEVEL, TAU } from "./islandTerrain";
import type { Reef } from "./islandScenery";
import { ISLAND_CENTERS } from "./sceneState";

const width = 32,
  height = 24,
  resolution = 32;
// One byte covers the surf and the continental shelf, including the wet sand.
const coastScale = 120,
  coastOffset = 0.125;

// Red stores distance from land, green from exposed rocks. Bake once rather
// than evaluating every bay and every rock in every fragment of every frame.
function coastMap(reefs: Reef[][]) {
  const w = width * resolution,
    h = height * resolution;
  const pixels = new Uint8Array(w * h * 2).fill(255);
  function stamp(cx: number, cz: number, radius: number, island?: number) {
    const land = island !== undefined;
    const reach = radius + (land ? 255 / coastScale - coastOffset : 0.36);
    const px = (cx + width / 2) * resolution - 0.5;
    const pz = (cz + height / 2) * resolution - 0.5;
    const span = reach * resolution;
    const rays = land
      ? Array.from({ length: 1024 }, (_, j) =>
          radiusAt((j / 1024 - 0.5) * TAU, island),
        )
      : null;
    for (
      let j = Math.max(0, Math.ceil(pz - span));
      j <= Math.min(h - 1, pz + span);
      j++
    ) {
      for (
        let i = Math.max(0, Math.ceil(px - span));
        i <= Math.min(w - 1, px + span);
        i++
      ) {
        const x = (i - px) / resolution,
          z = (j - pz) / resolution;
        const edge = rays
          ? rays[Math.round((Math.atan2(z, x) / TAU + 0.5) * 1024) % 1024]
          : radius;
        const d = Math.sqrt(x * x + z * z) - edge;
        const k = (j * w + i) * 2 + (land ? 0 : 1);
        pixels[k] = Math.min(
          pixels[k],
          Math.max(0, Math.round((d + coastOffset) * coastScale)),
        );
      }
    }
  }
  ISLAND_CENTERS.forEach(([x, z], island) => {
    stamp(x, z, 3.1, island);
    for (const rock of reefs[island])
      stamp(x + rock.x, z + rock.z, rock.radius);
  });
  const map = new THREE.DataTexture(pixels, w, h, THREE.RGFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Tileable wave heights and their two derivatives. Mip filtering removes
// high-frequency sparkle at grazing angles and when zooming out.
function waveMap() {
  const size = 256;
  const heights = new Float32Array(size * size);
  for (const cells of [8, 16, 32, 64]) {
    const grid = Array.from({ length: cells * cells }, (_, i) =>
      noise(i, cells, 45),
    );
    const at = (x: number, y: number) =>
      grid[(y % cells) * cells + (x % cells)];
    const { lerp, smoothstep } = THREE.MathUtils;
    for (let j = 0; j < size; j++) {
      const v = (j * cells) / size,
        y = Math.floor(v),
        t = smoothstep(v - y, 0, 1);
      for (let i = 0; i < size; i++) {
        const u = (i * cells) / size,
          x = Math.floor(u),
          s = smoothstep(u - x, 0, 1);
        heights[j * size + i] +=
          (lerp(
            lerp(at(x, y), at(x + 1, y), s),
            lerp(at(x, y + 1), at(x + 1, y + 1), s),
            t,
          ) *
            4.2) /
          cells;
      }
    }
  }
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const dx =
        heights[j * size + ((i + 1) % size)] -
        heights[j * size + ((i + size - 1) % size)];
      const dz =
        heights[(k + size) % heights.length] -
        heights[(k + heights.length - size) % heights.length];
      pixels.set(
        [128 + dx * 1460, 128 + dz * 1460, heights[k] * 255, 255],
        k * 4,
      );
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function createOcean(reefs: Reef[][]) {
  const coast = coastMap(reefs),
    waves = waveMap();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCold: { value: 0 },
      uCoast: { value: coast },
      uWaves: { value: waves },
      uSpan: { value: new THREE.Vector2(width, height) },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        // The orbit limit keeps the horizon above the viewport. Project its
        // four corners onto sea level, retaining perspective and real depth.
        vec2 scale = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        vec3 ray = vec3(position.xy / scale, -1.0) * mat3(viewMatrix);
        float depth = (modelMatrix[3].y - cameraPosition.y) / ray.y;
        vWorld = cameraPosition + ray * depth;
        gl_Position = vec4(position.xy * depth,
          projectionMatrix[3][2] - projectionMatrix[2][2] * depth, depth);
      }`,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uTime, uCold;
      uniform sampler2D uCoast, uWaves;
      uniform vec2 uSpan;

      void main() {
        vec2 p = vWorld.xz;
        vec3 viewDir = normalize(cameraPosition - vWorld);
        vec2 coast = texture2D(uCoast, p / uSpan + 0.5).rg * ${255 / coastScale} - ${coastOffset};
        vec3 swell = texture2D(uWaves, p * vec2(0.064, 0.116) + uTime * vec2(0.003, -0.008)).rgb;
        vec2 drift = (swell.rg - 0.5) * 0.07;
        vec3 chop = texture2D(uWaves, mat2(0.18, -0.12, 0.04, 0.43) * p + drift + uTime * vec2(-0.012, -0.028)).rgb;
        vec3 ripple = texture2D(uWaves, p * vec2(0.37, 0.86) - drift + uTime * vec2(0.024, -0.051)).rgb;
        vec2 slope = (swell.rg - 0.5) * 0.48 + (chop.rg - 0.5) * 0.33 + (ripple.rg - 0.5) * 0.19;
        vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));
        float sky = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.0);
        float glitter = smoothstep(0.15, 0.31, dot(slope, normalize(vec2(-0.55, 1.0))) + 0.07 * sky);
        float sun = pow(max(0.0, dot(normal, normalize(viewDir + vec3(-0.43, 0.72, -0.55)))), 230.0);

        // Deep channels, a mottled seabed and patches of refracted light.
        vec3 bottom = texture2D(uWaves, p * 0.14 + drift * 0.27).rgb;
        float shelf = 1.0 - smoothstep(0.0, 0.58 + bottom.b * 1.28, coast.x);
        float lagoon = 1.0 - smoothstep(0.0, 0.67, coast.x + 0.16 * (chop.b - 0.5));
        vec3 color = mix(vec3(0.021, 0.115, 0.187), vec3(0.029, 0.352, 0.413), swell.b);
        color = mix(color, vec3(0.042, 0.51, 0.54), shelf * (0.51 + 0.54 * bottom.b));
        color = mix(color, vec3(0.38, 0.79, 0.68), lagoon * (0.64 + 0.39 * bottom.b));
        color *= 0.91 + 0.16 * chop.b + 0.28 * slope.y;
        color += vec3(0.24, 0.38, 0.44) * sky;
        float caustic = 1.0 - smoothstep(0.0, 0.063, abs(ripple.b + chop.b * 0.5 - 0.75));
        color += shelf * caustic * vec3(0.045, 0.085, 0.061);
        color += (0.60 * glitter + 0.34 * sun) * vec3(0.94, 0.93, 0.77);
        color = mix(color, vec3(0.32, 0.51, 0.62), 0.32 * uCold);

        // Broken incoming crests and a narrower backwash around the rocks.
        float d = min(coast.x, coast.y);
        float spray = 0.56 * ripple.b + 0.44 * chop.b;
        float wash = d + 0.112 * (spray - 0.5) + 0.019 * sin(uTime * 1.8 + 8.0 * swell.b);
        float aa = min(0.064, fwidth(d));
        float foam = (1.0 - smoothstep(0.004 - aa, 0.068 + aa, wash)) * (0.55 + 0.44 * spray);
        float front = sin(21.0 * coast.x + 2.1 * uTime + 5.0 * swell.b + 2.1 * chop.b);
        float crest = smoothstep(0.77 - aa * 2.0, 1.0, front) * smoothstep(0.36, 0.65, spray);
        foam += 0.73 * crest * (1.0 - smoothstep(0.09, 0.63, coast.x));
        foam += 0.48 * smoothstep(0.63, 0.78, spray) * smoothstep(0.06, 0.19, slope.y);
        color = mix(color, vec3(0.88, 0.99, 0.91), clamp(foam, 0.0, 1.0));
        color = mix(color, vec3(0.067, 0.161, 0.161), smoothstep(12.0, 35.0, length(p)));
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  water.frustumCulled = false;
  water.position.y = SEA_LEVEL;
  return {
    water,
    dispose() {
      coast.dispose();
      waves.dispose();
    },
  };
}
