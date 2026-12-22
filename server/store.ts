import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { MemorySetup } from "./conversations";
import { newId, type Vault } from "./crypto";

export const MOST_MEMORIES = 200;
export const MEMORY_LENGTH = 600;
export interface Memory {
  id: string;
  text: string;
  /** Shown to everyone on the public page. */
  shared: boolean;
  /** Judges with the private link hear it unless the family switches it off. */
  judges?: boolean;
  from: "page" | "phone";
}
export interface TwilioLink {
  sid: string;
  token: string;
  number: string;
  numberSid: string;
  /** What the number did before, so it can be given back exactly as it was. */
  before: { voiceUrl: string; voiceMethod: string; voiceApplicationSid: string };
  apiKey: string;
  apiSecret: string;
  appSid: string;
  verifySid: string;
}
export interface Details {
  /** Her own name. */
  herName: string;
  /** What her child called her: Mom, Mama, Mommy. */
  calledHer: string;
  /** What she called her child. */
  calledYou: string;
  /** How she said goodbye, in her own words. */
  goodbye: string;
  consent: { adult: boolean; rights: boolean; at: number; version: number };
  photos: { id: string; kind: "real" | "restored"; alt: string }[];
  memories: Memory[];
  twilio: TwilioLink | null;
  /** Phones that belong to her child. Checked with a code first. */
  phones: string[];
  /** Opens the judges' page. Empty when the family has closed it. */
  judgeKey: string;
  judgePhones: string[];
  /** A second copy of her voice: a new one waiting to be heard, or the one used before. She never speaks with it on a call. */
  spare: { voiceId: string; is: "new" | "before" } | null;
  /** Remembering what callers tell her, between calls. Off until the family turns it on. */
  remember: { on: boolean; setup: MemorySetup | null; judges: { phone: string; at: number }[] };
}
export interface Memorial extends Details {
  id: string;
  voiceId: string | null;
  createdAt: number;
}
export type Outcome = "goodbye" | "hung_up" | "nobody" | "time" | "help" | "memory" | "machine" | "error";
export interface PlannedCall {
  id: string;
  memorial: string;
  phone: string;
  at: number;
  weekly: boolean;
}

export const emptyDetails = (): Details => ({
  herName: "", calledHer: "Mom", calledYou: "", goodbye: "",
  consent: { adult: false, rights: false, at: 0, version: 1 },
  photos: [], memories: [], twilio: null, phones: [], judgeKey: "", judgePhones: [], spare: null, remember: { on: false, setup: null, judges: [] },
});

