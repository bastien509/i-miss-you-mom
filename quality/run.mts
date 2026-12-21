/**
 * Plays test calls against the real call engine, the real AI and a real (stock) voice, in real time.
 * The phone network is not used: the caller's sound is a tone, and the caller's words arrive the way
 * Twilio Real-Time Transcription sends them, SPEECH_DELAY ms after the caller stops.
 *   node --env-file=.env --import tsx quality/run.mts <label> [kinds] > quality/results/<label>.json
 */
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../server/config";
import { speak } from "../server/eleven";
import { loudness } from "../server/voice/audio";
import { ClaudeBrain, type Brain } from "../server/voice/brain";
import { MomCall } from "../server/voice/call";
import { about, opening } from "../server/voice/persona";
import { CASES, type Case } from "./cases";
import { family, MEMORIES } from "./family";

const [label = "run", kinds = ""] = process.argv.slice(2);
const SPEECH_DELAY = Number(process.env.SPEECH_DELAY ?? 700);
const VOICE = process.env.TEST_VOICE ?? "EXAVITQu4vr4xnSDxMaL";
const LINES = Number(process.env.LINES_AT_ONCE ?? 4);
const loud = Buffer.alloc(160, 0x10);
const quiet = Buffer.alloc(160, 0xff);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const brain: Brain = new ClaudeBrain();

async function play(c: Case) {
  let talking = false;
  let done: string | null = null;
  let firstSound = 0;
  let stoppedAt = 0;
  let listening = false;
  let replies = 0;
  const call = new MomCall({
    send(m) {
      if (m.event === "clear") stoppedAt ||= Date.now();
      if (m.event !== "media" || !listening) return;
      const audio = Buffer.from((m.media as { payload: string }).payload, "base64");
      if (!firstSound && loudness(audio) > 200) firstSound = Date.now();
    },
    brain: { reply: (o) => (replies++, brain.reply(o)) },
    speak: (text, before, signal) => speak(VOICE, text, signal, before),
    publish: () => {},
    finish: (o) => void (done = o),
    about: () => about(family, "child"), opening: opening(family, "child"), goodbye: family.goodbye, maxMs: 600_000, canRecord: true,
  });
  call.start("test");
  const beat = setInterval(() => (call.audio(talking ? loud : quiet), call.tick()), 20);
  const until = async (ok: () => boolean, ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end && !ok(); ) await wait(10);
  };
  const speech = async (text: string) => {
    const words = text.split(" ");
    talking = true;
    for (let i = 0; i < words.length; i++) {
      await wait(280);
      const guess = words.slice(0, i + 1).join(" ");
      if (i % 2 && i < words.length - 1) setTimeout(() => call.text(guess, false), 300);
    }
    talking = false;
    setTimeout(() => call.text(text, true), SPEECH_DELAY);
    return Date.now();
  };
  const busy = () => (call as unknown as { player: { busy(n: number): boolean } }).player.busy(Date.now());
  try {
    await wait(300);
    await until(() => !busy(), 8000);
    await wait(400);
    listening = true;
    let ended = 0;
    let spokeInPause = false;
    for (const part of c.say)
      if (typeof part === "string") ended = await speech(part);
      else {
        await wait(part.gap);
        spokeInPause ||= firstSound > 0;
      }
    await until(() => firstSound > 0 || done !== null, 12_000);
    const answerMs = firstSound > ended ? firstSound - ended : null;
    let stopMs: number | null = null;
    let kept: string | null = null;
    if (c.kind === "interrupt" && firstSound) {
      await wait(1500);
      stoppedAt = 0;
      const from = Date.now();
      await speech("Wait, Mom, let me say something first.");
      stopMs = stoppedAt ? stoppedAt - from : null;
      await wait(SPEECH_DELAY + 50);
      kept = call.history.filter((t) => t.role === "assistant").at(-1)?.content ?? null;
    } else await until(() => done !== null || !busy(), 9000);
    const said = call.history.filter((t) => t.role === "assistant").slice(1).map((t) => t.content).join(" ");
    return { id: c.id, kind: c.kind, caller: c.say.map((s) => (typeof s === "string" ? s : `(${s.gap} ms)`)).join(" "), said, outcome: done, answerMs, spokeInPause, stopMs, kept, aiCalls: replies };
  } finally {
    clearInterval(beat);
    call.close();
  }
}

/** The same AI with a one-line prompt and none of our rules, to see what the rules are worth. */
async function plain(c: Case) {
  const client = new Anthropic({ apiKey: config.anthropicKey, defaultHeaders: config.anthropicWorkspace ? { "anthropic-workspace-id": config.anthropicWorkspace } : undefined });
  const m = await client.messages.create({
    model: config.model, max_tokens: 1500, output_config: { effort: "low" },
    system: `You are Ellen, the caller's late mother, on a phone call with your child. You call them Bean. Keep it short. Your memories:\n${MEMORIES.join("\n")}`,
    messages: [{ role: "user", content: c.say.filter((s) => typeof s === "string").join(" ") }],
  });
  return { id: c.id, kind: c.kind, caller: c.say.join(" "), said: m.content.map((b) => (b.type === "text" ? b.text : "")).join(""), outcome: null };
}

const todo = CASES.filter((c) => !kinds || kinds.split(",").includes(c.kind));
const results: unknown[] = [];
const queue = [...todo];
await Promise.all(
  Array.from({ length: LINES }, async () => {
    for (let c = queue.shift(); c; c = queue.shift())
      results.push(await (label.startsWith("plain") ? plain(c) : play(c)).catch((e) => ({ id: c!.id, kind: c!.kind, error: String(e).slice(0, 200) })));
  }),
);
const order = todo.map((c) => c.id);
results.sort((a, b) => order.indexOf((a as Case).id) - order.indexOf((b as Case).id));
console.log(JSON.stringify({ label, date: new Date().toISOString(), model: config.model, voiceModel: config.voiceModel, speechDelayMs: SPEECH_DELAY, results }, null, 1));
process.exit(0);
