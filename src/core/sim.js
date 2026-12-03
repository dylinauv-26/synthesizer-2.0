import { engine, MAX_K, STEPS } from '../audio/engine.js';
import { yToMidi, SCALES } from '../audio/scale.js';
import { kickAt, snareAt, hatAt, bassAt, energyMap } from './rhythm.js';
import { makeRng } from '../ml/rng.js';
import { DATASETS } from '../ml/datasets.js';
import { initKMeans, stepKMeans, assign, inertia } from '../ml/kmeans.js';
import { initGMM, stepGMM, expectation } from '../ml/gmm.js';
import { planDBSCAN, UNSEEN, NOISE } from '../ml/dbscan.js';
import { tween, retarget, advance, clamp01, lerp, easeInOutCubic } from './easing.js';

/**
 * Состояние инструмента и вся связь «модель → звук».
 *
 * Здесь живут точки, центроиды, текущая модель и секвенсор. Правило одно:
 * алгоритмы считают по ЦЕЛЕВЫМ координатам (tx, ty), а звук и картинка берут ТЕКУЩИЕ (x, y),
 * которые едут к цели по изингу. Поэтому любой шаг модели сначала слышен как перелёт.
 */

export const ALGOS = {
  kmeans: { label: 'K-средних', hint: 'центроиды слетаются к облакам', loss: 'инерция', fitEvery: 16 },
  gmm: { label: 'Смесь гауссиан', hint: 'спорные точки звучат в двух голосах', loss: '−log L', fitEvery: 16 },
  dbscan: { label: 'DBSCAN', hint: 'кластер расползается по плотным местам', loss: 'не размечено', fitEvery: 4 },
};

const now = () => performance.now();
const pan = (x) => (x * 2 - 1) * 0.85;

const mkPoint = (x, y) => ({
  x, y, fx: x, fy: y, tx: x, ty: y, t0: 0, dur: 0,
  label: UNSEEN, prev: UNSEEN, tLabel: -1e9, resp: null, tHit: -1e9,
});

const mkCentroid = () => ({
  x: 0.5, y: 0.5, fx: 0.5, fy: 0.5, tx: 0.5, ty: 0.5, t0: 0, dur: 0,
  midi: 45, fm: 45, tm: 45,
  cov: null, fcov: null, tcov: null,
  orbit: null, torbit: null, // ковариация точек кластера: по ней рисуются орбиты
  active: false, share: 0, spread: 0.1, trail: [],
});

export const sim = {
  version: 0,
  listeners: new Set(),

  points: [],
  centroids: Array.from({ length: MAX_K }, mkCentroid),
  sparks: [], // искры «точка → центроид»: { i, voice, t0 }
  model: {},

  algo: 'kmeans',
  dataset: 'blobs',
  scale: 'Am',
  seed: 7,
  rng: makeRng(7),
  params: { k: 3, eps: 0.09, minPts: 4, n: 64, glide: 1.0, bpm: 112 },
  macros: { energy: tween(0.55) }, // энергия: одна ручка на плотность нот, ритм-секцию и яркость
  selected: 0, // кластер, открытый в правой панели
  fill: false, // сбивка малого барабана перед сменой части
  crashNext: false, // тарелка на первую долю следующего прохода
  willEnd: null, // сюда дирижёр кладёт функцию «часть заканчивается?»

  epoch: 0,
  converged: false,
  changed: 0,
  loss: null,
  history: [],

  playing: false,
  fitting: false,
  autopilot: true,
  live: { on: false, octave: 1, voice: 'auto', record: false, held: {} }, // живая игра с клавиатуры
  probes: [], // следы сыгранных вручную нот на поле: { x, y, voice, t0, t1 }
  octave: false, // в кульминации ноты дублируются на октаву выше
  section: { index: -1, sweeps: 0, loop: 0 },
  onSweep: null, // сюда подключается дирижёр

  subscribe(fn) {
    sim.listeners.add(fn);
    return () => sim.listeners.delete(fn);
  },
  emit() {
    sim.version++;
    sim.listeners.forEach((fn) => fn());
  },
};

