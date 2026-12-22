import { config } from "./config";
import { cloneVoice, deleteVoice, sample } from "./eleven";
import { body, cookie, HttpError, json, limit, raw, type Req, type Res } from "./http";
import { live } from "./live";
import { cleanPhoto, voiceClip } from "./media";
import { newId, same } from "./crypto";
import { MEMORY_LENGTH, MOST_MEMORIES, type Memorial, type Memory, type Store } from "./store";
import * as mind from "./conversations";
import * as twilio from "./twilio";
import { credsOf, judgeCode, maySpeak, type PhoneLine } from "./voice/line";
import type { Relation } from "./voice/persona";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const PHONE = /^\+\d{8,15}$/;
/** Numbers that start with +1 but are not in the United States or Canada, and cost much more to call. */
const FAR = /^\+1(?:242|246|264|268|284|345|441|473|649|658|664|721|758|767|784|809|829|849|868|869|876)/;
/** The public memorial only calls judges in the United States and Canada, so nobody can run up a bill. Family may be anywhere. */
const mayRing = (m: Memorial, phone: string, role: Relation) => m.id !== config.featured || role === "child" || (/^\+1[2-9]\d{9}$/.test(phone) && !FAR.test(phone));

export class Api {
  constructor(private store: Store, private line: PhoneLine) {}

  private owns(req: Req, id: string) {
    return this.store.opens(id, cookie(req, `mom_${id}`));
  }
  private judges(req: Req, m: Memorial) {
    const key = cookie(req, `momj_${m.id}`);
    return Boolean(m.judgeKey && key && same(key, m.judgeKey));
  }
  private judgeCookie = (id: string, key: string) =>
    `momj_${id}=${key}; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=7776000${config.publicUrl.startsWith("https") ? "; Secure" : ""}`;
  private setCookie = (id: string, key: string) =>
    `mom_${id}=${key}; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=31536000${config.publicUrl.startsWith("https") ? "; Secure" : ""}`;

  /** What anyone may see: only the memories the family chose to show everyone. Not a way to call her. */
  private open(m: Memorial) {
    return {
      id: m.id, herName: m.herName, calledHer: m.calledHer, featured: m.id === config.featured, ready: false,
      number: null as string | null, browser: false,
      photos: [] as Memorial["photos"], memories: m.memories.filter((x) => x.shared).map((x) => ({ id: x.id, text: x.text })),
    };
  }
  /** Ways to call her, for the family and the judges. */
  private reach(m: Memorial) {
    const c = credsOf(m);
    return { ready: maySpeak(m), number: m.voiceId && c ? c.number : null, browser: Boolean(m.voiceId && c && m.twilio?.appSid) };
  }
  /** What a judge sees: the same page as everyone, a way to call her, and the memories the family chose for them. */
  private judge(m: Memorial) {
    return { ...this.open(m), ...this.reach(m), as: "judge", code: judgeCode(this.store.vault, m), memories: m.memories.filter((x) => x.judges !== false).map((x) => ({ id: x.id, text: x.text })) };
  }
  private full(m: Memorial) {
    return {
      ...this.open(m), ...this.reach(m), owner: true, calledYou: m.calledYou, goodbye: m.goodbye, photos: m.photos, memories: m.memories, hasVoice: Boolean(m.voiceId), spareVoice: m.spare?.is ?? null, remember: { on: m.remember.on, ready: Boolean(m.remember.setup) }, mostMemories: MOST_MEMORIES,
      phones: m.phones, judgeKey: m.judgeKey, twilio: credsOf(m) ? { sid: m.twilio?.sid ?? null, number: credsOf(m)!.number } : null,
    };
  }

  async handle(req: Req, res: Res, url: URL): Promise<boolean> {
    const { pathname } = url;
    if (!pathname.startsWith("/api/")) return false;
    const method = req.method ?? "GET";

    if (pathname === "/api/featured" && method === "GET") {
      const m = config.featured ? this.store.get(config.featured) : null;
      json(res, 200, m ? this.open(m) : null);
      return true;
    }
    if (pathname === "/api/memorials" && method === "POST") {
      limit(req, "create", 5, 3_600_000);
      const b = await body(req);
      if (b.adult !== true || b.rights !== true) throw new HttpError(422, "Please confirm both statements to continue.");
      const calledHer = text(b.calledHer, 30);
      if (!calledHer) throw new HttpError(422, "What did you call her?");
      const { id, key } = this.store.create({
        herName: text(b.herName, 60), calledHer, calledYou: text(b.calledYou, 30), goodbye: text(b.goodbye, 160),
        consent: { adult: true, rights: true, at: Date.now(), version: 1 },
      });
      json(res, 201, { id, key }, { "set-cookie": this.setCookie(id, key) });
      return true;
    }
    const room = pathname.match(/^\/api\/live\/([a-f0-9]{32})$/)?.[1];
    if (room && method === "GET") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" });
      const stop = live.subscribe(room, (s) => res.write(`data: ${JSON.stringify(s)}\n\n`));
      const beat = setInterval(() => res.write(": here\n\n"), 20_000);
      req.on("close", () => {
        clearInterval(beat);
        stop();
      });
      return true;
    }

