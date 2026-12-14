import * as THREE from "three";
import { visualProfiles } from "../../game/expedition";
import type { GameState, Profile } from "../../game/types";
import { islandConditions, type VisualEffect } from "./sceneState";
import { tortoiseBatch, tortoiseParts } from "./tortoiseModel";

type HeightAt = (x: number, z: number, island: number) => number;

const MAX = 24;
const defaultProfile: Profile = [1, 1, 1, 1];

/** Each model represents a sample of the colony, not a tracked individual. */
export function createPopulationScene(
  islands: THREE.Group[],
  heightAt: HeightAt,
) {
  const parts = tortoiseParts(false);
  const colonies = islands.map((island, i) => {
    const group = new THREE.Group();
    group.name = `population-${i}`;
    island.add(group);
    return {
      batch: tortoiseBatch(parts, group, MAX),
      profiles: [] as Profile[],
      previous: [] as Profile[],
      shown: 0,
      stress: false,
    };
  });

  function update(
    state: GameState,
    effects: VisualEffect[],
    immediate = false,
  ) {
    colonies.forEach((colony, i) => {
      colony.previous = colony.profiles;
      colony.profiles = visualProfiles(state.regions[i].counts, MAX);
      if (immediate) colony.shown = colony.profiles.length;
      const { dry, snow, ash, refuge, cover } = islandConditions(effects, i);
      colony.stress = (dry || snow || (ash && i === 5)) && !(refuge || cover);
    });
  }

  function animate(time: number, delta: number, immediate: boolean) {
    colonies.forEach((colony, island) => {
      const target = colony.profiles.length;
      colony.shown = immediate
        ? target
        : THREE.MathUtils.damp(colony.shown, target, 2.1, delta);
      if (Math.abs(colony.shown - target) < 0.01) colony.shown = target;
      const { batch } = colony;
      batch.begin();
      const mountain = island === 2 || island === 5;
      for (let j = 0; j < Math.ceil(colony.shown); j++) {
        const profile =
          colony.profiles[j] ?? colony.previous[j] ?? defaultProfile;
        // Leave the wooded slope free. Spread the first few representatives
        // across the meadow before filling the gaps with a second row.
        const seed = j * 2.39996 + island * 1.7;
        const t = time * (0.225 + profile[3] * 0.035) + seed;
        const walk = (1 + Math.cos(t)) * 0.5;
        const travel = t + 0.85 * Math.sin(t);
        const angle = mountain ? seed : 0.09 + (((j * 7) % 12) / 11) * 2.95;
        const radius = mountain
          ? 1.78
          : (j % 2 ? 0.91 : 1.55) - (j >= 12 ? 0.32 : 0);
        const a = angle + 0.115 * Math.cos(travel);
        const r = radius + 0.112 * Math.sin(travel);
        const x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        // Face along the tangent. The same eased clock drives travel and
        // footfalls, leaving time to lower the head between steps.
        const yaw =
          -a +
          Math.atan2(r * 0.115 * Math.sin(travel), 0.112 * Math.cos(travel));
        const h = heightAt(x, z, island);
        // Sample two perpendicular slopes so the feet follow the terrain.
        const dx = Math.cos(yaw) * 0.13,
          dz = -Math.sin(yaw) * 0.13;
        const pitch = Math.atan2(
          heightAt(x + dx, z + dz, island) - heightAt(x - dx, z - dz, island),
          0.26,
        );
        const roll = Math.atan2(
          heightAt(x + dz, z - dx, island) - heightAt(x - dz, z + dx, island),
          0.26,
        );
        const scale = (mountain ? 0.24 : 0.285) * Math.min(1, colony.shown - j);
        batch.place(
          profile,
          x,
          h + 0.01,
          z,
          yaw,
          scale,
          travel * 5,
          walk,
          colony.stress ? 0.25 : 1 - walk,
          pitch,
          roll,
        );
      }
      batch.end();
    });
  }
  return { update, animate };
}
