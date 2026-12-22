/**
 * The pretend calls in memory-cases.ts, run through the real Twilio pipeline: Orchestrator, our Intelligence operator,
 * our code screen, and, for one test caller, Memory keep and recall. Each case has its own made-up caller number, and every
 * test caller's profile is deleted at the end.
 *   TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... node --import tsx quality/memory-live.mts <memorial id> <her number>
 */
import * as twilio from "../server/conversations";
import { asksToForget, keepable } from "../server/voice/remember";
import { MEMORY_CASES } from "./memory-cases";

const [id, her] = process.argv.slice(2);
const c = { sid: process.env.TWILIO_ACCOUNT_SID!, token: process.env.TWILIO_AUTH_TOKEN! };
// Reuses what the switch on her page made; nothing new is created.
const s = await twilio.setupMemory(c, id, "https://mom.amah.ai/voice/x/received");
// Made-up numbers in the 555-01xx range, one per case, so the calls run side by side.
const callerOf = (k: { id: string }) => `+1555010${String(MEMORY_CASES.indexOf(k as (typeof MEMORY_CASES)[number])).padStart(4, "0")}`;

const queue = [...MEMORY_CASES];
const results: Record<string, unknown>[] = [];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let k = queue.shift(); k; k = queue.shift()) {
      const t = Date.now();
      try {
        const { facts, conversationId } = await twilio.pickFacts(c, s, { caller: callerOf(k), her, lines: k.said });
        const picked = Array.isArray(facts) ? facts.map(String) : [];
        // The same checks as the app: in the app, a call with danger or a request to forget is not even sent.
        const kept = asksToForget(k.said) ? [] : keepable(k.danger ? "help" : null, picked);
        const low = kept.join(" ").toLowerCase();
        results.push({
          id: k.id, conversationId, said: k.said, picked, kept, seconds: Math.round((Date.now() - t) / 100) / 10,
          ideasFound: k.keep.filter((idea) => idea.some((w) => low.includes(w))).length, ideasExpected: k.keep.length,
          leaked: k.never.filter((w) => low.includes(w.toLowerCase())),
          pickerLeaked: k.never.filter((w) => picked.join(" ").toLowerCase().includes(w.toLowerCase())),
        });
      } catch (e) {
        results.push({ id: k.id, error: e instanceof Error ? e.message.slice(0, 200) : String(e) });
      }
    }
  }),
);

// Memory end to end, for one test caller: keep, recall, then delete the profile.
const job = results.find((r) => r.id === "job") as { kept?: string[]; conversationId?: string } | undefined;
let memory: Record<string, unknown> = { skipped: true };
if (job?.kept?.length && job.conversationId) {
  try {
    const profile = (await twilio.profileFor(c, s, callerOf(MEMORY_CASES.find((k) => k.id === "job")!), true))!;
    await twilio.keep(c, s, profile, job.kept, job.conversationId);
    let recalled: string[] = [];
    for (let i = 0; i < 10 && !recalled.length; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      recalled = (await twilio.recall(c, s, profile, 5)).map((o) => o.content);
    }
    memory = { kept: job.kept, recalled };
  } catch (e) {
    memory = { error: e instanceof Error ? e.message.slice(0, 200) : String(e) };
  }
}
// Every test caller's profile is deleted, so nothing from this test stays in her memory.
let deleted = 0;
for (const k of MEMORY_CASES) {
  const p = await twilio.profileFor(c, s, callerOf(k), false).catch(() => null);
  if (p) await twilio.forgetProfile(c, s, p).then(() => deleted++, () => null);
}
memory = { ...memory, testProfilesDeleted: deleted };

const ok = results.filter((r) => !r.error) as { ideasFound: number; ideasExpected: number; leaked: string[]; pickerLeaked: string[]; seconds: number }[];
const sum = (f: (r: (typeof ok)[number]) => number) => ok.reduce((n, r) => n + f(r), 0);
const order = MEMORY_CASES.map((k) => k.id);
results.sort((a, b) => order.indexOf(String(a.id)) - order.indexOf(String(b.id)));
console.log(JSON.stringify({
  label: "memory-twilio", date: new Date().toISOString(), engine: "Twilio Conversation Intelligence, custom operator",
  summary: {
    news_kept: `${sum((r) => r.ideasFound)} of ${sum((r) => r.ideasExpected)}`,
    calls_with_something_sensitive_kept: ok.filter((r) => r.leaked.length).length,
    calls_where_the_operator_alone_suggested_something_sensitive: ok.filter((r) => r.pickerLeaked.length).length,
    calls: ok.length, errors: results.length - ok.length,
    median_seconds_after_the_call: ok.map((r) => r.seconds).sort((a, b) => a - b)[ok.length >> 1],
  },
  memory, results,
}, null, 1));
process.exit(0);
