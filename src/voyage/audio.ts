/** Everything you hear is synthesised: sea, wind, guns, steel and a slow score that follows the mood. */
type Mood = "calm" | "battle" | "night" | "wonder";
const CHORDS: Record<Mood, number[][]> = {
  calm: [[146.8, 220, 293.7, 349.2], [116.5, 233.1, 293.7, 349.2], [174.6, 220, 261.6, 349.2], [130.8, 196, 261.6, 329.6]],
  battle: [[73.4, 146.8, 220, 233.1], [73.4, 155.6, 233.1, 293.7], [69.3, 138.6, 207.7, 277.2]],
  night: [[110, 164.8, 220, 246.9], [98, 146.8, 220, 261.6], [87.3, 174.6, 220, 329.6]],
  wonder: [[146.8, 220, 293.7, 370], [196, 246.9, 293.7, 392], [220, 277.2, 329.6, 440]],
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private hall!: ConvolverNode;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private sea!: GainNode;
  private rain!: GainNode;
  private mood: Mood = "calm";
  private timer = 0;
  private bar = 0;
  on = true;
  /** 0 to 1, set by the player. */
  private levels = { master: 0.75, music: 0.5, effects: 1 };
  private effects!: GainNode;

  /** Browsers allow sound only after a tap or key press. */
  start() {
    if (this.ctx) return void this.ctx.resume();
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.on ? this.levels.master : 0;
    const limit = c.createDynamicsCompressor();
    this.master.connect(limit).connect(c.destination);
    this.effects = c.createGain();
    this.effects.gain.value = this.levels.effects;
    this.effects.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < d.length; i++) {
      brown = (brown + 0.035 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = brown * 3.2 + (Math.random() * 2 - 1) * 0.16;
    }
    const tail = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const t = tail.getChannelData(ch);
      for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 3.2;
    }
    this.hall = c.createConvolver();
    this.hall.buffer = tail;
    const wet = c.createGain();
    wet.gain.value = 0.34;
    this.hall.connect(wet).connect(this.master);
    this.music = c.createGain();
    this.music.gain.value = this.levels.music;
    this.music.connect(this.master);
    this.music.connect(this.hall);

    const bed = (type: BiquadFilterType, frequency: number, q: number, level: number, lfo: number, depth: number) => {
      const source = c.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = c.createGain();
      gain.gain.value = level;
      const slow = c.createOscillator();
      slow.frequency.value = lfo;
      const amount = c.createGain();
      amount.gain.value = depth;
      slow.connect(amount).connect(gain.gain);
      slow.start();
      source.connect(filter).connect(gain).connect(this.master);
      source.start(0, Math.random() * 3);
      return { gain, filter };
    };
    this.sea = bed("lowpass", 620, 0.3, 0.32, 0.11, 0.13).gain;
    this.wind = bed("bandpass", 420, 1.6, 0.08, 0.07, 0.05);
    this.rain = bed("highpass", 2600, 0.2, 0, 0.3, 0).gain;
    this.bars();
    this.timer = window.setInterval(() => this.bars(), 7600);
  }

  set(on: boolean) {
    this.on = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? this.levels.master : 0, this.ctx.currentTime, 0.1);
  }
  volume(master: number, music: number, effects: number) {
    this.levels = { master, music, effects };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.on ? master : 0, t, 0.05);
    this.music.gain.setTargetAtTime(music, t, 0.05);
    this.effects.gain.setTargetAtTime(effects, t, 0.05);
  }
  step(surface: "sand" | "wood" | "water") {
    if (surface === "wood") this.burst("bandpass", 260, 130, 0.09, 0.5, 0, 3);
    else if (surface === "water") this.burst("bandpass", 900, 2100, 0.22, 0.16);
    else this.burst("bandpass", 1500, 700, 0.1, 0.13, 0, 0.8);
  }
  grunt(deep: boolean) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime((deep ? 92 : 150) * (0.9 + Math.random() * 0.2), t);
    o.frequency.exponentialRampToValueAtTime(deep ? 58 : 96, t + 0.26);
    f.type = "bandpass";
    f.frequency.value = deep ? 420 : 760;
    f.Q.value = 2.4;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(f).connect(g).connect(this.effects);
    o.start(t);
    o.stop(t + 0.34);
  }
  shot() {
    this.burst("highpass", 2400, 500, 0.22, 0.8);
    this.burst("lowpass", 900, 90, 0.4, 0.9);
  }
  /** One note of a chime. Each letter sounds a step higher than the last. */
  note(step: number, level = 0.09) {
    if (!this.ctx) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
    this.pluck(392 * 2 ** (scale[Math.min(step, scale.length - 1)] / 12), this.ctx.currentTime, level, this.effects);
  }
  /** A word nearby, breathing. */
  whisper(level: number) {
    for (let i = 0; i < 3; i++) this.burst("bandpass", 1400 + Math.random() * 1600, 900 + Math.random() * 2400, 0.28 + Math.random() * 0.3, level * 0.07, i * 0.19 + Math.random() * 0.1, 7);
  }
  /** Steel cutting air, lower and longer when there is weight behind it. */
  whoosh(heavy: boolean) {
    this.burst("bandpass", heavy ? 380 : 700, heavy ? 1500 : 2600, heavy ? 0.3 : 0.17, heavy ? 0.55 : 0.34, 0, 1.3);
  }
  /** A blow that lands on cloth and body, not on steel. */
  thud(heavy: boolean) {
    this.burst("lowpass", heavy ? 320 : 520, 70, heavy ? 0.24 : 0.14, heavy ? 1.1 : 0.7);
    this.burst("highpass", 2600, 1500, 0.05, 0.3);
  }
  gull() {
    const c = this.ctx;
    if (!c) return;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      const t = c.currentTime + i * 0.34;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(1050 + Math.random() * 120, t);
      o.frequency.linearRampToValueAtTime(1500, t + 0.07);
      o.frequency.exponentialRampToValueAtTime(820, t + 0.27);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.018, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
      o.connect(g).connect(this.effects);
      o.start(t);
      o.stop(t + 0.3);
    }
  }
  tap() {
    if (this.ctx) this.pluck(880, this.ctx.currentTime, 0.035, this.effects);
  }
  chime(up: boolean) {
    const c = this.ctx;
    if (!c) return;
    (up ? [523.3, 659.3, 784] : [392, 311.1]).forEach((f, i) => this.pluck(f, c.currentTime + i * 0.1, 0.1, this.effects));
  }
  play(mood: Mood) {
    if (this.mood === mood) return;
    this.mood = mood;
    this.bar = 0;
    this.bars();
  }
  weather(speed: number, sea: number, rain: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sea.gain.setTargetAtTime(0.16 + sea * 0.14 + speed * 0.008, t, 0.8);
    this.wind.gain.gain.setTargetAtTime(0.03 + sea * 0.07 + speed * 0.004, t, 0.8);
    this.wind.filter.frequency.setTargetAtTime(300 + sea * 190, t, 1.5);
    this.rain.gain.setTargetAtTime(rain * 0.5, t, 1);
  }

  private bars() {
    const c = this.ctx;
    if (!c || document.hidden || c.state !== "running") return;
    const chords = CHORDS[this.mood];
    const chord = chords[this.bar++ % chords.length];
    const t = c.currentTime + 0.05;
    for (const [i, f] of chord.entries())
      for (const detune of [-5, 6]) {
        const o = c.createOscillator();
        o.type = i ? "triangle" : "sawtooth";
        o.frequency.value = f;
        o.detune.value = detune;
        const filter = c.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(260, t);
        filter.frequency.linearRampToValueAtTime(this.mood === "battle" ? 1100 : 760, t + 3.4);
        filter.frequency.linearRampToValueAtTime(260, t + 8.4);
        const g = c.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(i ? 0.03 : 0.045, t + 2.2);
        g.gain.linearRampToValueAtTime(0, t + 8.8);
        o.connect(filter).connect(g).connect(this.music);
        o.start(t);
        o.stop(t + 9);
      }
    // A sparse plucked line over the pad, or drums in a fight.
    if (this.mood === "battle") for (let i = 0; i < 14; i++) this.drum(t + i * 0.543, i % 7 === 0 ? 0.5 : i % 7 === 3 ? 0.34 : 0.17);
    else for (const step of [0, 3, 5, 8, 10]) if (Math.random() < 0.72) this.pluck(chord[1 + Math.floor(Math.random() * 3)] * 2, t + step * 0.62, 0.05);
  }
  private drum(t: number, level: number) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(112, t);
    o.frequency.exponentialRampToValueAtTime(43, t + 0.2);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.6);
  }
  private pluck(f: number, t: number, level: number, to: GainNode = this.music) {
    const c = this.ctx!;
    for (const [k, l] of [[1, 1], [2, 0.4], [3.01, 0.16]]) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = f * k;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level * l, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9 / k);
      o.connect(g).connect(to);
      o.start(t);
      o.stop(t + 2);
    }
  }
  private burst(type: BiquadFilterType, from: number, to: number, length: number, level: number, delay = 0, q = 0.7) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    const g = c.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    s.connect(f).connect(g);
    g.connect(this.effects);
    g.connect(this.hall);
    s.start(t, Math.random() * 3);
    s.stop(t + length + 0.05);
  }
  cannon(distance = 0) {
    if (!this.ctx) return;
    const level = 1 / (1 + distance / 45);
    const delay = Math.min(0.5, distance / 340);
    this.burst("lowpass", 1900, 70, 1.3, 1.5 * level, delay);
    this.drum(this.ctx.currentTime + delay, 1.3 * level);
  }
  hit() {
    this.burst("bandpass", 900, 180, 0.55, 1.3);
    this.burst("highpass", 1500, 3800, 0.28, 0.35, 0.04);
  }
  splash() {
    this.burst("bandpass", 700, 2600, 0.9, 0.4);
  }
  clang() {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    // Steel rings at ratios that are not in tune with each other.
    const base = 1250 + Math.random() * 380;
    for (const [k, l] of [[1, 0.12], [1.47, 0.09], [2.09, 0.08], [2.56, 0.05], [3.93, 0.035]]) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = base * k;
      g.gain.setValueAtTime(l, t);
      g.gain.exponentialRampToValueAtTime(0.0002, t + 0.9 / Math.sqrt(k));
      o.connect(g);
      g.connect(this.effects);
      g.connect(this.hall);
      o.start(t);
      o.stop(t + 1);
    }
    this.burst("highpass", 5200, 2600, 0.07, 0.5);
  }
  swing() {
    this.burst("bandpass", 500, 2100, 0.2, 0.45, 0, 2);
  }
  thunder(distance: number) {
    const delay = distance / 420;
    this.burst("lowpass", 520, 50, 3.6, 1.8, delay);
    this.burst("lowpass", 240, 40, 4.4, 1.3, delay + 0.4);
  }
  creak() {
    this.burst("bandpass", 210, 390, 0.7, 0.5, 0, 14);
  }
  coins() {
    const c = this.ctx;
    if (!c) return;
    for (let i = 0; i < 16; i++) this.pluck(1700 + Math.random() * 2300, c.currentTime + i * 0.055 + Math.random() * 0.05, 0.03, this.effects);
  }
  fanfare() {
    const c = this.ctx;
    if (!c) return;
    [293.7, 370, 440, 587.3, 740].forEach((f, i) => this.pluck(f, c.currentTime + i * 0.17, 0.16, this.effects));
  }
  stop() {
    clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
