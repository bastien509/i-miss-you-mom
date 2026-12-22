import type { LiveState } from "../live";
import type { Outcome } from "../store";
import { Player, Sentences, VoiceDetector } from "./audio";
import type { Brain, Reply, Turn } from "./brain";
import { quietLine } from "./quiet";
import { needsHelp, saysTheyAreAChild } from "./safety";

export interface CallDeps {
  /** Sends one message to the Twilio media stream. */
  send(m: Record<string, unknown>): void;
  brain: Brain;
  speak(text: string, before: string, signal: AbortSignal): AsyncIterable<Buffer>;
  publish(p: Partial<LiveState>): void;
  /** Called once, when she has finished and the line should move on. */
  finish(o: Outcome): void;
  /** What she knows. Asked before every answer, so a change the family makes is heard in the same call. */
  about(): string;
  opening: string;
  goodbye: string;
  /** What she called them, used when she checks on a long silence. */
  calledYou?: string;
  maxMs: number;
  /** Only her child can press star to add a memory. */
  canRecord: boolean;
  history?: Turn[];
  /** How long the caller waited, in ms: until their words arrived, and until her first sound. Never what was said. */
  pace?(ms: { words: number; answer: number }): void;
}

/** The ear needs this long to be sure that a voice has stopped. */
const EAR_LAG = 260;
const BACKCHANNEL = /^(?:(?:mm+|mhm|m?hm+|uh[- ]?huh|yeah|yes|yep|ok|okay|right|i know|aw+|oh|wow|sure)[\s,.!?-]*){1,3}$/i;
const UNFINISHED = /\b(?:and|but|so|because|cause|or|if|when|that|the|a|my|to|i|um+|uh+|like|just|with|you know)[,.…]*$/i;
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

const add = (to: Turn[], role: Turn["role"], content: string) => {
  const last = to.at(-1);
  if (last?.role === role) last.content += ` ${content}`;
  else to.push({ role, content });
};

/** The phone may hand her own voice back to us. Those words are not an interruption. */
export function isEcho(heard: string, saying: string) {
  const h = words(heard);
  if (h.length < 2) return false;
  const s = new Set(words(saying));
  return h.filter((w) => s.has(w)).length / h.length >= 0.8;
}

/** An answer she is preparing while she is still politely waiting. Nobody has heard any of it. */
interface Draft {
  said: string;
  note: string;
  stop: AbortController;
  sound: AbortController;
  sentences: string[];
  first: AsyncIterable<Buffer> | null;
  onSentence: ((s: string) => void) | null;
  done: Promise<Reply>;
}

/** Starts making a sound now and keeps it until someone listens. */
export function ahead(source: AsyncIterable<Buffer>): AsyncIterable<Buffer> {
  const ready: Buffer[] = [];
  let over = false;
  const failed: { error: unknown }[] = [];
  let wake = () => {};
  void (async () => {
    try {
      for await (const b of source) {
        ready.push(b);
        wake();
      }
    } catch (error) {
      failed.push({ error });
    }
    over = true;
    wake();
  })();
  return (async function* () {
    for (;;) {
      while (ready.length) yield ready.shift()!;
      if (failed.length) throw failed[0].error;
      if (over) return;
      await new Promise<void>((next) => (wake = next));
    }
  })();
}

/** How long to wait before answering. People who are grieving stop in the middle of a thought. */
export const patience = (text: string) => (UNFINISHED.test(text.trim()) ? 2400 : /[.!?]$/.test(text.trim()) ? 750 : 1300);

/**
 * One phone call. Twilio Media Streams carries the sound both ways, Twilio Real-Time Transcription
 * sends what the caller says, Claude decides what she says, and her voice goes back out in small pieces.
 * Nothing here reads the clock by itself: tick() drives it, which is what makes it testable.
 */