// ── вспомогательное

const targets = () => sim.points.map((p) => ({ x: p.tx, y: p.ty }));
const centroidTargets = () => sim.centroids.slice(0, sim.params.k).map((c) => ({ x: c.tx, y: c.ty }));
export const sweepMs = () => (STEPS * 60000) / sim.params.bpm / 4;

function setLabels(labels, resp = null) {
  const t = now();
  sim.points.forEach((p, i) => {
    if (labels[i] !== p.label) {
      p.prev = p.label;
      p.label = labels[i];
      p.tLabel = t;
    }
    p.resp = resp ? resp[i] : null;
  });
}

function aimCentroid(j, x, y, cov = null, durMs = sim.params.glide * 1000) {
  const c = sim.centroids[j];
  const t = now();
  if (!c.active) {
    // появляется сразу на месте, без перелёта из ниоткуда
    Object.assign(c, { x, y, midi: yToMidi(y, sim.scale, 'drones'), cov, active: true, trail: [] });
    durMs = 0;
  } else if (Math.hypot(c.tx - x, c.ty - y) > 1e-4) {
    c.trail.push({ x: c.tx, y: c.ty });
    if (c.trail.length > 24) c.trail.shift();
  }
  Object.assign(c, {
    fx: c.x, fy: c.y, tx: x, ty: y,
    fm: c.midi, tm: yToMidi(y, sim.scale, 'drones'),
    fcov: c.cov ?? cov, tcov: cov,
    t0: t, dur: durMs,
  });
  if (durMs <= 0) Object.assign(c, { x, y, midi: c.tm, cov });
}

/** Сколько точек в кластере и насколько он размазан: от этого зависят громкость и яркость дрона. */
function refreshStats() {
  const n = sim.points.length || 1;
  const acc = sim.centroids.map(() => ({ n: 0, x: 0, y: 0, d: 0 }));
  for (const p of sim.points) {
    if (p.label < 0 || p.label >= MAX_K) continue;
    const a = acc[p.label];
    a.n++;
    a.x += p.tx;
    a.y += p.ty;
  }
  if (sim.algo === 'dbscan') {
    // у DBSCAN центроидов нет — берём центр масс уже найденной части кластера
    acc.forEach((a, j) => {
      if (a.n) aimCentroid(j, a.x / a.n, a.y / a.n, null, 600);
      else sim.centroids[j].active = false;
    });
  }
  const cov = sim.centroids.map(() => ({ sxx: 0, syy: 0, sxy: 0 }));
  for (const p of sim.points) {
    if (p.label < 0 || p.label >= MAX_K) continue;
    const c = sim.centroids[p.label];
    const dx = p.tx - c.tx;
    const dy = p.ty - c.ty;
    acc[p.label].d += Math.hypot(dx, dy);
    cov[p.label].sxx += dx * dx;
    cov[p.label].syy += dy * dy;
    cov[p.label].sxy += dx * dy;
  }
  sim.centroids.forEach((c, j) => {
    const m = acc[j].n;
    c.share = m / n;
    c.spread = m ? acc[j].d / m : 0.2;
    c.torbit = m > 1
      ? { sxx: cov[j].sxx / m + 2e-4, syy: cov[j].syy / m + 2e-4, sxy: cov[j].sxy / m }
      : { sxx: 0.002, syy: 0.002, sxy: 0 };
    if (!c.orbit) c.orbit = { ...c.torbit };
  });
}

// ── модель

