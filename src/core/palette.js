// Цвета кластеров: один цвет = одна планетная система = один голос синтезатора.
export const CLUSTER_COLORS = ['#b98cf0', '#f0a05a', '#f08fb0', '#8fb4ff', '#7fe0c8'];
export const NOISE_COLOR = '#f4e9dc';
export const UNSEEN_COLOR = '#6d6788';
export const SPACE = '#0c0a18';
export const INK = '#f3ecf5';
export const MUTE = '#a59fb8';
export const CREAM = '#fbe3cf';

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Смесь двух цветов; t = 0 — первый, t = 1 — второй. */
export function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
export function rgba(hex, alpha) {
  return `rgba(${hexToRgb(hex).join(',')},${alpha})`;
}
export const lighten = (hex, t) => mix(hex, '#ffffff', t);
export const darken = (hex, t) => mix(hex, '#1a1030', t);
