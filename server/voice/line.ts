import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import { config } from "../config";
import { speak as elevenSpeak } from "../eleven";
import type { Vault } from "../crypto";
import { form, sendXml, type Req, type Res } from "../http";
import { live } from "../live";
import { MEMORY_LENGTH, MOST_MEMORIES, type Memorial, type Outcome, type PlannedCall, type Store } from "../store";
import { fromTwilio, hangup, placeCall, say, twiml, xml, type Creds } from "../twilio";
import type { Brain, Turn } from "./brain";
import { MomCall } from "./call";
import { Remembering } from "./remembering";
import { about, DISCLOSURE_OUT, opening, type Relation } from "./persona";

interface Ticket {
  memorial: string;
  caller: string | null;
  relation: Relation;
  room: string | null;
  back?: boolean;
}
interface Line {
  call: MomCall | null;
  ticket: Ticket;
  outcome: Outcome | null;
  history: Turn[];
  /** Words of a new memory being told by phone. */
  memory: string[] | null;
  lastSequence: number;
  touched: number;
  /** The caller's phone, kept only while the call lasts, so she can remember what they told her. */
  phone: string | null;
  /** Danger came up on this line: nothing from it is ever remembered. */
  helped: boolean;
  /** What this caller told her on earlier calls. */
  known: string[];
}
/** The lifeline's ten-digit number, which reaches the same counselors as 988. */
const LIFELINE = "+18002738255";
const ROOM = /^[a-f0-9]{32}$/;

/** The Twilio account that carries this memorial's calls. */
export const credsOf = (m: Memorial): (Creds & { number: string }) | null => m.twilio;
const relationOf = (m: Memorial, phone: string): Relation | null => (m.phones.includes(phone) ? "child" : m.judgePhones.includes(phone) ? "judge" : null);
/** Six keys that let a judge call from any phone. They change with the judges' link, and never contain 0, which means help. */
export const judgeCode = (vault: Vault, m: Memorial) =>
  m.judgeKey ? [...Buffer.from(vault.code(`judge-code:${m.id}`, m.judgeKey), "hex").subarray(0, 6)].map((b) => 1 + (b % 9)).join("") : "";
export const maySpeak = (m: Memorial) => Boolean(m.voiceId && credsOf(m));

/** Everything Twilio asks or tells us about a phone call. */
export class PhoneLine {
  private lines = new Map<string, Line>();
  private used = new Set<string>();
  private wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  private sweep = setInterval(() => {
    for (const [sid, l] of this.lines) if (!l.call && Date.now() - l.touched > 900_000) this.lines.delete(sid);
  }, 60_000).unref();

  readonly memory: Remembering;
  constructor(private store: Store, private brain: Brain, private speak: typeof elevenSpeak = elevenSpeak) {
    this.memory = new Remembering(store, credsOf);
  }

  /** First words being made ahead of time, by voice and text. */
  private ready = new Map<string, Promise<Buffer | null>>();
  /**
   * A voice that hasn't spoken for a while needs seconds to wake up. Her hello is made once and kept,
   * encrypted, so she answers at once, and each new call wakes the voice before her second sentence.
   */
  private prepare(m: Memorial, relation: Relation) {
    const voice = m.voiceId!;
    const text = opening(m, relation);
    const key = `${voice}:${text}`;
    if (this.ready.has(key)) return;
    const name = `hello.${relation}.ulaw`;
    const mark = Buffer.from(this.store.vault.code("hello", key));
    const kept = this.store.readFile(m.id, name);
    const make = async (words: string) => {
      const parts: Buffer[] = [];
      for await (const c of this.speak(voice, words, AbortSignal.timeout(15_000))) parts.push(c);
      return Buffer.concat(parts);
    };
    if (kept?.subarray(0, mark.length).equals(mark)) {
      this.ready.set(key, Promise.resolve(kept.subarray(mark.length)));
      void make("Hi.").catch(() => {});
    } else
      this.ready.set(key, make(text).then((b) => (this.store.writeFile(m.id, name, Buffer.concat([mark, b])), b)).catch(() => null));
    setTimeout(() => this.ready.delete(key), 60_000).unref();
  }
  private async *say(voice: string, text: string, signal: AbortSignal, before: string) {
    const made = await this.ready.get(`${voice}:${text}`);
    if (made?.length) yield made;
    else yield* this.speak(voice, text, signal, before);
  }

