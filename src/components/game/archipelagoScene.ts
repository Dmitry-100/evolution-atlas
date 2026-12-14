import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EDGES } from "../../game/content";
import { connected, count, previewState } from "../../game/engine";
import type { GameState } from "../../game/types";
import { heightAt, noise, terrain } from "./islandTerrain";
import { sceneryKit, type Reef } from "./islandScenery";
import { createOcean } from "./ocean";
import { createPopulationScene } from "./populationScene";
import { createWorldEffects } from "./worldEffects";
import { ISLAND_CENTERS as CENTERS } from "./sceneState";

export type SceneController = {
  update: (
    state: GameState,
    selected: number,
    paused: boolean,
    evolving: boolean,
  ) => void;
  reset: () => void;
  focus: () => void;
  dispose: () => void;
};
type SceneOptions = {
  host: HTMLElement;
  labels: (HTMLButtonElement | null)[];
  state: GameState;
  selected: number;
  paused: boolean;
  evolving: boolean;
  onSelect: (region: number) => void;
  onFailure: () => void;
};

export function createArchipelago(options: SceneOptions): SceneController {
  const { host, labels } = options;
  let state = options.state,
    selected = options.selected,
    paused = options.paused,
    evolving = options.evolving;
  let disposed = false,
    elapsed = 0,
    lastTime = 0,
    frame = 0,
    dirty = true,
    labelTick = 0;
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = media.matches;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#112929");
  scene.fog = new THREE.FogExp2("#112929", 0.017);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute(
    "aria-label",
    "Трёхмерный архипелаг. Поворот перетаскиванием, масштаб колесом или двумя пальцами.",
  );
  renderer.domElement.setAttribute("role", "img");
  host.prepend(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = 1.15;
  controls.minDistance = 5;
  controls.maxDistance = 80;
  controls.rotateSpeed = 0.45;
  controls.zoomSpeed = 0.6;
  controls.addEventListener("change", () => {
    dirty = true;
  });
  let flight: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    fromTarget: THREE.Vector3;
    target: THREE.Vector3;
    start: number;
  } | null = null;
  function reset() {
    flight = null;
    const ratio = host.clientWidth / Math.max(1, host.clientHeight);
    const portrait = ratio < 1.2;
    const distance = portrait
      ? Math.max(29, 28 / ratio)
      : Math.max(22.4, 39 / ratio);
    camera.position.set(
      portrait ? distance * 0.78 : 0,
      distance * 0.62,
      portrait ? 0 : distance * 0.78,
    );
    // Leave room for the nearer beaches and their surf below the labels.
    controls.target.set(portrait ? 0.7 : 0, 0, portrait ? 0 : 0.85);
    camera.position.add(controls.target);
    controls.update();
    dirty = true;
  }
  function focus() {
    const volcano = selected === 5;
    const target = new THREE.Vector3(
      CENTERS[selected][0],
      volcano ? 1.8 : selected === 2 ? 1.1 : 0.6,
      CENTERS[selected][1],
    );
    const direction = camera.position.clone().sub(controls.target).normalize();
    const to = target
      .clone()
      .addScaledVector(
        direction,
        Math.max(
          9.5 / camera.aspect,
          volcano ? 10 : selected === 2 ? 9.6 : 8.6,
        ),
      );
    if (paused || reduced) {
      flight = null;
      controls.target.copy(target);
      camera.position.copy(to);
    } else {
      flight = {
        from: camera.position.clone(),
        fromTarget: controls.target.clone(),
        to,
        target,
        start: elapsed,
      };
    }
    controls.update();
    dirty = true;
  }
  reset();
  const sky = new THREE.HemisphereLight("#d3e6d2", "#193431", 2.1);
  scene.add(sky);
  const sunlight = new THREE.DirectionalLight("#ffdb95", 2.8);
  sunlight.position.set(-9, 16, 6);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(1024, 1024);
  Object.assign(sunlight.shadow.camera, {
    left: -16,
    right: 16,
    top: 13,
    bottom: -13,
    near: 1,
    far: 45,
  });
  sunlight.shadow.normalBias = 0.06;
  sunlight.shadow.bias = -0.0003;
  scene.add(sunlight);
  const rim = new THREE.DirectionalLight("#85bdc0", 1.8);
  rim.position.set(7, 8, -10);
  scene.add(rim);

  const groundMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
  });
  const islands: THREE.Group[] = [],
    hits: THREE.Mesh[] = [],
    halos: THREE.Mesh[] = [];
  const populate = sceneryKit();
  const vegetation: THREE.InstancedMesh[][] = [];
  const reefs: Reef[][] = [];
  for (let island = 0; island < CENTERS.length; island++) {
    const group = new THREE.Group();
    group.position.set(CENTERS[island][0], 0, CENTERS[island][1]);
    islands.push(group);
    scene.add(group);
    const land = new THREE.Mesh(terrain(island), groundMaterial);
    land.receiveShadow = true;
    land.castShadow = true;
    land.userData.island = island;
    group.add(land);
    hits.push(land);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(2.87, 2.91, 80),
      new THREE.MeshBasicMaterial({
        color: "#d8c985",
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.02;
    halo.visible = island === selected;
    group.add(halo);
    halos.push(halo);
    const scenery = populate(group, island);
    vegetation.push(scenery.leaves);
    reefs.push(scenery.reefs);
  }
  const ocean = createOcean(reefs);
  scene.add(ocean.water);
  const waterMaterial = ocean.water.material;
  const lavaMaterial = new THREE.MeshBasicMaterial({
    color: "#ff7329",
    transparent: true,
    opacity: 0.85,
  });
  const lava = new THREE.Mesh(new THREE.CircleGeometry(0.43, 48), lavaMaterial);
  lava.rotation.x = -Math.PI / 2;
  lava.position.set(
    CENTERS[5][0] + 0.25,
    heightAt(0.25, -0.3, 5) + 0.155,
    CENTERS[5][1] - 0.3,
  );
  scene.add(lava);
  const lavaLight = new THREE.PointLight("#fba446", 3, 5);
  lavaLight.position.copy(lava.position).add(new THREE.Vector3(0, 0.3, 0));
  scene.add(lavaLight);
  const mistPixels = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const offset = (y * 32 + x) * 4,
        r = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5);
      mistPixels.set(
        [255, 255, 255, Math.round(Math.pow(Math.max(0, 1 - r * r), 3) * 255)],
        offset,
      );
    }
  const mistTexture = new THREE.DataTexture(mistPixels, 32, 32);
  mistTexture.needsUpdate = true;
  const cloudMaterial = new THREE.SpriteMaterial({
    color: "#b8d1c1",
    map: mistTexture,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const clouds = new THREE.Group();
  const cloudParts: THREE.Sprite[] = [];
  for (let n = 0; n < 12; n++) {
    const cloud = new THREE.Sprite(cloudMaterial);
    cloud.position.set(
      -12 + n * 2.1,
      5.6 + noise(n, 10, 2),
      Math.sin(n * 1.7) * 5,
    );
    cloud.scale.set(4 + noise(n, 4, 1), 1.2, 1);
    clouds.add(cloud);
    cloudParts.push(cloud);
  }
  scene.add(clouds);
  const smokeGeometry = new THREE.BufferGeometry();
  const smokePositions = new Float32Array(90 * 3);
  smokeGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(smokePositions, 3),
  );
  const smokeMaterial = new THREE.PointsMaterial({
    color: "#b0aea0",
    map: mistTexture,
    size: 0.65,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const smoke = new THREE.Points(smokeGeometry, smokeMaterial);
  scene.add(smoke);
  const populationScene = createPopulationScene(islands, heightAt);
  const worldEffects = createWorldEffects(
    scene,
    islands,
    hits,
    vegetation,
    heightAt,
    mistTexture,
  );
  const paths = new THREE.Group();
  scene.add(paths);
  const pathMaterials: THREE.Material[] = [];
  const pathLines: THREE.Line[] = [];
  const migrants: THREE.Mesh[] = [];
  EDGES.forEach(({ a, b }) => {
    const from = new THREE.Vector3(CENTERS[a][0], 0.04, CENTERS[a][1]);
    const to = new THREE.Vector3(CENTERS[b][0], 0.04, CENTERS[b][1]);
    const direction = to.clone().sub(from).normalize();
    from.addScaledVector(direction, 2.6);
    to.addScaledVector(direction, -2.6);
    const curve = new THREE.QuadraticBezierCurve3(
      from,
      from
        .clone()
        .lerp(to, 0.5)
        .add(new THREE.Vector3(0, 0.15, 0)),
      to,
    );
    const material = new THREE.LineDashedMaterial({
      color: "#bcc791",
      transparent: true,
      opacity: 0.45,
      dashSize: 0.12,
      gapSize: 0.14,
    });
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(curve.getPoints(30)),
      material,
    );
    line.computeLineDistances();
    paths.add(line);
    pathLines.push(line);
    pathMaterials.push(material);
    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 6, 4),
      new THREE.MeshBasicMaterial({ color: "#e2cf81" }),
    );
    bead.userData.curve = curve;
    paths.add(bead);
    migrants.push(bead);
  });

  const raycaster = new THREE.Raycaster(),
    pointer = new THREE.Vector2();
  let startPointer = { x: 0, y: 0 };
  const down = (event: PointerEvent) => {
    flight = null;
    startPointer = { x: event.clientX, y: event.clientY };
  };
  const up = (event: PointerEvent) => {
    if (
      Math.hypot(
        event.clientX - startPointer.x,
        event.clientY - startPointer.y,
      ) > 7
    )
      return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(hits)[0];
    if (hit) options.onSelect(hit.object.userData.island);
  };
  renderer.domElement.addEventListener("pointerdown", down);
  renderer.domElement.addEventListener("pointerup", up);
  const contextLost = (event: Event) => {
    event.preventDefault();
    options.onFailure();
  };
  renderer.domElement.addEventListener("webglcontextlost", contextLost);
  const project = new THREE.Vector3();
  function updateLabels() {
    const width = host.clientWidth,
      height = host.clientHeight;
    labels.forEach((label, i) => {
      if (!label) return;
      const angle = Math.atan2(camera.position.x, camera.position.z);
      project
        .set(
          CENTERS[i][0] + Math.sin(angle) * 2.25,
          0.2,
          CENTERS[i][1] + Math.cos(angle) * 2.25,
        )
        .project(camera);
      const x = (project.x * 0.5 + 0.5) * width,
        y = (-project.y * 0.5 + 0.5) * height;
      const visible =
        project.z < 1 && x >= 0 && x <= width && y >= 0 && y <= height;
      const marginX = label.offsetWidth / 2 + 5,
        marginY = label.offsetHeight / 2 + 5;
      label.style.transform =
        "translate(-50%, -50%) translate(" +
        THREE.MathUtils.clamp(x, marginX, width - marginX).toFixed(1) +
        "px, " +
        THREE.MathUtils.clamp(y, marginY, height - marginY).toFixed(1) +
        "px)";
      label.style.opacity = visible ? "1" : "0";
      label.style.visibility = visible ? "visible" : "hidden";
      label.style.pointerEvents = visible ? "auto" : "none";
    });
  }
  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    reset();
    dirty = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const reducedChanged = () => {
    reduced = media.matches;
    dirty = true;
  };
  media.addEventListener("change", reducedChanged);
  const visibilityChanged = () => {
    lastTime = 0;
    dirty = true;
  };
  document.addEventListener("visibilitychange", visibilityChanged);
  function updateWorld() {
    const effects = worldEffects.update(state, elapsed, reduced || paused);
    populationScene.update(state, effects, reduced || paused || elapsed === 0);
    const cold = effects.some((e) => e.kind === "cold");
    const eruption = effects.some((e) => e.kind === "eruption");
    const drought = effects.some((e) => e.kind === "drought");
    waterMaterial.uniforms.uCold.value = cold ? 1 : 0;
    sky.color.set(cold ? "#b8d4df" : eruption ? "#aaa493" : "#d3e6d2");
    sunlight.color.set(
      cold ? "#c2d9e8" : eruption ? "#f4ae75" : drought ? "#ffc06e" : "#ffdb95",
    );
    sunlight.intensity = eruption ? 1.8 : drought ? 3.2 : 2.8;
    scene.fog = new THREE.FogExp2(
      eruption ? "#333934" : cold ? "#29494d" : "#112929",
      eruption ? 0.025 : 0.017,
    );
    smokeMaterial.opacity = eruption ? 0.5 : 0.16;
    smokeMaterial.size = eruption ? 1.1 : 0.65;
    lavaLight.intensity = eruption ? 10 : 3;
    halos.forEach((halo, i) => {
      halo.visible = i === selected;
    });
    const preview = previewState(state);
    pathLines.forEach((line, i) => {
      const open = connected(preview, EDGES[i].a, EDGES[i].b);
      (line.material as THREE.LineDashedMaterial).color.set(
        open ? "#f4e9af" : "#87b1ae",
      );
      (line.material as THREE.LineDashedMaterial).opacity = open ? 0.64 : 0.17;
      // Ambient dots indicate open connections, not measured migrations.
      migrants[i].visible =
        open &&
        evolving &&
        (count(state.regions[EDGES[i].a]) > 0 ||
          count(state.regions[EDGES[i].b]) > 0);
    });
  }
  updateWorld();
  populationScene.animate(0, 0, true);
  function render(time: number) {
    if (disposed) return;
    frame = requestAnimationFrame(render);
    if (document.hidden) return;
    const delta = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 0;
    lastTime = time;
    const moving = !paused && !reduced;
    if (moving) elapsed += delta;
    if (flight) {
      const progress = !moving
        ? 1
        : Math.min(1, (elapsed - flight.start) / 0.85);
      const eased = 1 - (1 - progress) ** 3;
      camera.position.lerpVectors(flight.from, flight.to, eased);
      controls.target.lerpVectors(flight.fromTarget, flight.target, eased);
      dirty = true;
      if (progress === 1) flight = null;
    }
    controls.update();
    // Cap animation to 30 fps; paused/reduced-motion scenes render only on change.
    if (time - labelTick < 32 && !dirty) return;
    if (!moving && !dirty) return;
    const renderDelta = Math.min(0.1, (time - labelTick) / 1000);
    labelTick = time;
    waterMaterial.uniforms.uTime.value = elapsed;
    if (moving || dirty) {
      populationScene.animate(elapsed, renderDelta, !moving);
      worldEffects.animate(elapsed, renderDelta, !moving);
      cloudParts.forEach((cloud, i) => {
        cloud.position.x = -12 + i * 2.1 + Math.sin(elapsed * 0.035 + i) * 0.7;
      });
      for (let n = 0; n < 90; n++) {
        const rise = (elapsed * 0.2 + (n / 90) * 3.5) % 3.5;
        smokePositions[n * 3] =
          CENTERS[5][0] +
          0.25 +
          Math.sin(n * 2.6 + rise) * (0.08 + rise * 0.14) +
          rise * 0.18;
        smokePositions[n * 3 + 1] = lava.position.y + rise;
        smokePositions[n * 3 + 2] =
          CENTERS[5][1] - 0.3 + Math.cos(n * 3.1 + rise) * (0.1 + rise * 0.1);
      }
      smokeGeometry.attributes.position.needsUpdate = true;
      migrants.forEach((bead, i) => {
        if (bead.visible)
          bead.position.copy(
            (bead.userData.curve as THREE.QuadraticBezierCurve3).getPoint(
              (elapsed * 0.11 + i * 0.17) % 1,
            ),
          );
      });
    }
    updateLabels();
    renderer.render(scene, camera);
    dirty = false;
  }
  frame = requestAnimationFrame(render);
  return {
    update(next, selection, stopped, active) {
      state = next;
      selected = selection;
      paused = stopped;
      evolving = active;
      updateWorld();
      dirty = true;
    },
    reset,
    focus,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      media.removeEventListener("change", reducedChanged);
      document.removeEventListener("visibilitychange", visibilityChanged);
      renderer.domElement.removeEventListener("pointerdown", down);
      renderer.domElement.removeEventListener("pointerup", up);
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      const geometries = new Set<THREE.BufferGeometry>(),
        materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.Points ||
          object instanceof THREE.Line ||
          object instanceof THREE.Sprite
        ) {
          geometries.add(object.geometry);
          (Array.isArray(object.material)
            ? object.material
            : [object.material]
          ).forEach((material) => materials.add(material));
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      ocean.dispose();
      pathMaterials.forEach((material) => material.dispose());
      worldEffects.dispose();
      cloudMaterial.dispose();
      mistTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      scene.clear();
    },
  };
}
