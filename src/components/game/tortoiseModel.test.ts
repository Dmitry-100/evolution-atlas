import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { PROFILES, profileIndex, tortoiseNoun } from "../../game/content";
import {
  createExpedition,
  count,
  nextTurn,
  resolveTurn,
  traitCounts,
} from "../../game/engine";
import { dominantForm, shellGroups } from "../../game/observations";
import { tortoiseBatch, tortoiseParts } from "./tortoiseModel";
import { createPopulationScene } from "./populationScene";
import { createWorldEffects } from "./worldEffects";
import { sceneEffects } from "./sceneState";

describe("tortoise field guide", () => {
  it("counts forms without making up specimens for missing combinations", () => {
    const counts = Array(81).fill(0);
    counts[profileIndex([0, 1, 2, 1])] = 10;
    counts[profileIndex([1, 0, 2, 2])] = 25;
    counts[profileIndex([2, 2, 0, 0])] = 11;
    const groups = shellGroups(counts);
    expect(groups.map((g) => g.total)).toEqual([11, 0, 35]);
    expect(groups[1].representative).toBeUndefined();
    expect(groups[dominantForm(groups)].representative).toEqual([1, 0, 2, 2]);
    expect(groups.map((g) => g.total)).toEqual(traitCounts([{ counts }])[2]);
  });

  it("renders each of the 81 profiles with a shell, connected neck, head and four legs", () => {
    for (const detailed of [false, true]) {
      const parts = tortoiseParts(detailed),
        group = new THREE.Group();
      const batch = tortoiseBatch(parts, group, PROFILES.length);
      batch.begin();
      PROFILES.forEach((profile) => batch.place(profile, 0, 0, 0, 0, 1));
      batch.end();
      const meshes = group.children as THREE.InstancedMesh[];
      expect(meshes.map((m) => m.count)).toEqual([27, 27, 27, 81, 81, 324]);
      for (const mesh of meshes) {
        const vertices = mesh.geometry.attributes.position;
        expect(mesh.geometry.attributes.color.count).toBe(vertices.count);
        expect(vertices.array.every(Number.isFinite)).toBe(true);
        expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
      }
      const headHeights = [0, 1, 2].map((form) => {
        const index = profileIndex([1, 1, form, 1]);
        const head = new THREE.Matrix4(),
          neck = new THREE.Matrix4();
        meshes[3].getMatrixAt(index, head);
        meshes[4].getMatrixAt(index, neck);
        const point = new THREE.Vector3().setFromMatrixPosition(head);
        expect(
          point.distanceTo(new THREE.Vector3(1, 0, 0).applyMatrix4(neck)),
        ).toBeLessThan(0.0001);
        return point.y;
      });
      expect(headHeights[2]).toBeGreaterThan(headHeights[1]);
      expect(headHeights[1]).toBeGreaterThan(headHeights[0]);
      const [dome, , saddle] = parts.shells;
      dome.computeBoundingBox();
      saddle.computeBoundingBox();
      expect(dome.boundingBox!.max.y).toBeGreaterThan(
        saddle.boundingBox!.max.y,
      );
      batch.dispose();
    }
  });
  it("keeps the map sample and shell counts in sync throughout an expedition without modifying the simulation", () => {
    const islands = Array.from({ length: 6 }, () => new THREE.Group());
    const scene = createPopulationScene(islands, (x, z) => 0.1 * x + 0.2 * z);
    let state = createExpedition(123);
    for (;;) {
      const before = structuredClone(state);
      scene.update(state, sceneEffects(state), true);
      scene.animate(13, 0.05, true);
      state.regions.forEach((region, i) => {
        const groups = shellGroups(region.counts);
        const meshes = islands[i].children[0].children as THREE.InstancedMesh[];
        expect(groups.reduce((sum, g) => sum + g.total, 0)).toBe(count(region));
        expect(meshes[3].count).toBe(Math.ceil(count(region) / 9));
        groups.forEach((g, form) => {
          if (!g.total) expect(meshes[form].count).toBe(0);
          else
            expect(
              region.counts[profileIndex(g.representative!)],
            ).toBeGreaterThan(0);
        });
      });
      expect(state).toEqual(before);
      if (state.phase === "planning") state = resolveTurn(state);
      else if (state.phase === "report") state = nextTurn(state);
      else break;
    }
  });
  it("shows tortoises in transit and opuntia on the island, then clears the preview", () => {
    const scene = new THREE.Scene();
    const islands = Array.from({ length: 6 }, () => new THREE.Group());
    const leaves = islands.map(() => {
      const mesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(),
        new THREE.MeshStandardMaterial(),
        1,
      );
      mesh.setColorAt(0, new THREE.Color("green"));
      return [mesh];
    });
    const lands = islands.map(() => new THREE.Mesh(new THREE.PlaneGeometry()));
    const effects = createWorldEffects(
      scene,
      islands,
      lands,
      leaves,
      () => 0.1,
      new THREE.DataTexture(),
    );
    const state = createExpedition(146);
    state.events[0] = { kind: "calm", region: 0 };
    state.draft = [
      { card: 2, region: 0, destination: 1, fraction: 0.1 },
      { card: 16, region: 0 },
    ];
    effects.update(state, 0, true);
    effects.animate(0, 0, true);
    const migration = scene.getObjectByName("migration-0-1")!;
    const cacti = islands[0].getObjectByName("card-seedbank-0")!;
    expect(migration.visible).toBe(true);
    expect(cacti.visible).toBe(true);
    let visibleParts = 0;
    migration.traverseVisible((obj) => {
      if (obj instanceof THREE.InstancedMesh) visibleParts += obj.count;
    });
    expect(visibleParts).toBe(6 * 7);
    effects.update({ ...state, draft: [] }, 0, true);
    effects.animate(0, 0, true);
    expect(migration.visible).toBe(false);
    expect(cacti.visible).toBe(false);
    effects.dispose();
  });
  it("declines population labels for small and large colonies", () => {
    expect([0, 1, 3, 11, 14, 21, 102, 114].map(tortoiseNoun)).toEqual([
      "черепах",
      "черепаха",
      "черепахи",
      "черепах",
      "черепах",
      "черепаха",
      "черепахи",
      "черепах",
    ]);
  });
});