  get active() {
    return [...this.lines.values()].filter((l) => l.call).length;
  }

  private url = (m: string, path: string) => `${config.publicUrl}/voice/${m}/${path}`;

  /** Returns true when the request was for the phone line. */
  async handle(req: Req, res: Res, pathname: string) {
    // Twilio Intelligence saying a call's facts are ready. The app fetches them itself, so nothing here is read or trusted.
    if (req.method === "POST" && /^\/voice\/\w+\/received$/.test(pathname)) return res.writeHead(204).end(), true;
    const [, id, what] = pathname.match(/^\/voice\/(\w+)\/(incoming|outgoing|key|words|after|help|told)$/) ?? [];
    if (!id || req.method !== "POST") return false;
    const p = await form(req);
    const m = this.store.get(id);
    const creds = m && credsOf(m);
    if (!m || !creds || !fromTwilio(`${config.publicUrl}${req.url}`, p, String(req.headers["x-twilio-signature"] ?? ""), creds.token)) {
      res.writeHead(403).end();
      return true;
    }
    const line = this.lines.get(p.CallSid ?? "");
    if (line) line.touched = Date.now();

    if (what === "words") {
      this.words(line, p);
      res.writeHead(204).end();
    } else if (what === "incoming") sendXml(res, this.incoming(m, p));
    else if (what === "outgoing") sendXml(res, this.outgoing(m, p));
    else if (what === "key") sendXml(res, this.pressed(m, line, p));
    else if (what === "after") sendXml(res, this.after(m, line));
    else if (what === "help") sendXml(res, this.help(m, line, p, Number(new URL(req.url!, "http://x").searchParams.get("n") ?? 0)));
    else sendXml(res, this.told(m, line));
    return true;
  }

  private incoming(m: Memorial, p: Record<string, string>) {
    const from = p.From ?? "";
    const browser = from.startsWith("client:");
    const room = browser && ROOM.test(p.room ?? "") ? p.room : null;
    const visitor = browser ? (ROOM.test(p.visitor ?? "") ? `web:${p.visitor}` : null) : /^\+\d{8,}$/.test(from) ? from : null;
    // A browser is only her child's when the private page itself vouched for it.
    const pass = browser && p.pass ? this.store.vault.verify<{ m: string; as: Relation }>("caller", p.pass) : null;
    const relation = browser ? (pass?.m === m.id ? pass.as : null) : relationOf(m, from);
    if (!relation) return browser ? twiml(hangup) : this.door(m);
    return this.open(m, p.CallSid, { memorial: m.id, caller: visitor && this.store.callerCode(m.id, visitor), relation, room }, null, browser ? null : from);
  }

  private outgoing(m: Memorial, p: Record<string, string>) {
    // Her voice is never left on an answering machine.
    if (/^(machine|fax)/.test(p.AnsweredBy ?? "")) {
      this.store.logCall(m.id, null, Date.now(), "machine");
      return twiml(hangup);
    }
    const to = p.To ?? "";
    const relation = relationOf(m, to);
    // Her page may have been closed to this phone since the call was planned.
    if (!relation) return twiml(hangup);
    return this.open(m, p.CallSid, { memorial: m.id, caller: this.store.callerCode(m.id, to), relation, room: null }, DISCLOSURE_OUT, to);
  }