export class Store {
  private db: DatabaseSync;
  constructor(private dir: string, readonly vault: Vault) {
    const memory = dir === ":memory:";
    if (!memory) mkdirSync(join(dir, "files"), { recursive: true });
    this.db = new DatabaseSync(memory ? dir : join(dir, "mom.db"));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS memorials (id TEXT PRIMARY KEY, key_code TEXT NOT NULL, voice_id TEXT, details TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS calls (id INTEGER PRIMARY KEY, memorial TEXT NOT NULL, caller TEXT, started_at INTEGER NOT NULL, seconds INTEGER NOT NULL, outcome TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS calls_started ON calls (started_at);
      CREATE TABLE IF NOT EXISTS planned (id TEXT PRIMARY KEY, memorial TEXT NOT NULL, phone TEXT NOT NULL, phone_code TEXT NOT NULL, at INTEGER NOT NULL, weekly INTEGER NOT NULL);
    `);
  }

  create(details: Partial<Details>) {
    const id = newId();
    const key = newId(24);
    this.db
      .prepare("INSERT INTO memorials (id, key_code, voice_id, details, created_at) VALUES (?, ?, NULL, ?, ?)")
      .run(id, this.vault.code("key", key), this.vault.sealJson({ ...emptyDetails(), ...details }), Date.now());
    return { id, key };
  }
  get(id: string): Memorial | null {
    const r = this.db.prepare("SELECT id, voice_id, details, created_at FROM memorials WHERE id = ?").get(id) as
      | { id: string; voice_id: string | null; details: string; created_at: number }
      | undefined;
    return r ? { ...emptyDetails(), ...this.vault.openJson<Details>(r.details), id: r.id, voiceId: r.voice_id, createdAt: r.created_at } : null;
  }
  opens(id: string, key: string) {
    const r = this.db.prepare("SELECT key_code FROM memorials WHERE id = ?").get(id) as { key_code: string } | undefined;
    return Boolean(r && key && r.key_code === this.vault.code("key", key));
  }
  update(id: string, change: (m: Details) => Partial<Details>) {
    const m = this.get(id);
    if (!m) throw new Error("no such memorial");
    const { id: _i, voiceId: _v, createdAt: _c, ...details } = m;
    void [_i, _v, _c];
    this.db.prepare("UPDATE memorials SET details = ? WHERE id = ?").run(this.vault.sealJson({ ...details, ...change(details) }), id);
    return this.get(id)!;
  }
  all(): Memorial[] {
    return (this.db.prepare("SELECT id FROM memorials").all() as { id: string }[]).map((r) => this.get(r.id)).filter((m): m is Memorial => m !== null);
  }
  setVoice(id: string, voiceId: string | null) {
    this.db.prepare("UPDATE memorials SET voice_id = ? WHERE id = ?").run(voiceId, id);
  }
  voices() {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM memorials WHERE voice_id IS NOT NULL").get() as { n: number }).n;
  }
  numberTaken(number: string, except: string) {
    const rows = this.db.prepare("SELECT id FROM memorials WHERE id <> ?").all(except) as { id: string }[];
    return rows.some((r) => this.get(r.id)?.twilio?.number === number);
  }
  delete(id: string) {
    this.db.prepare("DELETE FROM memorials WHERE id = ?").run(id);
    this.db.prepare("DELETE FROM calls WHERE memorial = ?").run(id);
    this.db.prepare("DELETE FROM planned WHERE memorial = ?").run(id);
    if (this.dir !== ":memory:") rmSync(this.folder(id), { recursive: true, force: true });
  }

  /** Files are encrypted on disk too. */
  private folder(id: string) {
    if (!/^\w+$/.test(id)) throw new Error("bad id");
    return join(this.dir, "files", id);
  }
  private file(id: string, name: string) {
    if (!/^[\w.]+$/.test(name)) throw new Error("bad name");
    return join(this.folder(id), name);
  }
  writeFile(id: string, name: string, data: Buffer) {
    mkdirSync(this.folder(id), { recursive: true });
    writeFileSync(this.file(id, name), this.vault.seal(data));
  }
  readFile(id: string, name: string) {
    try {
      return this.vault.open(readFileSync(this.file(id, name)));
    } catch {
      return null;
    }
  }
  deleteFile(id: string, name: string) {
    rmSync(this.file(id, name), { force: true });
  }

  callerCode = (memorial: string, who: string) => this.vault.code(`caller:${memorial}`, who);
  /** Only when, how long and how it ended. Never a word of what was said. */
  logCall(memorial: string, caller: string | null, startedAt: number, outcome: Outcome) {
    this.db
      .prepare("INSERT INTO calls (memorial, caller, started_at, seconds, outcome) VALUES (?, ?, ?, ?, ?)")
      .run(memorial, caller, startedAt, Math.max(1, Math.round((Date.now() - startedAt) / 1000)), outcome);
  }
  minutesToday(caller?: string) {
    const since = Date.now() - 86_400_000;
    const r = (caller
      ? this.db.prepare("SELECT COALESCE(SUM(seconds), 0) AS s FROM calls WHERE started_at > ? AND caller = ?").get(since, caller)
      : this.db.prepare("SELECT COALESCE(SUM(seconds), 0) AS s FROM calls WHERE started_at > ?").get(since)) as { s: number };
    return r.s / 60;
  }

  plan(memorial: string, phone: string, at: number, weekly: boolean) {
    const id = newId();
    const code = this.vault.code("planned", phone);
    // One plan per phone: a new choice replaces the old one.
    this.db.prepare("DELETE FROM planned WHERE memorial = ? AND phone_code = ?").run(memorial, code);
    this.db.prepare("INSERT INTO planned (id, memorial, phone, phone_code, at, weekly) VALUES (?, ?, ?, ?, ?, ?)").run(id, memorial, this.vault.sealJson(phone), code, at, weekly ? 1 : 0);
    return id;
  }
  /** Takes due calls off the list, putting weekly ones back a week later. */
  takeDue(now: number): PlannedCall[] {
    const rows = this.db.prepare("SELECT id, memorial, phone, at, weekly FROM planned WHERE at <= ?").all(now) as { id: string; memorial: string; phone: string; at: number; weekly: number }[];
    for (const r of rows) {
      if (r.weekly) this.db.prepare("UPDATE planned SET at = ? WHERE id = ?").run(r.at + Math.ceil((now - r.at + 1) / 604_800_000) * 604_800_000, r.id);
      else this.db.prepare("DELETE FROM planned WHERE id = ?").run(r.id);
    }
    return rows.map((r) => ({ ...r, phone: this.vault.openJson<string>(r.phone), weekly: Boolean(r.weekly) }));
  }
  unplan(memorial: string, phone: string) {
    return Number(this.db.prepare("DELETE FROM planned WHERE memorial = ? AND phone_code = ?").run(memorial, this.vault.code("planned", phone)).changes) > 0;
  }
  planned(memorial: string, phone: string) {
    const r = this.db.prepare("SELECT at, weekly FROM planned WHERE memorial = ? AND phone_code = ?").get(memorial, this.vault.code("planned", phone)) as { at: number; weekly: number } | undefined;
    return r ? { at: r.at, weekly: Boolean(r.weekly) } : null;
  }
  close() {
    this.db.close();
  }
}
