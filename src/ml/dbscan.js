// DBSCAN — плотностная кластеризация. Сам алгоритм не итеративный, поэтому мы заранее
// считаем его целиком и раскладываем на «кадры»: каждый кадр — одна волна обхода в ширину.
// Так видно и слышно, как кластер расползается по плотным местам.

export const UNSEEN = -2; // до точки ещё не дошли
export const NOISE = -1; // выброс: рядом слишком мало соседей

export function planDBSCAN(points, eps, minPts) {
  const n = points.length;
  const e2 = eps * eps;
  const neigh = points.map((p, i) => {
    const out = [];
    for (let j = 0; j < n; j++) {
      if ((p.x - points[j].x) ** 2 + (p.y - points[j].y) ** 2 <= e2) out.push(j);
    }
    return out;
  });
  const core = neigh.map((ns) => ns.length >= minPts);
  const labels = new Array(n).fill(UNSEEN);
  const frames = []; // кадр = список [индекс точки, новая метка]
  let pending = [];
  let cluster = 0;

  // обходим слева направо — в том же направлении, в котором бежит линия воспроизведения
  const order = points.map((_, i) => i).sort((a, b) => points[a].x - points[b].x);
  for (const seed of order) {
    if (labels[seed] !== UNSEEN) continue;
    if (!core[seed]) {
      labels[seed] = NOISE;
      pending.push([seed, NOISE]);
      continue;
    }
    labels[seed] = cluster;
    let layer = [seed];
    pending.push([seed, cluster]);
    while (layer.length) {
      frames.push(pending);
      pending = [];
      const nextLayer = [];
      for (const i of layer) {
        if (!core[i]) continue; // граничная точка: в кластер входит, но дальше его не расширяет
        for (const j of neigh[i]) {
          if (labels[j] === UNSEEN || labels[j] === NOISE) {
            labels[j] = cluster;
            pending.push([j, cluster]);
            nextLayer.push(j);
          }
        }
      }
      layer = nextLayer;
    }
    cluster++;
  }
  if (pending.length) frames.push(pending);
  return { frames, clusters: cluster, core, final: labels };
}
