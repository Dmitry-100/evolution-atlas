import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createExpedition } from "../../game/engine";
import { heightAt, radiusAt, SEA_LEVEL, TAU, terrain } from "./islandTerrain";
import { sceneryKit } from "./islandScenery";
import { createOcean } from "./ocean";
import { ISLAND_CENTERS } from "./sceneState";
import { createWorldEffects } from "./worldEffects";

describe("archipelago scenery", () => {
  it("matches the walking surface and the surf to every island", () => {
    const ocean = createOcean(ISLAND_CENTERS.map(() => []));
    const { uCoast, uSpan } = ocean.water.material.uniforms;
    const { data, width, height } = uCoast.value.image;
    expect(ocean.water.position.y).toBe(SEA_LEVEL);
    ISLAND_CENTERS.forEach(([cx, cz], island) => {
      const land = terrain(island);
      const p = land.attributes.position;
      let error = 0;
      for (let i = 0; i < p.count; i++) {
        error = Math.max(
          error,
          Math.abs(heightAt(p.getX(i), p.getZ(i), island) - p.getY(i)),
        );
      }
      expect(error).toBeLessThan(0.001);
      for (let j = 0; j < 96; j++) {
        const a = (j * TAU) / 96;
        const r = radiusAt(a, island);
        const x = r * Math.cos(a),
          z = r * Math.sin(a);
        expect(heightAt(x, z, island)).toBeCloseTo(SEA_LEVEL);
        const i = Math.floor(((cx + x) / uSpan.value.x + 0.5) * width);
        const k = Math.floor(((cz + z) / uSpan.value.y + 0.5) * height);
        const distance = data[(k * width + i) * 2] / 120 - 0.125;
        expect(Math.abs(distance)).toBeLessThan(0.055);
      }
      land.dispose();
    });
    ocean.dispose();
    ocean.water.geometry.dispose();
    ocean.water.material.dispose();
  });

  it("restores exactly the same shadow casters after cancelling a local card", () => {
    const islands = ISLAND_CENTERS.map(() => new THREE.Group());
    const effects = createWorldEffects(
      new THREE.Scene(),
      islands,
      islands.map(() => new THREE.Mesh()),
      islands.map(() => []),
      heightAt,
      new THREE.DataTexture(),
    );
    const state = createExpedition(146);
    function shadows(card?: number) {
      const draft = card === undefined ? [] : [{ card, region: 0 }];
      effects.update({ ...state, draft }, 0, true);
      effects.animate(0, 0, true);
      islands[0].updateMatrixWorld();
      const matrices: number[][] = [];
      islands[0].traverseVisible((obj) => {
        if (obj.castShadow) matrices.push(obj.matrixWorld.toArray());
      });
      return matrices;
    }
    const before = shadows();
    for (const card of [3, 4, 5, 6, 7]) {
      expect(shadows(card)).not.toEqual(before);
      expect(shadows()).toEqual(before);
    }
    effects.dispose();
  });

  it("tints every vegetation layer during crises and restores its original colors", () => {
    const populate = sceneryKit();
    const islands = ISLAND_CENTERS.map(() => new THREE.Group());
    const foliage = islands.map((island, i) => populate(island, i).leaves);
    const lands = islands.map((_, i) => new THREE.Mesh(terrain(i)));
    const effects = createWorldEffects(
      new THREE.Scene(),
      islands,
      lands,
      foliage,
      heightAt,
      new THREE.DataTexture(),
    );
    const state = createExpedition(146);
    const batches = foliage.flat();
    const original = batches.map((m) => m.instanceColor!.array.slice());
    for (const kind of ["drought", "cold", "eruption", "calm"] as const) {
      state.events[0] = { kind, region: 0 };
      effects.update(state, 0, true);
      effects.animate(0, 0, true);
      batches.forEach((mesh, i) => {
        const colors = mesh.instanceColor!.array;
        expect(colors.every(Number.isFinite)).toBe(true);
        expect(colors.every((v, j) => v === original[i][j])).toBe(
          kind === "calm",
        );
      });
    }
    effects.dispose();
  });
});
