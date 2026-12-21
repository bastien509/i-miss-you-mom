/** What a web page can see of its own browser call. */
export interface LiveState {
  status: "waiting" | "live" | "ended";
  speaking: "her" | "you" | "nobody";
  /** Her last words, as captions for people who can't hear well. */
  caption: string;
  outcome?: string;
}
type Listener = (s: LiveState) => void;
const fresh = (): LiveState => ({ status: "waiting", speaking: "nobody", caption: "" });

class LiveBus {
  private rooms = new Map<string, { state: LiveState; listeners: Set<Listener>; touched: number }>();
  private room(id: string) {
    let r = this.rooms.get(id);
    if (!r) this.rooms.set(id, (r = { state: fresh(), listeners: new Set(), touched: Date.now() }));
    r.touched = Date.now();
    return r;
  }
  publish(id: string | null, patch: Partial<LiveState>) {
    if (!id) return;
    const r = this.room(id);
    r.state = { ...r.state, ...patch };
    for (const l of r.listeners) l(r.state);
  }
  subscribe(id: string, l: Listener) {
    const r = this.room(id);
    r.listeners.add(l);
    l(r.state);
    return () => void r.listeners.delete(l);
  }
  sweep() {
    for (const [id, r] of this.rooms) if (!r.listeners.size && Date.now() - r.touched > 3_600_000) this.rooms.delete(id);
  }
}
export const live = new LiveBus();
setInterval(() => live.sweep(), 600_000).unref();
