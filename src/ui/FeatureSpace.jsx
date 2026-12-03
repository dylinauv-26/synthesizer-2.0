import { useEffect, useRef } from 'react';
import { engine, MAX_K, VOICES } from '../audio/engine.js';
import { yToMidi, midiName } from '../audio/scale.js';
import { sim, frame, addPoint, movePoint, removePoint, moveCentroid, selectCluster } from '../core/sim.js';
import { NOISE } from '../ml/dbscan.js';
import { clamp01, easeOutCubic, easeInOutCubic } from '../core/easing.js';
import { CLUSTER_COLORS, NOISE_COLOR, UNSEEN_COLOR, INK, MUTE, CREAM, mix, rgba, lighten, darken } from '../core/palette.js';

const SANS = '"Inter", "Manrope", system-ui, sans-serif';
const PAD = 46;
const colorOf = (label) => (label === NOISE ? NOISE_COLOR : label < 0 ? UNSEEN_COLOR : CLUSTER_COLORS[label % MAX_K]);
const num = (j) => String(j + 1).padStart(2, '0');

/** Мягкое свечение одного цвета, заранее нарисованное в маленький холст: так дешевле, чем тень на каждой точке. */
function glowSprite(color) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, rgba(color, 0.55));
  grad.addColorStop(0.35, rgba(color, 0.18));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/**
 * FeatureSpace — карта звёздных систем. Кластер — планетная система: центроид — планета, точки — её спутники,
 * орбиты повторяют форму кластера (1σ, 2σ, 3σ). По горизонтали — панорама, по вертикали — высота ноты.
 * Холст занимает весь экран и уходит под панели; данные рисуются в свободной области между ними.
 */
