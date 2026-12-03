import { useEffect, useState, useSyncExternalStore } from 'react';
import { sim, togglePlay, setAutopilot, stepModel, resetModel, setFitting, setAlgo, setParam, setDataset } from './core/sim.js';
import { DATASETS } from './ml/datasets.js';
import { MAX_K } from './audio/engine.js';
import { LIVE_KEYS, liveDown, liveUp, liveReleaseAll, setLive } from './core/live.js';
import FeatureSpace from './ui/FeatureSpace.jsx';
import SystemPanel from './ui/SystemPanel.jsx';
import ClusterPanel from './ui/ClusterPanel.jsx';
import StatusPill from './ui/StatusPill.jsx';
import Dock from './ui/Dock.jsx';
import LiveKeys from './ui/LiveKeys.jsx';
import Tour, { tourSeen } from './ui/Tour.jsx';

const ALGO_KEYS = { Digit1: 'kmeans', Digit2: 'gmm', Digit3: 'dbscan' };

export default function App() {
  useSyncExternalStore(sim.subscribe, () => sim.version);
  const [tour, setTour] = useState(() => !tourSeen()); // при первом заходе экскурсия открывается сама

  // ── управление с клавиатуры
  useEffect(() => {
    const down = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target.tagName;
      if (e.code === 'Space') {
        if (tag === 'BUTTON') return; // пробел на кнопке нажимает саму кнопку
        e.preventDefault();
        return togglePlay();
      }
      if (e.code === 'Backquote') return setLive({ on: !sim.live.on });
      if (sim.live.on) {
        // режим живой игры: буквы — ноты, цифры — выбор голоса
        const note = LIVE_KEYS.indexOf(e.code);
        if (note >= 0) {
          e.preventDefault();
          return liveDown(note);
        }
        if (e.code === 'Escape') return setLive({ on: false });
        if (e.code === 'KeyZ') return setLive({ octave: sim.live.octave - 1 });
        if (e.code === 'KeyX') return setLive({ octave: sim.live.octave + 1 });
        if (e.code === 'Digit0') return setLive({ voice: 'auto' });
        if (/^Digit[1-5]$/.test(e.code)) return setLive({ voice: Number(e.code.slice(5)) - 1 });
        if (e.code === 'Enter' && tag !== 'BUTTON') return setLive({ record: !sim.live.record });
        return undefined;
      }
      if (ALGO_KEYS[e.code]) return setAlgo(ALGO_KEYS[e.code]);
      switch (e.code) {
        case 'KeyS': return stepModel();
        case 'KeyF': return setFitting(!sim.fitting);
        case 'KeyR': return resetModel();
        case 'KeyA': return setAutopilot(!sim.autopilot);
        case 'KeyD': return setDataset(sim.dataset);
        case 'KeyN': {
          const ids = Object.keys(DATASETS);
          return setDataset(ids[(ids.indexOf(sim.dataset) + 1) % ids.length]);
        }
        case 'BracketLeft': return setParam('k', Math.max(2, sim.params.k - 1));
        case 'BracketRight': return setParam('k', Math.min(MAX_K, sim.params.k + 1));
        default: return undefined;
      }
    };
    const up = (e) => {
      const note = LIVE_KEYS.indexOf(e.code);
      if (note >= 0) liveUp(note);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', liveReleaseAll);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', liveReleaseAll);
    };
  }, []);

  return (
    <div className="app">
      <div className="sky" aria-hidden="true"><i /><i /></div>
      <SystemPanel />
      <main className="center">
        <StatusPill />
        <FeatureSpace />
        {sim.live.on ? <LiveKeys /> : (
          <p className="hint">клик по карте — новый спутник · спутники и планеты можно перетаскивать · двойной клик удаляет</p>
        )}
      </main>
      <ClusterPanel />
      <Dock onTour={() => setTour(true)} />
      {tour && <Tour onClose={() => setTour(false)} />}
    </div>
  );
}
