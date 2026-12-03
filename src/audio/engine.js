import * as Tone from 'tone';
import { midiToFreq } from './scale.js';

export const MAX_K = 5;
export const STEPS = 32; // один проход линии по полю = 32 шестнадцатых = 2 такта

/**
 * Весь звук приложения.
 *
 * Слой «спутники» — голоса кластеров c0…c4. У каждого свой синтезатор, два своих эффекта,
 * посыл на общий реверб и свой канал; панорама канала следует за x планеты (центроида):
 *   c0 Вега     Synth(triangle)  → FeedbackDelay → Chorus
 *   c1 Сириус   FMSynth          → Chorus        → PingPongDelay
 *   c2 Орион    Synth(sawtooth)  → [lowpass] → Phaser → AutoFilter
 *   c3 Лира     AMSynth          → Tremolo       → FeedbackDelay
 *   c4 Нова     Synth(pulse)     → Distortion    → AutoFilter
 * Слой «планеты» — пять дронов центроидов: два осциллятора → фильтр → усилитель → панорама.
 * Ритм-секция: бочка, малый, хэт, тарелка → канал drums; бас (MonoSynth) → канал bass.
 * Бочка «прижимает» дроны и точки (сайдчейн-эффект), от этого появляется качание.
 * Отдельные голоса: noise (выбросы DBSCAN) и raw (точки, до которых алгоритм ещё не дошёл).
 * Всё вместе → мастер → компрессор → лимитер → выход.
 */
// name — имя планеты на карте, timbre — как звучит её голос
export const VOICES = [
  { id: 'c0', name: 'Вега', timbre: 'струнный', fx: ['Дилэй', 'Хорус'] },
  { id: 'c1', name: 'Сириус', timbre: 'колокольчик', fx: ['Хорус', 'Пинг-понг'] },
  { id: 'c2', name: 'Орион', timbre: 'духовой', fx: ['Фазер', 'Автофильтр'] },
  { id: 'c3', name: 'Лира', timbre: 'стеклянный', fx: ['Тремоло', 'Дилэй'] },
  { id: 'c4', name: 'Нова', timbre: 'электронный', fx: ['Дисторшн', 'Автофильтр'] },
];
export const EXTRA_CHANNELS = [
  { id: 'drones', name: 'Планеты' },
  { id: 'bass', name: 'Бас' },
  { id: 'drums', name: 'Ударные' },
];
export const DEFAULT_DB = { c0: -8, c1: -12, c2: -16, c3: -9, c4: -18, drones: -11, bass: -9, drums: -5, noise: -6, master: -5 };
const REVERB_SEND = 0.22;

const env = (attack, decay, sustain, release) => ({ attack, decay, sustain, release });

function buildVoice(i) {
  switch (i) {
    case 0: {
      const synth = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: env(0.003, 0.28, 0, 0.3) });
      return { synth, fx: [new Tone.FeedbackDelay({ delayTime: '8n.', feedback: 0.35, wet: 0.28 }), new Tone.Chorus({ frequency: 1.2, delayTime: 3, depth: 0.4, wet: 0.35 }).start()] };
    }
    case 1: {
      const synth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3.01,
        modulationIndex: 7,
        envelope: env(0.002, 0.7, 0, 0.5),
        modulationEnvelope: env(0.002, 0.3, 0, 0.3),
      });
      return { synth, fx: [new Tone.Chorus({ frequency: 2, delayTime: 3.5, depth: 0.5, wet: 0.5 }).start(), new Tone.PingPongDelay({ delayTime: '8n', feedback: 0.3, wet: 0.22 })] };
    }
    case 2: {
      const synth = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'sawtooth' }, envelope: env(0.01, 0.18, 0.35, 0.25) });
      return { synth, pre: [new Tone.Filter({ frequency: 1700, type: 'lowpass', Q: 3 })], fx: [new Tone.Phaser({ frequency: 0.4, octaves: 3, baseFrequency: 400, wet: 0.5 }), new Tone.AutoFilter({ frequency: '4n', baseFrequency: 500, octaves: 2.5, wet: 0.5 }).start()] };
    }
    case 3: {
      const synth = new Tone.PolySynth(Tone.AMSynth, { harmonicity: 2, envelope: env(0.01, 0.4, 0.2, 0.8), modulationEnvelope: env(0.2, 0.2, 0.6, 0.5) });
      return { synth, fx: [new Tone.Tremolo({ frequency: 5, depth: 0.6, wet: 1 }).start(), new Tone.FeedbackDelay({ delayTime: '16n', feedback: 0.4, wet: 0.25 })] };
    }
    default: {
      const synth = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'pulse', width: 0.3 }, envelope: env(0.005, 0.12, 0.1, 0.15) });
      return { synth, fx: [new Tone.Distortion({ distortion: 0.25, wet: 0.6 }), new Tone.AutoFilter({ frequency: '8n', baseFrequency: 300, octaves: 3, wet: 1 }).start()] };
    }
  }
}

