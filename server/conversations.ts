/**
 * Twilio's Conversations suite, used so she remembers what each caller told her:
 * Conversation Orchestrator holds the caller's side of a call, Conversation Intelligence picks the facts with our own
 * language operator, and Conversation Memory keeps them on the caller's profile and recalls them on the next call.
 * Nothing is captured by Twilio on its own: we send only what the caller said, and only when the family allows it.
 */
import type { Creds } from "./twilio";
import { TwilioError } from "./twilio";
import { FACTS_SCHEMA, PICK_FACTS } from "./voice/remember";

export interface MemorySetup {
  storeId: string;
  configurationId: string;
  operatorId: string;
  intelligenceId: string;
  ruleId: string;
}

const MEMORY = "https://memory.twilio.com/v1";
const CONVERSATIONS = "https://conversations.twilio.com/v2";
const INTELLIGENCE = "https://intelligence.twilio.com/v3";
/** Twilio's "Predictive and Generative AI/ML Features Addendum" isn't accepted on the account yet. */
export const TERMS_NOT_ACCEPTED = 20003;

async function call<T>(c: Creds, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new TwilioError(String(json.message ?? `Twilio answered ${res.status}`), Number(json.code ?? 0), res.status);
  return json as T;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(get: () => Promise<T | undefined>, ms = 30_000, step = 1500): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(step)) {
    const v = await get();
    if (v) return v;
  }
  throw new Error("Twilio took too long to set this up. Please try again.");
}

/** Creates, once, everything her memory needs in the family's own Twilio account. */
export async function setupMemory(c: Creds, id: string, receivedUrl: string): Promise<MemorySetup> {
  const name = `mom-${id}`.slice(0, 32);
  // The store is made in the background, and the list only gives ids: each one is opened to find ours by its name.
  // A store left from an earlier try is used again, so no second one is made.
  const findStore = async () => {
    const list = (await call<{ stores?: (string | { id: string })[] }>(c, "GET", `${MEMORY}/ControlPlane/Stores?pageSize=50`)).stores ?? [];
    for (const x of list) {
      const store = await call<{ id: string; displayName: string; status: string }>(c, "GET", `${MEMORY}/ControlPlane/Stores/${typeof x === "string" ? x : x.id}`);
      if (store.displayName === name && store.status === "ACTIVE") return store.id;
    }
  };
  let storeId = await findStore();
  if (!storeId) {
    await call(c, "POST", `${MEMORY}/ControlPlane/Stores`, { displayName: name, description: "What callers told her, kept only when the family allows it." });
    storeId = await until(findStore, 90_000, 3000);
  }
  // Each part is used again if an earlier try already made it, so a retry never leaves copies behind.
  // Twilio allows only letters, digits, spaces, "-" and "_" in these names.
  const operatorName = `Everyday facts ${name}`;
  const operators = (await call<{ items?: { id: string; displayName: string }[] }>(c, "GET", `${INTELLIGENCE}/ControlPlane/Operators?pageSize=100`)).items ?? [];
  const operator =
    operators.find((o) => o.displayName === operatorName) ??
    (await call<{ id: string }>(c, "POST", `${INTELLIGENCE}/ControlPlane/Operators`, {
      displayName: operatorName, description: "Picks safe, everyday facts from the caller's side of a call.",
      prompt: PICK_FACTS, outputFormat: "JSON", outputSchema: FACTS_SCHEMA,
    }));
  const intelligences = (await call<{ items?: { id: string; displayName: string; rules?: { id: string }[] }[] }>(c, "GET", `${INTELLIGENCE}/ControlPlane/Configurations?pageSize=100`)).items ?? [];
  const intelligence =
    intelligences.find((x) => x.displayName === name && x.rules?.length) ??
    (await call<{ id: string; rules: { id: string }[] }>(c, "POST", `${INTELLIGENCE}/ControlPlane/Configurations`, {
      displayName: name, description: "Runs once, when the call is over.",
      // Twilio needs somewhere to say it is done. The app reads the facts itself, so that address only says "received".
      rules: [{ operators: [{ id: operator.id }], triggers: [{ on: "CONVERSATION_END" }], actions: [{ type: "WEBHOOK", method: "POST", url: receivedUrl }] }],
    }));
  const findConfiguration = async () => {
    const list = (await call<{ configurations?: (string | { id: string; displayName?: string })[] }>(c, "GET", `${CONVERSATIONS}/ControlPlane/Configurations?pageSize=50`)).configurations ?? [];
    for (const x of list) {
      const one = typeof x === "string" || !x.displayName ? await call<{ id: string; displayName: string }>(c, "GET", `${CONVERSATIONS}/ControlPlane/Configurations/${typeof x === "string" ? x : x.id}`) : x;
      if (one.displayName === name) return one.id;
    }
  };
  let configurationId = await findConfiguration();
  if (!configurationId) {
    const made = await call<{ related?: { configurationId?: string } }>(c, "POST", `${CONVERSATIONS}/ControlPlane/Configurations`, {
      displayName: name, description: "The caller's side of a call, sent by the app after the call.",
      conversationGroupingType: "GROUP_BY_PARTICIPANT_ADDRESSES_AND_CHANNEL_TYPE", memoryStoreId: storeId,
      memoryExtractionEnabled: false, intelligenceConfigurationIds: [intelligence.id],
    });
    configurationId = made.related?.configurationId ?? (await until(findConfiguration, 60_000, 3000));
  }
  if (!configurationId) throw new Error("Twilio didn't return the conversation configuration.");
  // It is ready once Twilio can open it.
  await until(() => call<{ id?: string }>(c, "GET", `${CONVERSATIONS}/ControlPlane/Configurations/${configurationId}`).then((x) => x?.id ?? configurationId, () => undefined), 60_000, 3000);
  const ruleId = intelligence.rules?.[0]?.id;
  if (!ruleId) throw new Error("Twilio didn't return the intelligence rule.");
  return { storeId, configurationId, operatorId: operator.id, intelligenceId: intelligence.id, ruleId };
}

