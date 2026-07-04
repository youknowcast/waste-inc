/** WebAudio 合成の効果音。音源ファイル不要 */

const MUTE_KEY = "waste-inc-muted";

let ctx: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMuted(): boolean {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // localStorage が使えない環境では保存しない
  }
  return muted;
}

/** ユーザー操作起点でのみ呼ばれる前提（autoplay 制限対応） */
function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const Ctor = window.AudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  when?: number;
  slideTo?: number;
}

function tone(freq: number, dur: number, opts: ToneOpts = {}): void {
  const a = ac();
  if (!a) return;
  const { type = "square", gain = 0.06, when = 0, slideTo } = opts;
  const t0 = a.currentTime + when;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur: number, gain: number, when = 0): void {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + when;
  const buffer = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }
  const src = a.createBufferSource();
  src.buffer = buffer;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  /** 汎用クリック */
  select(): void {
    tone(660, 0.05, { gain: 0.04 });
  },
  /** 受注を積む */
  assign(): void {
    tone(784, 0.06, { gain: 0.05 });
    tone(1175, 0.08, { gain: 0.05, when: 0.06 });
  },
  /** 受注を降ろす */
  unassign(): void {
    tone(494, 0.06, { gain: 0.05 });
    tone(370, 0.09, { gain: 0.05, when: 0.05 });
  },
  /** 出発: クラクション2回＋エンジン */
  depart(): void {
    tone(392, 0.14, { type: "square", gain: 0.07 });
    tone(392, 0.2, { type: "square", gain: 0.07, when: 0.2 });
    tone(494, 0.2, { type: "square", gain: 0.05, when: 0.2 });
    tone(65, 1.6, { type: "sawtooth", gain: 0.05, when: 0.35, slideTo: 90 });
  },
  /** 便の成功（コイン音） */
  tripGood(): void {
    tone(988, 0.07, { gain: 0.06 });
    tone(1319, 0.16, { gain: 0.06, when: 0.07 });
  },
  /** 遅延（残念な下降音） */
  tripDelay(): void {
    tone(494, 0.14, { type: "triangle", gain: 0.07 });
    tone(415, 0.22, { type: "triangle", gain: 0.07, when: 0.14 });
  },
  /** 故障（ガシャン） */
  tripBreak(): void {
    noise(0.35, 0.12);
    tone(180, 0.4, { type: "sawtooth", gain: 0.08, slideTo: 60 });
  },
  /** 投資（レジ音） */
  buy(): void {
    tone(1047, 0.06, { gain: 0.06 });
    tone(1319, 0.06, { gain: 0.06, when: 0.07 });
    noise(0.08, 0.04, 0.14);
  },
  /** 最終ランク発表 */
  fanfare(rank: "S" | "A" | "B" | "C"): void {
    const notes: Record<string, number[]> = {
      S: [523, 659, 784, 1047, 1319],
      A: [523, 659, 784, 1047],
      B: [523, 659, 784],
      C: [392, 330],
    };
    const seq = notes[rank] ?? notes.C;
    if (!seq) return;
    seq.forEach((f, i) => {
      tone(f, 0.16, { type: "triangle", gain: 0.08, when: i * 0.14 });
    });
  },
  /** 自己ベスト更新のきらめき */
  newBest(): void {
    [1319, 1568, 2093].forEach((f, i) => {
      tone(f, 0.12, { type: "sine", gain: 0.06, when: i * 0.09 });
    });
  },
};