  /**
   * For a phone she doesn't know. It keeps ringing for a moment, so a judge's button can type the code
   * unnoticed and she simply answers. Anyone else is told kindly that this line is private.
   */
  private door(m: Memorial) {
    return twiml(
      `<Gather input="dtmf" numDigits="6" finishOnKey="" timeout="6" action="${xml(this.url(m.id, "key"))}"><Play>${xml(`${config.publicUrl}/ring.wav`)}</Play>${say("This is a private family line. If you have a code, type it now.")}</Gather>`,
      say("To call from this phone, add its number on the family's page first. Goodbye."),
      hangup,
    );
  }
  private open(m: Memorial, sid: string, t: Ticket, before: string | null, phone: string | null = null) {
    if (!m.voiceId) return twiml(say("This line isn't ready yet. Please try again later."), hangup);
    if (this.active >= config.maxConcurrent) return twiml(say("The line is busy right now. Please try again in a few minutes."), hangup);
    if (this.store.minutesToday() >= config.maxTotalMinutes) return twiml(say("This line is resting for today. Please call again tomorrow."), hangup);
    if (t.caller && this.store.minutesToday(t.caller) >= config.maxCallerMinutes)
      return twiml(say("You've talked for a while today, and that is enough for one day. The line opens again tomorrow. If today is hard, please call someone who loves you."), hangup);
    const line: Line = { call: null, ticket: t, outcome: null, history: [], memory: null, lastSequence: -1, touched: Date.now(), phone, helped: false, known: [] };
    this.lines.set(sid, line);
    // Asked while the phone rings, so it is there before her first answer.
    if (phone && this.memory.ready(m)) void this.memory.before(m, phone).then((k) => void (line.known = k)).catch((e) => console.error("[remember] recall", e instanceof Error ? e.message.slice(0, 160) : "failed"));
    this.prepare(m, t.relation);
    return twiml(
      before ? `<Gather input="dtmf" numDigits="1" finishOnKey="" timeout="1" action="${xml(this.url(m.id, "key"))}">${say(before)}</Gather>` : "",
      this.listen(m),
      this.connect(m, t),
    );
  }
  private listen(m: Memorial) {
    const hints = [m.calledHer, m.calledYou, m.herName].filter(Boolean).join(",");
    return (
      `<Start><Transcription statusCallbackUrl="${xml(this.url(m.id, "words"))}" track="inbound_track" partialResults="true" transcriptionEngine="deepgram" speechModel="nova-3" languageCode="en-US" enableAutomaticPunctuation="true"${hints ? ` hints="${xml(hints)}"` : ""}/></Start>`
    );
  }
  /** Keys typed before she answers: a judge's code, or a choice during the message of a call we placed. */
  private pressed(m: Memorial, line: Line | undefined, p: Record<string, string>) {
    if (p.Digits?.includes("0")) return this.askAboutHelp(m, 0);
    if (!line) {
      const code = judgeCode(this.store.vault, m);
      if (!code || p.Digits !== code) return twiml(say("That code isn't right. Please check it and call again. Goodbye."), hangup);
      return this.open(m, p.CallSid, { memorial: m.id, caller: /^\+\d{8,}$/.test(p.From ?? "") ? this.store.callerCode(m.id, p.From) : null, relation: "judge", room: null }, null, /^\+\d{8,}$/.test(p.From ?? "") ? p.From : null);
    }
    if (p.Digits === "9" && p.Direction?.startsWith("outbound")) {
      this.store.unplan(m.id, p.To ?? "");
      return twiml(say("You won't get these calls anymore. Take good care of yourself. Goodbye."), hangup);
    }
    if (p.Digits === "*" && line.ticket.relation === "child") {
      line.outcome = "memory";
      return twiml(this.listen(m), `<Redirect method="POST">${xml(this.url(m.id, "after"))}</Redirect>`);
    }
    return twiml(this.listen(m), this.connect(m, line.ticket));
  }
  private connect(m: Memorial, t: Ticket) {
    const ticket = this.store.vault.sign("stream", t, 120_000);
    return `<Connect><Stream url="${xml(`${config.publicUrl.replace(/^http/, "ws")}/voice/stream/${ticket}`)}"/></Connect><Redirect method="POST">${xml(this.url(m.id, "after"))}</Redirect>`;
  }

