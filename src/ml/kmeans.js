// KMeans — алгоритм Ллойда, разобранный на отдельные шаги, чтобы каждый шаг было видно и слышно.

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function nearest(p, centroids) {
  let best = 0;
  let bestD = Infinity;
  for (let j = 0; j < centroids.length; j++) {
    const d = d2(p, centroids[j]);
    if (d < bestD) {
      bestD = d;
      best = j;
    }
  }
  return best;
}

export function assign(points, centroids) {
  return points.map((p) => nearest(p, centroids));
}

/** Сумма квадратов расстояний до своего центроида — та самая функция потерь k-means. */
export function inertia(points, centroids, labels) {
  let s = 0;
  for (let i = 0; i < points.length; i++) s += d2(points[i], centroids[labels[i]]);
  return s;
}

/** Случайная инициализация: центроиды бросаются куда попало, поэтому им есть куда лететь. */
export function initKMeans(points, k, rng) {
  const centroids = Array.from({ length: k }, () => ({ x: rng.range(0.1, 0.9), y: rng.range(0.1, 0.9) }));
  return { centroids, labels: assign(points, centroids) };
}

/**
 * Один шаг: центроиды переезжают в среднее своих точек, потом точки заново выбирают ближайший центроид.
 * Пустой кластер не умирает: его центроид перелетает к самой далёкой от своих центроидов точке.
 */
export function stepKMeans(points, centroids, labels) {
  const k = centroids.length;
  const sum = Array.from({ length: k }, () => ({ x: 0, y: 0, n: 0 }));
  for (let i = 0; i < points.length; i++) {
    const s = sum[labels[i]];
    if (!s) continue;
    s.x += points[i].x;
    s.y += points[i].y;
    s.n++;
  }
  const next = centroids.map((c, j) => (sum[j].n ? { x: sum[j].x / sum[j].n, y: sum[j].y / sum[j].n } : null));
  for (let j = 0; j < k; j++) {
    if (next[j] || !points.length) continue;
    let far = 0;
    let farD = -1;
    for (let i = 0; i < points.length; i++) {
      const c = next[labels[i]] ?? centroids[labels[i]];
      const d = d2(points[i], c);
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    next[j] = { x: points[far].x, y: points[far].y };
  }
  const filled = next.map((c, j) => c ?? centroids[j]);
  const nextLabels = assign(points, filled);
  let changed = 0;
  for (let i = 0; i < points.length; i++) if (nextLabels[i] !== labels[i]) changed++;
  const moved = Math.sqrt(Math.max(...filled.map((c, j) => d2(c, centroids[j])), 0));
  return {
    centroids: filled,
    labels: nextLabels,
    changed,
    converged: changed === 0 && moved < 1e-4,
    loss: inertia(points, filled, nextLabels),
  };
}
