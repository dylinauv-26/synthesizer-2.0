// Изинги: все перелёты точек, центроидов и параметров звука идут по этим кривым.
export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOutCubic = (t) => 1 - (1 - t) ** 3;
export const easeOutBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

/** Значение, которое плавно едет к цели: { v, from, to, t0, dur }. */
export const tween = (v) => ({ v, from: v, to: v, t0: 0, dur: 0 });
export function retarget(tw, to, now, durMs) {
  tw.from = tw.v;
  tw.to = to;
  tw.t0 = now;
  tw.dur = durMs;
  if (durMs <= 0) tw.v = to;
}
export function advance(tw, now, ease = easeInOutCubic) {
  if (tw.dur <= 0) return tw.v;
  const t = clamp01((now - tw.t0) / tw.dur);
  tw.v = lerp(tw.from, tw.to, ease(t));
  if (t >= 1) tw.dur = 0;
  return tw.v;
}
