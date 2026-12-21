/** Phone audio: 8 kHz mu-law, one byte per sample, 8 bytes per millisecond. */
export const BYTES_PER_MS = 8;

const LINEAR = Int16Array.from({ length: 256 }, (_, i) => {
  const u = ~i & 0xff;
  const t = (((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4);
  return u & 0x80 ? 0x84 - t : t - 0x84;
});

export function loudness(ulaw: Uint8Array) {
  let sum = 0;
  for (const b of ulaw) sum += LINEAR[b] ** 2;
  return ulaw.length ? Math.sqrt(sum / ulaw.length) : 0;
}

/**
 * Hears that someone started or stopped speaking, before any words are recognised.
 * It learns how noisy the line is, so a fan or a street doesn't count as a voice.
 */
export class VoiceDetector {
  speaking = false;
  private floor = 120;
  private recent: boolean[] = [];
  private rest = Buffer.alloc(0);

  /** Returns "start" or "stop" when that changes. */
  feed(ulaw: Buffer): "start" | "stop" | null {
    this.rest = Buffer.concat([this.rest, ulaw]);
    let change: "start" | "stop" | null = null;
    while (this.rest.length >= 160) {
      const level = loudness(this.rest.subarray(0, 160));
      this.rest = this.rest.subarray(160);
      const voiced = level > Math.max(320, this.floor * 3);
      // Falls quickly to a quiet line, rises slowly so speech is never learned as noise.
      this.floor += (level - this.floor) * (level < this.floor ? 0.2 : voiced ? 0.0005 : 0.02);
      this.recent.push(voiced);
      if (this.recent.length > 15) this.recent.shift();
      if (!this.speaking && this.recent.slice(-10).filter(Boolean).length >= 7) {
        this.speaking = true;
        change = "start";
      } else if (this.speaking && this.recent.length === 15 && this.recent.filter(Boolean).length <= 2) {
        this.speaking = false;
        change = "stop";
      }
    }
    return change;
  }
}

interface Segment {
  text: string;
  chunks: Buffer[];
  length: number;
  done: boolean;
}

/**
 * Her side of the line. Twilio plays whatever it is given, so we hand over only a fifth of a second
 * at a time. That way we always know exactly which word she is on: she can stop at once when someone
 * speaks, pick up where she was after a cough, and remember only what was really heard.
 */
export class Player {
  private segments: Segment[] = [];
  private sent = 0;
  private runAt = 0;
  private runFrom = 0;
  paused = false;

  constructor(private send: (audio: Buffer) => void, private clear: () => void, private lead = 200 * BYTES_PER_MS) {}

  add(text: string) {
    const s: Segment = { text, chunks: [], length: 0, done: false };
    this.segments.push(s);
    return {
      push: (b: Buffer) => {
        s.chunks.push(b);
        s.length += b.length;
      },
      end: () => void (s.done = true),
    };
  }
  private head(now: number) {
    return Math.min(this.sent, this.runFrom + Math.max(0, now - this.runAt) * BYTES_PER_MS);
  }
  /** Bytes that can be played now: later sentences wait until the earlier ones are complete. */
  private ready() {
    let n = 0;
    for (const s of this.segments) {
      n += s.length;
      if (!s.done) break;
    }
    return n;
  }
  private slice(from: number, to: number) {
    const out: Buffer[] = [];
    let at = 0;
    for (const s of this.segments)
      for (const c of s.chunks) {
        const a = Math.max(from - at, 0);
        const b = Math.min(to - at, c.length);
        if (b > a) out.push(c.subarray(a, b));
        at += c.length;
      }
    return Buffer.concat(out);
  }
  pump(now: number) {
    if (this.paused) return;
    const ready = this.ready();
    let head = this.head(now);
    if (head >= this.sent && ready > this.sent) {
      this.runAt = now;
      this.runFrom = head = this.sent;
    }
    const to = Math.min(ready, Math.ceil((head + this.lead) / 160) * 160);
    if (to > this.sent) {
      this.send(this.slice(this.sent, to));
      this.sent = to;
    }
  }
  /** True while there is something she has not finished saying. */
  busy(now: number) {
    return this.segments.some((s) => !s.done) || this.head(now) < this.segments.reduce((n, s) => n + s.length, 0);
  }
  pause(now: number) {
    if (this.paused) return;
    this.sent = this.runFrom = Math.max(0, Math.floor((this.head(now) - 100 * BYTES_PER_MS) / 160) * 160);
    this.runAt = now;
    this.paused = true;
    this.clear();
  }
  resume(now: number) {
    this.paused = false;
    this.runAt = now;
    this.runFrom = this.sent;
  }
  /** Stops for good and returns the words that were really heard. */
  cancel(now: number) {
    const heard = this.heard(now);
    if (!this.paused) this.clear();
    this.reset();
    return heard;
  }
  heard(now: number) {
    let left = this.paused ? this.sent : this.head(now);
    const out: string[] = [];
    for (const s of this.segments) {
      if (left <= 0) break;
      if (s.done && left >= s.length) out.push(s.text);
      else {
        const words = s.text.split(/\s+/);
        // A sentence still being made has no known length yet: about 65 ms of sound per letter.
        const total = s.done ? s.length : Math.max(s.length, s.text.length * 65 * BYTES_PER_MS);
        out.push(words.slice(0, Math.floor((left / total) * words.length)).join(" "));
      }
      left -= s.length;
    }
    return out.filter(Boolean).join(" ");
  }
  text() {
    return this.segments.map((s) => s.text).join(" ");
  }
  reset() {
    this.segments = [];
    this.sent = this.runAt = this.runFrom = 0;
    this.paused = false;
  }
}

/** Cuts streamed text into sentences, so she starts speaking before the whole answer is written. */
export class Sentences {
  private buf = "";
  constructor(private out: (s: string) => void) {}
  push(delta: string) {
    this.buf += delta;
    for (;;) {
      const m = this.buf.match(/^[\s\S]*?[.!?…]+["')\]]*\s+/) ?? (this.buf.length > 160 ? this.buf.match(/^[\s\S]{60,}?[,;:]\s+/) : null);
      if (!m) return;
      // "Mr. " or "St. " is not the end of a sentence.
      if (/\b(?:Mr|Mrs|Ms|Dr|St)\.\s+$/.test(m[0]) && this.buf.length < 200) {
        const rest = this.buf.slice(m[0].length).search(/[.!?…]\s/);
        if (rest < 0) return;
        this.emit(this.buf.slice(0, m[0].length + rest + 1));
        this.buf = this.buf.slice(m[0].length + rest + 1);
        continue;
      }
      this.emit(m[0]);
      this.buf = this.buf.slice(m[0].length);
    }
  }
  flush() {
    this.emit(this.buf);
    this.buf = "";
  }
  private emit(s: string) {
    const clean = s.replace(/\[[^\]]*\]|\([^)]*\)|[*_#`~<>]/g, "").replace(/\s+/g, " ").trim();
    if (/[\p{L}\p{N}]/u.test(clean)) this.out(clean);
  }
}