/** model.reset(): заново инициализирует модель на текущих точках. keep — сохранить положение центроидов. */
export function resetModel({ keep = false, glideMs } = {}) {
  const X = targets();
  const { k } = sim.params;
  const old = keep ? sim.centroids.filter((c) => c.active).map((c) => ({ x: c.tx, y: c.ty })) : [];
  Object.assign(sim, { epoch: 0, history: [], converged: false, changed: 0, loss: null, model: {} });

  if (sim.algo === 'kmeans') {
    const init = initKMeans(X, k, sim.rng);
    const cs = init.centroids.map((c, j) => old[j] ?? c);
    cs.forEach((c, j) => aimCentroid(j, c.x, c.y, null, glideMs));
    setLabels(assign(X, cs));
    sim.loss = inertia(X, cs, sim.points.map((p) => p.label));
  } else if (sim.algo === 'gmm') {
    const init = initGMM(X, k, sim.rng, old.length ? old : null);
    sim.model = { comps: init.comps, loglik: init.loglik };
    init.comps.forEach((c, j) => aimCentroid(j, c.x, c.y, c, glideMs));
    setLabels(init.labels, init.resp);
    sim.loss = X.length ? -init.loglik / X.length : 0;
  } else {
    sim.model = { plan: planDBSCAN(X, sim.params.eps, sim.params.minPts), frame: 0 };
    setLabels(X.map(() => UNSEEN));
    sim.loss = 1;
  }
  sim.centroids.forEach((c, j) => {
    if (sim.algo === 'dbscan' || j >= k) c.active = false;
    if (!keep) c.trail = [];
  });
  sim.history = [sim.loss];
  refreshStats();
  sim.emit();
}

/** model.step(): одна итерация. Возвращает число точек, сменивших кластер. */
export function stepModel() {
  const X = targets();
  const before = sim.points.map((p) => p.label);

  if (sim.algo === 'kmeans') {
    const r = stepKMeans(X, centroidTargets(), before);
    r.centroids.forEach((c, j) => aimCentroid(j, c.x, c.y));
    setLabels(r.labels);
    Object.assign(sim, { converged: r.converged, loss: r.loss, changed: r.changed });
  } else if (sim.algo === 'gmm') {
    const r = stepGMM(X, sim.model.comps, before, sim.model.loglik);
    sim.model = { comps: r.comps, loglik: r.loglik };
    r.comps.forEach((c, j) => aimCentroid(j, c.x, c.y, c));
    setLabels(r.labels, r.resp);
    Object.assign(sim, { converged: r.converged || sim.epoch >= 40, loss: r.loss, changed: r.changed });
  } else {
    const { plan } = sim.model;
    const frame = plan.frames[sim.model.frame];
    if (frame) {
      const labels = before.slice();
      frame.forEach(([i, l]) => (labels[i] = l));
      setLabels(labels);
      sim.model.frame++;
      sim.changed = frame.length;
    } else sim.changed = 0;
    sim.converged = sim.model.frame >= plan.frames.length;
    sim.loss = sim.points.filter((p) => p.label === UNSEEN).length / (sim.points.length || 1);
  }

  sim.epoch++;
  sim.history.push(sim.loss);
  if (sim.history.length > 60) sim.history.shift();
  refreshStats();
  announce(before);
  sim.emit();
  return sim.changed;
}

/** Точки, которые только что сменили кластер, коротко «откликаются» уже новым голосом. */
function announce(before) {
  if (!engine.built || !sim.playing) return;
  const moved = sim.points.map((p, i) => i).filter((i) => sim.points[i].label !== before[i] && sim.points[i].label >= 0);
  moved.sort(() => Math.random() - 0.5);
  moved.slice(0, 6).sort((a, b) => sim.points[a].x - sim.points[b].x).forEach((i, n) => {
    const p = sim.points[i];
    engine.playPoint(p.label, yToMidi(p.y, sim.scale), 0.3, `+${0.02 + n * 0.045}`, 0.12);
    sim.sparks.push({ i, voice: p.label % MAX_K, t0: now() + n * 45 });
  });
}

