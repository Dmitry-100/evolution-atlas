import * as THREE from "three";
import { tortoiseBatch, tortoiseParts } from "./tortoiseModel";

export function createCreaturePortraitScene(
  canvas: HTMLCanvasElement,
  traits: number[][][],
  paused: boolean,
  onFailure: () => void,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-3, 3, 1.65, -0.25, 0.1, 30);
  const single = traits.length === 1;
  const focusY = single ? 0.57 : 0.26;
  camera.position.set(0, 2.55, 7);
  camera.lookAt(0, focusY, 0);
  scene.add(new THREE.HemisphereLight("#fff2d0", "#243f30", 2.8));
  const light = new THREE.DirectionalLight("#ffdb95", 3);
  light.position.set(-3, 5, 4);
  scene.add(light);
  const rim = new THREE.DirectionalLight("#c4eee8", 2.4);
  rim.position.set(3, 3, -4);
  scene.add(rim);
  const parts = tortoiseParts(true);
  const group = new THREE.Group();
  scene.add(group);
  const batch = tortoiseBatch(parts, group, 6);
  const shadow = new THREE.CircleGeometry(1, 32);
  const shade = new THREE.MeshBasicMaterial({
    color: "#060e0a",
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const models = traits.flatMap((profiles, side) =>
    profiles.map((profile, specimen) => {
      const many = profiles.length > 1;
      const scale = single ? 1 : many ? 0.385 : 0.74;
      const x = single
        ? 0
        : (side ? 1.53 : -1.53) + (specimen - (profiles.length - 1) / 2) * 0.91;
      const z = many && specimen === 1 ? -0.48 : 0;
      const floor = new THREE.Mesh(shadow, shade);
      floor.rotation.x = -Math.PI / 2;
      floor.scale.set(0.87 * scale, 0.52 * scale, 1);
      floor.position.set(x, 0, z);
      scene.add(floor);
      return { profile, scale, x, z, floor };
    }),
  );
  let frame = 0,
    stopped = paused,
    disposed = false,
    contextLost = false,
    time = 0,
    last = 0,
    angle = -0.5,
    dragging = false,
    pointerX = 0;
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const render = () => {
    if (disposed || contextLost) return;
    batch.begin();
    for (const { profile, x, z, scale, floor } of models) {
      const offset = 0.19 * scale;
      const cx = x - Math.cos(angle) * offset,
        cz = z + Math.sin(angle) * offset;
      floor.position.set(cx, 0, cz);
      floor.rotation.set(-Math.PI / 2, 0, angle, "YXZ");
      batch.place(
        profile,
        cx,
        0,
        cz,
        angle,
        scale,
        0,
        0,
        0.06 * Math.sin(time * 1.35),
      );
    }
    batch.end();
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    frame = 0;
    if (disposed || contextLost || document.hidden || stopped || media.matches)
      return;
    if (now - last >= 33) {
      time += Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!dragging) angle -= 0.004;
      render();
    }
    frame = requestAnimationFrame(loop);
  };
  const resume = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    render();
    if (
      !disposed &&
      !contextLost &&
      !document.hidden &&
      !stopped &&
      !media.matches
    ) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  };
  const resize = new ResizeObserver(() => {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const span = Math.max(
      single ? 3 : 6,
      ((single ? 1.87 : 1.14) * width) / height,
    );
    const h = (span * height) / width;
    camera.left = -span / 2;
    camera.right = span / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
    render();
  });
  resize.observe(canvas);
  const down = (e: PointerEvent) => {
    dragging = true;
    pointerX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    angle += (e.clientX - pointerX) * 0.014;
    pointerX = e.clientX;
    render();
  };
  const up = () => {
    dragging = false;
  };
  const lost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    cancelAnimationFrame(frame);
    onFailure();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", resume);
  media.addEventListener("change", resume);
  resume();
  return {
    rotate(direction: number) {
      angle += (direction * Math.PI) / 6;
      render();
    },
    setPaused(value: boolean) {
      stopped = value;
      resume();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener("visibilitychange", resume);
      media.removeEventListener("change", resume);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("webglcontextlost", lost);
      batch.dispose();
      for (const part of [
        ...parts.shells,
        parts.head,
        parts.leg,
        parts.neck,
        parts.material,
        shadow,
        shade,
      ])
        part.dispose();
      renderer.dispose();
    },
  };
}
