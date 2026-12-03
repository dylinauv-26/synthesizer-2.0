// Генераторы датасетов. Имена повторяют sklearn.datasets: make_blobs, make_moons, make_circles.
// Все точки живут в единичном квадрате: x ∈ [0, 1] — панорама, y ∈ [0, 1] — высота.

const clamp = (v) => Math.min(0.97, Math.max(0.03, v));
const pt = (x, y) => ({ x: clamp(x), y: clamp(y) });

/** Несколько гауссовых «облаков». centers — сколько облаков. */
export function makeBlobs(n, rng, { centers = 3, spread = 0.055 } = {}) {
  const cs = [];
  let guard = 0;
  while (cs.length < centers && guard++ < 500) {
    const c = { x: rng.range(0.16, 0.84), y: rng.range(0.16, 0.84) };
    if (cs.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > 0.3 - guard * 0.0005)) cs.push(c);
  }
  return Array.from({ length: n }, (_, i) => {
    const c = cs[i % cs.length];
    return pt(c.x + rng.normal() * spread, c.y + rng.normal() * spread);
  });
}

/** Вытянутые пересекающиеся облака: здесь k-means ошибается, а GMM справляется. */
export function makeAniso(n, rng) {
  const blobs = [
    { x: 0.3, y: 0.62, sx: 0.13, sy: 0.03, rot: 0.6 },
    { x: 0.62, y: 0.4, sx: 0.14, sy: 0.03, rot: 0.6 },
    { x: 0.72, y: 0.78, sx: 0.05, sy: 0.05, rot: 0 },
  ];
  return Array.from({ length: n }, (_, i) => {
    const b = blobs[i % blobs.length];
    const u = rng.normal() * b.sx;
    const v = rng.normal() * b.sy;
    return pt(b.x + u * Math.cos(b.rot) - v * Math.sin(b.rot), b.y + u * Math.sin(b.rot) + v * Math.cos(b.rot));
  });
}

/** Два полумесяца + несколько выбросов. Классический пример, где нужен DBSCAN. */
export function makeMoons(n, rng, { noise = 0.014, outliers = 5 } = {}) {
  const m = Math.max(2, n - outliers);
  const pts = [];
  for (let i = 0; i < m; i++) {
    const upper = i % 2 === 0;
    const t = (Math.PI * (Math.floor(i / 2) + 0.25 + rng() * 0.5)) / Math.ceil(m / 2);
    const x = upper ? Math.cos(t) : 1 - Math.cos(t);
    const y = upper ? Math.sin(t) : 0.5 - Math.sin(t);
    pts.push(pt(0.2 + 0.3 * x + rng.normal() * noise, 0.41 + 0.36 * y + rng.normal() * noise));
  }
  for (let i = m; i < n; i++) pts.push(pt(rng.range(0.05, 0.95), rng.range(0.05, 0.95)));
  return pts;
}

/** Кольцо в кольце + выбросы. */
export function makeCircles(n, rng, { noise = 0.012, outliers = 4 } = {}) {
  const m = Math.max(3, n - outliers);
  const outer = Math.round(m * 0.66);
  const pts = [];
  for (let i = 0; i < m; i++) {
    const isOuter = i < outer;
    const count = isOuter ? outer : m - outer;
    const idx = isOuter ? i : i - outer;
    const t = (2 * Math.PI * (idx + rng() * 0.5)) / count;
    const r = isOuter ? 0.34 : 0.11;
    pts.push(pt(0.5 + r * Math.cos(t) + rng.normal() * noise, 0.5 + r * Math.sin(t) + rng.normal() * noise));
  }
  for (let i = m; i < n; i++) pts.push(pt(rng.range(0.05, 0.95), rng.range(0.05, 0.95)));
  return pts;
}

export const DATASETS = {
  blobs: { label: 'Облака', title: 'гауссовы облака', make: makeBlobs },
  aniso: { label: 'Вытянутые', title: 'вытянутые облака', make: makeAniso },
  moons: { label: 'Полумесяцы', title: 'два полумесяца', make: makeMoons },
  circles: { label: 'Кольца', title: 'кольцо в кольце', make: makeCircles },
};