/** Пересчитать метки после ручной правки (точку добавили, подвинули, перетащили центроид). */
function reassign() {
  const X = targets();
  if (sim.algo === 'kmeans') {
    setLabels(assign(X, centroidTargets()));
    sim.converged = false;
  } else if (sim.algo === 'gmm') {
    const e = expectation(X, sim.model.comps);
    setLabels(e.labels, e.resp);
    sim.model.loglik = e.loglik;
    sim.converged = false;
  } else {
    const plan = planDBSCAN(X, sim.params.eps, sim.params.minPts);
    const frame = Math.min(sim.model.frame ?? 0, plan.frames.length);
    const labels = X.map(() => UNSEEN);
    for (let f = 0; f < frame; f++) plan.frames[f].forEach(([i, l]) => (labels[i] = l));
    setLabels(labels);
    sim.model = { plan, frame };
    sim.converged = frame >= plan.frames.length;
  }
  refreshStats();
  sim.emit();
}

// ── данные

/** X = make_*(): новый датасет. Старые точки не исчезают, а перелетают на новые места. */
export function setDataset(name, { seed = sim.seed + 1, morphMs = 1400, opts, glideMs } = {}) {
  sim.dataset = name;
  sim.seed = seed;
  sim.rng = makeRng(seed);
  const fresh = DATASETS[name].make(sim.params.n, sim.rng, opts);
  const t = now();
  while (sim.points.length > fresh.length) sim.points.pop();
  fresh.forEach((q, i) => {
    let p = sim.points[i];
    if (!p) {
      const src = sim.points.length ? sim.points[sim.rng.int(sim.points.length)] : { x: 0.5, y: 0.5 };
      p = mkPoint(src.x, src.y);
      sim.points.push(p);
    }
    Object.assign(p, { fx: p.x, fy: p.y, tx: q.x, ty: q.y, t0: t + Math.random() * 0.3 * morphMs, dur: morphMs * 0.7 });
    if (morphMs <= 0) Object.assign(p, { x: q.x, y: q.y, dur: 0 });
  });
  resetModel({ glideMs });
}

export function clearPoints() {
  sim.points = [];
  resetModel();
}

export function setAlgo(algo) {
  if (sim.algo === algo) return;
  sim.algo = algo;
  resetModel({ keep: algo !== 'dbscan' });
}

export function setParam(key, value) {
  sim.params[key] = value;
  if (key === 'k') resetModel({ keep: true });
  else if (key === 'eps' || key === 'minPts') {
    if (sim.algo === 'dbscan') resetModel();
  } else if (key === 'n') setDataset(sim.dataset, { seed: sim.seed, morphMs: 600 });
  else if (key === 'bpm') engine.setBpm(value);
  sim.emit();
}

export function setMacro(key, value, durMs = 0) {
  retarget(sim.macros[key], value, now(), durMs);
  sim.emit();
}

export function setScale(scale) {
  sim.scale = scale;
  // дроны плавно перестраиваются в новый лад
  sim.centroids.forEach((c, j) => c.active && aimCentroid(j, c.tx, c.ty, c.tcov ?? c.cov, sweepMs() * 0.5));
  sim.emit();
}

// ── ручная игра на поле признаков

function preview(p) {
  if (!engine.built) return;
  const midi = yToMidi(p.y, sim.scale);
  if (p.label === NOISE) engine.playNoise(p.y, pan(p.x), 0.6);
  else if (p.label < 0) engine.playRaw(midi, 0.6, pan(p.x));
  else engine.playPoint(p.label, midi, 0.6);
  p.tHit = now();
}

export function addPoint(x, y, silent = false) {
  const p = mkPoint(x, y);
  sim.points.push(p);
  reassign();
  if (!silent) preview(p);
  return sim.points.length - 1;
}

export function movePoint(i, x, y, sound = false) {
  const p = sim.points[i];
  if (!p) return;
  const before = yToMidi(p.y, sim.scale);
  Object.assign(p, { x, y, tx: x, ty: y, dur: 0 });
  reassign();
  if (sound && yToMidi(y, sim.scale) !== before) preview(p);
}

export function removePoint(i) {
  sim.points.splice(i, 1);
  sim.sparks = [];
  reassign();
}

export function moveCentroid(j, x, y) {
  if (sim.algo === 'dbscan') return;
  aimCentroid(j, x, y, sim.centroids[j].tcov, 0);
  if (sim.algo === 'gmm') Object.assign(sim.model.comps[j], { x, y });
  reassign();
}

