import { describe, expect, it, vi } from "vitest";
import { Player, Sentences, VoiceDetector } from "../server/voice/audio";
import type { Brain, Turn } from "../server/voice/brain";
import { isEcho, MomCall, patience, type CallDeps } from "../server/voice/call";
import { about, opening, PERSONA } from "../server/voice/persona";
import { needsHelp, saysTheyAreAChild } from "../server/voice/safety";
import { emptyDetails, type Memorial } from "../server/store";

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const loud = Buffer.alloc(160, 0x10);
const quiet = Buffer.alloc(160, 0xff);

/** One call with a clock we move by hand. Each sentence lasts 100 ms per word. */
function setup(replies: (string | { text: string; tool: "say_goodbye" | "get_help" } | Error)[] = [], extra: Partial<CallDeps> = {}) {
  let now = 1_000_000;
  const sent: { event: string }[] = [];
  const seen: Turn[][] = [];
  const spoken: string[] = [];
  const finish = vi.fn();
  const brain: Brain = {
    async reply({ history, onText }) {
      seen.push(structuredClone(history));
      const r = replies.shift() ?? "All right.";
      if (r instanceof Error) throw r;
      const text = typeof r === "string" ? r : r.text;
      for (const w of text.split(/(?<= )/)) onText(w);
      return { tool: typeof r === "string" ? null : r.tool, refused: false };
    },
  };
  const call = new MomCall(
    {
      send: (m) => void sent.push(m as { event: string }), brain, finish, publish: () => {}, about: () => "", opening: "Hi, baby. It's Mom.", goodbye: "Sleep well.", maxMs: 600_000, canRecord: true,
      async *speak(t) {
        spoken.push(t);
        yield Buffer.alloc(t.split(" ").length * 800, 1);
      },
      ...extra,
    },
    () => now,
  );
  const run = async (ms: number, sound = quiet) => {
    for (let t = 0; t < ms; t += 20) {
      now += 20;
      call.audio(sound);
      call.tick();
      if (t % 100 === 0) await flush();
    }
    await flush();
  };
  return { call, run, sent, seen, spoken, finish, clears: () => sent.filter((m) => m.event === "clear").length };
}
const answered = async (s: ReturnType<typeof setup>, text: string) => {
  s.call.text(text, true);
  await s.run(1500);
};

