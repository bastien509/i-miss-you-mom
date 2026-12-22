export interface Photo {
  id: string;
  kind: "real" | "restored";
  alt: string;
}
export interface Memory {
  id: string;
  text: string;
  shared?: boolean;
  judges?: boolean;
  from?: "page" | "phone";
}
export interface Memorial {
  id: string;
  herName: string;
  calledHer: string;
  featured: boolean;
  ready: boolean;
  number: string | null;
  browser: boolean;
  photos: Photo[];
  memories: Memory[];
  /** Set on the judges' page, so every request there counts as a judge's. */
  as?: "judge";
  /** Typed during a phone call, so she knows a judge on any phone. */
  code?: string;
}
/** The address of something about her, for whoever is looking. */
export const about = (m: Pick<Memorial, "id" | "as">, what: string) => `/m/${m.id}/${what}${m.as ? `?as=${m.as}` : ""}`;
export interface FamilyMemorial extends Memorial {
  owner: true;
  calledYou: string;
  goodbye: string;
  hasVoice: boolean;
  /** A second copy of her voice: a new one waiting to be heard, or the one used before. */
  spareVoice: "new" | "before" | null;
  mostMemories: number;
  /** Remembering what callers tell her, between calls. */
  remember: { on: boolean; ready: boolean };
  phones: string[];
  judgeKey: string;
  twilio: { sid: string | null; number: string } | null;
}
export interface Planned {
  at: number;
  weekly: boolean;
}

/** Calls our server and turns every failure into a sentence a person can act on. */
export async function api<T>(path: string, o: { method?: string; body?: unknown; file?: Blob } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: o.method ?? (o.body !== undefined || o.file ? "POST" : "GET"),
      headers: o.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: o.file ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined),
    });
  } catch {
    throw new Error("We can't reach the server. Please check your connection and try again.");
  }
  const v = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new Error(v?.error ?? "Something went wrong. Please try again.");
  return v as T;
}
export const say = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

export function pretty(number: string) {
  const m = number.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 ${m[1]} ${m[2]} ${m[3]}` : number;
}
export const when = (at: number) => new Date(at).toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
