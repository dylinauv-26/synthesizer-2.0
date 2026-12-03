// Лады: высота точки y ∈ [0, 1] квантуется в ноты лада, поэтому любой датасет звучит стройно.
export const SCALES = {
  // prog — ход баса по тактам, в полутонах от тоники: гармония меняется каждый такт
  Am: { label: 'ля минор', root: 45, steps: [0, 3, 5, 7, 10], prog: [0, -4, 3, -2] }, // Am – F – C – G
  C: { label: 'до мажор', root: 48, steps: [0, 2, 4, 7, 9], prog: [0, -3, 5, -5] }, // C – Am – F – G
  Dm: { label: 'ре дорийский', root: 50, steps: [0, 2, 3, 5, 7, 9, 10], prog: [0, -2, 3, 5] }, // Dm – C – F – G
  Em: { label: 'ми минор', root: 40, steps: [0, 3, 5, 7, 10], prog: [0, -4, 3, -2] }, // Em – C – G – D
};

function ladder(scale, lowMidi, octaves) {
  const out = [];
  for (let o = 0; o < octaves; o++) for (const s of scale.steps) out.push(lowMidi + 12 * o + s);
  out.push(lowMidi + 12 * octaves);
  return out;
}

/** Все ноты слоя точек в текущем ладу, снизу вверх: по ним идут клавиши живой игры. */
export function pointLadder(scaleId) {
  const scale = SCALES[scaleId] ?? SCALES.Am;
  return ladder(scale, scale.root + 12, 3);
}

/** Высота на поле (y), в которую попадает нота с данным номером в лесенке лада. */
export const ladderToY = (index, scaleId) => (index + 0.5) / pointLadder(scaleId).length;

/** y → MIDI-нота лада. Точки занимают три октавы, центроиды-дроны — две октавы ниже. */
export function yToMidi(y, scaleId, layer = 'points') {
  const scale = SCALES[scaleId] ?? SCALES.Am;
  const notes = layer === 'points' ? ladder(scale, scale.root + 12, 3) : ladder(scale, scale.root - 12, 2);
  const i = Math.min(notes.length - 1, Math.max(0, Math.floor(y * notes.length)));
  return notes[i];
}

export const midiToFreq = (m) => 440 * 2 ** ((m - 69) / 12);

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** 69 → «A4» */
export const midiName = (m) => `${NAMES[((Math.round(m) % 12) + 12) % 12]}${Math.floor(Math.round(m) / 12) - 1}`;
