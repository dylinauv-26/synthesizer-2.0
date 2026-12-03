import { sim } from '../core/sim.js';
import { LIVE_LABELS, liveNotes, liveDown, liveUp, setLive } from '../core/live.js';
import { midiName } from '../audio/scale.js';
import { MAX_K, VOICES } from '../audio/engine.js';
import { CLUSTER_COLORS } from '../core/palette.js';

/** LiveKeys — клавиатура живой игры под графиком: играть можно клавишами компьютера, мышью или пальцем. */
export default function LiveKeys() {
  const { live } = sim;
  const notes = liveNotes();
  const hold = (i) => (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    liveDown(i);
  };
  return (
    <div className="panel live" data-tour="live-keys" aria-label="Живая игра">
      <div className="live-options">
        <div className="choice" role="radiogroup" aria-label="Голос для живой игры">
          <button type="button" role="radio" aria-checked={live.voice === 'auto'} className={live.voice === 'auto' ? 'is-on' : ''} title="модель сама относит ноту к кластеру" onClick={() => setLive({ voice: 'auto' })}>
            выбирает модель<kbd>0</kbd>
          </button>
          {Array.from({ length: MAX_K }, (_, j) => (
            <button key={j} type="button" role="radio" aria-checked={live.voice === j} className={live.voice === j ? 'is-on' : ''} title={`всегда голос планеты ${VOICES[j].name} (${VOICES[j].timbre})`} onClick={() => setLive({ voice: j })}>
              <i className="dot" style={{ background: CLUSTER_COLORS[j] }} />{VOICES[j].name}<kbd>{j + 1}</kbd>
            </button>
          ))}
        </div>
        <div className="live-octave" role="group" aria-label="Октава">
          <button type="button" className="pill" disabled={live.octave <= 0} onClick={() => setLive({ octave: live.octave - 1 })} title="октава ниже">−<kbd>Z</kbd></button>
          <span>октава {live.octave + 1}</span>
          <button type="button" className="pill" disabled={live.octave >= 2} onClick={() => setLive({ octave: live.octave + 1 })} title="октава выше">+<kbd>X</kbd></button>
        </div>
        <button type="button" className={`pill${live.record ? ' is-on' : ''}`} aria-pressed={live.record} onClick={() => setLive({ record: !live.record })} title="сыгранные ноты остаются точками в датасете и повторяются на каждом проходе линии">
          оставлять на карте<kbd>⏎</kbd>
        </button>
      </div>
      <div className="live-keys">
        {notes.map((n, i) => (
          <button
            key={LIVE_LABELS[i]}
            type="button"
            className={`live-key${live.held[i] ? ' is-held' : ''}`}
            disabled={!n}
            aria-label={n ? `нота ${midiName(n.midi)}, клавиша ${LIVE_LABELS[i]}` : 'нет ноты'}
            onPointerDown={hold(i)}
            onPointerUp={() => liveUp(i)}
            onPointerCancel={() => liveUp(i)}
            onPointerLeave={() => liveUp(i)}
          >
            <b>{n ? midiName(n.midi) : '·'}</b>
            <span>{LIVE_LABELS[i]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
