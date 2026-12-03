import { engine, MAX_K, VOICES, DEFAULT_DB } from '../audio/engine.js';
import { SCALES } from '../audio/scale.js';
import { sim, selectCluster, setParam, setScale } from '../core/sim.js';
import { CLUSTER_COLORS } from '../core/palette.js';
import { Icon, Slider } from './parts.jsx';

const num = (j) => String(j + 1).padStart(2, '0');

/** ClusterPanel — правая панель: выбранный кластер и его голос, параметры модели, лад. */
export default function ClusterPanel() {
  const j = sim.selected;
  const c = sim.centroids[j];
  const voice = VOICES[j];
  const color = CLUSTER_COLORS[j];
  const notes = sim.points.filter((p) => p.label === j).length;
  const db = engine.mix[voice.id]?.db ?? DEFAULT_DB[voice.id];
  const muted = !!engine.mix[voice.id]?.mute;
  const scales = Object.entries(SCALES);
  const refresh = () => sim.emit();

  return (
    <aside className="panel cluster" aria-label="Кластер и параметры" style={{ '--c': color }}>
      <section data-tour="cluster">
        <p className="cluster-num">кластер {num(j)}</p>
        <header className="cluster-head">
          <button type="button" aria-label="предыдущий кластер" onClick={() => selectCluster(j + MAX_K - 1)}>‹</button>
          <h2>{voice.name}</h2>
          <button type="button" aria-label="следующий кластер" onClick={() => selectCluster(j + 1)}>›</button>
        </header>
        <div className={`cluster-card${c.active ? '' : ' is-idle'}`}>
          <div className="planet" aria-hidden="true" />
          <ul>
            <li><Icon name="wave" />{voice.timbre}</li>
            <li><Icon name="note" />{c.active ? `${notes} нот` : 'не звучит'}</li>
            <li><Icon name="dots" />σ {c.active ? c.spread.toFixed(2) : '—'}</li>
          </ul>
        </div>
        <Slider label="Громкость" hint={`громкость планеты ${voice.name}, дБ`} value={db} min={-40} max={0} format={(v) => `${v} дБ`} onChange={(v) => { engine.setVolume(voice.id, v); refresh(); }} />
      </section>

      <section data-tour="fx">
        <h2>Эффекты</h2>
        <div className="chips">
          {[...voice.fx, 'Реверб'].map((name, slot) => {
            const on = engine.fxOn(j, slot);
            return (
              <button key={name} type="button" className={`chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => { engine.setFx(j, slot, !on); refresh(); }}>
                <i />{name}
              </button>
            );
          })}
          <button type="button" className={`chip${muted ? '' : ' is-on'}`} aria-pressed={!muted} title="включить или заглушить голос" onClick={() => { engine.setMute(voice.id, !muted); refresh(); }}>
            <i />{muted ? 'Заглушён' : 'Звучит'}
          </button>
        </div>
      </section>

      <section data-tour="params">
        <h2>Модель</h2>
        {sim.algo === 'dbscan' ? (
          <>
            <Slider label="Радиус ε" hint="на каком расстоянии точки считаются соседями" value={sim.params.eps} min={0.04} max={0.2} step={0.005} format={(v) => v.toFixed(2)} onChange={(v) => setParam('eps', v)} />
            <Slider label="Соседей" hint="сколько соседей нужно точке, чтобы стать ядром кластера" value={sim.params.minPts} min={2} max={8} onChange={(v) => setParam('minPts', v)} />
          </>
        ) : (
          <Slider label="Кластеров" hint="число кластеров = число голосов · клавиши [ и ]" value={sim.params.k} min={2} max={MAX_K} onChange={(v) => setParam('k', v)} />
        )}
        <Slider label="Точек" hint="сколько точек (нот) в датасете" value={sim.params.n} min={16} max={120} step={4} onChange={(v) => setParam('n', v)} />
        <Slider label="Плавность" hint="за сколько секунд планета долетает до нового места" value={sim.params.glide} min={0.1} max={4} step={0.1} format={(v) => `${v.toFixed(1)} с`} onChange={(v) => setParam('glide', v)} />
        <Slider label="Темп" hint="ударов в минуту" value={sim.params.bpm} min={70} max={150} onChange={(v) => setParam('bpm', v)} />
      </section>

      <section data-tour="scale">
        <h2>Лад <i>{SCALES[sim.scale].label}</i></h2>
        <div className="route" role="radiogroup" aria-label="Лад">
          {scales.map(([id, s]) => (
            <button key={id} type="button" role="radio" aria-checked={sim.scale === id} className={sim.scale === id ? 'is-on' : ''} title={s.label} aria-label={s.label} onClick={() => setScale(id)} />
          ))}
        </div>
      </section>
    </aside>
  );
}
