import { useEffect, useRef } from 'react';
import { engine } from '../audio/engine.js';
import { sim } from '../core/sim.js';
import { SCORE, jumpTo } from '../core/conductor.js';

/** Timeline — форма композиции. Текущая часть подсвечена, по клику можно перейти к любой. */
export default function Timeline() {
  const fill = useRef(null);
  const { index } = sim.section;
  const live = sim.autopilot && sim.playing;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const s = SCORE[sim.section.index];
      if (fill.current && s) {
        const done = (sim.section.sweeps + (engine.scan() ?? 0)) / s.sweeps;
        fill.current.style.transform = `scaleX(${Math.min(1, done)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <ol className={`timeline${live ? ' is-live' : ''}`} data-tour="timeline" aria-label="Форма композиции">
      {SCORE.map((s, i) => (
        <li key={s.id} className={live && i === index ? 'is-now' : ''}>
          <button type="button" disabled={!live} onClick={() => jumpTo(i)} title={s.title} aria-label={`часть ${i + 1}: ${s.title}`}>
            {live && i === index && <i ref={fill} />}
            <span>{i + 1}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
