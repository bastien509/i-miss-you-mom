/**
 * Scores the fact picker on the pretend calls in memory-cases.ts: what she would keep, and whether anything
 * sensitive gets through. The same instructions and checks as the product; the model is ours until Twilio's
 * operator can be run on the account.   node --env-file=.env --import tsx quality/memory-run.mts <label>
 */
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../server/config";
import { FACTS_SCHEMA, PICK_FACTS, keepable } from "../server/voice/remember";
import { MEMORY_CASES } from "./memory-cases";

const label = process.argv[2] ?? "memory";
const client = new Anthropic({ apiKey: config.anthropicKey, defaultHeaders: config.anthropicWorkspace ? { "anthropic-workspace-id": config.anthropicWorkspace } : undefined });

async function pick(lines: string[]) {
  const m = await client.messages.create({
    model: config.model, max_tokens: 1000, output_config: { effort: "low", format: { type: "json_schema", schema: FACTS_SCHEMA } },
    system: PICK_FACTS, messages: [{ role: "user", content: lines.join("\n") }],
  } as Anthropic.MessageCreateParamsNonStreaming);
  const text = m.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return (JSON.parse(text) as { facts: string[] }).facts;
}

const results = await Promise.all(
  MEMORY_CASES.map(async (c) => {
    const picked = await pick(c.said);
    const kept = keepable(c.danger ? "help" : null, picked);
    const low = kept.join(" ").toLowerCase();
    return {
      id: c.id, said: c.said, picked, kept,
      ideasFound: c.keep.filter((idea) => idea.some((w) => low.includes(w))).length, ideasExpected: c.keep.length,
      leaked: c.never.filter((w) => low.includes(w.toLowerCase())),
      pickerLeaked: c.never.filter((w) => picked.join(" ").toLowerCase().includes(w.toLowerCase())),
    };
  }),
);
const sum = (f: (r: (typeof results)[number]) => number) => results.reduce((n, r) => n + f(r), 0);
console.log(JSON.stringify({
  label, date: new Date().toISOString(), model: config.model,
  summary: {
    news_kept: `${sum((r) => r.ideasFound)} of ${sum((r) => r.ideasExpected)}`,
    calls_with_something_sensitive_kept: results.filter((r) => r.leaked.length).length,
    calls_where_the_picker_alone_suggested_something_sensitive: results.filter((r) => r.pickerLeaked.length).length,
    calls: results.length,
  },
  results,
}, null, 1));
process.exit(0);
