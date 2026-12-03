import { engine, MAX_K } from '../audio/engine.js';
import { pointLadder, ladderToY } from '../audio/scale.js';
import { nearest } from '../ml/kmeans.js';
import { expectation } from '../ml/gmm.js';
import { sim, addPoint } from './sim.js';

/**
 * Живая игра: исполнитель сам играет мелодию на клавишах, а модель решает, каким голосом она прозвучит.
 *
 * Каждая сыгранная нота — это новая точка для модели: x берётся с линии воспроизведения, y — из высоты ноты.
 * В режиме predict() модель относит эту точку к кластеру, и нота звучит его голосом. Голос можно и закрепить вручную.
 * С включённой записью сыгранные ноты остаются в датасете и повторяются на каждом проходе линии.
 */
export const LIVE_KEYS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
export const LIVE_LABELS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'"];
const MAX_POINTS = 160;

/** Ноты под клавишами в текущем ладу и октаве: [{ index, midi } | null]. В ладу нет «чужих» нот, сфальшивить нельзя. */
export function liveNotes() {
  const notes = pointLadder(sim.scale);
  const perOctave = (notes.length - 1) / 3;
  return LIVE_KEYS.map((_, i) => {
    const index = sim.live.octave * perOctave + i;
    return index < notes.length ? { index, midi: notes[index] } : null;
  });
}

/** model.predict(): к какому кластеру модель отнесла бы точку (x, y). −1 — модель ещё ничего не нашла. */
export function predict(x, y) {
  if (sim.algo === 'kmeans') {
    const cs = sim.centroids.slice(0, sim.params.k).map((c) => ({ x: c.tx, y: c.ty }));
    return cs.length ? nearest({ x, y }, cs) : -1;
  }
  if (sim.algo === 'gmm') return sim.model.comps ? expectation([{ x, y }], sim.model.comps).labels[0] : -1;
  // DBSCAN: кластер ближайшей уже размеченной точки
  let best = -1;
  let bd = Infinity;
  for (const p of sim.points) {
    if (p.label < 0) continue;
    const d = (p.tx - x) ** 2 + (p.ty - y) ** 2;
    if (d < bd) {
      bd = d;
      best = p.label % MAX_K;
    }
  }
  return best;
}

export async function liveDown(key) {
  if (sim.live.held[key]) return;
  const note = liveNotes()[key];
  if (!note) return;
  sim.live.held[key] = { pending: true };
  await engine.start();
  if (!sim.live.held[key]) return; // клавишу отпустили, пока включался звук

  const x = engine.scan() ?? 0.5;
  const y = ladderToY(note.index, sim.scale);
  const voice = sim.live.voice === 'auto' ? predict(x, y) : sim.live.voice;
  if (voice < 0) engine.playRaw(note.midi, 0.8, (x * 2 - 1) * 0.85);
  else engine.noteOn(voice, note.midi);

  const probe = { x, y, voice, t0: performance.now(), t1: null };
  sim.probes.push(probe);
  sim.live.held[key] = { voice, midi: note.midi, probe };
  if (sim.live.record && sim.points.length < MAX_POINTS) addPoint(x, y, true);
  sim.emit();
}

export function liveUp(key) {
  const h = sim.live.held[key];
  if (!h) return;
  delete sim.live.held[key];
  if (!h.pending) {
    if (h.voice >= 0) engine.noteOff(h.voice, h.midi);
    h.probe.t1 = performance.now();
  }
  sim.emit();
}

export const liveReleaseAll = () => Object.keys(sim.live.held).forEach((k) => liveUp(Number(k)));

export function setLive(patch) {
  liveReleaseAll();
  Object.assign(sim.live, patch);
  sim.live.octave = Math.min(2, Math.max(0, sim.live.octave));
  sim.emit();
}
