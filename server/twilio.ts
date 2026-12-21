import { createHmac, randomUUID } from "node:crypto";
import { same } from "./crypto";

export interface Creds {
  sid: string;
  token: string;
}
export class TwilioError extends Error {
  constructor(message: string, readonly code: number, readonly status: number) {
    super(message);
  }
}

type Fields = Record<string, string | string[] | undefined>;
async function api<T>(c: Creds, method: "GET" | "POST" | "DELETE", url: string, fields?: Fields): Promise<T> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields ?? {})) for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined) body.append(k, x);
  const res = await fetch(url, {
    method,
    headers: { authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}` },
    body: method === "POST" ? body : undefined,
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new TwilioError(String(json.message ?? `Twilio answered ${res.status}`), Number(json.code ?? 0), res.status);
  return json as T;
}
const core = (c: Creds, path: string) => `https://api.twilio.com/2010-04-01/Accounts/${c.sid}${path}`;

export interface NumberInfo {
  sid: string;
  number: string;
  name: string;
  /** Where its calls go today, so nobody disconnects something by surprise. */
  inUse: boolean;
  before: { voiceUrl: string; voiceMethod: string; voiceApplicationSid: string };
}
interface RawNumber {
  sid: string; phone_number: string; friendly_name: string; voice_url: string | null; voice_method: string | null;
  voice_application_sid: string | null; capabilities: { voice?: boolean };
}
export async function listNumbers(c: Creds): Promise<NumberInfo[]> {
  const r = await api<{ incoming_phone_numbers: RawNumber[] }>(c, "GET", core(c, "/IncomingPhoneNumbers.json?PageSize=50"));
  return r.incoming_phone_numbers.filter((n) => n.capabilities?.voice !== false).map((n) => ({
    sid: n.sid, number: n.phone_number, name: n.friendly_name,
    inUse: Boolean(n.voice_application_sid || (n.voice_url && !/demo\.twilio\.com/.test(n.voice_url))),
    before: { voiceUrl: n.voice_url ?? "", voiceMethod: n.voice_method ?? "POST", voiceApplicationSid: n.voice_application_sid ?? "" },
  }));
}
export const pointNumber = (c: Creds, numberSid: string, v: NumberInfo["before"]) =>
  api(c, "POST", core(c, `/IncomingPhoneNumbers/${numberSid}.json`), { VoiceUrl: v.voiceUrl, VoiceMethod: v.voiceMethod, VoiceApplicationSid: v.voiceApplicationSid });

export const createApp = (c: Creds, voiceUrl: string) => api<{ sid: string }>(c, "POST", core(c, "/Applications.json"), { FriendlyName: "I miss you Mom", VoiceUrl: voiceUrl, VoiceMethod: "POST" });
export const createKey = (c: Creds) => api<{ sid: string; secret: string }>(c, "POST", core(c, "/Keys.json"), { FriendlyName: "I miss you Mom (browser calls)" });
export const createVerify = (c: Creds) => api<{ sid: string }>(c, "POST", "https://verify.twilio.com/v2/Services", { FriendlyName: "I miss you Mom", CodeLength: "6" });
export const removeResource = (c: Creds, kind: "Applications" | "Keys", sid: string) => api(c, "DELETE", core(c, `/${kind}/${sid}.json`));
export const removeVerify = (c: Creds, sid: string) => api(c, "DELETE", `https://verify.twilio.com/v2/Services/${sid}`);

export const sendCode = (c: Creds, service: string, phone: string, channel: "sms" | "call") =>
  api(c, "POST", `https://verify.twilio.com/v2/Services/${service}/Verifications`, { To: phone, Channel: channel });
export const checkCode = async (c: Creds, service: string, phone: string, code: string) =>
  (await api<{ status: string }>(c, "POST", `https://verify.twilio.com/v2/Services/${service}/VerificationCheck`, { To: phone, Code: code })).status === "approved";

/** She never talks to an answering machine: Twilio tells us who picked up before a word is said. */
export const placeCall = (c: Creds, o: { from: string; to: string; url: string }) =>
  api<{ sid: string }>(c, "POST", core(c, "/Calls.json"), { From: o.from, To: o.to, Url: o.url, Method: "POST", MachineDetection: "Enable", MachineDetectionTimeout: "8", Timeout: "25" });

/** Checks that a webhook really comes from Twilio, signed with that account's own token. */
export function fromTwilio(url: string, params: Record<string, string>, signature: string, token: string) {
  if (!token || !signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return same(createHmac("sha1", token).update(data).digest("base64"), signature);
}

/** A short-lived pass that lets a web page place one kind of call: to her. */
export function browserToken(t: { sid: string; apiKey: string; apiSecret: string; appSid: string }) {
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = enc({ typ: "JWT", alg: "HS256", cty: "twilio-fpa;v=1" });
  const body = enc({
    jti: `${t.apiKey}-${randomUUID()}`, iss: t.apiKey, sub: t.sid, iat: now, exp: now + 300,
    grants: { identity: "visitor", voice: { outgoing: { application_sid: t.appSid } } },
  });
  return `${head}.${body}.${createHmac("sha256", t.apiSecret).update(`${head}.${body}`).digest("base64url")}`;
}

export const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
export const twiml = (...parts: string[]) => `<?xml version="1.0" encoding="UTF-8"?><Response>${parts.join("")}</Response>`;
/** A plain, neutral voice for anything that must not come from her. */
export const say = (text: string) => `<Say voice="Polly.Joanna-Neural">${xml(text)}</Say>`;
export const hangup = "<Hangup/>";
