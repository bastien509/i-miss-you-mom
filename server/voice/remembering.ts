import * as twilio from "../conversations";
import type { Creds } from "../twilio";
import type { Memorial, Store } from "../store";
import { asksToForget, callerSide, keepable, newOnly } from "./remember";
import type { Turn } from "./brain";
import type { Relation } from "./persona";

/** Judges' calls are remembered so they can try it, then forgotten. */
export const JUDGE_DAYS = 7;
const quiet = (what: string) => (e: unknown) => console.error(`[remember] ${what}`, e instanceof Error ? e.message.slice(0, 160) : "failed");

/** She remembers what each caller told her, between calls, only when the family has turned it on. */
export class Remembering {
  constructor(private store: Store, private creds: (m: Memorial) => Creds | null) {}

  ready(m: Memorial) {
    return Boolean(m.remember.on && m.remember.setup && this.creds(m));
  }

  /** Before she answers: the newest things this caller told her on earlier calls. */
  async before(m: Memorial, phone: string): Promise<string[]> {
    const c = this.creds(m);
    const s = m.remember.setup;
    if (!this.ready(m) || !c || !s) return [];
    const profile = await twilio.profileFor(c, s, phone, false);
    return profile ? (await twilio.recall(c, s, profile, 8)).map((o) => o.content) : [];
  }

  /** After the call: Twilio picks the facts, this code checks them, and only those are kept. */
  async after(m: Memorial, o: { phone: string; relation: Relation; turns: Turn[]; helped: boolean }) {
    const c = this.creds(m);
    const s = m.remember.setup;
    const her = m.twilio?.number;
    const lines = callerSide(o.turns);
    // Nothing at all is sent or kept from a call where danger came up, or where the caller asked her to forget something.
    if (o.helped || asksToForget(lines) || !this.ready(m) || !c || !s || !her || !lines.length) return;
    const { conversationId, facts } = await twilio.pickFacts(c, s, { caller: o.phone, her, lines });
    const checked = keepable(null, facts);
    if (!checked.length) return;
    const profile = await twilio.profileFor(c, s, o.phone, true);
    if (!profile) return;
    const kept = newOnly(checked, (await twilio.recall(c, s, profile, 50)).map((x) => x.content));
    await twilio.keep(c, s, profile, kept, conversationId);
    if (o.relation === "judge" && !m.remember.judges.some((j) => j.phone === o.phone))
      this.store.update(m.id, (d) => ({ remember: { ...d.remember, judges: [...d.remember.judges, { phone: o.phone, at: Date.now() }].slice(-50) } }));
  }
  afterQuietly(m: Memorial, o: Parameters<Remembering["after"]>[1]) {
    void this.after(m, o).catch(quiet("after a call"));
  }

  /** Judges' memories are deleted a week after their first call. */
  async forgetJudges(now = Date.now()) {
    for (const m of this.store.all()) {
      const c = this.creds(m);
      const s = m.remember.setup;
      const old = m.remember.judges.filter((j) => now - j.at > JUDGE_DAYS * 86_400_000);
      if (!c || !s || !old.length) continue;
      for (const j of old) {
        const profile = await twilio.profileFor(c, s, j.phone, false).catch(() => null);
        if (profile) await twilio.forgetProfile(c, s, profile).catch(quiet("a judge's memory"));
      }
      this.store.update(m.id, (d) => ({ remember: { ...d.remember, judges: d.remember.judges.filter((j) => !old.some((o) => o.phone === j.phone)) } }));
    }
  }
}