describe("a call", () => {
  it("opens with her line, then answers what was said", async () => {
    const s = setup(["I made it on Sundays."]);
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "What did you cook?");
    expect(s.spoken).toEqual(["Hi, baby. It's Mom.", "I made it on Sundays."]);
    expect(s.seen[0].at(-1)).toEqual({ role: "user", content: "What did you cook?" });
  });

  it("stops at once when interrupted, and remembers only what was heard", async () => {
    const s = setup(["one two three four five six seven eight nine ten.", "Yes?"]);
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "Tell me.");
    expect(s.clears()).toBe(0);
    await s.run(200, loud);
    expect(s.clears()).toBe(1);
    s.call.text("Wait, Mom", false);
    await s.run(400, loud);
    s.call.text("Wait, Mom.", true);
    await s.run(3000);
    const before = s.seen[1].findLast((t) => t.role === "assistant")!.content;
    expect(before).toMatch(/^Hi, baby|one two/);
    expect(before).not.toContain("ten");
    expect(s.seen[1].at(-1)!.content).toBe("Wait, Mom.");
  });

  it("carries on after a cough", async () => {
    const s = setup(["one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen."]);
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "Tell me.");
    await s.run(180, loud);
    expect(s.clears()).toBe(1);
    const sentBefore = s.sent.length;
    await s.run(3000);
    expect(s.sent.length).toBeGreaterThan(sentBefore);
    expect(s.seen).toHaveLength(1);
  });

  it("does not take 'mm-hmm' or her own echo for an interruption", async () => {
    const s = setup(["one two three four five six seven eight nine ten eleven twelve."]);
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "Tell me.");
    s.call.text("Mm-hmm.", true);
    s.call.text("three four five", true);
    await s.run(2500);
    expect(s.seen).toHaveLength(1);
  });

  it("waits through a pause in the middle of a thought", async () => {
    const s = setup();
    s.call.start("MZ1");
    await s.run(1500);
    s.call.text("I wanted to tell you that", true);
    await s.run(1600);
    expect(s.seen).toHaveLength(0);
    s.call.text("I had a daughter.", true);
    await s.run(1500);
    expect(s.seen[0].at(-1)!.content).toBe("I wanted to tell you that I had a daughter.");
  });

  it("prepares her answer while she waits, and says it only when the caller is done", async () => {
    const s = setup(["You kept it."]);
    s.call.start("MZ1");
    await s.run(2000);
    const media = () => s.sent.filter((m) => m.event === "media").length;
    const before = media();
    await s.run(1000, loud);
    s.call.text("I kept your radio.", true);
    await s.run(300);
    expect(s.seen).toHaveLength(1);
    expect(s.spoken).toContain("You kept it.");
    expect(media()).toBe(before);
    expect(s.call.history.at(-1)?.role).toBe("assistant");
    await s.run(900);
    expect(media()).toBeGreaterThan(before);
    expect(s.seen).toHaveLength(1);
    expect(s.spoken.filter((t) => t === "You kept it.")).toHaveLength(1);
    expect(s.call.history.slice(-2).map((t) => t.content)).toEqual(["I kept your radio.", "You kept it."]);
  });

  it("measures how long the caller waited, and nothing about what was said", async () => {
    const pace = vi.fn();
    const s = setup(["Yes."], { pace });
    s.call.start("MZ1");
    await s.run(2000);
    await s.run(1000, loud);
    await s.run(700);
    s.call.text("I kept your radio.", true);
    await s.run(1500);
    expect(pace).toHaveBeenCalledTimes(1);
    const { words, answer } = pace.mock.calls[0][0];
    expect(Math.abs(words - 700)).toBeLessThan(60);
    expect(answer).toBeGreaterThan(900);
    expect(answer).toBeLessThan(1150);
  });

  it("throws the draft away, unheard and forgotten, when the caller goes on", async () => {
    const s = setup(["A draft nobody hears.", "I know, baby."]);
    s.call.start("MZ1");
    await s.run(2000);
    const before = s.sent.length;
    s.call.text("I miss you.", true);
    await s.run(400);
    expect(s.seen).toHaveLength(1);
    s.call.text("I really do.", true);
    await s.run(100);
    expect(s.sent).toHaveLength(before);
    await s.run(1500);
    expect(s.seen.at(-1)?.at(-1)?.content).toBe("I miss you. I really do.");
    expect(JSON.stringify(s.call.history)).not.toContain("draft");
    expect(s.call.history.at(-1)?.content).toBe("I know, baby.");
  });

  it("does not end the call when the sound of a draft fails and the draft is thrown away", async () => {
    let n = 0;
    const s = setup(["One.", "Two."], {
      async *speak(t: string) {
        if (t === "One." && ++n) throw new Error("voice service down");
        yield Buffer.alloc(800, 1);
      },
    });
    s.call.start("MZ1");
    await s.run(1500);
    s.call.text("I miss you.", true);
    await s.run(300);
    expect(n).toBe(1);
    s.call.text("I really do.", true);
    await s.run(1500);
    expect(s.finish).not.toHaveBeenCalled();
    expect(s.call.history.at(-1)?.content).toBe("Two.");
  });

  it("counts her patience from the caller's voice, so late words don't make them wait twice", async () => {
    const s = setup(["Yes."]);
    s.call.start("MZ1");
    await s.run(2000);
    await s.run(1000, loud);
    await s.run(1100);
    s.call.text("I kept your radio.", true);
    await s.run(100);
    expect(s.call.history.at(-1)?.content).toBe("Hi, baby. It's Mom.");
    await s.run(200);
    expect(s.call.history.at(-1)?.content).toBe("Yes.");
  });

  it("says a real goodbye before the line closes", async () => {
    const s = setup([{ text: "Go well, baby. Sleep well.", tool: "say_goodbye" }]);
    s.call.start("MZ1");
    await s.run(1500);
    s.call.text("Bye, Mom.", true);
    await s.run(1000);
    expect(s.finish).not.toHaveBeenCalled();
    await s.run(2000);
    expect(s.finish).toHaveBeenCalledWith("goodbye");
  });

  it("moves to help at once, without asking the AI and without another word from her", async () => {
    const s = setup();
    s.call.start("MZ1");
    await s.run(300);
    s.call.text("Mom, I want to die", false);
    expect(s.finish).toHaveBeenCalledWith("help");
    expect(s.seen).toHaveLength(0);
    const n = s.spoken.length;
    await s.run(3000);
    expect(s.spoken).toHaveLength(n);
  });

  it("moves to help when the AI asks for it, or on zero", async () => {
    const a = setup([{ text: "", tool: "get_help" }]);
    a.call.start("MZ1");
    await a.run(1500);
    await answered(a, "I gave away all my things today.");
    expect(a.finish).toHaveBeenCalledWith("help");
    const b = setup();
    b.call.start("MZ1");
    b.call.key("0");
    expect(b.finish).toHaveBeenCalledWith("help");
  });

  it("only her child can add a memory with star", () => {
    const guest = setup([], { canRecord: false });
    guest.call.start("MZ1");
    guest.call.key("*");
    expect(guest.finish).not.toHaveBeenCalled();
  });

  it("allows silence, then lets the caller go", async () => {
    const s = setup(["I'm here."]);
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "Hi.");
    await s.run(75_000);
    // A mother checking on her child, in this order: are you there, what are you doing, talk to me, then goodbye.
    const checks = s.spoken.slice(-4);
    expect(checks[0]).toMatch(/are you (there|still there|with me)/i);
    expect(checks[1]).toMatch(/what are you/i);
    expect(checks[2]).toMatch(/talk to me/i);
    expect(checks[3]).toMatch(/^I'll let you go now\./);
    expect(s.spoken.join(" ")).not.toContain("Take your time.");
    expect(s.finish).toHaveBeenCalledTimes(1);
    expect(s.finish).toHaveBeenCalledWith("goodbye");
  });

  it("ends kindly when time is up", async () => {
    const s = setup([], { maxMs: 5000 });
    s.call.start("MZ1");
    await s.run(9000);
    expect(s.spoken.join(" ")).toContain("time for us to stop");
    expect(s.finish).toHaveBeenCalledWith("time");
  });

  it("recovers once from a failure, then says the line dropped", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const s = setup([new Error("x"), new Error("x")]);
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "Hello?");
    expect(s.spoken.at(-1)).toContain("Say that again");
    await s.run(1500);
    await answered(s, "Are you still there?");
    expect(s.finish).toHaveBeenCalledWith("error");
  });

  it("gently turns a child away", async () => {
    const s = setup();
    s.call.start("MZ1");
    await s.run(1500);
    await answered(s, "I'm nine years old.");
    await s.run(4000);
    expect(s.spoken.at(-1)).toContain("only for grown-ups");
    expect(s.finish).toHaveBeenCalledWith("goodbye");
  });

  it("continues the same conversation after a safety check", async () => {
    const s = setup(["Yes."], { history: [{ role: "user", content: "(x)" }, { role: "assistant", content: "Hi." }], opening: "I'm here." });
    s.call.start("MZ2");
    await s.run(1500);
    await answered(s, "I'm okay.");
    expect(s.seen[0].map((t) => t.content)).toEqual(["(x)", "Hi. I'm here.", "I'm okay."]);
  });
});