/** Removes everything setupMemory made, including every profile and what it holds. */
export async function removeMemory(c: Creds, s: MemorySetup) {
  const quiet = (p: Promise<unknown>) => p.catch((e) => (e instanceof TwilioError && e.status === 404 ? null : Promise.reject(e)));
  await quiet(call(c, "DELETE", `${CONVERSATIONS}/ControlPlane/Configurations/${s.configurationId}`));
  await quiet(call(c, "DELETE", `${INTELLIGENCE}/ControlPlane/Configurations/${s.intelligenceId}`));
  await quiet(call(c, "DELETE", `${INTELLIGENCE}/ControlPlane/Operators/${s.operatorId}`));
  await quiet(call(c, "DELETE", `${MEMORY}/ControlPlane/Stores/${s.storeId}`));
}

/** The caller's profile, found or made from their phone number. */
export async function profileFor(c: Creds, s: MemorySetup, phone: string, make: boolean): Promise<string | null> {
  const found = await call<{ profiles?: string[] }>(c, "POST", `${MEMORY}/Stores/${s.storeId}/Profiles/Lookup`, { idType: "phone", value: phone }).catch((e) =>
    e instanceof TwilioError && e.status === 404 ? { profiles: [] } : Promise.reject(e),
  );
  if (found.profiles?.[0] || !make) return found.profiles?.[0] ?? null;
  return (await call<{ id: string }>(c, "POST", `${MEMORY}/Stores/${s.storeId}/Profiles`, { traits: { Contact: { phone } } })).id;
}

export interface Remembered {
  id: string;
  content: string;
  occurredAt: string;
}
/** What she remembers about this caller, newest first. */
export async function recall(c: Creds, s: MemorySetup, profileId: string, limit = 10): Promise<Remembered[]> {
  const r = await call<{ observations?: Remembered[] }>(c, "POST", `${MEMORY}/Stores/${s.storeId}/Profiles/${profileId}/Recall`, { observationsLimit: limit, summariesLimit: 0 });
  return (r.observations ?? []).map((o) => ({ id: o.id, content: o.content, occurredAt: o.occurredAt }));
}
export const forgetOne = (c: Creds, s: MemorySetup, profileId: string, observationId: string) =>
  call(c, "DELETE", `${MEMORY}/Stores/${s.storeId}/Profiles/${profileId}/Observations/${observationId}`);