export class MomCall {
  readonly startedAt: number;
  readonly history: Turn[];
  outcome: Outcome | null = null;
  private stream = "";
  private player: Player;
  private ear = new VoiceDetector();
  private turn: AbortController | null = null;
  private draft: Draft | null = null;
  private speech: Promise<void> = Promise.resolve();
  private speechStop = new AbortController();
  private pending: string[] = [];
  private partial = "";
  /** When the caller's voice was last heard, and when words last arrived. The words always come later. */
  private heardAt = 0;
  private wordsAt = 0;
  /** The caller's voice was heard since her last answer. */
  private voiced = false;
  private pacing: { stoppedAt: number; words: number } | null = null;
  private quietSince = 0;
  private quietStep = 0;
  private suspectAt: number | null = null;
  private failures = 0;
  private finished = false;
  private lateNote = false;
  private everSpoke = false;

  private showing: LiveState["speaking"] | null = null;

  constructor(private d: CallDeps, private now: () => number = Date.now) {
    this.startedAt = now();
    this.history = d.history ? [...d.history] : [];
    this.player = new Player(
      (audio) => d.send({ event: "media", streamSid: this.stream, media: { payload: audio.toString("base64") } }),
      () => d.send({ event: "clear", streamSid: this.stream }),
    );
  }

  start(streamSid: string) {
    this.stream = streamSid;
    this.heardAt = this.quietSince = this.now();
    this.d.publish({ status: "live" });
    if (!this.history.length) this.history.push({ role: "user", content: "(The call connects.)" });
    this.sayLine(this.d.opening);
  }

  /** The caller's sound, 50 times a second. */
  audio(ulaw: Buffer) {
    const change = this.ear.feed(ulaw);
    const now = this.now();
    if (change === "start") {
      this.heardAt = now;
      this.voiced = true;
      this.show("you");
      // She stops at the first sound of a voice, and waits to see if it was really a word.
      if (this.player.busy(now) && !this.player.paused && !this.outcome) {
        this.player.pause(now);
        this.suspectAt = now;
      }
    }
    if (this.ear.speaking) this.heardAt = now;
  }

  /** Words from Twilio's transcription. They arrive as a growing guess, then as a final line. */
  text(raw: string, final: boolean) {
    const t = raw.trim();
    if (!t || this.finished || this.outcome === "help") return;
    const now = this.now();
    const busy = this.player.busy(now);
    if (busy && isEcho(t, this.player.text())) return this.carryOn(now);
    if (needsHelp([...this.pending, t].join(" "))) return this.end("help");
    if (saysTheyAreAChild(t) && final && !this.outcome) {
      this.interrupt(now);
      this.outcome = "goodbye";
      return this.sayLine("Sweetheart, this line is only for grown-ups. Please go and talk to someone you trust, and tell them how you feel. Goodbye for now.");
    }
    if (this.outcome) return;
    if (busy || this.turn) {
      if (BACKCHANNEL.test(t)) return final ? this.carryOn(now) : undefined;
      this.interrupt(now);
    }
    this.everSpoke = true;
    this.wordsAt = now;
    // Her patience runs from the caller's voice. A voice too quiet to notice is timed from its words.
    if (!this.voiced || now - this.heardAt > 3000) this.heardAt = now;
    this.quietStep = 0;
    if (final) {
      this.pending.push(t);
      this.partial = "";
    } else this.partial = t;
  }

  key(digit: string) {
    if (this.finished) return;
    if (digit === "0") this.end("help");
    if (digit === "*" && this.d.canRecord) this.end("memory");
  }

