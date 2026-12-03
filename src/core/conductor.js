import { sim, setDataset, setAlgo, setScale, setMacro, resetModel, sweepMs } from './sim.js';
import { DATASETS } from '../ml/datasets.js';
import { makeRng } from '../ml/rng.js';
import { planDBSCAN, NOISE } from '../ml/dbscan.js';

/**
 * Дирижёр — самоиграющий режим. Композиция собрана из хода самого алгоритма:
 *
 *   init → fit → converged → bridge → fit′ → converged′ → bridge′ → (в начало)
 *
 *   init        начало        центроиды брошены случайно, точки звучат редко
 *   fit         середина      KMeans делает шаг каждый такт, фактура уплотняется
 *   converged   кульминация   модель сошлась: звучат все точки, добавляется октава
 *   bridge      бридж         точки перелетают в новую форму, меняются алгоритм и лад
 *   fit′        вторая часть  DBSCAN или GaussianMixture разбирают новую форму
 *   converged′  кульминация′
 *   bridge′     бридж         точки возвращаются в облака, всё начинается заново
 *
 * Пользователь может вмешиваться в любой момент: дирижёр меняет только цели, а не запрещает правки.
 */
export const SCORE = [
  { id: 'init', title: 'начало', sweeps: 2 },
  { id: 'fit', title: 'обучение', sweeps: 6, untilConverged: true },
  { id: 'peak', title: 'кульминация', sweeps: 3 },
  { id: 'bridge', title: 'бридж', sweeps: 2 },
  { id: 'fit2', title: 'часть II', sweeps: 6, untilConverged: true },
  { id: 'peak2', title: 'кульминация II', sweeps: 2 },
  { id: 'bridge2', title: 'бридж', sweeps: 2 },
];

// Вторая часть меняется от круга к кругу, так что подряд одно и то же не звучит.
const SECOND_PARTS = [
  { dataset: 'moons', algo: 'dbscan', eps: 0.09, minPts: 4, scale: 'C' },
  { dataset: 'aniso', algo: 'gmm', k: 3, scale: 'Dm' },
  { dataset: 'circles', algo: 'dbscan', eps: 0.1, minPts: 3, scale: 'Em' },
];

// Энергия каждой части: к ней всё едет по изингу, а от неё зависят плотность нот и ритм-секция.
// init — тихо, без бочки; fit — бит постепенно собирается; peak — полный бит; bridge — брейк.
const ENERGY = { init: 0.24, fit: 0.74, peak: 1, bridge: 0.22 };

function mood(name, durMs) {
  setMacro('energy', ENERGY[name], durMs);
}

/** Ищем seed, на котором DBSCAN действительно находит две фигуры: так вторая часть всегда «получается». */
function seedFor(part) {
  let seed = (sim.seed * 31 + 17) % 9973;
  for (let tries = 0; tries < 12; tries++, seed++) {
    if (part.algo !== 'dbscan') return seed;
    const pts = DATASETS[part.dataset].make(sim.params.n, makeRng(seed));
    const plan = planDBSCAN(pts, part.eps, part.minPts);
    const sizes = new Map();
    plan.final.forEach((l) => l !== NOISE && sizes.set(l, (sizes.get(l) ?? 0) + 1));
    if ([...sizes.values()].filter((v) => v >= 10).length === 2 && plan.clusters <= 3) return seed;
  }
  return seed;
}

function enter(index) {
  const s = SCORE[index];
  const sweep = sweepMs();
  sim.section = { index, sweeps: 0, loop: sim.section.loop };
  sim.octave = false;

  switch (s.id) {
    case 'init':
      sim.fitting = false;
      mood('init', sweep);
      break;
    case 'fit':
    case 'fit2':
      sim.fitting = true;
      mood('fit', sweep * 1.6); // бит собирается за полтора прохода
      break;
    case 'peak':
    case 'peak2':
      sim.fitting = true; // если пользователь что-то подвинет, модель сама досойдётся
      sim.octave = true;
      sim.crashNext = true;
      mood('peak', sweep * 0.25);
      break;
    case 'bridge': {
      const part = SECOND_PARTS[sim.section.loop % SECOND_PARTS.length];
      sim.fitting = false;
      mood('bridge', sweep);
      sim.algo = part.algo;
      if (part.k) sim.params.k = part.k;
      if (part.eps) Object.assign(sim.params, { eps: part.eps, minPts: part.minPts });
      setDataset(part.dataset, { seed: seedFor(part), morphMs: sweep * 1.4, glideMs: sweep * 1.2 });
      setScale(part.scale);
      break;
    }
    case 'bridge2': {
      sim.fitting = false;
      sim.section.loop++;
      mood('bridge', sweep);
      sim.algo = 'kmeans';
      sim.params.k = 3 + Math.floor(Math.random() * 2); // рандом: в новом круге 3 или 4 голоса
      setDataset('blobs', { morphMs: sweep * 1.4, glideMs: sweep * 1.2, opts: { centers: sim.params.k } });
      setScale('Am');
      break;
    }
    default:
      break;
  }
  sim.emit();
}

const isDone = (sweeps) => {
  const s = SCORE[sim.section.index];
  if (!s) return false;
  return s.untilConverged ? (sim.converged && sweeps >= 2) || sweeps >= s.sweeps : sweeps >= s.sweeps;
};

/** Вызывается в начале каждого прохода линии. */
sim.onSweep = () => {
  const { index, sweeps } = sim.section;
  if (index < 0) return enter(0);
  if (isDone(sweeps)) enter((index + 1) % SCORE.length);
};

/** Закончится ли часть вместе с текущим проходом — тогда в его конце играется сбивка. */
sim.willEnd = () => isDone(sim.section.sweeps + 1);

/** Перейти к части вручную (клик по таймлайну). */
export function jumpTo(index) {
  if (index === 0 && (sim.algo !== 'kmeans' || sim.dataset !== 'blobs')) {
    setAlgo('kmeans');
    setDataset('blobs', { morphMs: sweepMs(), opts: { centers: sim.params.k } });
    setScale('Am');
  } else if (index === 0) resetModel();
  enter(index);
}