class Engine {
  built = false;
  mix = {}; // громкость и mute, выставленные в микшере: { id: { db, mute } }
  fxOff = {}; // выключенные эффекты: { 'c1:0': true }
  onStep = null; // (step, time) — вызывается каждую шестнадцатую
  step = 0;

  async start() {
    await Tone.start();
    if (!this.built) this.build();
  }

  build() {
    this.channels = {};
    this.meters = {};

    // ── мастер
    this.master = new Tone.Channel({ volume: DEFAULT_DB.master });
    this.comp = new Tone.Compressor({ threshold: -16, ratio: 3, attack: 0.02, release: 0.2 });
    this.limiter = new Tone.Limiter(-1);
    this.master.chain(this.comp, this.limiter, Tone.getDestination());
    this.channels.master = this.master;

    this.reverb = new Tone.Reverb({ decay: 4.5, preDelay: 0.02, wet: 1 });
    this.reverbOut = new Tone.Gain(0.5);
    this.reverb.chain(this.reverbOut, this.master);

    // ── duck: всё мелодическое проходит через этот усилитель, бочка на мгновение его прижимает
    this.duck = new Tone.Gain(1);
    this.duck.connect(this.master);

    // ── шина точек: общий уровень и «яркость» (ими управляет энергия)
    this.pointsBus = new Tone.Gain(0.8);
    this.bright = new Tone.Filter({ frequency: 6000, type: 'lowpass', Q: 0.5 });
    this.pointsBus.chain(this.bright, this.duck);

    const send = (node, amount) => {
      const g = new Tone.Gain(amount);
      node.connect(g);
      g.connect(this.reverb);
      return g;
    };

    // ── голоса кластеров
    this.voices = VOICES.map((def, i) => {
      const { synth, pre = [], fx } = buildVoice(i);
      synth.maxPolyphony = 24;
      const channel = new Tone.Channel({ volume: DEFAULT_DB[def.id], pan: 0 });
      synth.chain(...pre, ...fx, channel, this.pointsBus);
      const reverbSend = send(channel, REVERB_SEND);
      this.channels[def.id] = channel;
      return { synth, fx, wet: fx.map((f) => f.wet.value), channel, reverbSend };
    });
    Object.keys(this.fxOff).forEach((key) => {
      const [id, slot] = key.split(':');
      this.setFx(Number(id.slice(1)), Number(slot), false);
    });

    // ── raw: точки без метки (DBSCAN до них ещё не дошёл)
    this.raw = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'sine' }, envelope: env(0.02, 0.5, 0, 0.6) });
    this.raw.maxPolyphony = 12;
    this.rawPan = new Tone.Panner(0);
    this.rawOut = new Tone.Gain(0.16);
    this.raw.chain(this.rawPan, this.rawOut, this.pointsBus);
    send(this.rawOut, 0.9);

    // ── noise: выбросы
    this.noise = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: env(0.001, 0.09, 0, 0.05) });
    this.noiseFilter = new Tone.Filter({ frequency: 2000, type: 'bandpass', Q: 6 });
    this.noiseCh = new Tone.Channel({ volume: DEFAULT_DB.noise, pan: 0 });
    this.noise.chain(this.noiseFilter, this.noiseCh, this.pointsBus);
    send(this.noiseCh, 0.6);

    // ── дроны центроидов
    this.droneCh = new Tone.Channel({ volume: DEFAULT_DB.drones });
    this.droneLevel = new Tone.Gain(0.6);
    this.droneLevel.chain(this.droneCh, this.duck);
    send(this.droneCh, 0.35);
    this.channels.drones = this.droneCh;
    this.drones = Array.from({ length: MAX_K }, (_, i) => {
      const osc1 = new Tone.Oscillator({ type: 'sine', frequency: 110 });
      const osc2 = new Tone.Oscillator({ type: 'sawtooth', frequency: 220, detune: 6 + i * 2 });
      const mix2 = new Tone.Gain(0.22);
      const filter = new Tone.Filter({ frequency: 500, type: 'lowpass', Q: 1.5 });
      const gain = new Tone.Gain(0);
      const pan = new Tone.Panner(0);
      osc1.connect(filter);
      osc2.chain(mix2, filter);
      filter.chain(gain, pan, this.droneLevel);
      osc1.start();
      osc2.start();
      return { osc1, osc2, filter, gain, pan };
    });

    // ── бас
    this.bass = new Tone.MonoSynth({
      oscillator: { type: 'sawtooth' },
      filter: { Q: 2, type: 'lowpass', rolloff: -24 },
      envelope: env(0.005, 0.2, 0.4, 0.12),
      filterEnvelope: { attack: 0.005, decay: 0.16, sustain: 0.25, release: 0.2, baseFrequency: 90, octaves: 3.2 },
    });
    this.bassCh = new Tone.Channel({ volume: DEFAULT_DB.bass });
    this.bass.chain(this.bassCh, this.master);
    this.channels.bass = this.bassCh;

    // ── ударные
    this.drumCh = new Tone.Channel({ volume: DEFAULT_DB.drums });
    this.drumCh.connect(this.master);
    this.channels.drums = this.drumCh;
    this.kick = new Tone.MembraneSynth({ pitchDecay: 0.035, octaves: 6, envelope: env(0.001, 0.32, 0, 0.05) });
    this.kick.connect(this.drumCh);
    this.snare = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: env(0.001, 0.16, 0, 0.04) });
    this.snareTone = new Tone.Filter({ frequency: 1800, type: 'bandpass', Q: 0.8 });
    this.snareGain = new Tone.Gain(0.5);
    this.snare.chain(this.snareTone, this.snareGain, this.drumCh);
    send(this.snareGain, 0.25);
    this.hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: env(0.001, 0.04, 0, 0.01) });
    this.hatTone = new Tone.Filter({ frequency: 8500, type: 'highpass' });
    this.hatPan = new Tone.Panner(0.25);
    this.hatGain = new Tone.Gain(0.22);
    this.hat.chain(this.hatTone, this.hatPan, this.hatGain, this.drumCh);
    this.crash = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: env(0.002, 1.4, 0, 0.3) });
    this.crashTone = new Tone.Filter({ frequency: 5000, type: 'highpass' });
    this.crashGain = new Tone.Gain(0.16);
    this.crash.chain(this.crashTone, this.crashGain, this.drumCh);
    send(this.crashGain, 0.8);

    Object.entries(this.channels).forEach(([id, ch]) => {
      if (this.mix[id]?.db != null) ch.volume.value = this.mix[id].db;
      if (this.mix[id]?.mute) ch.mute = true;
      const m = new Tone.Meter({ smoothing: 0.85, normalRange: true });
      ch.connect(m);
      this.meters[id] = m;
    });

    Tone.getTransport().bpm.value = 112;
    Tone.getTransport().scheduleRepeat((time) => {
      this.onStep?.(this.step % STEPS, time, this.step);
      this.step++;
    }, '16n');

    this.built = true;
  }

  // ── ноты

  /** Нота точки в голосе кластера. */
  playPoint(voice, midi, velocity, time, duration = 0.22) {
    if (!this.built) return;
    this.voices[voice % MAX_K].synth.triggerAttackRelease(midiToFreq(midi), duration, time, velocity);
  }

  /** Живая игра: нота держится, пока нажата клавиша. */
  noteOn(voice, midi, velocity = 0.8) {
    if (!this.built) return;
    this.voices[voice % MAX_K].synth.triggerAttack(midiToFreq(midi), undefined, velocity);
  }

  noteOff(voice, midi) {
    if (!this.built) return;
    this.voices[voice % MAX_K].synth.triggerRelease(midiToFreq(midi));
  }

  playRaw(midi, velocity, pan, time) {
    if (!this.built) return;
    this.rawPan.pan.setTargetAtTime(pan, time ?? Tone.now(), 0.02);
    this.raw.triggerAttackRelease(midiToFreq(midi), 0.3, time, velocity);
  }

  playNoise(y, pan, velocity, time) {
    if (!this.built) return;
    const t = time ?? Tone.now();
    this.noiseFilter.frequency.setValueAtTime(400 * 2 ** (y * 4), t);
    this.noiseCh.pan.setValueAtTime(pan, t);
    this.noise.triggerAttackRelease(0.08, t, velocity);
  }

  // ── ритм-секция

  playKick(time, velocity = 1) {
    if (!this.built) return;
    this.kick.triggerAttackRelease('C1', '8n', time, velocity);
    // «качание»: мелодические слои проваливаются под бочку и за четверть доли возвращаются
    const g = this.duck.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(0.42, time);
    g.linearRampToValueAtTime(1, time + 0.24);
  }

  playSnare(time, velocity = 1) {
    if (this.built) this.snare.triggerAttackRelease('16n', time, velocity);
  }

  playHat(time, velocity = 0.6, open = false) {
    if (!this.built) return;
    this.hat.envelope.decay = open ? 0.18 : 0.04;
    this.hat.triggerAttackRelease(open ? '8n' : '32n', time, velocity);
  }

  playCrash(time) {
    if (this.built) this.crash.triggerAttackRelease('2n', time, 0.9);
  }

  playBass(midi, duration, time, velocity = 0.9) {
    if (this.built) this.bass.triggerAttackRelease(midiToFreq(midi), duration, time, velocity);
  }

  // ── центроиды: вызывается каждый кадр с уже «изингованными» значениями

  setCentroid(i, { pan, midi, level, bright }) {
    if (!this.built) return;
    const now = Tone.now();
    const d = this.drones[i];
    const f = midiToFreq(midi);
    d.osc1.frequency.setTargetAtTime(f, now, 0.03);
    d.osc2.frequency.setTargetAtTime(f * 2, now, 0.03);
    d.filter.frequency.setTargetAtTime(250 + 2600 * bright, now, 0.08);
    d.gain.gain.setTargetAtTime(level, now, 0.1);
    d.pan.pan.setTargetAtTime(pan, now, 0.05);
    this.voices[i].channel.pan.setTargetAtTime(pan, now, 0.05);
  }

  // ── макропараметры (тоже приходят покадрово, уже сглаженные)

  setMacros({ points, drones, reverb, bright }) {
    if (!this.built) return;
    const now = Tone.now();
    this.pointsBus.gain.setTargetAtTime(points, now, 0.05);
    this.droneLevel.gain.setTargetAtTime(drones, now, 0.05);
    this.reverbOut.gain.setTargetAtTime(reverb, now, 0.05);
    this.bright.frequency.setTargetAtTime(500 * 2 ** (bright * 4.6), now, 0.05);
  }

  // ── микшер и эффекты

  setVolume(id, db) {
    this.mix[id] = { ...this.mix[id], db };
    this.channels?.[id]?.volume.rampTo(db, 0.05);
  }

  setMute(id, mute) {
    this.mix[id] = { ...this.mix[id], mute };
    if (this.channels?.[id]) this.channels[id].mute = mute;
  }

  /** Включить или выключить эффект голоса. slot: 0 и 1 — свои эффекты, 2 — посыл на реверб. */
  setFx(voice, slot, on) {
    const key = `c${voice}:${slot}`;
    if (on) delete this.fxOff[key];
    else this.fxOff[key] = true;
    if (!this.built) return;
    const v = this.voices[voice];
    if (slot === 2) v.reverbSend.gain.rampTo(on ? REVERB_SEND : 0, 0.1);
    else v.fx[slot].wet.rampTo(on ? v.wet[slot] : 0, 0.1);
  }

  fxOn(voice, slot) {
    return !this.fxOff[`c${voice}:${slot}`];
  }

  level(id) {
    const m = this.meters?.[id];
    if (!m) return 0;
    const v = m.getValue();
    return Array.isArray(v) ? Math.max(...v) : v;
  }

  // ── транспорт

  play() {
    this.step = 0;
    Tone.getTransport().start('+0.05');
  }

  stop() {
    Tone.getTransport().stop();
    this.voices.forEach((v) => v.synth.releaseAll());
  }

  setBpm(bpm) {
    if (this.built) Tone.getTransport().bpm.rampTo(bpm, 0.2);
  }

  /** Где сейчас линия воспроизведения: 0 — левый край поля, 1 — правый. */
  scan() {
    if (!this.built) return null;
    const t = Tone.getTransport();
    if (t.state !== 'started') return null;
    const sweep = t.PPQ * (STEPS / 4);
    return (t.ticks % sweep) / sweep;
  }

  draw(fn, time) {
    Tone.getDraw().schedule(fn, time);
  }
}

export const engine = new Engine();
