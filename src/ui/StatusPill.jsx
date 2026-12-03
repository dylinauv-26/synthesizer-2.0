import { sim, ALGOS } from '../core/sim.js';

/** StatusPill — строка состояния модели над картой: эпоха, функция потерь с кривой, статус. */
export default function StatusPill() {
  const h = sim.history;
  const last = h[h.length - 1];
  const prev = h[h.length - 2];
  const delta = last != null && prev != null ? last - prev : 0;
  const status = sim.converged ? 'done' : sim.fitting && sim.playing ? 'fit' : 'idle';
  const text = { done: 'модель сошлась', fit: 'обучается', idle: 'ждёт шага' }[status];
  const lo = Math.min(...h);
  const hi = Math.max(...h);
  const pts = h.map((v, i) => `${(i / Math.max(1, h.length - 1)) * 70},${17 - ((v - lo) / (hi - lo || 1)) * 14}`).join(' ');
  return (
    <div className="status" data-tour="status" role="status">
      <span><i>эпоха</i><b>{sim.epoch}</b></span>
      <span>
        <i>{ALGOS[sim.algo].loss}</i>
        <b>{last == null ? '—' : last.toFixed(3)}</b>
        {Math.abs(delta) > 5e-4 && <em className={delta < 0 ? 'is-good' : 'is-bad'}>{delta < 0 ? '↓' : '↑'}{Math.abs(delta).toFixed(3)}</em>}
      </span>
      {h.length > 1 && (
        <svg viewBox="0 0 70 20" width="70" height="20" aria-hidden="true"><polyline points={pts} /></svg>
      )}
      <span className={`status-state is-${status}`}><u />{text}</span>
    </div>
  );
}