  private words(line: Line | undefined, p: Record<string, string>) {
    if (!line) return;
    if (p.TranscriptionEvent === "transcription-error") return console.error("[words]", (p.TranscriptionError ?? "").slice(0, 200));
    if (p.TranscriptionEvent !== "transcription-content") return;
    const final = p.Final === "true";
    const n = Number(p.SequenceId ?? 0);
    // Webhooks can overtake each other. An old guess is useless, but a final line never is.
    if (!final && n < line.lastSequence) return;
    line.lastSequence = Math.max(line.lastSequence, n);
    let text = "";
    try {
      text = String((JSON.parse(p.TranscriptionData ?? "{}") as { transcript?: string }).transcript ?? "");
    } catch {
      return;
    }
    if (line.memory) return void (final && text.trim() && line.memory.push(text.trim()));
    line.call?.text(text, final);
  }

  /** Her part is over. What happens next depends on how it ended. */
  private after(m: Memorial, line: Line | undefined) {
    const o = line?.outcome;
    if (o === "help") return this.askAboutHelp(m, 0);
    if (o === "memory" && line) {
      line.memory = [];
      return twiml(
        say("Tell the memory now, in your own words. Press pound when you are done."),
        `<Gather input="dtmf" numDigits="1" finishOnKey="" timeout="90" action="${xml(this.url(m.id, "told"))}"/>`,
        `<Redirect method="POST">${xml(this.url(m.id, "told"))}</Redirect>`,
      );
    }
    if (o === "error" || !o) return twiml(say("I'm sorry, the line dropped. Please call back in a moment."), hangup);
    return twiml(hangup);
  }

  private told(m: Memorial, line: Line | undefined) {
    const text = line?.memory?.join(" ").trim().slice(0, MEMORY_LENGTH) ?? "";
    if (line) line.memory = null;
    if (!line || line.ticket.relation !== "child" || !text) return twiml(say("I didn't hear a memory, so nothing was saved. Goodbye."), hangup);
    if (m.memories.length >= MOST_MEMORIES) return twiml(say("Her page is full, so this memory wasn't saved. Remove one on your private page, then tell it again. Goodbye."), hangup);
    this.store.update(m.id, (d) => ({ memories: [...d.memories, { id: `p${Date.now().toString(36)}`, text, shared: false, from: "phone" as const }] }));
    return twiml(say("Thank you. That memory is saved. You can read it, change it or remove it on your private page. Goodbye."), hangup);
  }

  private askAboutHelp(m: Memorial, n: number) {
    const url = xml(this.url(m.id, `help?n=${n + 1}`));
    return twiml(
      `<Gather input="dtmf speech" numDigits="1" timeout="8" speechTimeout="auto" action="${url}">`,
      say(
        n === 0
          ? "This is the A.I. speaking now, not a mother's voice. I want to make sure you are safe. If you are in danger right now, hang up and call 9 1 1, or your local emergency number. If you are thinking about ending your life, or you just need a person tonight, press 1 or say yes, and I will connect you to a trained counselor. To go back to your call, press 2."
          : "I'm still here. Press 1 or say yes to talk with a trained counselor. It is free, and it is open all night. Press 2 to go back to your call.",
      ),
      "</Gather>",
      `<Redirect method="POST">${url}</Redirect>`,
    );
  }
  private help(m: Memorial, line: Line | undefined, p: Record<string, string>, n: number) {
    const said = (p.SpeechResult ?? "").toLowerCase();
    if (p.Digits === "1" || /\b(yes|yeah|please|one|counselor|help)\b/.test(said))
      return twiml(
        say("Connecting you now. Stay with me."),
        `<Dial timeout="40">${LIFELINE}</Dial>`,
        say("If the call didn't go through, you can call or text 9 8 8 from any phone in the United States or Canada. In another country, find a helpline dot com lists a number near you. Please reach out to someone now."),
        hangup,
      );
    if (p.Digits === "2" || /\b(two|back|no|fine)\b/.test(said)) {
      if (!line) return twiml(say("All right. Take good care of yourself. Goodbye."), hangup);
      line.touched = Date.now();
      return twiml(this.connect(m, { ...line.ticket, back: true }));
    }
    if (n < 3) return this.askAboutHelp(m, n);
    return twiml(say("You can call or text 9 8 8 at any time, day or night. Please don't stay alone with this. Goodbye."), hangup);
  }

