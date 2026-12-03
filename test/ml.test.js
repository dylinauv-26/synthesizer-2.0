import assert from 'node:assert/strict';
import { makeRng } from '../src/ml/rng.js';
import { makeBlobs, makeMoons, makeCircles, makeAniso } from '../src/ml/datasets.js';
import { initKMeans, stepKMeans } from '../src/ml/kmeans.js';
import { initGMM, stepGMM } from '../src/ml/gmm.js';
import { planDBSCAN, NOISE } from '../src/ml/dbscan.js';

const good = {};
for (let seed = 1; seed <= 30; seed++) {
  const rng = makeRng(seed);
  // k-means: потери не растут, алгоритм сходится
  const pts = makeBlobs(60, rng, { centers: 3 });
  let s = initKMeans(pts, 3, rng);
  let prev = Infinity;
  let it = 0;
  for (; it < 40; it++) {
    const r = stepKMeans(pts, s.centroids, s.labels);
    if (it > 0) assert.ok(r.loss <= prev + 1e-9, `kmeans loss выросла, seed ${seed}`);
    prev = r.loss;
    s = r;
    if (r.converged) break;
  }
  assert.ok(it < 40, `kmeans не сошёлся, seed ${seed}`);

  // GMM: правдоподобие не убывает
  const an = makeAniso(60, rng);
  let g = initGMM(an, 3, rng);
  let ll = g.loglik;
  let git = 0;
  for (; git < 80; git++) {
    const r = stepGMM(an, g.comps, g.labels, ll);
    assert.ok(r.loglik >= ll - 1e-6, `gmm loglik упала, seed ${seed}`);
    ll = r.loglik;
    g = r;
    if (r.converged) break;
  }

  // DBSCAN: полумесяцы и кольца делятся ровно на два кластера
  for (const [name, make, eps, minPts] of [['moons', makeMoons, 0.09, 4], ['circles', makeCircles, 0.1, 3]]) {
    const d = makeRng(seed * 7 + 1);
    const p = make(64, d);
    const plan = planDBSCAN(p, eps, minPts);
    const big = new Map();
    plan.final.forEach((l) => l !== NOISE && big.set(l, (big.get(l) ?? 0) + 1));
    const main = [...big.values()].filter((c) => c >= 8).length;
    if (main === 2) good[name] = (good[name] ?? 0) + 1;
    assert.equal(plan.frames.flat().length >= p.length, true);
  }
}
// форма находится правильно в подавляющем большинстве случаев (дирижёр перебирает seed, пока не получится)
assert.ok(good.moons >= 25 && good.circles >= 25, JSON.stringify(good));
console.log('ok', good);
