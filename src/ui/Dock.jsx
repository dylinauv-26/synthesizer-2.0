import { useEffect, useRef } from 'react';
import { engine, MAX_K, STEPS, VOICES, EXTRA_CHANNELS, DEFAULT_DB } from '../audio/engine.js';
import { sim, togglePlay, setAutopilot } from '../core/sim.js';
import { setLive } from '../core/live.js';
import { kickAt, snareAt } from '../core/rhythm.js';
import { CLUSTER_COLORS, CREAM } from '../core/palette.js';
import { Arc, Icon } from './parts.jsx';
import Timeline from './Timeline.jsx';

const COLS = Array.from({ length: STEPS }, (_, i) => i);

/** Какие голоса звучат на каждом шаге: строка на кластер, столбец на шестнадцатую. */
function pattern() {
  const rows = Array.from({ length: MAX_K }, () => new Array(STEPS).fill(0));
  for (const p of sim.points) {
    if (p.label < 0) continue;
    rows[p.label % MAX_K][Math.min(STEPS - 1, Math.floor(p.x * STEPS))]++;
  }
  return rows;
}

const MIX = [
  ...VOICES.map((v, i) => ({ id: v.id, name: v.name, short: String(i + 1).padStart(2, '0'), color: CLUSTER_COLORS[i] })),
  ...EXTRA_CHANNELS.map((c) => ({ ...c, short: { drones: 'дрон', bass: 'бас', drums: 'бит' }[c.id], color: CREAM })),
];

/** Fader — вертикальный регулятор громкости канала; внутри бежит индикатор уровня. */
function Fader({ strip, meterRef }) {
  const db = engine.mix[strip.id]?.db ?? DEFAULT_DB[strip.id];
  const set = (v) => {
    engine.setVolume(strip.id, Math.max(-40, Math.min(0, Math.round(v))));
    sim.emit();
  };
  const drag = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    set(-40 + (1 - (e.clientY - box.top) / box.height) * 40);
  };
  return (
    <div className="fader" style={{ '--c': strip.color }}>
      <div
        className="fader-track"
        role="slider"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={`громкость: ${strip.name}`}
        aria-valuemin={-40}
        aria-valuemax={0}
        aria-valuenow={db}
        aria-valuetext={`${db} дБ`}
        title={`${strip.name}: ${db} дБ`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
        onPointerMove={(e) => e.buttons && drag(e)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') set(db + 1);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') set(db - 1);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <i className="fader-fill" style={{ height: `${((db + 40) / 40) * 100}%` }} />
        <i className="fader-meter" ref={meterRef} />
      </div>
      <span>{strip.short}</span>
    </div>
  );
}

/** Dock — нижняя панель: транспорт, форма композиции, секвенсор, микшер и мастер. */
export default function Dock({ onTour }) {
  const head = useRef(null);
  const meters = useRef({});
  const masterArc = useRef(null);
  const masterText = useRef(null);

  // бегунок секвенсора, индикаторы уровня и мастер обновляются напрямую, без перерисовки React
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const scan = engine.scan();
      if (head.current) {
        head.current.style.opacity = scan == null ? 0 : 1;
        if (scan != null) head.current.style.left = `${(Math.floor(scan * STEPS) / STEPS) * 100}%`;
      }
      MIX.forEach((s) => {
        const m = meters.current[s.id];
        if (m) m.style.height = `${Math.min(100, Math.sqrt(engine.level(s.id)) * 150)}%`;
      });
      const level = engine.level('master');
      if (masterArc.current) {
        const len = Number(masterArc.current.dataset.len);
        masterArc.current.style.strokeDashoffset = len * (1 - Math.min(1, Math.sqrt(level) * 1.3));
      }
      if (masterText.current) masterText.current.textContent = level > 1e-4 ? `${(20 * Math.log10(level)).toFixed(1)} дБ` : '−∞ дБ';
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const rows = pattern();
  const E = sim.macros.energy.v;
  const shown = rows.map((r, j) => ({ r, j })).filter(({ r, j }) => sim.centroids[j].active || r.some(Boolean));

  return (
    <footer className="panel dock">
      <div className="dock-main" data-tour="transport">
        <button type="button" className="play" onClick={togglePlay} aria-label={sim.playing ? 'стоп' : 'играть'} title="старт / стоп · пробел">
          <Icon name={sim.playing ? 'stop' : 'play'} />
        </button>
        <div className="dock-title">
          <h2>Секвенсор</h2>
          <span>{STEPS} шага · {sim.params.bpm} уд/мин</span>
        </div>
        <div className="modes">
          <button type="button" className={`pill${sim.autopilot ? ' is-on' : ''}`} aria-pressed={sim.autopilot} onClick={() => setAutopilot(!sim.autopilot)} title="инструмент сам ведёт композицию · клавиша A"><Icon name="auto" />автопилот</button>
          <button type="button" className={`pill${sim.live.on ? ' is-on' : ''}`} aria-pressed={sim.live.on} onClick={() => setLive({ on: !sim.live.on })} title="сыграть мелодию самому · клавиша `"><Icon name="keys" />играть самому</button>
          <button type="button" className="pill" onClick={onTour} title="экскурсия по интерфейсу"><Icon name="help" />новичок</button>
        </div>
      </div>

      <div className="dock-seq">
        <Timeline />
        <div className="seq" data-tour="sequencer" aria-label="Секвенсор: какие голоса звучат на каждом шаге">
          <i className="seq-head" ref={head} />
          {shown.map(({ r, j }) => (
            <div key={j} className="seq-row" style={{ '--c': CLUSTER_COLORS[j] }}>
              {COLS.map((s) => <i key={s} className={r[s] ? 'is-on' : ''} style={r[s] > 1 ? { transform: 'scale(1.25)' } : undefined} />)}
            </div>
          ))}
          <div className="seq-row is-beat" style={{ '--c': CREAM }}>
            {COLS.map((s) => <i key={s} className={kickAt(E, s) ? 'is-on' : snareAt(E, s) ? 'is-on is-snare' : ''} />)}
          </div>
        </div>
      </div>

      <div className="dock-mix" data-tour="mix">
        <h2>Микс голосов</h2>
        <div className="faders">
          {MIX.map((s) => <Fader key={s.id} strip={s} meterRef={(el) => (meters.current[s.id] = el)} />)}
        </div>
      </div>

      <div className="dock-master">
        <h2>Мастер</h2>
        <Arc value={0} id="master-grad" size={120} sweep={200} stroke={6} arcRef={masterArc}>
          <b ref={masterText}>−∞ дБ</b>
        </Arc>
      </div>
    </footer>
  );
}