    const [, id, rest = ""] = pathname.match(/^\/api\/m\/(\w{6,20})(?:\/(.*))?$/) ?? [];
    if (!id) throw new HttpError(404, "Not found.");
    if (rest === "open" && method === "POST") {
      limit(req, "open", 20);
      const key = text((await body(req)).key, 60);
      if (!this.store.opens(id, key)) throw new HttpError(403, "This private link doesn't work. Please check that you copied all of it.");
      json(res, 200, { ok: true }, { "set-cookie": this.setCookie(id, key) });
      return true;
    }
    const m = this.store.get(id);
    if (rest === "judges/open" && method === "POST") {
      limit(req, "open", 20);
      const key = text((await body(req)).key, 60);
      if (!m?.judgeKey || !same(key, m.judgeKey)) throw new HttpError(403, "This link is closed or incomplete. Please check that you copied all of it.");
      json(res, 200, { ok: true }, { "set-cookie": this.judgeCookie(id, key) });
      return true;
    }
    // The judges' page always acts as a judge, even in the family's own browser.
    const asJudge = url.searchParams.get("as") === "judge";
    if (asJudge && !(m && this.judges(req, m))) throw new HttpError(403, "This link is closed or incomplete. Please check that you copied all of it.");
    const owner = Boolean(m && !asJudge && this.owns(req, id));
    const role: Relation | null = asJudge ? "judge" : owner ? "child" : null;
    // The same answer for a wrong link and a private one, so links can't be guessed.
    if (!m || (!role && id !== config.featured)) throw new HttpError(403, "This page is private. Open it with the family's private link.");
    const done = (v: unknown = { ok: true }) => (json(res, 200, v), true);

