import { useState } from "react";
import { dominantForm, shellGroups } from "../../game/observations";
import { TortoisePortrait } from "./TortoisePortrait";
import { CreatureComparison, TortoiseStage } from "./CreatureComparison";
import { CircleHelp } from "lucide-react";
import { TRAITS } from "../../game/content";
import { count, traitCounts } from "../../game/engine";
import { foodBudget, traitComparison } from "../../game/expedition";
import type { GameState } from "../../game/types";

export function TraitBars({
  state,
  island,
  onExplain,
}: {
  state: GameState;
  island: number;
  onExplain: () => void;
}) {
  const population = count(state.regions[island]);
  const traits = traitCounts([state.regions[island]]);
  if (!population)
    return (
      <div className="game-empty-population">
        <strong>Остров пока не заселён</strong>
        <p>
          Наследуемые признаки появятся после прибытия черепах. Проверьте
          морской путь или используйте плот.
        </p>
      </div>
    );
  return (
    <div className="game-traits">
      <button className="game-traits-help" onClick={onExplain}>
        Признаки черепах <CircleHelp size={14} />
        <span>Что это?</span>
      </button>
      {TRAITS.map((trait, index) => (
        <div className="game-trait" key={trait.name}>
          <span>
            <span>{trait.name}</span>
            <strong>
              {trait.values[traits[index].indexOf(Math.max(...traits[index]))]}
            </strong>
          </span>
          <div
            role="img"
            aria-label={`${trait.name}: ${trait.values.map((label, i) => `${label} ${Math.round((traits[index][i] / population) * 100)}%`).join(", ")}`}
          >
            {traits[index].map((v, i) => (
              <i key={i} style={{ flex: v }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
export function TraitExplanation() {
  return (
    <div className="game-traits-simple">
      <p>Эти особенности передаются от родителей потомкам.</p>
      <dl>
        {TRAITS.map((trait) => (
          <div key={trait.name}>
            <dt>{trait.name}</dt>
            <dd>{trait.hint}</dd>
          </div>
        ))}
      </dl>
      <p className="game-muted">
        Чем шире участок полосы, тем больше в колонии черепах с этим вариантом.
      </p>
    </div>
  );
}
export function FoodBudget({
  state,
  island,
}: {
  state: GameState;
  island: number;
}) {
  if (!count(state.regions[island])) return null;
  return (
    <details className="game-food-budget">
      <summary>Хватит ли пищи колонии?</summary>
      <p>
        Оценка по текущей численности и рациону на одно поколение. Будущее
        размножение и новое событие могут изменить баланс.
      </p>
      {foodBudget(state, island).map((f, i) => (
        <p key={i}>
          <strong>
            {i ? "Опунции" : "Побеги"}: {f.shortage ? "дефицит" : "хватает"}
          </strong>
          <span>
            Доступно {Math.round(f.available)} · нужно около {Math.ceil(f.need)}
          </span>
        </p>
      ))}
    </details>
  );
}
export function ColonyIcon({
  counts,
  onOpen,
}: {
  counts: number[];
  onOpen: () => void;
}) {
  const groups = shellGroups(counts);
  const profile = groups[dominantForm(groups)].representative;
  if (!profile) return null;
  return (
    <button
      className="game-colony-icon"
      aria-label="Рассмотреть черепаху"
      title="Рассмотреть черепаху"
      onClick={onOpen}
    >
      <TortoisePortrait profile={profile} />
    </button>
  );
}

export function AnimalComparison({
  state,
  island,
  paused = false,
}: {
  state: GameState;
  island: number;
  paused?: boolean;
}) {
  const { first, now, changes } = traitComparison(state, island);
  const groups = shellGroups(state.regions[island].counts);
  const [form, setForm] = useState(() => dominantForm(groups));
  const [comparing, setComparing] = useState(false);
  const { representative, note, total, name } = groups[form];
  const population = count(state.regions[island]);
  const budget = foodBudget(state, island);
  const shortage = budget.flatMap((item, food) =>
    item.shortage && (form === 1 || form === food * 2)
      ? [food ? "опунций" : "побегов"]
      : [],
  );
  if (!representative) return first ? <p>Колония исчезла.</p> : null;
  return (
    <section className="game-animal-comparison">
      <div className="game-specimen-heading">
        <h3>{comparing ? "Смена поколений" : "Форма панциря"}</h3>
        {first && (
          <button
            className="game-text-button"
            onClick={() => setComparing((v) => !v)}
          >
            {comparing ? "К черепахам" : "Сравнить поколения"}
          </button>
        )}
      </div>
      {comparing && first ? (
        <>
          <CreatureComparison
            paused={paused}
            before={first.traits}
            beforeCounts={first.counts}
            afterCounts={state.regions[island].counts}
            after={now}
            beforeLabel={
              first.turn
                ? `Первая запись · ход ${first.turn}`
                : "Начальная популяция"
            }
            afterLabel={`Сейчас · ход ${state.turn}`}
          />

          <p className="game-muted">
            Сравниваем состав колонии. Каждая фигурка представляет группу
            черепах.
          </p>
          <div className="game-change-list">
            {changes.map((c) => (
              <p key={c.name}>
                <span>
                  {c.name} · {c.value.toLowerCase()}
                </span>
                <strong>
                  {Math.round(c.before * 100)}% → {Math.round(c.after * 100)}%
                </strong>
              </p>
            ))}
          </div>
        </>
      ) : (
        <>
          <div
            className="game-shell-picker"
            role="group"
            aria-label="Форма панциря"
          >
            {groups.map((group, i) => (
              <button
                key={i}
                aria-pressed={i === form}
                disabled={!group.total}
                onClick={() => setForm(i)}
              >
                <span>{group.name}</span>
                <strong>{Math.round((group.total * 100) / population)}%</strong>
              </button>
            ))}
          </div>
          <TortoiseStage profiles={[[representative]]} paused={paused} />
          <div className="game-specimen-note" aria-live="polite">
            <strong>
              {name} панцирь · {total} из {population}
            </strong>
            <p>{note}</p>
            <p className="game-specimen-food" data-shortage={!!shortage.length}>
              {shortage.length
                ? "Этой группе не хватает " + shortage.join(" и ") + "."
                : "Для этой группы на ближайшее поколение пищи хватает."}
            </p>
          </div>
        </>
      )}
    </section>
  );
}
