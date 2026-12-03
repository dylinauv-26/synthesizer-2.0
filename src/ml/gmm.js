// GaussianMixture — смесь гауссиан, EM-алгоритм с полными ковариациями 2×2.
// В отличие от k-means точка принадлежит кластерам с вероятностями (responsibilities):
// в звуке это кроссфейд одной ноты между голосами.

const REG = 4e-4;

function gauss(p, c) {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const det = c.sxx * c.syy - c.sxy * c.sxy;
  const q = (c.syy * dx * dx - 2 * c.sxy * dx * dy + c.sxx * dy * dy) / det;
  return Math.exp(-0.5 * q) / (2 * Math.PI * Math.sqrt(det));
}

export function initGMM(points, k, rng, from = null) {
  const comps = Array.from({ length: k }, (_, j) => {
    const seed = from?.[j] ?? (points.length ? points[rng.int(points.length)] : { x: rng(), y: rng() });
    return { x: seed.x + rng.normal() * 0.01, y: seed.y + rng.normal() * 0.01, sxx: 0.02, syy: 0.02, sxy: 0, w: 1 / k };
  });
  return { comps, ...expectation(points, comps) };
}

/** E-шаг: для каждой точки считаем, насколько она «принадлежит» каждой компоненте. */
export function expectation(points, comps) {
  let loglik = 0;
  const resp = points.map((p) => {
    const r = comps.map((c) => c.w * gauss(p, c));
    const s = r.reduce((a, b) => a + b, 0) || 1e-300;
    loglik += Math.log(s);
    return r.map((v) => v / s);
  });
  const labels = resp.map((r) => r.indexOf(Math.max(...r)));
  return { resp, labels, loglik };
}

/** M-шаг: пересчитываем веса, средние и ковариации по этим принадлежностям. */
function maximization(points, comps, resp) {
  const n = points.length;
  return comps.map((c, j) => {
    let nk = 0;
    let mx = 0;
    let my = 0;
    for (let i = 0; i < n; i++) {
      nk += resp[i][j];
      mx += resp[i][j] * points[i].x;
      my += resp[i][j] * points[i].y;
    }
    if (nk < 1e-6) return { ...c, w: 1e-6 };
    mx /= nk;
    my /= nk;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      const dx = points[i].x - mx;
      const dy = points[i].y - my;
      sxx += resp[i][j] * dx * dx;
      syy += resp[i][j] * dy * dy;
      sxy += resp[i][j] * dx * dy;
    }
    return { x: mx, y: my, sxx: sxx / nk + REG, syy: syy / nk + REG, sxy: sxy / nk, w: nk / n };
  });
}

export function stepGMM(points, comps, prevLabels, prevLoglik) {
  if (!points.length) return { comps, resp: [], labels: [], loglik: 0, changed: 0, converged: true, loss: 0 };
  const { resp } = expectation(points, comps);
  const next = maximization(points, comps, resp);
  const e = expectation(points, next);
  let changed = 0;
  for (let i = 0; i < points.length; i++) if (e.labels[i] !== prevLabels[i]) changed++;
  const gain = Math.abs(e.loglik - prevLoglik) / points.length;
  return { comps: next, ...e, changed, converged: gain < 2e-3 && changed === 0, loss: -e.loglik / points.length };
}

/** Оси эллипса ковариации: полуоси (в σ) и угол поворота — для отрисовки. */
export function ellipse(c) {
  const tr = c.sxx + c.syy;
  const det = c.sxx * c.syy - c.sxy * c.sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  return {
    a: Math.sqrt(Math.max(1e-9, tr / 2 + disc)),
    b: Math.sqrt(Math.max(1e-9, tr / 2 - disc)),
    angle: 0.5 * Math.atan2(2 * c.sxy, c.sxx - c.syy),
  };
}