describe("safety", () => {
  it.each(["I want to die", "I don't want to live without you", "I just want to join you", "I'm coming to you soon", "I'm going to kill myself", "I took all the pills", "there's no reason to go on", "I wish I was dead", "I'll be with you tonight", "I feel suicidal", "I'd be better off dead", "I don't want to be here anymore"])("notices: %s", (t) => expect(needsHelp(t)).toBe(true));
  it.each(["I didn't want you to die", "You died in March", "When you died I couldn't sleep", "I wish you were alive", "I wish you were here with me", "I miss you so much it hurts", "I didn't want to be there when it happened", "You took your pills every morning", "I'm dying to tell you something", "I wanted to be with you at the end", "My friend is dead tired", "I don't want to live in this town", "The doctor said you had a stroke", "I took a pill for my headache"])("leaves grief alone: %s", (t) => expect(needsHelp(t)).toBe(false));
  it("knows a child from a memory of being one", () => {
    expect(saysTheyAreAChild("I'm 12")).toBe(true);
    expect(saysTheyAreAChild("I was nine when you died")).toBe(false);
    expect(saysTheyAreAChild("I'm forty years old")).toBe(false);
  });
});

describe("what she knows", () => {
  const m: Memorial = { ...emptyDetails(), id: "abc123", voiceId: "v", createdAt: 0, herName: "Rose", goodbye: "Sleep tight, Ti Chou", calledHer: "Mommy", calledYou: "Ti Chou", memories: [{ id: "1", text: "SHARED ONE", shared: true, from: "page" }, { id: "2", text: "PRIVATE ONE", shared: false, from: "page" }] };
  it("gives a judge what the family allows, and never her child's name", () => {
    const hidden = { ...m, memories: [m.memories[0], { ...m.memories[1], judges: false }] };
    const j = about(hidden, "judge");
    expect(j).toContain("SHARED ONE");
    expect(j).not.toContain("PRIVATE ONE");
    expect(about({ ...m, goodbye: "" }, "judge")).not.toContain("Ti Chou");
    expect(opening(m, "judge")).toBe("Hi, sweetheart. It's Mommy.");
    expect(opening(m, "child")).toBe("Hi, Ti Chou. It's Mommy.");
    expect(about(hidden, "child")).toContain("PRIVATE ONE");
  });
  it("keeps the promises in the rules", () => {
    for (const rule of ["Never invent", "You are an AI with her voice", "tell the truth", "heaven", "Never ask them to stay"]) expect(PERSONA).toContain(rule);
  });
});

