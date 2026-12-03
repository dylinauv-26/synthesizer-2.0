import { sim, ALGOS, setAlgo, setDataset, clearPoints, stepModel, resetModel, setFitting, setMacro } from '../core/sim.js';
import { DATASETS } from '../ml/datasets.js';
import { Arc, Icon, Slider } from './parts.jsx';

/** SystemPanel — левая панель: какой алгоритм, какие данные, обучение и общая энергия. */
export default function SystemPanel() {
  const E = sim.macros.energy.v;
  return (
    <aside className="panel system" aria-label="Система">
      <h1 className="brand">centroid <span>2.0</span></h1>

      <section data-tour="algo">
        <h2>Алгоритм</h2>
        <div className="nav" role="radiogroup" aria-label="Алгоритм кластеризации">
          {Object.entries(ALGOS).map(([id, a], i) => (
            <button key={id} type="button" role="radio" aria-checked={sim.algo === id} className={sim.algo === id ? 'is-on' : ''} title={`${a.hint} · клавиша ${i + 1}`} onClick={() => setAlgo(id)}>
              <Icon name={id} />{a.label}
            </button>
          ))}
        </div>
      </section>

      <section data-tour="data">
        <h2>Данные <i>{DATASETS[sim.dataset].label.toLowerCase()} · {sim.points.length}</i></h2>
        <div className="rounds" role="radiogroup" aria-label="Форма датасета">
          {Object.entries(DATASETS).map(([id, d]) => (
            <button key={id} type="button" role="radio" aria-checked={sim.dataset === id} className={sim.dataset === id ? 'is-on' : ''} title={`${d.label}: ${d.title}`} aria-label={d.label} onClick={() => setDataset(id)}>
              <Icon name={id} />
            </button>
          ))}
        </div>
        <div className="links">
          <button type="button" onClick={() => setDataset(sim.dataset)} title="та же форма, новые случайные точки · клавиша D">перемешать</button>
          <button type="button" onClick={clearPoints} title="убрать все точки и расставить свои">очистить</button>
        </div>
      </section>

      <section data-tour="fit">
        <h2>Обучение</h2>
        <div className="trio">
          <button type="button" className="pill" onClick={stepModel} title="одна итерация алгоритма · клавиша S">шаг</button>
          <button type="button" className={`pill${sim.fitting ? ' is-on' : ''}`} aria-pressed={sim.fitting} onClick={() => setFitting(!sim.fitting)} title="шагать самому в ритме · клавиша F">в ритме</button>
          <button type="button" className="pill" onClick={() => resetModel()} title="бросить планеты заново · клавиша R">сброс</button>
        </div>
      </section>

      <section className="energy" data-tour="energy">
        <h2>Энергия{sim.autopilot && sim.playing && <i>ведёт автопилот</i>}</h2>
        <Arc value={E} id="energy-grad" size={112}>
          <b>{E.toFixed(2)}</b>
        </Arc>
        <Slider label="" hint="энергия: плотность нот, ударные, бас и яркость" value={Number(E.toFixed(2))} min={0} max={1} step={0.01} onChange={(v) => setMacro('energy', v)} format={() => ''} />
      </section>
    </aside>
  );
}
