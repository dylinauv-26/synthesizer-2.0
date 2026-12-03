// Ритм-секция. Рисунок целиком зависит от энергии E ∈ [0, 1]: чем она выше, тем плотнее бит.
//   E ≥ 0.20  хэт на слабые доли        E ≥ 0.60  бочка «четыре в пол» и малый на 2 и 4
//   E ≥ 0.35  бочка в полтемпа          E ≥ 0.75  плотный бас
//   E ≥ 0.45  бас                       E ≥ 0.85  сбивка бочки и открытый хэт
// step — номер шестнадцатой внутри прохода (0…31), два такта по 16.

export function kickAt(E, step) {
  const s = step % 16;
  if (E >= 0.6) return s % 4 === 0 || (E >= 0.85 && step === 30);
  if (E >= 0.35) return s === 0 || s === 10;
  return false;
}

export const snareAt = (E, step) => E >= 0.6 && (step % 16 === 4 || step % 16 === 12);

/** Обязательные удары хэта; при высокой энергии к ним добавляются случайные шестнадцатые. */
export function hatAt(E, step) {
  const s = step % 16;
  if (E < 0.2) return false;
  return s % 4 === 2 || (E >= 0.5 && s % 2 === 0);
}

const BASS_SPARSE = [0, 6, 8, 14];
const BASS_BUSY = [0, 3, 6, 8, 10, 11, 14];
export function bassAt(E, step) {
  if (E < 0.45) return false;
  return (E >= 0.75 ? BASS_BUSY : BASS_SPARSE).includes(step % 16);
}

/** Что энергия делает с остальным звуком. */
export function energyMap(E) {
  return {
    dropout: 0.78 - 0.74 * E, // вероятность, что точка промолчит
    points: 0.55 + 0.45 * E,
    drones: 0.4 + 0.3 * E,
    reverb: 0.7 - 0.4 * E,
    bright: 0.3 + 0.7 * E,
  };
}