  /** The live sound of a call. Each link is signed, short-lived and opens one call, once. */
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const token = req.url?.match(/^\/voice\/stream\/([\w.-]+)$/)?.[1];
    const t = token && !this.used.has(token) ? this.store.vault.verify<Ticket>("stream", token) : null;
    const m = t && this.store.get(t.memorial);
    if (!token || !t || !m?.voiceId) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      return void socket.destroy();
    }
    this.used.add(token);
    setTimeout(() => this.used.delete(token), 180_000).unref();
    const voice = m.voiceId;
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      let line: Line | undefined;
      const goodbye = m.goodbye || "Bye for now.";
      const call = (history?: Turn[]) =>
        new MomCall({
          send: (x) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(x)),
          brain: this.brain,
          speak: (text, before, signal) => this.say(voice, text, signal, before),
          publish: (p) => live.publish(t.room, p),
          finish: (o) => {
            if (line) line.outcome = o;
            if (line && o === "help") line.helped = true;
            ws.close();
          },
          about: () => about(this.store.get(m.id) ?? m, t.relation, line?.known ?? []),
          opening: t.back ? "I'm here. Take your time." : opening(m, t.relation),
          goodbye,
          calledYou: t.relation === "child" ? m.calledYou : "",
          maxMs: config.maxCallMinutes * 60_000,
          canRecord: t.relation === "child",
          history,
          pace: config.logPace ? (ms) => console.log(`[pace] words ${ms.words} ms, answer ${ms.answer} ms`) : undefined,
        });
      const beat = setInterval(() => line?.call?.tick(), 40);
      const early = setTimeout(() => !line && ws.close(), 10_000);
      ws.on("message", (data) => {
        let e: { event?: string; start?: { streamSid: string; callSid: string }; media?: { payload: string; track?: string }; dtmf?: { digit: string } };
        try {
          e = JSON.parse(data.toString());
        } catch {
          return;
        }
        if (e.event === "media" && e.media) line?.call?.audio(Buffer.from(e.media.payload, "base64"));
        else if (e.event === "dtmf" && e.dtmf) line?.call?.key(e.dtmf.digit);
        else if (e.event === "start" && e.start && !line) {
          line = this.lines.get(e.start.callSid);
          if (!line || line.ticket.memorial !== m.id) return ws.close();
          line.outcome = null;
          line.call = call(t.back ? line.history : undefined);
          line.call.start(e.start.streamSid);
        }
      });
      ws.on("error", (err) => console.error("[stream]", err.message));
      ws.on("close", () => {
        clearInterval(beat);
        clearTimeout(early);
        if (!line?.call) return;
        const c = line.call;
        line.outcome = c.close();
        // Kept only while the call lasts, so it can continue after a safety check.
        line.history = c.history;
        line.call = null;
        line.touched = Date.now();
        this.store.logCall(m.id, t.caller, c.startedAt, line.outcome);
        if (line.outcome === "help") line.helped = true;
        const now = this.store.get(m.id);
        if (now && line.phone && line.outcome !== "help")
          this.memory.afterQuietly(now, { phone: line.phone, relation: t.relation, turns: c.history, helped: line.helped });
      });
    });
  }

  /** "Mom calls you": only ever to a phone whose owner typed in a code we sent there. */
  async ring(p: Pick<PlannedCall, "memorial" | "phone">) {
    const m = this.store.get(p.memorial);
    const creds = m && credsOf(m);
    if (!m?.voiceId || !creds) return;
    await placeCall(creds, { from: creds.number, to: p.phone, url: this.url(m.id, "outgoing") });
  }
  close() {
    clearInterval(this.sweep);
    for (const l of this.lines.values()) l.call?.close();
    this.wss.close();
  }
}