    if (rest === "" && method === "GET") return done(owner ? this.full(m) : asJudge ? this.judge(m) : this.open(m));
    if (!role) throw new HttpError(403, "Only the family and the people they invite can call her.");
    const photo = rest.match(/^photos\/(\w+)$/)?.[1];
    if (photo && method === "GET") {
      // Uploaded photos belong to the family, even on the public memorial.
      const file = owner && m.photos.some((p) => p.id === photo) ? this.store.readFile(id, `${photo}.webp`) : null;
      if (!file) throw new HttpError(404, "Not found.");
      res.writeHead(200, { "content-type": "image/webp", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" }).end(file);
      return true;
    }
    if (rest === "token" && method === "POST") {
      limit(req, "token", 20);
      if (!maySpeak(m) || !m.twilio?.appSid) throw new HttpError(503, "Browser calls aren't open yet. Please call the number instead.");
      return done({ token: twilio.browserToken(m.twilio), pass: this.store.vault.sign("caller", { m: id, as: role }, 300_000) });
    }
    if (rest.startsWith("phone") || rest === "ring") return this.phone(req, m, role, rest, method, done);

    if (!owner) throw new HttpError(403, "Only the family can change this page.");
    return this.manage(req, res, m, rest, method, url, done);
  }

  /** "Mom calls you". The phone's owner has to type a code sent by Twilio Verify first. */
  private async phone(req: Req, m: Memorial, role: Relation, rest: string, method: string, done: (v?: unknown) => boolean) {
    const creds = credsOf(m);
    const service = m.twilio?.verifySid;
    if (method !== "POST" || !creds || !service || !m.voiceId) throw new HttpError(503, "Calls to your phone aren't open yet.");
    const b = await body(req);
    if (rest === "phone/code") {
      limit(req, "code", 4, 3_600_000);
      const phone = text(b.phone, 20).replace(/[\s().-]/g, "");
      if (!PHONE.test(phone)) throw new HttpError(422, "Write the number with its country code, like +1 914 555 0123.");
      if (!mayRing(m, phone, role)) throw new HttpError(422, "This memorial can only call phones in the United States and Canada.");
      try {
        await twilio.sendCode(creds, service, phone, b.channel === "call" ? "call" : "sms");
      } catch (e) {
        throw new HttpError(422, explain(e, "We couldn't send a code to this number."));
      }
      return done();
    }
    if (rest === "phone/check") {
      limit(req, "check", 12);
      const phone = text(b.phone, 20).replace(/[\s().-]/g, "");
      const ok = PHONE.test(phone) && /^\d{4,8}$/.test(text(b.code, 8)) && (await twilio.checkCode(creds, service, phone, text(b.code, 8)).catch(() => false));
      if (!ok) throw new HttpError(422, "That code isn't right, or it has expired.");
      if (role === "judge" && !m.judgePhones.includes(phone)) this.store.update(m.id, (d) => ({ judgePhones: [...d.judgePhones, phone].slice(-40) }));
      if (role === "child" && !m.phones.includes(phone)) this.store.update(m.id, (d) => ({ phones: [...d.phones, phone].slice(-6) }));
      return done({ pass: this.store.vault.sign("phone", { m: m.id, phone }, 1_800_000), planned: this.store.planned(m.id, phone) });
    }
    const pass = this.store.vault.verify<{ m: string; phone: string }>("phone", text(b.pass, 600));
    if (pass?.m !== m.id) throw new HttpError(403, "Please check your phone number again.");
    if (rest === "ring") {
      limit(req, "ring", 4, 3_600_000);
      const at = typeof b.at === "number" ? b.at : null;
      if (b.stop === true) return done({ stopped: this.store.unplan(m.id, pass.phone) });
      if (at === null) {
        if (this.store.minutesToday(this.store.callerCode(m.id, pass.phone)) >= config.maxCallerMinutes) throw new HttpError(429, "That's enough for today. The line opens again tomorrow.");
        try {
          await this.line.ring({ memorial: m.id, phone: pass.phone });
        } catch (e) {
          throw new HttpError(502, explain(e, "The call didn't go through. Please try again."));
        }
        return done();
      }
      if (at < Date.now() + 60_000 || at > Date.now() + 366 * 86_400_000) throw new HttpError(422, "Choose a time in the future, within a year.");
      this.store.plan(m.id, pass.phone, at, b.weekly === true);
      return done({ planned: { at, weekly: b.weekly === true } });
    }
    throw new HttpError(404, "Not found.");
  }

  /** Deletes everything she remembers from calls, in the family's Twilio account, and turns remembering off. */
  private async forgetAll(m: Memorial) {
    const c = credsOf(m);
    if (m.remember.setup && c) await mind.removeMemory(c, m.remember.setup);
    if (m.remember.setup || m.remember.on) this.store.update(m.id, () => ({ remember: { on: false, setup: null, judges: [] } }));
  }

  /** What the family listens to on the page. Made again when her voice or her words change. */
  private forgetHello(id: string) {
    for (const name of ["hello.mp3", "now.mp3", "spare.mp3"]) this.store.deleteFile(id, name);
  }

  private async manage(req: Req, res: Res, m: Memorial, rest: string, method: string, url: URL, done: (v?: unknown) => boolean) {
    const fresh = () => done(this.full(this.store.get(m.id)!));
    if (rest === "" && method === "PATCH") {
      const b = await body(req);
      this.store.update(m.id, (d) => ({
        herName: "herName" in b ? text(b.herName, 60) : d.herName,
        calledHer: text(b.calledHer, 30) || d.calledHer,
        calledYou: "calledYou" in b ? text(b.calledYou, 30) : d.calledYou,
        goodbye: "goodbye" in b ? text(b.goodbye, 160) : d.goodbye,
        phones: Array.isArray(b.phones) ? d.phones.filter((p) => (b.phones as unknown[]).includes(p)) : d.phones,
      }));
      this.forgetHello(m.id);
      return fresh();
    }
    if (rest === "" && method === "DELETE") {
      // The voice goes first. If that fails we say so, rather than claim it is gone.
      await this.forgetAll(m).catch(() => Promise.reject(new HttpError(502, "We couldn't delete what she remembers from calls just now, so nothing was removed. Please try again in a minute.")));
      for (const voice of [m.spare?.voiceId, m.voiceId]) if (voice) await deleteVoice(voice).catch(() => Promise.reject(new HttpError(502, "We couldn't delete her voice copy just now, so nothing was removed. Please try again in a minute.")));
      const left = await this.disconnect(m);
      this.store.delete(m.id);
      return done({ ok: true, twilioLeft: left });
    }
    // One memory at a time, so an open page never writes over a memory told by phone or by someone else in the family.
    if (rest === "memories" && method === "POST") {
      const b = await body(req);
      const words = text(b.text, MEMORY_LENGTH);
      if (!words) throw new HttpError(422, "Write the memory first.");
      this.store.update(m.id, (d) => {
        if (d.memories.length >= MOST_MEMORIES) throw new HttpError(422, `${MOST_MEMORIES} memories is the most this page can hold. Remove one to make room.`);
        return { memories: [...d.memories, { id: newId(6), text: words, shared: b.shared === true, judges: b.judges !== false, from: "page" as const }] };
      });
      return fresh();
    }
    const memory = rest.match(/^memories\/(\w{1,20})$/)?.[1];
    if (memory && (method === "PATCH" || method === "DELETE")) {
      const b = method === "PATCH" ? await body(req) : {};
      const words = "text" in b ? text(b.text, MEMORY_LENGTH) : null;
      if (words === "") throw new HttpError(422, "Write the memory first, or remove it.");
      this.store.update(m.id, (d) => {
        if (!d.memories.some((x) => x.id === memory)) throw new HttpError(404, "This memory was already removed.");
        if (method === "DELETE") return { memories: d.memories.filter((x) => x.id !== memory) };
        const change = (x: Memory): Memory => ({
          ...x,
          // Once the family has read and saved the words, it no longer matters that a phone heard them.
          ...(words ? { text: words, from: "page" as const } : {}),
          ...(typeof b.shared === "boolean" ? { shared: b.shared } : {}),
          ...(typeof b.judges === "boolean" ? { judges: b.judges } : {}),
        });
        return { memories: d.memories.map((x) => (x.id === memory ? change(x) : x)) };
      });
      return fresh();
    }
    if (rest === "judges" && (method === "POST" || method === "DELETE")) {
      // A new link closes the old one, and forgets the phones that used it.
      this.store.update(m.id, () => ({ judgeKey: method === "POST" ? newId(24) : "", judgePhones: [] }));
      return fresh();
    }
    if (rest === "photos" && method === "POST") {
      if (m.photos.length >= 10) throw new HttpError(422, "Ten photos is the most this page can hold.");
      const file = await cleanPhoto(await raw(req, 15_000_000));
      const id = newId(9);
      this.store.writeFile(m.id, `${id}.webp`, file);
      this.store.update(m.id, (d) => ({ photos: [...d.photos, { id, kind: "real" as const, alt: `A photo of ${m.calledHer}` }].slice(0, 10) }));
      return fresh();
    }
    const photo = rest.match(/^photos\/(\w+)$/)?.[1];
    if (photo && method === "DELETE") {
      this.store.update(m.id, (d) => ({ photos: d.photos.filter((p) => p.id !== photo) }));
      this.store.deleteFile(m.id, `${photo}.webp`);
      return fresh();
    }
    if (rest === "voice" && method === "POST") {
      limit(req, "voice", 6, 3_600_000);
      if (!config.elevenKey) throw new HttpError(503, "Voices can't be made right now.");
      if (!m.voiceId && this.store.voices() >= config.maxVoices) throw new HttpError(503, "All the places for family voices are taken right now. Please try again later.");
      const start = Math.max(0, Number(url.searchParams.get("start")) || 0);
      const end = Number(url.searchParams.get("end")) || start + 180;
      const clip = await voiceClip(await raw(req, 60_000_000), start, end);
      let voiceId: string;
      try {
        // Family voices carry no name at the voice service, only our own code.
        voiceId = await cloneVoice(`mom-${m.id}`, clip.mp3);
      } catch (e) {
        console.error("[voice]", e instanceof Error ? e.message.slice(0, 200) : "failed");
        throw new HttpError(502, "The voice copy didn't work this time. Please try again, or try a clearer part of the recording.");
      }
      const now = this.store.get(m.id);
      if (!now) {
        await deleteVoice(voiceId).catch(() => console.error("[voice] copy for a deleted page not deleted"));
        throw new HttpError(404, "This page was deleted.");
      }
      if (!now.voiceId) this.store.setVoice(m.id, voiceId);
      else {
        // She keeps the voice she has. The family hears the new one first, and decides.
        this.store.update(m.id, () => ({ spare: { voiceId, is: "new" as const } }));
        if (now.spare) await deleteVoice(now.spare.voiceId).catch(() => console.error("[voice] unused copy not deleted"));
      }
      this.forgetHello(m.id);
      return fresh();
    }
    if (rest === "remember" && method === "POST") {
      const on = (await body(req)).on === true;
      const c = credsOf(m);
      if (on && !c) throw new HttpError(422, "Connect her number first. What she remembers is kept in your own Twilio account.");
      let setup = m.remember.setup;
      if (on && !setup && c) {
        limit(req, "remember", 6, 3_600_000);
        try {
          setup = await mind.setupMemory(c, m.id, `${config.publicUrl}/voice/${m.id}/received`);
        } catch (e) {
          if (e instanceof twilio.TwilioError && e.code === mind.TERMS_NOT_ACCEPTED)
            throw new HttpError(409, "Twilio needs your OK first. In the Twilio Console, accept the AI terms (the Predictive and Generative AI/ML Features Addendum), then turn this on again.");
          console.error("[remember] setup", e instanceof Error ? e.message.slice(0, 200) : "failed");
          throw new HttpError(502, "Twilio couldn't set this up just now. Please try again in a minute.");
        }
      }
      this.store.update(m.id, (d) => ({ remember: { ...d.remember, on, setup } }));
      return fresh();
    }
    if (rest === "remember" && method === "GET") {
      const c = credsOf(m);
      const s = m.remember.setup;
      if (!c || !s) return done({ people: [] });
      const people = await Promise.all(
        m.phones.map(async (phone) => {
          const profile = await mind.profileFor(c, s, phone, false);
          return { phone, profile, items: profile ? await mind.recall(c, s, profile, 50) : [] };
        }),
      ).catch(() => Promise.reject(new HttpError(502, "We couldn't reach her memory at Twilio just now. Please try again.")));
      return done({ people, judges: m.remember.judges.length });
    }
    const forget = rest.match(/^remember\/(mem_profile_\w+)\/(\w+)$/);
    if (forget && method === "DELETE") {
      const c = credsOf(m);
      const s = m.remember.setup;
      if (!c || !s) throw new HttpError(404, "Nothing is remembered from calls.");
      // Only a profile of one of the family's own phones can be changed here.
      const mine = await Promise.all(m.phones.map((p) => mind.profileFor(c, s, p, false)));
      if (!mine.includes(forget[1])) throw new HttpError(404, "This was already forgotten.");
      await mind.forgetOne(c, s, forget[1], forget[2]);
      return done({ ok: true });
    }
    if (rest === "remember" && method === "DELETE") {
      await this.forgetAll(m).catch(() => Promise.reject(new HttpError(502, "We couldn't reach her memory at Twilio just now. Please try again.")));
      return fresh();
    }
    if (rest === "voice/swap" && method === "POST") {
      if (!m.voiceId || !m.spare) throw new HttpError(404, "There is no second copy to use.");
      const { voiceId } = m.spare;
      this.store.setVoice(m.id, voiceId);
      this.store.update(m.id, () => ({ spare: { voiceId: m.voiceId!, is: "before" as const } }));
      this.forgetHello(m.id);
      return fresh();
    }
    if (rest === "voice/spare" && method === "DELETE") {
      if (!m.spare) throw new HttpError(404, "This copy was already deleted.");
      await deleteVoice(m.spare.voiceId).catch(() => Promise.reject(new HttpError(502, "We couldn't delete this copy just now. Please try again in a minute.")));
      this.store.update(m.id, () => ({ spare: null }));
      this.forgetHello(m.id);
      return fresh();
    }
    if (rest === "voice/hello" && method === "GET") {
      const spare = url.searchParams.get("copy") === "spare";
      const voice = spare ? m.spare?.voiceId : m.voiceId;
      if (!voice) throw new HttpError(404, "Not found.");
      const name = spare ? "spare.mp3" : "now.mp3";
      let file = this.store.readFile(m.id, name);
      if (!file) {
        limit(req, "hello", 20);
        file = await sample(voice, `Hi${m.calledYou ? `, ${m.calledYou}` : ""}. It's ${m.calledHer}. ${m.goodbye}`.trim());
        this.store.writeFile(m.id, name, file);
      }
      res.writeHead(200, { "content-type": "audio/mpeg", "cache-control": "no-store" }).end(file);
      return true;
    }
    if (rest === "twilio/numbers" && method === "POST") {
      limit(req, "twilio", 20);
      const c = keys(await body(req));
      try {
        const list = await twilio.listNumbers(c);
        return done({ numbers: list.map((n) => ({ number: n.number, name: n.name, inUse: n.inUse, taken: this.store.numberTaken(n.number, m.id) })) });
      } catch (e) {
        throw new HttpError(422, explain(e, "We couldn't reach Twilio. Please try again."));
      }
    }
    if (rest === "twilio" && method === "PUT") {
      limit(req, "twilio", 20);
      const b = await body(req);
      await this.connect(m, keys(b), text(b.number, 20));
      return fresh();
    }
    if (rest === "twilio" && method === "DELETE") {
      // What she remembers lives in this Twilio account, so it leaves with it.
      await this.forgetAll(m).catch(() => Promise.reject(new HttpError(502, "We couldn't delete what she remembers from calls just now. Please try again in a minute.")));
      const left = await this.disconnect(m);
      this.store.update(m.id, () => ({ twilio: null }));
      return done({ ...this.full(this.store.get(m.id)!), twilioLeft: left });
    }
    throw new HttpError(404, "Not found.");
  }

  /** Sets everything up inside the family's own Twilio account, and undoes it if any step fails. */
  async connect(m: Memorial, c: twilio.Creds, number: string) {
    const undo: (() => Promise<unknown>)[] = [];
    try {
      const n = (await twilio.listNumbers(c)).find((x) => x.number === number);
      if (!n) throw new HttpError(422, "This number isn't in that Twilio account.");
      if (this.store.numberTaken(number, m.id)) throw new HttpError(409, "This number already answers for another family here.");
      const voiceUrl = `${config.publicUrl}/voice/${m.id}/incoming`;
      const old = m.twilio;
      const app = await twilio.createApp(c, voiceUrl);
      undo.push(() => twilio.removeResource(c, "Applications", app.sid));
      const key = await twilio.createKey(c);
      undo.push(() => twilio.removeResource(c, "Keys", key.sid));
      const verify = await twilio.createVerify(c);
      undo.push(() => twilio.removeVerify(c, verify.sid));
      // Connecting the same number again must not make "before" point at us.
      const before = old?.number === number ? old.before : n.before;
      await twilio.pointNumber(c, n.sid, { voiceUrl, voiceMethod: "POST", voiceApplicationSid: "" });
      if (old) await this.disconnect(old.number === number ? { ...m, twilio: { ...old, numberSid: "" } } : m);
      this.store.update(m.id, () => ({ twilio: { ...c, number, numberSid: n.sid, before, apiKey: key.sid, apiSecret: key.secret, appSid: app.sid, verifySid: verify.sid } }));
    } catch (e) {
      await Promise.allSettled(undo.map((u) => u()));
      if (e instanceof HttpError) throw e;
      throw new HttpError(422, explain(e, "Twilio didn't accept the setup. Nothing was changed."));
    }
  }
  /** Gives the number back exactly as it was. Returns true if something could not be cleaned up. */
  private async disconnect(m: Memorial) {
    const t = m.twilio;
    if (!t) return false;
    const steps = [
      ...(t.numberSid ? [twilio.pointNumber(t, t.numberSid, t.before)] : []),
      twilio.removeResource(t, "Applications", t.appSid), twilio.removeResource(t, "Keys", t.apiKey), twilio.removeVerify(t, t.verifySid),
    ];
    return (await Promise.allSettled(steps)).some((r) => r.status === "rejected");
  }
}

function keys(b: Record<string, unknown>): twilio.Creds {
  const sid = text(b.sid, 40);
  const token = text(b.token, 40);
  if (!/^AC[0-9a-f]{32}$/i.test(sid)) throw new HttpError(422, "The Account SID starts with AC and has 34 characters.");
  if (!/^[0-9a-f]{32}$/i.test(token)) throw new HttpError(422, "The Auth Token has 32 characters.");
  return { sid, token };
}
function explain(e: unknown, fallback: string) {
  if (!(e instanceof twilio.TwilioError)) return fallback;
  if (e.code === 20003 || e.status === 401) return "Twilio didn't accept these keys. Please check the Account SID and the Auth Token.";
  if (e.code === 21608 || e.code === 21219) return "This is a Twilio trial account, so it can only reach phones you verified in the Twilio console.";
  return `${fallback} Twilio says: ${e.message.slice(0, 160)}`;
}