// ── покадровое обновление: изинги и передача значений в звук

export function frame(t = now()) {
  for (const p of sim.points) {
    if (p.dur <= 0) continue;
    const u = clamp01((t - p.t0) / p.dur);
    const e = easeInOutCubic(u);
    p.x = lerp(p.fx, p.tx, e);
    p.y = lerp(p.fy, p.ty, e);
    if (u >= 1) p.dur = 0;
  }
  const E = advance(sim.macros.energy, t);
  const mapped = energyMap(E);
  engine.setMacros(mapped);

  sim.centroids.forEach((c, j) => {
    if (c.dur > 0) {
      const u = clamp01((t - c.t0) / c.dur);
      const e = easeInOutCubic(u);
      c.x = lerp(c.fx, c.tx, e);
      c.y = lerp(c.fy, c.ty, e);
      c.midi = lerp(c.fm, c.tm, e);
      if (c.tcov && c.fcov) {
        c.cov = {
          sxx: lerp(c.fcov.sxx, c.tcov.sxx, e),
          syy: lerp(c.fcov.syy, c.tcov.syy, e),
          sxy: lerp(c.fcov.sxy, c.tcov.sxy, e),
        };
      }
      if (u >= 1) c.dur = 0;
    }
    if (c.orbit && c.torbit) {
      // орбиты подстраиваются под форму кластера плавно, без скачков
      c.orbit.sxx += (c.torbit.sxx - c.orbit.sxx) * 0.08;
      c.orbit.syy += (c.torbit.syy - c.orbit.syy) * 0.08;
      c.orbit.sxy += (c.torbit.sxy - c.orbit.sxy) * 0.08;
    }
    engine.setCentroid(j, {
      pan: pan(c.x),
      midi: c.midi,
      level: c.active && sim.playing ? 0.1 + 0.26 * Math.sqrt(c.share) : 0,
      bright: 1 - clamp01(c.spread / 0.22),
    });
  });

  if (sim.sparks.length) sim.sparks = sim.sparks.filter((s) => t - s.t0 < 520);
  if (sim.probes.length) sim.probes = sim.probes.filter((p) => p.t1 == null || t - p.t1 < 600);
}

// ── секвенсор: линия идёт слева направо, точка звучит ровно в тот момент, когда линия её пересекает

function onStep(step, time, total) {
  if (step === 0) {
    sim.fill = false;
    sim.section.sweeps++;
    if (sim.autopilot) sim.onSweep?.();
  }
  if (sim.fitting && !sim.converged && step % ALGOS[sim.algo].fitEvery === 0) {
    engine.draw(() => stepModel(), time);
  }

  const sixteenth = 15 / sim.params.bpm;
  const E = sim.macros.energy.v;
  if (step === 24 && sim.autopilot && E >= 0.5 && sim.willEnd?.()) sim.fill = true;
  rhythm(step, time, total, E, sixteenth);

  const lo = step / STEPS;
  const hi = (step + 1) / STEPS;
  const dropout = energyMap(E).dropout;
  const accent = step % 4 === 0 ? 1 : step % 2 === 0 ? 0.85 : 0.7; // сильные доли громче
  const perVoice = new Array(MAX_K).fill(0);
  const used = new Set();
  const hits = [];

  sim.points.forEach((p, i) => {
    if (p.x < lo || p.x >= hi) return;
    if (Math.random() < dropout) return; // рандом: каждая точка может промолчать
    const t = time + ((p.x - lo) / (hi - lo)) * sixteenth;
    const midi = yToMidi(p.y, sim.scale);

    if (p.label === NOISE) {
      engine.playNoise(p.y, pan(p.x), 0.7, t);
      hits.push({ i, voice: -1 });
      return;
    }
    if (p.label < 0) {
      engine.playRaw(midi, 0.55, pan(p.x), t);
      hits.push({ i, voice: -1 });
      return;
    }
    const v = p.label % MAX_K;
    const key = v * 128 + midi;
    if (perVoice[v] >= 2 || used.has(key)) return; // не больше двух нот на голос за шаг
    perVoice[v]++;
    used.add(key);

    const c = sim.centroids[v];
    const close = c.active ? 1 - clamp01(Math.hypot(p.x - c.x, p.y - c.y) / (2 * c.spread + 0.05)) : 0.5;
    const vel = (0.3 + 0.55 * close) * accent;
    if (p.resp) {
      // мягкая кластеризация: нота делится между двумя самыми вероятными голосами
      const order = p.resp.map((r, j) => [r, j]).sort((a, b) => b[0] - a[0]);
      engine.playPoint(order[0][1], midi, vel * Math.sqrt(order[0][0]), t);
      if (order[1] && order[1][0] > 0.12) engine.playPoint(order[1][1], midi, vel * Math.sqrt(order[1][0]), t);
    } else engine.playPoint(v, midi, vel, t);
    if (sim.octave && close > 0.55) engine.playPoint(v, midi + 12, vel * 0.35, t + sixteenth / 2, 0.12);
    hits.push({ i, voice: v });
  });

  engine.draw(() => {
    const t = now();
    hits.forEach(({ i, voice }) => {
      const p = sim.points[i];
      if (!p) return;
      p.tHit = t;
      if (voice >= 0) sim.sparks.push({ i, voice, t0: t });
    });
    if (step % 4 === 0) sim.emit();
  }, time);
}