export const forgetProfile = (c: Creds, s: MemorySetup, profileId: string) => call(c, "DELETE", `${MEMORY}/Stores/${s.storeId}/Profiles/${profileId}`);

/**
 * After a call: the caller's lines go to Orchestrator, Intelligence runs our operator on them, and the facts it picks come back.
 * Nothing is written to Memory here: the app checks the facts first.
 */
export async function pickFacts(c: Creds, s: MemorySetup, o: { caller: string; her: string; lines: string[] }): Promise<{ conversationId: string; facts: unknown }> {
  type Person = { id: string; type: string };
  const open = () =>
    call<{ id: string; participants?: Person[] }>(c, "POST", `${CONVERSATIONS}/Conversations`, {
      configurationId: s.configurationId,
      participants: [
        { type: "CUSTOMER", addresses: [{ channel: "VOICE", address: o.caller }] },
        { type: "AI_AGENT", addresses: [{ channel: "VOICE", address: o.her }] },
      ],
    });
  const close = (id: string) => call(c, "PATCH", `${CONVERSATIONS}/Conversations/${id}`, { status: "CLOSED" });
  let conv: Awaited<ReturnType<typeof open>>;
  try {
    conv = await open();
  } catch (e) {
    // Twilio keeps one open conversation per caller. One left open by an earlier failure would block every later call,
    // so it is closed and the new one made again.
    const stuck = e instanceof TwilioError && /Address mapping already exists/i.test(e.message) ? e.message.match(/conv_conversation_\w+/)?.[0] : undefined;
    if (!stuck) throw e;
    await close(stuck);
    await forgetConversation(c, stuck).catch(() => null);
    conv = await open();
  }
  try {
    // Each line names who said it, by the participant ids Twilio gave the conversation.
    const people = conv.participants ?? (await call<{ participants?: Person[] }>(c, "GET", `${CONVERSATIONS}/Conversations/${conv.id}/Participants`)).participants ?? [];
    const caller = people.find((x) => x.type === "CUSTOMER")?.id;
    const her = people.find((x) => x.type === "AI_AGENT")?.id;
    if (!caller || !her) throw new Error("Twilio didn't return the call's participants.");
    for (const text of o.lines)
      await call(c, "POST", `${CONVERSATIONS}/Conversations/${conv.id}/Communications`, {
        author: { address: o.caller, channel: "VOICE", participantId: caller },
        recipients: [{ address: o.her, channel: "VOICE", participantId: her }],
        content: { type: "TEXT", text },
      });
  } catch (e) {
    await close(conv.id).catch(() => null);
    await forgetConversation(c, conv.id).catch(() => null);
    throw e;
  }
  await close(conv.id);
  try {
    // The rule runs when the conversation ends. Asking for it once more makes sure it runs for one made by the app.
    await call(c, "POST", `${INTELLIGENCE}/RuleExecutions`, { intelligenceConfigurationId: s.intelligenceId, ruleId: s.ruleId, conversationId: conv.id }).catch(() => null);
    const result = await until(async () => {
      const r = await call<{ items?: { operator?: { id: string }; result?: unknown }[] }>(c, "GET", `${INTELLIGENCE}/OperatorResults?conversationId=${encodeURIComponent(conv.id)}`);
      return r.items?.find((x) => x.operator?.id === s.operatorId);
    }, 90_000, 3000);
    const facts = (result.result as { facts?: unknown } | undefined)?.facts;
    return { conversationId: conv.id, facts };
  } finally {
    // The caller's words are not kept anywhere, not even in the family's Twilio account: only the checked news is.
    await forgetConversation(c, conv.id).catch(() => null);
  }
}

/** Deletes a conversation and the caller's words in it. */
export const forgetConversation = (c: Creds, id: string) => call(c, "DELETE", `${CONVERSATIONS}/Conversations/${id}`);

/** Keeps checked facts on the caller's profile. */
export async function keep(c: Creds, s: MemorySetup, profileId: string, facts: string[], conversationId: string) {
  if (!facts.length) return;
  const at = new Date().toISOString();
  await call(c, "POST", `${MEMORY}/Stores/${s.storeId}/Profiles/${profileId}/Observations`, {
    observations: facts.map((content) => ({ content, occurredAt: at, source: "i-miss-you-mom", conversationIds: [conversationId] })),
  });
}