  tick() {
    if (this.finished || !this.stream) return;
    const now = this.now();
    this.player.pump(now);
    // It was a cough, a door or the television: pick up where she stopped.
    if (this.suspectAt !== null && now - this.suspectAt > 1100 && !this.ear.speaking && !this.partial) this.carryOn(now);
    else if (this.suspectAt !== null && now - this.suspectAt > 5000 && !this.partial) this.carryOn(now);

    const busy = this.player.busy(now) || this.turn !== null;
    if (busy) this.quietSince = now;
    if (this.outcome) {
      if (!busy) this.finish(this.outcome);
      return;
    }
    if (now - this.startedAt > this.d.maxMs) {
      if (busy && now - this.startedAt < this.d.maxMs + 15_000) return;
      this.interrupt(now);
      this.outcome = "time";
      return this.sayLine(`It's time for us to stop now. Go gently today. ${this.d.goodbye}`);
    }
    if (busy) return;
    if (!this.ear.speaking && (this.pending.length || this.partial)) {
      const said = this.said();
      const wait = this.partial ? 1900 : patience(said);
      if (now - this.heardAt >= wait && now - this.wordsAt >= (this.partial ? 1200 : 200)) this.answer();
      // She thinks while she waits. If the caller goes on, the draft is thrown away unheard.
      else if (!this.partial && !UNFINISHED.test(said)) this.prepare(said);
      return;
    }
    if (this.ear.speaking) this.quietSince = now;
    this.silence(now - this.quietSince);
  }

  private show(who: LiveState["speaking"]) {
    if (this.showing !== who) this.d.publish({ speaking: (this.showing = who) });
  }

  /** Silence is part of these calls. She allows a lot of it, then checks on them the way a mother would. */
  private silence(ms: number) {
    this.show("nobody");
    // Like a mother on the phone: are you there? what are you doing? talk to me. Then she lets them go.
    // Each wait counts from the end of her last line.
    const step = this.quietStep;
    if ((step === 0 && ms > 9_000) || (step === 1 && ms > 11_000) || (step === 2 && ms > 12_000))
      this.sayLine(quietLine(step as 0 | 1 | 2, { spokeYet: this.everSpoke, calledYou: this.d.calledYou ?? "" }));
    else if (step === 3 && ms > 14_000) {
      this.outcome = this.everSpoke ? "goodbye" : "nobody";
      this.sayLine(`I'll let you go now. ${this.d.goodbye}`);
    } else return;
    this.quietStep++;
  }

  private carryOn(now: number) {
    this.suspectAt = null;
    if (this.player.paused) this.player.resume(now);
  }

  /** The caller is talking: she stops, and only remembers the words that were really heard. */
  private interrupt(now: number) {
    this.suspectAt = null;
    this.pacing = null;
    this.dropDraft();
    const cut = this.player.busy(now);
    const wasWriting = this.turn !== null;
    this.turn?.abort();
    this.turn = null;
    this.speechStop.abort();
    this.speechStop = new AbortController();
    this.speech = Promise.resolve();
    const planned = this.player.text();
    const heard = this.player.cancel(now);
    if (wasWriting) {
      if (heard) this.remember("assistant", `${heard}...`);
    } else if (cut) {
      const last = this.history.at(-1);
      if (last?.role !== "assistant" || !last.content.endsWith(planned)) return;
      last.content = `${last.content.slice(0, -planned.length)}${heard ? `${heard}...` : ""}`.trim();
      if (!last.content) this.history.pop();
    }
  }

  private remember(role: Turn["role"], content: string) {
    add(this.history, role, content);
  }

  private said() {
    return [...this.pending, this.partial].filter(Boolean).join(" ");
  }

  private dropDraft() {
    this.draft?.stop.abort();
    this.draft?.sound.abort();
    this.draft = null;
  }

  /** Writes the answer and makes the sound of its first sentence, without saying or remembering anything. */
  private prepare(said: string): Draft {
    if (this.draft?.said === said) return this.draft;
    this.dropDraft();
    const late = !this.lateNote && this.now() - this.startedAt > this.d.maxMs - 75_000;
    const draft: Draft = {
      said, note: late ? "(Note from the phone line: about one minute is left. Begin a gentle goodbye when it fits.)" : "",
      stop: new AbortController(), sound: new AbortController(), sentences: [], first: null, onSentence: null, done: Promise.resolve({ tool: null, refused: false }),
    };
    const cutter = new Sentences((s) => {
      draft.sentences.push(s);
      if (draft.sentences.length === 1) draft.first = ahead(this.d.speak(s, "", draft.sound.signal));
      draft.onSentence?.(s);
    });
    const history = this.history.map((t) => ({ ...t }));
    add(history, "user", said);
    if (draft.note) add(history, "user", draft.note);
    draft.done = this.d.brain
      .reply({ about: this.d.about(), history, signal: draft.stop.signal, onText: (t) => !draft.stop.signal.aborted && cutter.push(t) })
      .then((r) => {
        if (r.tool !== "get_help" && !draft.stop.signal.aborted) cutter.flush();
        return r;
      });
    draft.done.catch(() => {});
    return (this.draft = draft);
  }

