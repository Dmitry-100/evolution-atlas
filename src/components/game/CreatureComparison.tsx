import {
  comparisonProfiles,
  largestTraitChange,
} from "../../game/observations";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import type { createCreaturePortraitScene } from "./creaturePortraitScene";
import { TortoisePortrait } from "./TortoisePortrait";
export function CreatureComparison({
  before,
  after,
  beforeLabel = "В начале",
  afterLabel = "Сейчас",
  paused = false,
  beforeCounts,
  afterCounts,
  focusTrait,
}: {
  before: number[][];
  after: number[][];
  beforeLabel?: string;
  afterLabel?: string;
  paused?: boolean;
  beforeCounts?: number[];
  afterCounts?: number[];
  focusTrait?: number;
}) {
  const profiles = [before, after].map((traits, i) => {
    const counts = i ? afterCounts : beforeCounts;
    return counts
      ? comparisonProfiles(
          counts,
          focusTrait ?? largestTraitChange(before, after).trait,
        )
      : [
          traits.map(
            (v) =>
              (v[1] + 2 * v[2]) /
              Math.max(
                1,
                v.reduce((a, b) => a + b, 0),
              ),
          ),
        ];
  });
  return (
    <figure
      className="game-creature-comparison"
      aria-label={`Черепахи в разные моменты: ${beforeLabel} и ${afterLabel}`}
    >
      <TortoiseStage profiles={profiles} paused={paused} />
      <figcaption>
        <span>{beforeLabel}</span>
        <span>{afterLabel}</span>
      </figcaption>
    </figure>
  );
}

export function TortoiseStage({
  profiles,
  paused,
}: {
  profiles: (readonly number[])[][];
  paused: boolean;
}) {
  const single = profiles.length === 1;
  const reducedMotion = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createCreaturePortraitScene> | null>(
    null,
  );
  const [ready, setReady] = useState(false),
    [stopped, setStopped] = useState(false);
  const signature = JSON.stringify(profiles);
  const pauseRef = useRef(paused || stopped);
  useEffect(() => {
    pauseRef.current = paused || stopped;
    scene.current?.setPaused(pauseRef.current);
  }, [paused, stopped]);
  useEffect(() => {
    let cancelled = false;
    import("./creaturePortraitScene")
      .then(({ createCreaturePortraitScene }) => {
        if (cancelled || !canvas.current) return;
        try {
          scene.current = createCreaturePortraitScene(
            canvas.current,
            JSON.parse(signature),
            pauseRef.current,
            () => setReady(false),
          );
          setReady(true);
        } catch {
          setReady(false);
        }
      })
      .catch(() => setReady(false));
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [signature]);
  return (
    <div
      className={"game-creature-stage" + (single ? " is-specimen" : "")}
      data-renderer={ready ? "webgl" : "illustration"}
    >
      <canvas
        ref={canvas}
        aria-hidden="true"
        style={{ visibility: ready ? "visible" : "hidden" }}
      />
      {!ready && (
        <div className="game-creature-fallback">
          {profiles.map((group, i) => (
            <div key={i}>
              {group.map((profile, j) => (
                <TortoisePortrait key={j} profile={profile} />
              ))}
            </div>
          ))}
        </div>
      )}
      {!single && (
        <span className="game-creature-arrow" aria-hidden="true">
          →
        </span>
      )}
      {ready && (
        <div className="game-portrait-controls">
          {single && (
            <button
              aria-label="Повернуть влево"
              onClick={() => scene.current?.rotate(-1)}
            >
              <RotateCcw size={15} />
            </button>
          )}
          {!paused && !reducedMotion && (
            <button
              className="game-portrait-pause"
              onClick={() => setStopped((v) => !v)}
              aria-label={
                stopped
                  ? "Включить вращение фигурок"
                  : "Остановить вращение фигурок"
              }
              aria-pressed={stopped}
            >
              {stopped ? <Play size={14} /> : <Pause size={14} />}
            </button>
          )}
          {single && (
            <button
              aria-label="Повернуть вправо"
              onClick={() => scene.current?.rotate(1)}
            >
              <RotateCw size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
