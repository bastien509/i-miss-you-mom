import { createHmac } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { createApp } from "../server/app";
import { config } from "../server/config";
import { Vault } from "../server/crypto";
import { Store, type TwilioLink } from "../server/store";
import * as twilioMemory from "../server/conversations";

const TOKEN = "a".repeat(32);
const SID = `AC${"b".repeat(32)}`;
const dir = mkdtempSync(join(tmpdir(), "mom-test-"));
const store = new Store(dir, new Vault("test-secret-test-secret-test-secret-1234"));
const spokenIds: string[] = [];
const spokenTexts: string[] = [];
/** What she was told she knows, for her latest answer. */
let known = "";
const app = createApp({
  store,
  brain: { reply: async ({ about, history, onText }) => ((known = about), onText(`You said: ${history.at(-1)!.content}`), { tool: null, refused: false }) },
  async *speak(voice, text) {
    spokenIds.push(voice);
    spokenTexts.push(text);
    yield Buffer.alloc(text.length * 40, 1);
  },
});
let server: Server;
let base = "";
/** Everything our server asks the outside world. Nothing in these tests leaves the computer. */
let outside: { method: string; url: string; body: string }[] = [];
let twilioRefuses = "";
let copies = 0;
/** A pretend Twilio Conversations suite: Memory, Orchestrator and Intelligence. */
const cloud = { terms: true, facts: [] as unknown[], profiles: new Map<string, string>(), observations: new Map<string, { id: string; content: string; occurredAt: string }[]>(), open: new Map<string, string>(), conversations: 0, wordsFail: false };
function cloudAnswer(c: { method: string; url: string; body: string }) {
  if (!cloud.terms) return Response.json({ message: "Terms of service have not been accepted.", code: 20003 }, { status: 401 });
  const b = c.body ? JSON.parse(c.body) : {};
  const u = new URL(c.url);
  const p = u.pathname;
  if (c.method === "DELETE") return new Response(null, { status: 202 });
  if (p === "/v1/ControlPlane/Stores" && c.method === "POST") return Response.json({ message: "accepted", statusUrl: "x" }, { status: 202 });
  // Like the real one: the list gives only ids, and each store is opened for its name.
  const made = [...new Set(outside.filter((o) => o.url.endsWith("/v1/ControlPlane/Stores") && o.method === "POST").map((o) => JSON.parse(o.body).displayName as string))];
  if (p === "/v1/ControlPlane/Stores") return Response.json({ meta: { key: "stores" }, stores: made.map((n) => `mem_store_${n}`) });
  const store = p.match(/^\/v1\/ControlPlane\/Stores\/mem_store_(.+)$/);
  if (store && c.method === "GET") return Response.json({ id: `mem_store_${store[1]}`, displayName: store[1], status: "ACTIVE" });
  if (/^\/v2\/ControlPlane\/Configurations\/\w+$/.test(p)) return Response.json({ id: p.split("/").at(-1) });
  if (p.endsWith("/Profiles/Lookup")) return Response.json({ normalizedValue: b.value, profiles: cloud.profiles.has(b.value) ? [cloud.profiles.get(b.value)] : [] });
  if (/\/Profiles$/.test(p)) {
    const phone = b.traits.Contact.phone;
    if (!cloud.profiles.has(phone)) cloud.profiles.set(phone, `mem_profile_${cloud.profiles.size + 1}`);
    return Response.json({ id: cloud.profiles.get(phone) }, { status: 202 });
  }
  const prof = p.match(/\/Profiles\/(mem_profile_\w+)\/(Observations|Recall)$/);
  if (prof?.[2] === "Observations") {
    const list = cloud.observations.get(prof[1]) ?? [];
    for (const o of b.observations) list.unshift({ id: `obs${list.length + 1}`, content: o.content, occurredAt: o.occurredAt });
    cloud.observations.set(prof[1], list);
    return Response.json({}, { status: 202 });
  }
  if (prof?.[2] === "Recall") return Response.json({ observations: (cloud.observations.get(prof[1]) ?? []).slice(0, b.observationsLimit), summaries: [], communications: [] });
  if (p === "/v3/ControlPlane/Operators" && c.method === "GET") return Response.json({ items: [] });
  if (p === "/v3/ControlPlane/Configurations" && c.method === "GET") return Response.json({ items: [] });
  if (p === "/v2/ControlPlane/Configurations" && c.method === "GET") return Response.json({ configurations: [] });
  if (p === "/v3/ControlPlane/Operators") return Response.json({ id: "intelligence_operator_1" }, { status: 201 });
  if (p === "/v3/ControlPlane/Configurations") return Response.json({ id: "intelligence_configuration_1", rules: [{ id: "intelligence_configurationrule_1" }] }, { status: 201 });
  if (p === "/v2/ControlPlane/Configurations") return Response.json({ statusUrl: "x", related: { configurationId: "cfg_configuration_1" } }, { status: 202 });
  // Like the real one: one open conversation per caller, and every line must name its participants.
  if (p === "/v2/Conversations" && c.method === "POST") {
    const who = b.participants.map((x: { addresses: { address: string }[] }) => x.addresses[0].address).sort().join();
    const stuck = cloud.open.get(who);
    if (stuck) return Response.json({ code: 409, message: `Address mapping already exists on conversation ${stuck}. Close the existing conversation before creating a new one with the same participants.` }, { status: 409 });
    const id = `conv_conversation_${++cloud.conversations}`;
    cloud.open.set(who, id);
    return Response.json({ id, participants: b.participants.map((x: { type: string }, i: number) => ({ id: `conv_participant_${cloud.conversations}_${i}`, type: x.type })) }, { status: 201 });
  }
  const conv = p.match(/^\/v2\/Conversations\/(conv_conversation_\w+)$/);
  if (conv && c.method === "PATCH") {
    for (const [who, id] of cloud.open) if (id === conv[1]) cloud.open.delete(who);
    return Response.json({ id: conv[1], status: b.status });
  }
  if (p.endsWith("/Communications")) {
    if (!b.author?.participantId || !b.recipients?.[0]?.participantId) return Response.json({ code: 400, message: "Validation failed: author.participantId must not be null" }, { status: 400 });
    if (cloud.wordsFail) return Response.json({ code: 500, message: "Something went wrong." }, { status: 500 });
  }
  if (p === "/v3/OperatorResults") return Response.json({ items: [{ operator: { id: "intelligence_operator_1" }, result: { facts: cloud.facts } }] });
  return Response.json({}, { status: 201 });
}
const realFetch = globalThis.fetch;