  private answer() {
    const draft = this.prepare(this.said());
    this.draft = null;
    const stoppedAt = this.heardAt - EAR_LAG;
    this.pacing = this.voiced ? { stoppedAt, words: this.wordsAt - stoppedAt } : null;
    this.voiced = false;
    this.pending = [];
    this.partial = "";
    this.player.reset();
    this.remember("user", draft.said);
    if (draft.note) {
      this.lateNote = true;
      this.remember("user", draft.note);
    }
    const turn = (this.turn = draft.stop);
    this.speechStop.signal.addEventListener("abort", () => draft.sound.abort(), { once: true });
    const full: string[] = [];
    draft.onSentence = (s) => {
      if (this.turn !== turn) return;
      full.push(s);
      this.voice(s, full.slice(0, -1).join(" "), full.length === 1 ? draft.first : null);
    };
    draft.sentences.slice().forEach(draft.onSentence);
    draft.done
      .then((r) => {
        if (this.turn !== turn) return;
        this.turn = null;
        if (r.tool === "get_help") return this.end("help");
        this.failures = 0;
        if (r.tool === "say_goodbye") {
          if (!full.length) this.voice(this.d.goodbye, "");
          this.outcome = "goodbye";
        } else if (!full.length) {
          full.push("I'm listening.");
          this.voice("I'm listening.", "");
        }
        this.remember("assistant", full.join(" ") || this.d.goodbye);
      })
      .catch((e) => {
        if (this.turn !== turn) return;
        this.turn = null;
        this.fail(e);
      });
  }

  private fail(e: unknown) {
    console.error("[call]", e instanceof Error ? e.message.slice(0, 200) : "failed");
    if (++this.failures > 1) return this.end("error");
    this.sayLine("I lost you for a second. Say that again?");
  }

  private sayLine(text: string) {
    this.dropDraft();
    this.player.reset();
    this.remember("assistant", text);
    this.voice(text, "");
  }

  /** Makes one sentence of her voice. Each starts as soon as the one before is fully made. */
  private voice(text: string, before: string, ready: AsyncIterable<Buffer> | null = null) {
    const slot = this.player.add(text);
    const { signal } = this.speechStop;
    this.show("her");
    this.d.publish({ caption: this.player.text() });
    this.speech = this.speech.then(async () => {
      try {
        for await (const chunk of ready ?? this.d.speak(text, before, signal)) {
          if (signal.aborted) return;
          slot.push(chunk);
          this.player.pump(this.now());
          if (this.pacing) this.d.pace?.({ words: this.pacing.words, answer: this.now() - this.pacing.stoppedAt });
          this.pacing = null;
        }
        slot.end();
      } catch (e) {
        if (signal.aborted) return;
        slot.end();
        console.error("[voice]", e instanceof Error ? e.message.slice(0, 200) : "failed");
        this.end("error");
      }
    });
  }

  /** Stops her at once and moves the call on. */
  private end(o: Outcome) {
    this.interrupt(this.now());
    this.outcome = o;
    this.finish(o);
  }
  private finish(o: Outcome) {
    if (this.finished) return;
    this.finished = true;
    this.d.publish({ status: "ended", speaking: "nobody", outcome: o });
    this.d.finish(o);
  }
  /** The caller hung up, or the line closed. */
  close(): Outcome {
    this.turn?.abort();
    this.turn = null;
    this.dropDraft();
    this.speechStop.abort();
    if (!this.finished) {
      this.finished = true;
      this.outcome ??= "hung_up";
      this.d.publish({ status: "ended", speaking: "nobody", outcome: this.outcome });
    }
    return this.outcome ?? "hung_up";
  }
}
