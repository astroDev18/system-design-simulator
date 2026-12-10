/**
 * Energy-based utterance segmenter for 16 kHz mono float audio. Cuts an utterance
 * when speech is followed by `silenceMs` of quiet, or when it reaches `maxMs`.
 * Adaptive: the speech threshold rises with the measured noise floor.
 */
export interface SegmenterOptions {
  sampleRate: number;
  frameMs: number;
  silenceMs: number;
  minSpeechMs: number;
  maxMs: number;
  preRollMs: number;
  /** Absolute minimum RMS that counts as speech. */
  minThreshold: number;
}

const DEFAULTS: SegmenterOptions = {
  sampleRate: 16000,
  frameMs: 30,
  silenceMs: 700,
  minSpeechMs: 250,
  maxMs: 20000,
  preRollMs: 200,
  minThreshold: 0.01,
};

export class Segmenter {
  private readonly o: SegmenterOptions;
  private readonly frameLen: number;
  private pending = new Float32Array(0); // samples not yet framed
  private preRoll: Float32Array[] = [];
  private current: Float32Array[] = [];
  private speechFrames = 0;
  private silentFrames = 0;
  private noiseFloor = 0.003;
  speaking = false;

  constructor(opts: Partial<SegmenterOptions> = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.frameLen = Math.round((this.o.sampleRate * this.o.frameMs) / 1000);
  }

  private frames = (ms: number) => Math.ceil(ms / this.o.frameMs);

  push(samples: Float32Array): Float32Array[] {
    const out: Float32Array[] = [];
    const buf = new Float32Array(this.pending.length + samples.length);
    buf.set(this.pending);
    buf.set(samples, this.pending.length);
    let i = 0;
    for (; i + this.frameLen <= buf.length; i += this.frameLen) {
      const u = this.frame(buf.slice(i, i + this.frameLen));
      if (u) out.push(u);
    }
    this.pending = buf.slice(i);
    return out;
  }

  private frame(f: Float32Array): Float32Array | undefined {
    let sum = 0;
    for (const x of f) sum += x * x;
    const rms = Math.sqrt(sum / f.length);
    const threshold = Math.max(this.o.minThreshold, this.noiseFloor * 3);
    const loud = rms > threshold;

    if (!this.speaking) {
      // Track the noise floor only while nobody is speaking.
      this.noiseFloor = loud ? this.noiseFloor : 0.95 * this.noiseFloor + 0.05 * rms;
      this.preRoll.push(f);
      if (this.preRoll.length > this.frames(this.o.preRollMs)) this.preRoll.shift();
      if (loud) {
        this.speaking = true;
        this.current = [...this.preRoll];
        this.preRoll = [];
        this.speechFrames = 1;
        this.silentFrames = 0;
      }
      return undefined;
    }

    this.current.push(f);
    if (loud) {
      this.speechFrames++;
      this.silentFrames = 0;
    } else this.silentFrames++;

    if (this.silentFrames >= this.frames(this.o.silenceMs)) return this.end();
    if (this.current.length >= this.frames(this.o.maxMs)) {
      const u = this.end();
      this.speaking = true; // still talking: carry on into a new utterance
      this.speechFrames = 1;
      return u;
    }
    return undefined;
  }

  /** Close the current utterance; drop it if it was too short to be speech. */
  private end(): Float32Array | undefined {
    const frames = this.current;
    const speech = this.speechFrames;
    this.current = [];
    this.speechFrames = 0;
    this.silentFrames = 0;
    this.speaking = false;
    if (speech < this.frames(this.o.minSpeechMs)) return undefined;
    const out = new Float32Array(frames.reduce((n, x) => n + x.length, 0));
    let o = 0;
    for (const x of frames) out.set(x, o), (o += x.length);
    return out;
  }

  flush(): Float32Array | undefined {
    if (!this.speaking) return undefined;
    return this.end();
  }
}