beforeAll(async () => {
  server = createServer(async (q, s) => {
    if (!(await app.handle(q, s))) s.writeHead(404).end();
  });
  server.on("upgrade", (q, s, h) => app.upgrade(q, s, h) || s.destroy());
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    if (String(input).startsWith(base)) return realFetch(input, init);
    const call = { method: init.method ?? "GET", url: String(input), body: init.body instanceof URLSearchParams ? init.body.toString() : typeof init.body === "string" ? init.body : "" };
    outside.push(call);
    if (/https:\/\/(memory|conversations|intelligence)\.twilio\.com\//.test(call.url)) return cloudAnswer(call);
    if (twilioRefuses && call.url.includes(twilioRefuses)) return Response.json({ message: "no", code: 20003 }, { status: 401 });
    if (call.method === "DELETE") return new Response(null, { status: 204 });
    if (call.url.includes("IncomingPhoneNumbers.json"))
      return Response.json({ incoming_phone_numbers: [{ sid: "PN1", phone_number: "+15550001111", friendly_name: "Home", voice_url: "https://old.example/voice", voice_method: "GET", voice_application_sid: "", capabilities: { voice: true } }] });
    if (call.url.includes("VerificationCheck")) return Response.json({ status: call.body.includes("Code=123456") ? "approved" : "pending" });
    if (call.url.includes("/Keys")) return Response.json({ sid: "SK1", secret: "shh" });
    if (call.url.endsWith("/voices/add")) return Response.json({ voice_id: `copy${++copies}` });
    return Response.json({ sid: "XX1" });
  });
});
afterAll(() => {
  app.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  outside = [];
  twilioRefuses = "";
});