/** Ударные и бас. Гармония (нота баса) меняется каждый такт по ходу лада. */
function rhythm(step, time, total, E, sixteenth) {
  if (step === 0 && sim.crashNext) {
    engine.playCrash(time);
    sim.crashNext = false;
  }
  if (sim.fill && step >= 28) {
    engine.playSnare(time, 0.45 + (step - 28) * 0.17); // сбивка: дробь с нарастанием
    engine.playSnare(time + sixteenth / 2, 0.3 + (step - 28) * 0.12);
  } else {
    if (kickAt(E, step)) engine.playKick(time, step % 16 === 0 ? 1 : 0.85);
    if (snareAt(E, step)) engine.playSnare(time, 0.9);
    const swing = step % 2 ? sixteenth * 0.14 : 0;
    if (hatAt(E, step) || (E >= 0.7 && Math.random() < E - 0.6)) {
      engine.playHat(time + swing, step % 4 === 2 ? 0.7 : 0.4, E >= 0.85 && step % 16 === 14);
    }
  }
  if (bassAt(E, step)) {
    const scale = SCALES[sim.scale];
    const bar = Math.floor(total / 16);
    let midi = scale.root - 12 + scale.prog[bar % scale.prog.length];
    if (midi < 31) midi += 12;
    if (step % 16 === 6 || step % 16 === 11) midi += 12; // октавный скачок
    engine.playBass(midi, sixteenth * 1.6, time, step % 16 === 0 ? 1 : 0.8);
  }
}

// ── транспорт

export async function play() {
  await engine.start();
  engine.onStep = onStep;
  engine.setBpm(sim.params.bpm);
  sim.section = { index: -1, sweeps: 0, loop: sim.section.loop };
  engine.play();
  sim.playing = true;
  sim.emit();
}

export function stop() {
  engine.stop();
  sim.playing = false;
  sim.fitting = false;
  sim.emit();
}

export const togglePlay = () => (sim.playing ? stop() : play());

export function setFitting(on) {
  sim.fitting = on;
  sim.emit();
}

export function selectCluster(j) {
  sim.selected = ((j % MAX_K) + MAX_K) % MAX_K;
  sim.emit();
}

export function setAutopilot(on) {
  sim.autopilot = on;
  sim.fill = false;
  sim.section = { index: -1, sweeps: 0, loop: sim.section.loop };
  if (!on) sim.octave = false;
  sim.emit();
}

// стартовое состояние: три облака и только что брошенные центроиды
setDataset('blobs', { seed: 7, morphMs: 0, opts: { centers: 3 } });