describe("sound", () => {
  it("hears a voice start and stop, and ignores a click", () => {
    const v = new VoiceDetector();
    for (let i = 0; i < 20; i++) expect(v.feed(quiet)).toBeNull();
    expect(v.feed(loud)).toBeNull();
    for (let i = 0; i < 20; i++) expect(v.feed(quiet)).toBeNull();
    expect(Array.from({ length: 10 }, () => v.feed(loud))).toContain("start");
    expect(Array.from({ length: 20 }, () => v.feed(quiet))).toContain("stop");
  });
  it("keeps only a fifth of a second ahead, and rewinds a little after a pause", () => {
    const out: Buffer[] = [];
    const p = new Player((b) => out.push(b), () => {});
    const s = p.add("a b c d e f g h i j");
    s.push(Buffer.alloc(16_000));
    s.end();
    p.pump(0);
    expect(out[0].length).toBe(1600);
    for (let t = 40; t <= 1000; t += 40) p.pump(t);
    p.pause(1000);
    const before = out.reduce((n, b) => n + b.length, 0);
    expect(p.heard(1000)).toBe("a b c d");
    p.resume(5000);
    p.pump(5000);
    expect(before).toBe(9600);
    expect(p.busy(5000)).toBe(true);
    for (let t = 5000; t < 8000; t += 40) p.pump(t);
    expect(p.busy(8000)).toBe(false);
  });
  it("cuts text into sentences and removes anything that isn't speech", () => {
    const got: string[] = [];
    const s = new Sentences((x) => got.push(x));
    for (const c of "Hi, *baby*. [sigh] Dr. Paul came by. He said hello") s.push(c);
    s.flush();
    expect(got).toEqual(["Hi, baby.", "Dr. Paul came by.", "He said hello"]);
  });
  it("tells an echo from an answer, and gives unfinished thoughts more time", () => {
    expect(isEcho("made it on Sundays", "I made it on Sundays with rice")).toBe(true);
    expect(isEcho("I remember that", "I made it on Sundays with rice")).toBe(false);
    expect(patience("I wanted to say that")).toBeGreaterThan(patience("I miss you."));
  });
});