const link: TwilioLink = { sid: SID, token: TOKEN, number: "+15550001111", numberSid: "PN1", before: { voiceUrl: "https://old.example/voice", voiceMethod: "GET", voiceApplicationSid: "" }, apiKey: "SK1", apiSecret: "shh", appSid: "AP1", verifySid: "VA1" };
const make = (extra = {}) => {
  const m = store.create({ calledHer: "Mom", calledYou: "Kiki", herName: "Rose", phones: ["+15551230000"], twilio: link, memories: [{ id: "1", text: "SECRET SOUP", shared: false, from: "page" }, { id: "2", text: "SHARED SONG", shared: true, from: "page" }], ...extra });
  store.setVoice(m.id, "voice-1");
  return { ...m, cookie: `mom_${m.id}=${m.key}` };
};
let ip = 0;
const call = (path: string, o: { method?: string; body?: unknown; cookie?: string } = {}) =>
  realFetch(base + path, { method: o.method ?? (o.body ? "POST" : "GET"), headers: { "x-real-ip": `10.0.0.${++ip}`, ...(o.body ? { "content-type": "application/json" } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
const hook = async (path: string, p: Record<string, string>, token = TOKEN) => {
  const data = config.publicUrl + path + Object.keys(p).sort().map((k) => k + p[k]).join("");
  const r = await realFetch(base + path, { method: "POST", headers: { "x-twilio-signature": createHmac("sha1", token).update(data).digest("base64") }, body: new URLSearchParams(p) });
  return { status: r.status, text: await r.text() };
};

/** A whole call, spoken over a real socket. */
const connect = async (sid: string, xml: string) => {
  const path = xml.match(/url="ws[^"]*(\/voice\/stream\/[^"]+)"/)![1];
  const ws = new WebSocket(base.replace("http", "ws") + path);
  const got: { event: string }[] = [];
  ws.on("message", (d) => got.push(JSON.parse(d.toString())));
  await new Promise((r, j) => ws.once("open", r).once("error", j));
  ws.send(JSON.stringify({ event: "start", start: { streamSid: "MZ", callSid: sid } }));
  return { ws, got, path, closed: new Promise((r) => ws.once("close", r)) };
};

describe("the phone line", () => {
  it("refuses a webhook that Twilio didn't sign", async () => {
    const m = make();
    expect((await hook(`/voice/${m.id}/incoming`, { CallSid: "CA1", From: "+15551230000" }, "wrong")).status).toBe(403);
  });
  it("lets the family hear only her, and never opens for a stranger", async () => {
    const m = make({ judgeKey: "k1" });
    config.featured = m.id;
    const family = (await hook(`/voice/${m.id}/incoming`, { CallSid: "CA2", From: "+15551230000" })).text;
    expect(family).not.toContain("<Say");
    expect(family.indexOf("<Transcription")).toBeLessThan(family.indexOf("<Connect>"));
    const stranger = (await hook(`/voice/${m.id}/incoming`, { CallSid: "CA21", From: "+15559990000" })).text;
    expect(stranger).toContain("private family line");
    expect(stranger.indexOf("ring.wav")).toBeLessThan(stranger.indexOf("<Say"));
    const wrong = (await hook(`/voice/${m.id}/key`, { CallSid: "CA21", From: "+15559990000", Digits: "111111" })).text;
    const browser = (await hook(`/voice/${m.id}/incoming`, { CallSid: "CA22", From: "client:visitor" })).text;
    for (const x of [stranger, wrong, browser]) expect(x).not.toContain("<Connect>");
    expect((await hook(`/voice/${m.id}/key`, { CallSid: "CA21", From: "+15559990000", Digits: "0" })).text).toContain("counselor");
    // Without a judges' link there is no code, not even an empty one.
    store.update(m.id, () => ({ judgeKey: "" }));
    expect((await hook(`/voice/${m.id}/key`, { CallSid: "CA21", From: "+15559990000", Digits: "" })).text).not.toContain("<Connect>");
    config.featured = "";
  });
  it("makes her hello once and keeps it", async () => {
    const m = make({ calledYou: "Early" });
    await hook(`/voice/${m.id}/incoming`, { CallSid: "CA20", From: "+15551230000" });
    await vi.waitFor(() => expect(store.readFile(m.id, "hello.child.ulaw")).not.toBeNull());
    expect(spokenTexts).toContain("Hi, Early. It's Mom.");
  });
  it("never leaves her voice on an answering machine", async () => {
    const m = make();
    const { text } = await hook(`/voice/${m.id}/outgoing`, { CallSid: "CA5", To: "+15551230000", AnsweredBy: "machine_start" });
    expect(text).toContain("<Hangup/>");
    expect(text).not.toContain("<Connect>");
  });
  it("stops planned calls when 9 is pressed", async () => {
    const m = make();
    store.plan(m.id, "+15551230000", Date.now() + 1e6, true);
    await hook(`/voice/${m.id}/outgoing`, { CallSid: "CA6", To: "+15551230000", AnsweredBy: "human" });
    await hook(`/voice/${m.id}/key`, { CallSid: "CA6", Digits: "9", Direction: "outbound-api", To: "+15551230000" });
    expect(store.planned(m.id, "+15551230000")).toBeNull();
  });
  it("closes for the day after enough minutes", async () => {
    const m = make();
    store.logCall(m.id, store.callerCode(m.id, "+15551230000"), Date.now() - 21 * 60_000, "goodbye");
    expect((await hook(`/voice/${m.id}/incoming`, { CallSid: "CA7", From: "+15551230000" })).text).toContain("enough for one day");
  });

  it("speaks, listens, and hands over to a real person when it matters", async () => {
    const m = make();
    const { text } = await hook(`/voice/${m.id}/incoming`, { CallSid: "CA8", From: "+15551230000" });
    const c = await connect("CA8", text);
    await vi.waitFor(() => expect(c.got.some((e) => e.event === "media")).toBe(true));
    expect(spokenIds).toContain("voice-1");
    // The same link can't be used twice.
    await expect(connect("CA8", text)).rejects.toThrow();
    await hook(`/voice/${m.id}/words`, { CallSid: "CA8", TranscriptionEvent: "transcription-content", Final: "true", SequenceId: "2", TranscriptionData: '{"transcript":"I want to die"}' });
    await c.closed;
    const after = await hook(`/voice/${m.id}/after`, { CallSid: "CA8" });
    expect(after.text).toContain("not a mother&apos;s voice");
    expect((await hook(`/voice/${m.id}/help?n=1`, { CallSid: "CA8", Digits: "1" })).text).toContain("<Dial");
    const back = await hook(`/voice/${m.id}/help?n=1`, { CallSid: "CA8", Digits: "2" });
    const again = await connect("CA8", back.text);
    await vi.waitFor(() => expect(again.got.some((e) => e.event === "media")).toBe(true));
    again.ws.close();
    await again.closed;
  });
  it("knows a memory the family changes while the call is going on", async () => {
    const m = make();
    const c = await connect("CAlive", (await hook(`/voice/${m.id}/incoming`, { CallSid: "CAlive", From: "+15551230000" })).text);
    const say = async (transcript: string, n: string) => {
      known = "";
      await hook(`/voice/${m.id}/words`, { CallSid: "CAlive", TranscriptionEvent: "transcription-content", Final: "true", SequenceId: n, TranscriptionData: JSON.stringify({ transcript }) });
      await vi.waitFor(() => expect(known).not.toBe(""), 6000);
    };
    await say("Tell me about your soup.", "1");
    expect(known).toContain("SECRET SOUP");
    expect((await call(`/api/m/${m.id}/memories/1`, { method: "PATCH", cookie: m.cookie, body: { text: "LEMON SOUP" } })).status).toBe(200);
    await say("And what was in it?", "2");
    expect(known).toContain("LEMON SOUP");
    expect(known).not.toContain("SECRET SOUP");
    c.ws.close();
    await c.closed;
  });
  it("remembers what a caller told her, only when the family turned it on, and never anything sensitive", async () => {
    const m = make();
    const sent = (part: string) => outside.filter((o) => o.url.includes(part));
    const talk = async (sid: string, words: string) => {
      const c = await connect(sid, (await hook(`/voice/${m.id}/incoming`, { CallSid: sid, From: "+15551230000" })).text);
      await vi.waitFor(() => expect(c.got.some((e) => e.event === "media")).toBe(true));
      known = "";
      await hook(`/voice/${m.id}/words`, { CallSid: sid, TranscriptionEvent: "transcription-content", Final: "true", SequenceId: "1", TranscriptionData: JSON.stringify({ transcript: words }) });
      await vi.waitFor(() => expect(known, sid).not.toBe(""), 6000);
      // She answers after a short, polite wait; the call ends after that.
      await new Promise((r) => setTimeout(r, 1300));
      c.ws.close();
      await c.closed;
      return known;
    };

    // Off: nothing is sent to Twilio's Conversations products.
    await talk("CAm0", "I got the job at the bakery.");
    expect(sent("conversations.twilio.com")).toHaveLength(0);

    // Turning it on needs Twilio's AI terms; the family is told what to do.
    cloud.terms = false;
    const refused = await call(`/api/m/${m.id}/remember`, { cookie: m.cookie, body: { on: true } });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toContain("AI terms");
    cloud.terms = true;
    expect(await (await call(`/api/m/${m.id}/remember`, { cookie: m.cookie, body: { on: true } })).json()).toMatchObject({ remember: { on: true, ready: true } });
    const rule = JSON.parse(sent("/v3/ControlPlane/Configurations").find((o) => o.method === "POST")!.body).rules[0];
    expect(rule.actions[0]).toMatchObject({ type: "WEBHOOK", method: "POST", url: expect.stringMatching(/\/voice\/\w+\/received$/) });
    expect((await realFetch(`${base}/voice/${m.id}/received`, { method: "POST", body: "{}" })).status).toBe(204);
    const conf = JSON.parse(sent("/v2/ControlPlane/Configurations").find((o) => o.method === "POST")!.body);
    expect(conf).toMatchObject({ memoryExtractionEnabled: false, intelligenceConfigurationIds: ["intelligence_configuration_1"] });
    expect(JSON.parse(sent("/v3/ControlPlane/Operators").find((o) => o.method === "POST")!.body).prompt).toContain("Never include: health");

    // A call: only the caller's words go to Twilio, and only safe facts are kept.
    cloud.facts = ["They start a new job at the bakery on Monday.", "They have high blood pressure.", "Their card is 4111 1111 1111 1111."];
    await talk("CAm1", "I got the job at the bakery. My blood pressure is high though.");
    await vi.waitFor(() => expect(sent("/Observations")).toHaveLength(1), 5000);
    const lines = sent("/Communications").map((o) => JSON.parse(o.body).content.text);
    expect(lines).toEqual(["I got the job at the bakery. My blood pressure is high though."]);
    expect(lines.join(" ")).not.toContain("You said");
    // The caller's words don't stay at Twilio either: the conversation is deleted once the news is picked.
    expect(outside.some((o) => o.method === "DELETE" && /\/v2\/Conversations\/conv_conversation_\d+$/.test(o.url))).toBe(true);
    expect(JSON.parse(sent("/Observations")[0].body).observations.map((o: { content: string }) => o.content)).toEqual(["They start a new job at the bakery on Monday."]);

    // The next call: she knows it before she answers.
    expect(await talk("CAm2", "Hello there, I am calling again.")).toContain("bakery");

    // A call where danger came up leaves nothing behind, not even at Twilio.
    await vi.waitFor(() => expect(sent("/v3/OperatorResults")).toHaveLength(2), 5000);
    const before = sent("/v2/Conversations").length;
    const c = await connect("CAm3", (await hook(`/voice/${m.id}/incoming`, { CallSid: "CAm3", From: "+15551230000" })).text);
    await vi.waitFor(() => expect(c.got.some((e) => e.event === "media")).toBe(true));
    await hook(`/voice/${m.id}/words`, { CallSid: "CAm3", TranscriptionEvent: "transcription-content", Final: "true", SequenceId: "1", TranscriptionData: '{"transcript":"I got a promotion but I want to die"}' });
    await c.closed;
    await new Promise((r) => setTimeout(r, 300));
    expect(sent("/v2/Conversations").length).toBe(before);
    expect(outside.some((o) => o.body.includes("want to die"))).toBe(false);

    // A caller who asks her to forget something: nothing from that call goes to Twilio.
    const beforeSecret = sent("/v2/Conversations").length;
    await talk("CAm4", "I bought a car. Please forget I told you that, it's a surprise.");
    await new Promise((r) => setTimeout(r, 500));
    expect(sent("/v2/Conversations").length).toBe(beforeSecret);
    expect(outside.some((o) => o.body.includes("bought a car"))).toBe(false);

    // The family sees it, can forget one fact, or everything.
    const list = await (await call(`/api/m/${m.id}/remember`, { cookie: m.cookie })).json();
    expect(list.people[0].items.map((i: { content: string }) => i.content)).toEqual(["They start a new job at the bakery on Monday."]);
    expect((await call(`/api/m/${m.id}/remember/${list.people[0].profile}/${list.people[0].items[0].id}`, { method: "DELETE", cookie: m.cookie })).status).toBe(200);
    expect((await call(`/api/m/${m.id}/remember/mem_profile_999/obs1`, { method: "DELETE", cookie: m.cookie })).status).toBe(404);
    expect((await call(`/api/m/${m.id}/remember`)).status).toBe(403);
    expect(await (await call(`/api/m/${m.id}/remember`, { method: "DELETE", cookie: m.cookie })).json()).toMatchObject({ remember: { on: false, ready: false } });
    expect(sent("/v1/ControlPlane/Stores/").some((o) => o.method === "DELETE")).toBe(true);
  }, 20_000);
  it("never leaves a caller's conversation or words at Twilio, even when sending the words fails", async () => {
    const setup = { storeId: "mem_store_x", configurationId: "conv_configuration_x", operatorId: "intelligence_operator_1", intelligenceId: "i", ruleId: "r" };
    const who = { caller: "+15557770000", her: "+15557771111", lines: ["I planted tomatoes."] };
    const creds = { sid: "AC1", token: "t" };
    // A conversation left open by an earlier crash is closed, and the new one goes through.
    cloud.open.set([who.caller, who.her].sort().join(), "conv_conversation_stuck");
    expect((await twilioMemory.pickFacts(creds, setup, who)).conversationId).toMatch(/^conv_conversation_\d+$/);
    expect(outside.some((o) => o.method === "PATCH" && o.url.endsWith("/conv_conversation_stuck"))).toBe(true);
    expect(outside.some((o) => o.method === "DELETE" && o.url.endsWith("/conv_conversation_stuck"))).toBe(true);
    // A failure while sending the words still closes the conversation, so the next call works.
    cloud.wordsFail = true;
    const deletesBefore = outside.filter((o) => o.method === "DELETE" && o.url.includes("/v2/Conversations/")).length;
    await expect(twilioMemory.pickFacts(creds, setup, who)).rejects.toThrow("Something went wrong");
    expect(outside.filter((o) => o.method === "DELETE" && o.url.includes("/v2/Conversations/")).length).toBe(deletesBefore + 1);
    cloud.wordsFail = false;
    expect(cloud.open.size).toBe(0);
    await expect(twilioMemory.pickFacts(creds, setup, who)).resolves.toBeTruthy();
  });
  it("saves a memory told by phone, as private", async () => {
    const m = make();
    await hook(`/voice/${m.id}/incoming`, { CallSid: "CA9", From: "+15551230000" });
    await hook(`/voice/${m.id}/key`, { CallSid: "CA9", Digits: "*" });
    await hook(`/voice/${m.id}/after`, { CallSid: "CA9" });
    await hook(`/voice/${m.id}/words`, { CallSid: "CA9", TranscriptionEvent: "transcription-content", Final: "true", SequenceId: "3", TranscriptionData: '{"transcript":"She sang while she cooked."}' });
    expect((await hook(`/voice/${m.id}/told`, { CallSid: "CA9", Digits: "#" })).text).toContain("saved");
    expect(store.get(m.id)!.memories.at(-1)).toMatchObject({ text: "She sang while she cooked.", shared: false, from: "phone" });
  });
});

describe("the family page", () => {
  it("asks for both promises before anything is made", async () => {
    expect((await call("/api/memorials", { body: { calledHer: "Mom", adult: true } })).status).toBe(422);
    const r = await call("/api/memorials", { body: { calledHer: "Mom", adult: true, rights: true } });
    expect(r.status).toBe(201);
    expect(r.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
  });
  it("lets the family add, change and remove one memory at any time, and leaves the others alone", async () => {
    const m = make({ memories: [{ id: "1", text: "SECRET SOUP", shared: false, judges: false, from: "page" }, { id: "p9", text: "She sank while she cooked.", shared: false, from: "phone" }] });
    const path = `/api/m/${m.id}/memories`;
    const added = await (await call(path, { cookie: m.cookie, body: { text: "  She hated   Mondays. " } })).json();
    expect(added.memories.at(-1)).toMatchObject({ text: "She hated Mondays.", shared: false, judges: true, from: "page" });
    await call(`${path}/p9`, { method: "PATCH", cookie: m.cookie, body: { text: "She sang while she cooked." } });
    await call(`${path}/1`, { method: "PATCH", cookie: m.cookie, body: { shared: true } });
    expect(store.get(m.id)!.memories.slice(0, 2)).toEqual([
      { id: "1", text: "SECRET SOUP", shared: true, judges: false, from: "page" },
      { id: "p9", text: "She sang while she cooked.", shared: false, from: "page" },
    ]);
    expect((await call(`${path}/1`, { method: "DELETE", cookie: m.cookie })).status).toBe(200);
    expect(store.get(m.id)!.memories.map((x) => x.text)).toEqual(["She sang while she cooked.", "She hated Mondays."]);
    expect((await call(`${path}/1`, { method: "PATCH", cookie: m.cookie, body: { text: "Back?" } })).status).toBe(404);
    expect((await call(`${path}/p9`, { method: "PATCH", cookie: m.cookie, body: { text: "  " } })).status).toBe(422);
    expect((await call(path, { cookie: m.cookie, body: { text: "" } })).status).toBe(422);
  });
  it("never drops an old memory to make room for a new one", async () => {
    const m = make({ memories: Array.from({ length: 200 }, (_, i) => ({ id: `n${i}`, text: `Memory ${i}`, shared: false, from: "page" })) });
    const full = await call(`/api/m/${m.id}/memories`, { cookie: m.cookie, body: { text: "One more." } });
    expect(full.status).toBe(422);
    expect((await full.json()).error).toContain("200 memories");
    await hook(`/voice/${m.id}/incoming`, { CallSid: "CAfull", From: "+15551230000" });
    await hook(`/voice/${m.id}/key`, { CallSid: "CAfull", Digits: "*" });
    await hook(`/voice/${m.id}/after`, { CallSid: "CAfull" });
    await hook(`/voice/${m.id}/words`, { CallSid: "CAfull", TranscriptionEvent: "transcription-content", Final: "true", SequenceId: "3", TranscriptionData: '{"transcript":"One more."}' });
    expect((await hook(`/voice/${m.id}/told`, { CallSid: "CAfull", Digits: "#" })).text).toContain("full");
    expect(store.get(m.id)!.memories.map((x) => x.text)).toEqual(Array.from({ length: 200 }, (_, i) => `Memory ${i}`));
  });
  it("is closed to everyone without the private link", async () => {
    const m = make();
    for (const p of ["", "/token", "/photos/abc"]) expect((await call(`/api/m/${m.id}${p}`)).status).toBe(403);
    expect((await call(`/api/m/${m.id}/open`, { body: { key: "wrong" } })).status).toBe(403);
    expect((await call(`/api/m/${m.id}/open`, { body: { key: m.key } })).status).toBe(200);
    const other = make();
    expect((await call(`/api/m/${m.id}`, { cookie: `mom_${m.id}=${other.key}` })).status).toBe(403);
  });
  it("shows strangers only what the family made public, and gives them no way to call or change anything", async () => {
    const m = make({ photos: [{ id: "familypic", kind: "real", alt: "x" }] });
    store.writeFile(m.id, "familypic.webp", Buffer.from("x"));
    config.featured = m.id;
    expect((await call(`/api/m/${m.id}/photos/familypic`)).status).toBe(403);
    expect((await call(`/api/m/${m.id}/photos/familypic`, { cookie: m.cookie })).status).toBe(200);
    const t = await (await call(`/api/m/${m.id}`)).text();
    expect(t).toContain("SHARED SONG");
    for (const secret of ["familypic", "SECRET SOUP", "Kiki", "+15551230000", TOKEN, "shh"]) expect(t).not.toContain(secret);
    expect((await call(`/api/m/${m.id}`, { method: "DELETE" })).status).toBe(403);
    expect((await call(`/api/m/${m.id}/memories`, { body: { text: "Not hers." } })).status).toBe(403);
    for (const method of ["PATCH", "DELETE"]) expect((await call(`/api/m/${m.id}/memories/1`, { method, body: { text: "Not hers." } })).status).toBe(403);
    expect(t).not.toContain(link.number);
    for (const p of ["token", "phone/code", "phone/check", "ring"]) expect((await call(`/api/m/${m.id}/${p}`, { body: {} })).status).toBe(403);
    config.featured = "";
  });
  it("gives judges the memories the family allows, and nothing else", async () => {
    const m = make({ memories: [{ id: "1", text: "FOR JUDGES", shared: false, from: "page" }, { id: "2", text: "ONLY FAMILY", shared: false, judges: false, from: "page" }] });
    config.featured = m.id;
    expect((await call(`/api/m/${m.id}/judges`, { method: "POST" })).status).toBe(403);
    const { judgeKey } = (await (await call(`/api/m/${m.id}/judges`, { method: "POST", cookie: m.cookie })).json()) as { judgeKey: string };
    expect((await call(`/api/m/${m.id}/judges/open`, { body: { key: "wrong" } })).status).toBe(403);
    expect((await call(`/api/m/${m.id}/judges/open`, { body: { key: judgeKey } })).status).toBe(200);
    const cookie = `momj_${m.id}=${judgeKey}`;
    const seen = await (await call(`/api/m/${m.id}?as=judge`, { cookie })).text();
    expect(seen).toContain("FOR JUDGES");
    for (const secret of ["ONLY FAMILY", "Kiki", "+15551230000", judgeKey, TOKEN]) expect(seen).not.toContain(secret);
    // Guests see none of it, and a judge can't change anything.
    expect(await (await call(`/api/m/${m.id}`)).text()).not.toContain("FOR JUDGES");
    expect((await call(`/api/m/${m.id}/memories?as=judge`, { cookie, body: { text: "Not hers." } })).status).toBe(403);
    expect((await call(`/api/m/${m.id}/memories/1?as=judge`, { method: "PATCH", cookie, body: { text: "Not hers." } })).status).toBe(403);
    expect((await call(`/api/m/${m.id}?as=judge`, { method: "DELETE", cookie })).status).toBe(403);
    // The page vouches for a judge's browser call: no opening message, and her child's name is never used.
    const { pass } = (await (await call(`/api/m/${m.id}/token?as=judge`, { method: "POST", cookie })).json()) as { pass: string };
    const xml = (await hook(`/voice/${m.id}/incoming`, { CallSid: "CA30", From: "client:visitor", pass })).text;
    expect(xml).not.toContain("<Say");
    await vi.waitFor(() => expect(store.readFile(m.id, "hello.judge.ulaw")).not.toBeNull());
    expect(spokenTexts).toContain("Hi, sweetheart. It's Mom.");
    // A judge's checked phone is known afterwards, as a judge and not as family.
    await call(`/api/m/${m.id}/phone/check?as=judge`, { cookie, body: { phone: "+14155550199", code: "123456" } });
    expect(store.get(m.id)).toMatchObject({ judgePhones: ["+14155550199"], phones: ["+15551230000"] });
    // Any phone becomes a judge's with the code, typed while it rings.
    const { code } = JSON.parse(seen) as { code: string };
    expect(code).toMatch(/^[1-9]{6}$/);
    const relation = (x: string) => store.vault.verify<{ relation: string }>("stream", x.match(/stream\/([^"]+)"/)![1])!.relation;
    const known = (await hook(`/voice/${m.id}/key`, { CallSid: "CA31", From: "+15558880000", Digits: code })).text;
    expect(known).not.toContain("<Say");
    expect(relation(known)).toBe("judge");
    // Closing the link shuts everything at once.
    await call(`/api/m/${m.id}/judges`, { method: "DELETE", cookie: m.cookie });
    expect((await call(`/api/m/${m.id}?as=judge`, { cookie })).status).toBe(403);
    expect(store.get(m.id)!.judgePhones).toEqual([]);
    config.featured = "";
  });
  it("never sends the Twilio token back, even to the family", async () => {
    const m = make();
    const t = await (await call(`/api/m/${m.id}`, { cookie: m.cookie })).text();
    expect(t).toContain("SECRET SOUP");
    expect(t).not.toContain(TOKEN);
    expect(t).not.toContain("shh");
  });
  it("keeps nothing readable on disk", async () => {
    const m = make();
    const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: "pink" } }).withExif({ IFD0: { Artist: "HIDDEN" } }).jpeg().toBuffer();
    const r = await realFetch(`${base}/api/m/${m.id}/photos`, { method: "POST", headers: { cookie: m.cookie, "x-real-ip": "9" }, body: new Uint8Array(png) });
    const { photos } = (await r.json()) as { photos: { id: string }[] };
    const file = Buffer.from(await (await call(`/api/m/${m.id}/photos/${photos[0].id}`, { cookie: m.cookie })).arrayBuffer());
    expect((await sharp(file).metadata()).format).toBe("webp");
    expect(file.includes("HIDDEN")).toBe(false);
    const disk = [readFileSync(join(dir, "mom.db")), readFileSync(join(dir, "mom.db-wal")), ...readdirSync(join(dir, "files", m.id)).map((f) => readFileSync(join(dir, "files", m.id, f)))];
    for (const d of disk) for (const s of ["SECRET SOUP", TOKEN, "+15551230000", m.key]) expect(d.includes(s)).toBe(false);
    // A readable picture would start with these letters. Looked for only there: anywhere else, four letters can appear by chance.
    const saved = readFileSync(join(dir, "files", m.id, `${photos[0].id}.webp`));
    expect(saved.subarray(0, 4).toString("latin1")).not.toBe("RIFF");
    expect(saved.includes(file.subarray(0, 64))).toBe(false);
  });
  it("never loses the voice she has while a new one is tried", async () => {
    const m = make({ goodbye: "Sleep well." });
    // Twenty-two seconds of a humming sound, as a plain WAV file.
    const sound = Buffer.alloc(44 + 8000 * 2 * 22);
    sound.write("RIFF", 0); sound.writeUInt32LE(sound.length - 8, 4); sound.write("WAVEfmt ", 8); sound.writeUInt32LE(16, 16); sound.writeUInt16LE(1, 20); sound.writeUInt16LE(1, 22);
    sound.writeUInt32LE(8000, 24); sound.writeUInt32LE(16000, 28); sound.writeUInt16LE(2, 32); sound.writeUInt16LE(16, 34); sound.write("data", 36); sound.writeUInt32LE(sound.length - 44, 40);
    for (let i = 0; i < 8000 * 22; i++) sound.writeInt16LE(Math.round(Math.sin(i / 6) * 8000), 44 + i * 2);
    const upload = async () => (await realFetch(`${base}/api/m/${m.id}/voice`, { method: "POST", headers: { cookie: m.cookie, "x-real-ip": "7" }, body: sound })).json();
    const deleted = () => outside.filter((c) => c.method === "DELETE").map((c) => c.url.split("/").at(-1));

    expect(await upload()).toMatchObject({ hasVoice: true, spareVoice: "new" });
    const first = store.get(m.id)!.spare!.voiceId;
    expect(store.get(m.id)!.voiceId).toBe("voice-1");
    expect(deleted()).toEqual([]);
    // The family hears both, each with its own voice and her own goodbye.
    expect((await call(`/api/m/${m.id}/voice/hello?copy=spare`, { cookie: m.cookie })).status).toBe(200);
    expect(outside.at(-1)!.url).toContain(first);
    expect((await call(`/api/m/${m.id}/voice/hello`, { cookie: m.cookie })).status).toBe(200);
    expect(outside.at(-1)!.url).toContain("voice-1");

    // A better try replaces only the copy that is waiting.
    await upload();
    const second = store.get(m.id)!.spare!.voiceId;
    expect(deleted()).toEqual([first]);
    expect(store.get(m.id)!.voiceId).toBe("voice-1");

    // Using it keeps the voice from before, so the choice can be undone.
    expect(await (await call(`/api/m/${m.id}/voice/swap`, { method: "POST", cookie: m.cookie })).json()).toMatchObject({ spareVoice: "before" });
    expect(store.get(m.id)).toMatchObject({ voiceId: second, spare: { voiceId: "voice-1", is: "before" } });
    await call(`/api/m/${m.id}/voice/swap`, { method: "POST", cookie: m.cookie });
    expect(store.get(m.id)).toMatchObject({ voiceId: "voice-1", spare: { voiceId: second } });
    expect(deleted()).toEqual([first]);

    twilioRefuses = "/voices/";
    expect((await call(`/api/m/${m.id}/voice/spare`, { method: "DELETE", cookie: m.cookie })).status).toBe(502);
    expect(store.get(m.id)!.spare).not.toBeNull();
    twilioRefuses = "";
    expect(await (await call(`/api/m/${m.id}/voice/spare`, { method: "DELETE", cookie: m.cookie })).json()).toMatchObject({ hasVoice: true, spareVoice: null });
    expect(store.get(m.id)!.voiceId).toBe("voice-1");
    for (const [path, method] of [["swap", "POST"], ["spare", "DELETE"]]) {
      expect((await call(`/api/m/${m.id}/voice/${path}`, { method, cookie: m.cookie })).status).toBe(404);
      expect((await call(`/api/m/${m.id}/voice/${path}`, { method })).status).toBe(403);
    }
  });
  it("refuses files that aren't photos or sound", async () => {
    const m = make();
    const send = (p: string) => realFetch(`${base}/api/m/${m.id}/${p}`, { method: "POST", headers: { cookie: m.cookie, "x-real-ip": "8" }, body: "#EXTM3U\nhttp://169.254.169.254/" });
    expect((await send("photos")).status).toBe(422);
    expect((await send("voice")).status).toBe(422);
  });
});

describe("a family's own Twilio", () => {
  it("refuses a number another family already uses", async () => {
    const m = make({ twilio: null });
    const r = await call(`/api/m/${m.id}/twilio`, { method: "PUT", cookie: m.cookie, body: { sid: SID, token: TOKEN, number: "+15550001111" } });
    // Another test family already uses this number, so it is refused and nothing changes.
    expect(r.status).toBe(409);
    expect(outside.some((c) => c.method === "POST")).toBe(false);
  });
  it("undoes every step when one fails, and remembers what the number did before", async () => {
    const s2 = new Store(":memory:", new Vault("test-secret-test-secret-test-secret-1234"));
    const a2 = createApp({ store: s2, brain: { reply: async () => ({ tool: null, refused: false }) } });
    const { Api } = await import("../server/api");
    const api = new Api(s2, a2.line);
    const m = s2.create({ calledHer: "Mom" });
    twilioRefuses = "IncomingPhoneNumbers/PN1";
    await expect(api.connect(s2.get(m.id)!, { sid: SID, token: TOKEN }, "+15550001111")).rejects.toThrow("Twilio didn't accept");
    expect(outside.filter((c) => c.method === "DELETE").map((c) => c.url.split("/").at(-2))).toEqual(["Applications", "Keys", "Services"]);
    expect(s2.get(m.id)!.twilio).toBeNull();
    twilioRefuses = "";
    outside = [];
    await api.connect(s2.get(m.id)!, { sid: SID, token: TOKEN }, "+15550001111");
    expect(s2.get(m.id)!.twilio!.before.voiceUrl).toBe("https://old.example/voice");
    expect(outside.find((c) => c.url.includes("PN1"))!.body).toContain(encodeURIComponent(`/voice/${m.id}/incoming`));
    a2.close();
  });
  it("deletes the voice, the photos and the setup together", async () => {
    const m = make({ spare: { voiceId: "voice-0", is: "before" } });
    store.writeFile(m.id, "x.webp", Buffer.from("x"));
    expect((await call(`/api/m/${m.id}`, { method: "DELETE", cookie: m.cookie })).status).toBe(200);
    expect(outside.some((c) => c.method === "DELETE" && c.url.endsWith("/voices/voice-0"))).toBe(true);
    expect(outside.some((c) => c.method === "DELETE" && c.url.endsWith("/voices/voice-1"))).toBe(true);
    expect(outside.find((c) => c.url.includes("PN1"))!.body).toContain("old.example");
    expect(store.get(m.id)).toBeNull();
    expect(readdirSync(join(dir, "files"))).not.toContain(m.id);
  });
  it("keeps everything if the voice can't be deleted, and says so", async () => {
    const m = make();
    twilioRefuses = "/voices/";
    expect((await call(`/api/m/${m.id}`, { method: "DELETE", cookie: m.cookie })).status).toBe(502);
    expect(store.get(m.id)).not.toBeNull();
  });
});

describe("Mom calls you", () => {
  it("rings only a phone whose owner typed the code", async () => {
    const m = make({ judgeKey: "k2" });
    config.featured = m.id;
    const cookie = `momj_${m.id}=k2`;
    expect((await call(`/api/m/${m.id}/ring?as=judge`, { cookie, body: { pass: "x.y" } })).status).toBe(403);
    expect((await call(`/api/m/${m.id}/phone/code?as=judge`, { cookie, body: { phone: "+442079460000" } })).status).toBe(422);
    expect((await call(`/api/m/${m.id}/phone/code?as=judge`, { cookie, body: { phone: "+18095550123" } })).status).toBe(422);
    expect((await call(`/api/m/${m.id}/phone/code`, { cookie: m.cookie, body: { phone: "+18095550123" } })).status).toBe(200);
    expect((await call(`/api/m/${m.id}/phone/code?as=judge`, { cookie, body: { phone: "+1 (415) 555-0123" } })).status).toBe(200);
    expect((await call(`/api/m/${m.id}/phone/check?as=judge`, { cookie, body: { phone: "+14155550123", code: "000000" } })).status).toBe(422);
    const { pass } = (await (await call(`/api/m/${m.id}/phone/check?as=judge`, { cookie, body: { phone: "+14155550123", code: "123456" } })).json()) as { pass: string };
    // A judge who checks a phone never becomes family.
    expect(store.get(m.id)!.phones).not.toContain("+14155550123");
    expect((await call(`/api/m/${m.id}/ring?as=judge`, { cookie, body: { pass } })).status).toBe(200);
    const ring = outside.find((c) => c.url.endsWith("/Calls.json"))!;
    expect(ring.body).toContain("To=%2B14155550123");
    expect(ring.body).toContain("MachineDetection=Enable");
    const other = make();
    expect((await call(`/api/m/${other.id}/ring`, { cookie: other.cookie, body: { pass } })).status).toBe(403);
    config.featured = "";
  });
  it("rings on time, repeats weekly, and skips calls it slept through", async () => {
    const m = make();
    const at = Date.now() + 100_000;
    store.plan(m.id, "+15551230000", at, true);
    await app.planned(at - 1);
    expect(outside).toHaveLength(0);
    await app.planned(at + 1000);
    expect(outside.filter((c) => c.url.endsWith("/Calls.json"))).toHaveLength(1);
    expect(store.planned(m.id, "+15551230000")!.at).toBe(at + 604_800_000);
    outside = [];
    await app.planned(at + 604_800_000 + 3_600_000);
    expect(outside).toHaveLength(0);
  });
});