export default function FeatureSpace() {
  const ref = useRef(null);
  const slot = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const glows = CLUSTER_COLORS.map(glowSprite);
    const stars = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), r: 0.4 + Math.random() * 1.1, p: Math.random() * 6.28, s: 0.4 + Math.random() }));

    let raf = 0;
    let W = 800;
    let H = 600;
    let area = { x: 0, y: 0, w: 800, h: 600 }; // свободная область между панелями
    let hover = null;
    let drag = null;

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const s = slot.current.getBoundingClientRect();
      W = Math.max(300, Math.floor(box.width));
      H = Math.max(300, Math.floor(box.height));
      area = { x: s.left - box.left + PAD, y: s.top - box.top + PAD, w: Math.max(120, s.width - 2 * PAD), h: Math.max(120, s.height - 2 * PAD) };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(slot.current);
    ro.observe(canvas);
    window.addEventListener('resize', resize);
    resize();

    const px = (x) => area.x + x * area.w;
    const py = (y) => area.y + area.h - y * area.h;

    /** Эллипс ковариации в координатах данных: k — сколько σ. Путь остаётся в контексте, обводка — в пикселях. */
    const covEllipse = (c, cov, k) => {
      const tr = cov.sxx + cov.syy;
      const det = cov.sxx * cov.syy - cov.sxy * cov.sxy;
      const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
      const a = Math.sqrt(Math.max(1e-9, tr / 2 + disc)) * k;
      const b = Math.sqrt(Math.max(1e-9, tr / 2 - disc)) * k;
      const angle = 0.5 * Math.atan2(2 * cov.sxy, cov.sxx - cov.syy);
      ctx.save();
      ctx.translate(px(c.x), py(c.y));
      ctx.scale(area.w, -area.h);
      ctx.beginPath();
      ctx.ellipse(0, 0, a, b, angle, 0, Math.PI * 2);
      ctx.restore();
    };

    const planetRadius = (c) => 15 + 30 * Math.sqrt(c.share);

    const drawPlanet = (x, y, r, color) => {
      const g = ctx.createLinearGradient(x - r * 0.75, y - r * 0.75, x + r * 0.75, y + r * 0.75);
      g.addColorStop(0, lighten(color, 0.3));
      g.addColorStop(0.42, color);
      g.addColorStop(0.6, darken(color, 0.35));
      g.addColorStop(1, darken(color, 0.72));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(color, 0.55);
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    const roundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    const pick = ({ mx, my }) => {
      for (let j = 0; j < MAX_K; j++) {
        const c = sim.centroids[j];
        if (c.active && Math.hypot(px(c.x) - mx, py(c.y) - my) < planetRadius(c) + 2) return { type: 'centroid', index: j };
      }
      let best = null;
      let bd = 14;
      sim.points.forEach((p, i) => {
        const d = Math.hypot(px(p.x) - mx, py(p.y) - my);
        if (d < bd) {
          bd = d;
          best = { type: 'point', index: i };
        }
      });
      return best;
    };

    const tooltip = (x, y, color, lines) => {
      ctx.font = `600 12px ${SANS}`;
      const wTitle = ctx.measureText(lines[0]).width;
      ctx.font = `12px ${SANS}`;
      const w = Math.max(wTitle, ...lines.slice(1).map((l) => ctx.measureText(l).width)) + 34;
      const h = lines.length * 18 + 14;
      let bx = x + 16;
      let by = y - h - 12;
      if (bx + w > W - 8) bx = x - w - 16;
      if (by < 8) by = y + 16;
      roundRect(bx, by, w, h, 12);
      ctx.fillStyle = 'rgba(28,22,44,0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx + 14, by + 16, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      lines.forEach((line, i) => {
        ctx.font = `${i === 0 ? '600 ' : ''}12px ${SANS}`;
        ctx.fillStyle = i === 0 ? INK : MUTE;
        ctx.fillText(line, bx + (i === 0 ? 25 : 12), by + 16 + i * 18);
      });
    };

    const draw = () => {
      const t = performance.now();
      frame(t);
      ctx.clearRect(0, 0, W, H);

      // ── звёзды
      for (const s of stars) {
        ctx.fillStyle = `rgba(243,236,245,${0.18 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.001 * s.s + s.p))})`;
        ctx.beginPath();
        ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const active = sim.centroids.map((c, j) => ({ c, j })).filter(({ c }) => c.active);

      // ── дальние орбиты между системами: тонкие дуги через весь экран
      if (active.length > 1) {
        ctx.strokeStyle = 'rgba(243,236,245,0.07)';
        ctx.lineWidth = 1;
        for (let i = 0; i < active.length; i++) {
          const a = active[i].c;
          const b = active[(i + 1) % active.length].c;
          const cx = (px(a.x) + px(b.x)) / 2;
          const cy = (py(a.y) + py(b.y)) / 2;
          const d = Math.hypot(px(a.x) - px(b.x), py(a.y) - py(b.y));
          ctx.beginPath();
          ctx.ellipse(cx, cy, d * 0.95, d * 0.5, Math.atan2(py(b.y) - py(a.y), px(b.x) - px(a.x)), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // ── системы: ореол и орбиты
      for (const { c, j } of active) {
        const color = CLUSTER_COLORS[j];
        const x = px(c.x);
        const y = py(c.y);
        if (c.orbit) {
          covEllipse(c, c.orbit, 3.3);
          ctx.fillStyle = rgba(color, sim.algo === 'dbscan' ? 0.035 : 0.07);
          ctx.fill();
          [1.15, 2.05, 2.9].forEach((k, i) => {
            covEllipse(c, c.orbit, k);
            ctx.strokeStyle = rgba(color, [0.55, 0.38, 0.24][i]);
            ctx.lineWidth = 1;
            ctx.stroke();
          });
        }
        if (sim.algo === 'gmm' && c.cov) {
          // у смеси гауссиан видна и «настоящая» форма компоненты — пунктиром
          covEllipse(c, c.cov, 2);
          ctx.setLineDash([3, 6]);
          ctx.strokeStyle = rgba(color, 0.6);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const halo = planetRadius(c) * 3.2;
        ctx.globalAlpha = 0.75;
        ctx.drawImage(glows[j], x - halo, y - halo, halo * 2, halo * 2);
        ctx.globalAlpha = 1;
      }

      // ── DBSCAN: уже найденные точки светятся на радиус ε — видно, как кластер заливает плотные места
      if (sim.algo === 'dbscan') {
        const rx = sim.params.eps * area.w * 1.6;
        const ry = sim.params.eps * area.h * 1.6;
        ctx.globalAlpha = 0.5;
        for (const p of sim.points) {
          if (p.label < 0) continue;
          ctx.drawImage(glows[p.label % MAX_K], px(p.x) - rx, py(p.y) - ry, rx * 2, ry * 2);
        }
        ctx.globalAlpha = 1;
      }

      // ── траектории планет
      ctx.setLineDash([1, 7]);
      ctx.lineCap = 'round';
      ctx.lineWidth = 2;
      for (const { c, j } of active) {
        if (!c.trail.length) continue;
        ctx.strokeStyle = rgba(CLUSTER_COLORS[j], 0.75);
        ctx.beginPath();
        ctx.moveTo(px(c.trail[0].x), py(c.trail[0].y));
        for (const q of c.trail.slice(1)) ctx.lineTo(px(q.x), py(q.y));
        ctx.lineTo(px(c.x), py(c.y));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';

      // ── луч воспроизведения
      const scan = engine.scan();
      if (scan != null) {
        const sx = px(scan);
        const top = area.y - PAD * 0.6;
        const bottom = area.y + area.h + PAD * 0.6;
        const trail = ctx.createLinearGradient(sx - 110, 0, sx, 0);
        trail.addColorStop(0, 'rgba(251,227,207,0)');
        trail.addColorStop(1, 'rgba(251,227,207,0.10)');
        ctx.fillStyle = trail;
        ctx.fillRect(sx - 110, top, 110, bottom - top);
        const beam = ctx.createLinearGradient(0, top, 0, bottom);
        beam.addColorStop(0, 'rgba(251,227,207,0)');
        beam.addColorStop(0.15, 'rgba(251,227,207,0.9)');
        beam.addColorStop(0.85, 'rgba(251,227,207,0.9)');
        beam.addColorStop(1, 'rgba(251,227,207,0)');
        ctx.strokeStyle = beam;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, top);
        ctx.lineTo(sx, bottom);
        ctx.stroke();
      }

      // ── спутники
      const target = drag ?? (hover ? pick(hover) : null);
      sim.points.forEach((p, i) => {
        const u = clamp01((t - p.tLabel) / 500);
        let color = u < 1 ? mix(colorOf(p.prev), colorOf(p.label), easeInOutCubic(u)) : colorOf(p.label);
        if (u >= 1 && p.resp && p.label >= 0) {
          // мягкая принадлежность: цвет смешивается из двух самых вероятных кластеров
          const order = p.resp.map((r, j) => [r, j]).sort((a, b) => b[0] - a[0]);
          if (order[1] && order[1][0] > 0.05) color = mix(CLUSTER_COLORS[order[0][1]], CLUSTER_COLORS[order[1][1]], order[1][0]);
        }
        const hit = 1 - clamp01((t - p.tHit) / 380);
        const x = px(p.x);
        const y = py(p.y);
        const hovered = target?.type === 'point' && target.index === i;
        if (u < 1) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 1 - u;
          ctx.beginPath();
          ctx.arc(x, y, 6 + 18 * easeOutCubic(u), 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        if (p.label === NOISE) {
          // выброс — одинокая искра
          const r = 5 + 4 * hit;
          ctx.strokeStyle = rgba(NOISE_COLOR, 0.85);
          ctx.lineWidth = 1.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - r, y);
          ctx.lineTo(x + r, y);
          ctx.moveTo(x, y - r);
          ctx.lineTo(x, y + r);
          ctx.stroke();
          ctx.lineCap = 'butt';
        } else if (p.label < 0) {
          ctx.fillStyle = rgba(UNSEEN_COLOR, 0.9);
          ctx.beginPath();
          ctx.arc(x, y, 3.2 + 3 * hit + (hovered ? 1.5 : 0), 0, Math.PI * 2);
          ctx.fill();
        } else {
          const v = p.label % MAX_K;
          const g = 13 + 22 * hit;
          ctx.globalAlpha = 0.55 + 0.45 * hit;
          ctx.drawImage(glows[v], x - g, y - g, g * 2, g * 2);
          ctx.globalAlpha = 1;
          ctx.fillStyle = hit > 0 ? mix(CLUSTER_COLORS[v], '#ffffff', 0.55 * hit) : color;
          ctx.beginPath();
          ctx.arc(x, y, 5 + 3.5 * hit + (hovered ? 1.5 : 0), 0, Math.PI * 2);
          ctx.fill();
        }
        if (hovered) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      // ── искры: нота «падает» со спутника на свою планету
      for (const s of sim.sparks) {
        const p = sim.points[s.i];
        const c = sim.centroids[s.voice];
        const u = (t - s.t0) / 500;
        if (!p || !c?.active || u < 0 || u > 1) continue;
        const e = easeOutCubic(u);
        ctx.fillStyle = rgba(CLUSTER_COLORS[s.voice], 1 - u);
        ctx.beginPath();
        ctx.arc(px(p.x + (c.x - p.x) * e), py(p.y + (c.y - p.y) * e), 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // ── ноты, сыгранные вручную: кольцо на высоте ноты и луч к планете голоса
      for (const q of sim.probes) {
        const fade = q.t1 == null ? 1 : 1 - clamp01((t - q.t1) / 600);
        const grow = easeOutCubic(clamp01((t - q.t0) / 250));
        const color = q.voice >= 0 ? CLUSTER_COLORS[q.voice] : UNSEEN_COLOR;
        const c = sim.centroids[q.voice];
        const x = px(q.x);
        const y = py(q.y);
        ctx.globalAlpha = fade;
        if (c?.active) {
          ctx.strokeStyle = rgba(color, 0.8);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (px(c.x) - x) * grow, y + (py(c.y) - y) * grow);
          ctx.stroke();
        }
        ctx.strokeStyle = CREAM;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 7 + 7 * grow, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // ── планеты
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const { c, j } of active) {
        const x = px(c.x);
        const y = py(c.y);
        const r = planetRadius(c) * (c.dur > 0 ? 1.06 : 1);
        drawPlanet(x, y, r, CLUSTER_COLORS[j]);
        if (sim.selected === j) {
          ctx.strokeStyle = rgba(CREAM, 0.9);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, r + 6, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.font = `600 10px ${SANS}`;
        ctx.fillStyle = rgba(INK, 0.85);
        const label = `${num(j)} · ${VOICES[j].name.toUpperCase()}`;
        if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
        ctx.fillText(label, x, y + r + 9);
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }

      // ── подписи осей: едва заметные, по краям области
      ctx.font = `500 10px ${SANS}`;
      ctx.fillStyle = rgba(MUTE, 0.75);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('ЛЕВО', area.x, area.y + area.h + PAD * 0.55);
      ctx.textAlign = 'center';
      ctx.fillText('ПАНОРАМА', area.x + area.w / 2, area.y + area.h + PAD * 0.55);
      ctx.textAlign = 'right';
      ctx.fillText('ПРАВО', area.x + area.w, area.y + area.h + PAD * 0.55);
      ctx.save();
      ctx.translate(area.x - PAD * 0.6, area.y + area.h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillText('ВЫСОТА НОТЫ', 0, 0);
      ctx.restore();
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

      // ── подсказка под курсором
      if (target && hover && !drag) {
        if (target.type === 'point') {
          const p = sim.points[target.index];
          if (p) {
            const who = p.label === NOISE ? 'выброс — звучит шумом' : p.label < 0 ? 'ещё не размечена' : `спутник планеты ${VOICES[p.label % MAX_K].name} · ${VOICES[p.label % MAX_K].timbre}`;
            const lines = [who, `нота ${midiName(yToMidi(p.y, sim.scale))} · панорама ${Math.round((p.x * 2 - 1) * 100)}`];
            if (p.resp && p.label >= 0) lines.push(`принадлежность ${(p.resp[p.label] * 100).toFixed(0)}%`);
            tooltip(px(p.x), py(p.y), colorOf(p.label), lines);
          }
        } else {
          const c = sim.centroids[target.index];
          tooltip(px(c.x), py(c.y) - planetRadius(c), CLUSTER_COLORS[target.index], [
            `${VOICES[target.index].name} · ${VOICES[target.index].timbre} голос`,
            `дрон ${midiName(c.midi)} · ${Math.round(c.share * sim.points.length)} спутников`,
            sim.algo === 'dbscan' ? 'клик — открыть в панели' : 'тяните, чтобы сдвинуть',
          ]);
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    // ── мышь и палец: ставим, двигаем и удаляем спутники, таскаем планеты
    const pos = (e) => {
      const box = canvas.getBoundingClientRect();
      const mx = e.clientX - box.left;
      const my = e.clientY - box.top;
      return {
        mx,
        my,
        inside: mx >= area.x - PAD / 2 && mx <= area.x + area.w + PAD / 2 && my >= area.y - PAD / 2 && my <= area.y + area.h + PAD / 2,
        x: Math.min(0.99, Math.max(0.01, (mx - area.x) / area.w)),
        y: Math.min(0.99, Math.max(0.01, 1 - (my - area.y) / area.h)),
      };
    };
    const down = (e) => {
      const q = pos(e);
      const target = pick(q);
      if (!target && !q.inside) return;
      engine.start();
      if (target?.type === 'point' && (e.altKey || e.button === 2)) return removePoint(target.index);
      if (target?.type === 'centroid') selectCluster(target.index);
      canvas.setPointerCapture(e.pointerId);
      drag = target ?? { type: 'point', index: addPoint(q.x, q.y) };
    };
    const move = (e) => {
      const q = pos(e);
      hover = q;
      if (!drag) {
        canvas.style.cursor = pick(q) ? 'grab' : q.inside ? 'crosshair' : 'default';
        return;
      }
      if (drag.type === 'centroid') moveCentroid(drag.index, q.x, q.y);
      else movePoint(drag.index, q.x, q.y, true);
    };
    const up = () => (drag = null);
    const leave = () => (hover = null);
    const dbl = (e) => {
      const target = pick(pos(e));
      if (target?.type === 'point') removePoint(target.index);
    };
    const menu = (e) => e.preventDefault();
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('dblclick', dbl);
    canvas.addEventListener('contextmenu', menu);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('dblclick', dbl);
      canvas.removeEventListener('contextmenu', menu);
    };
  }, []);

  return (
    <div className="space" ref={slot} data-tour="space">
      <canvas
        ref={ref}
        className="space-canvas"
        role="application"
        aria-label="Карта кластеров: клик ставит точку, перетаскивание двигает точку или планету-центроид, двойной клик удаляет точку"
      />
    </div>
  );
}
